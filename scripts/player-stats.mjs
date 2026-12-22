// Mengirim stat per pemain ke Discord (satu embed per pemain, urut rank overall).
// Membaca history.json yang baru dibuat oleh scripts/history-build.mjs, jadi tidak memuat highscore lagi.
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const env = process.env;
const HOOK = (env.DISCORD_STATS_WEBHOOK_URL || "").trim();
const FILE = env.HISTORY_FILE || "history.json";
const PLAYERS = env.PLAYERS_FILE || "players.txt";
const STATE = env.STATS_STATE_FILE || "state/stats.json";
const MODE = env.STATS_MODE === "replace" ? "replace" : "edit";
const LW = env.LONE_WOLF === "1" ? "lw" : "n";
const TZ_H = Number.isFinite(+env.TZ_OFFSET_H) && env.TZ_OFFSET_H !== "" ? +env.TZ_OFFSET_H : 7;
const RESET_H = Number.isFinite(+env.RESET_HOUR) && env.RESET_HOUR !== "" ? +env.RESET_HOUR : 6;
const DRY = env.DRY_RUN === "1";
const VIEW = env.STATS_VIEW === "txt" ? "txt" : "img";
const ICONS_DIR = env.ICONS_DIR || ".github/skill";
const IMG_TMP = env.STATS_IMG_DIR || "state/stat-img";
const SK = ["overall", "melee", "magic", "mining", "smithing", "woodcutting", "crafting", "fishing", "cooking", "tailoring", "alchemy"];
const EMO = { overall: "\u{1F31F}", melee: "\u{1F5E1}\uFE0F", magic: "\u{1F52E}", mining: "\u26CF\uFE0F", smithing: "\u{1F528}", woodcutting: "\u{1FA93}", crafting: "\u{1F6E0}\uFE0F", fishing: "\u{1F3A3}", cooking: "\u{1F373}", tailoring: "\u{1F9F6}", alchemy: "\u2697\uFE0F" };
const fmt = (n) => (n == null ? "-" : Number(n).toLocaleString("id-ID"));
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// emoji kustom dari variabel STATS_EMOJI, satu per baris: skill=emoji
for (const l of String(env.STATS_EMOJI || "").split(/\r?\n/)) {
  const q = l.match(/^\s*(\w+)\s*=\s*(\S{1,60})\s*$/);
  if (q && EMO[q[1].toLowerCase()] !== undefined && (/^<a?:\w{2,32}:\d{15,25}>$/.test(q[2]) || (q[2].length <= 8 && /[^\x00-\x7F]/.test(q[2])))) EMO[q[1].toLowerCase()] = q[2];
}

function readPlayers() {
  if (!fs.existsSync(PLAYERS)) throw new Error(`${PLAYERS} tidak ditemukan.`);
  const seen = new Set(), out = [];
  for (let s of fs.readFileSync(PLAYERS, "utf8").split(/\r?\n/)) {
    s = s.trim();
    if (!s || s.startsWith("#")) continue;
    const k = s.toLowerCase();
    if (!seen.has(k)) { seen.add(k); out.push(s); }
  }
  return out;
}

function dayStart(now) {
  const off = TZ_H * 3600e3, base = Math.floor((now + off - RESET_H * 3600e3) / 864e5) * 864e5;
  return base + RESET_H * 3600e3 - off;
}

function build(players, h, now) {
  const ds = dayStart(now);
  const rows = players.map((n) => {
    const k = n.toLowerCase(), last = (s) => { const a = h[`${LW}|${s}|${k}`] || []; return a[a.length - 1] || null; };
    const ov = h[`${LW}|overall|${k}`] || [];
    let g = null, ap = false;
    if (ov.length) {
      let b = null;
      for (const x of ov) if (x[0] <= ds) b = x;
      if (!b) { b = ov[0]; ap = true; }
      g = Math.max(0, ov[ov.length - 1][1] - b[1]);
    }
    const cells = SK.map((s) => { const e = last(s); return e ? { rank: e[2], xp: e[1] } : null; });
    return { n, rank: cells[0] ? cells[0].rank : null, g, ap, cells };
  });
  rows.sort((a, b) => (a.rank == null ? 1e12 : a.rank) - (b.rank == null ? 1e12 : b.rank));
  const t = new Date(now + TZ_H * 3600e3), hm = String(t.getUTCHours()).padStart(2, "0") + "." + String(t.getUTCMinutes()).padStart(2, "0");
  const foot = `Urut sesuai rank overall | Diperbarui ${hm} | CoA XP Tracker` + (rows.some((r) => r.ap) ? " | * riwayat belum penuh" : "");
  const embs = rows.map((p, i) => {
    const col = p.rank == null ? 0x64748b : p.rank <= 3 ? [0xfbbf24, 0xcbd5e1, 0xfb923c][p.rank - 1] : 0x6366f1;
    const e = {
      title: p.n,
      description: "Gain hari ini: " + (p.g == null ? "-" : "+" + fmt(p.g) + (p.ap ? " *" : "")),
      color: col,
      fields: [
        { name: "Skill", value: SK.map((s) => `${EMO[s]} ${cap(s)}`).join("\n"), inline: true },
        { name: "Rank", value: p.cells.map((c) => (c ? "#" + fmt(c.rank) : "-")).join("\n"), inline: true },
        { name: "XP", value: p.cells.map((c) => (c ? fmt(c.xp) : "-")).join("\n"), inline: true },
      ],
    };
    if (i === rows.length - 1) { e.footer = { text: foot }; e.timestamp = new Date(now).toISOString(); }
    return e;
  });
  const len = (e) => (e.title || "").length + (e.description || "").length + (e.footer ? e.footer.text.length : 0) + e.fields.reduce((a, f) => a + f.name.length + f.value.length, 0);
  const msgs = []; let cur = [], sz = 0;
  for (const e of embs) { const l = len(e); if (cur.length && (cur.length >= 10 || sz + l > 5800)) { msgs.push(cur); cur = []; sz = 0; } cur.push(e); sz += l; }
  if (cur.length) msgs.push(cur);
  return msgs.map((es, i) => ({ username: "CoA XP Tracker", ...(i === 0 ? { content: "**Stat pemain** (urut rank overall" + (LW === "lw" ? ", Lone Wolf" : "") + ")" } : {}), embeds: es }));
}

/* Mode gambar: tabel skill dengan ikon dari folder repositori digambar oleh scripts/stat-image.py (Pillow). */
function renderImages(msgs) {
  if (VIEW === "txt") return false;
  if (!fs.existsSync(ICONS_DIR)) { console.log(`Folder ikon ${ICONS_DIR} tidak ada, memakai teks emoji.`); return false; }
  const spec = [];
  msgs.forEach((m, i) => m.embeds.forEach((e, j) => {
    const f0 = e.fields[0].value.split("\n"), f1 = e.fields[1].value.split("\n"), f2 = e.fields[2].value.split("\n");
    spec.push({ file: `s${i}_${j}.png`, rows: SK.map((s, k) => ({ skill: s, rank: f1[k] || "-", xp: f2[k] || "-" })) });
  }));
  fs.rmSync(IMG_TMP, { recursive: true, force: true });
  fs.mkdirSync(IMG_TMP, { recursive: true });
  const sp = path.join(IMG_TMP, "spec.json");
  fs.writeFileSync(sp, JSON.stringify(spec));
  const script = fileURLToPath(new URL("./stat-image.py", import.meta.url));
  let ok = false;
  for (const py of ["python3", "python"]) {
    const r = spawnSync(py, [script, sp, IMG_TMP, ICONS_DIR], { encoding: "utf8" });
    if (r.status === 0) { ok = true; break; }
    if (r.stderr) console.log(`${py}: ${String(r.stderr).split("\n").slice(-3).join(" ")}`);
  }
  if (!ok) { console.log("Gambar gagal dibuat (butuh Python dan Pillow), memakai teks emoji."); return false; }
  msgs.forEach((m, i) => {
    m.files = [];
    m.embeds.forEach((e, j) => {
      const name = `s${i}_${j}.png`;
      m.files.push({ name, buf: fs.readFileSync(path.join(IMG_TMP, name)) });
      delete e.fields;
      e.image = { url: `attachment://${name}` };
    });
  });
  return true;
}

function bodyOf(m, edit) {
  const o = { content: m.content || "", embeds: m.embeds };
  if (!edit) o.username = m.username || "CoA XP Tracker";
  if (!m.files || !m.files.length) { if (edit) o.attachments = []; return o; }
  o.attachments = m.files.map((f, i) => ({ id: i, filename: f.name }));
  const fd = new FormData();
  fd.append("payload_json", JSON.stringify(o));
  m.files.forEach((f, i) => fd.append(`files[${i}]`, new Blob([f.buf], { type: "image/png" }), f.name));
  return fd;
}

async function dReq(method, url, body) {
  for (let a = 0; a < 3; a++) {
    const isFd = typeof FormData !== "undefined" && body instanceof FormData;
    const r = await fetch(url, { method, headers: body && !isFd ? { "content-type": "application/json" } : undefined, body: body ? (isFd ? body : JSON.stringify(body)) : undefined });
    if (r.status === 429) { let w = 2; try { const j = await r.json(); w = Math.min(15, Math.max(1, j.retry_after || 2)); } catch {} await sleep(w * 1000); continue; }
    return r;
  }
  return null;
}

async function main() {
  const hookOk = /^https:\/\/(discord|discordapp)\.com\/api\/webhooks\/\d+\/[\w-]+$/.test(HOOK) || (env.ALLOW_TEST_HOOK === "1" && /^http:\/\/127\.0\.0\.1/.test(HOOK));
  if (!DRY && !HOOK) { console.log("DISCORD_STATS_WEBHOOK_URL kosong, stat per pemain dilewati."); return; }
  if (!DRY && !hookOk) throw new Error("DISCORD_STATS_WEBHOOK_URL formatnya salah (https://discord.com/api/webhooks/ID/TOKEN).");
  if (!fs.existsSync(FILE)) throw new Error(`${FILE} belum ada. Jalankan scripts/history-build.mjs dulu.`);
  const players = readPlayers();
  const doc = JSON.parse(fs.readFileSync(FILE, "utf8")), h = doc.h || doc;
  const msgs = build(players, h, Date.now());
  if (!msgs.length) throw new Error("Daftar pemain kosong.");
  const img = renderImages(msgs);
  if (DRY) { console.log(JSON.stringify(msgs.map((m) => ({ ...m, files: m.files ? m.files.map((f) => f.name) : undefined })), null, 1)); return; }
  let st = { ids: [] };
  try { st = { ids: [], ...JSON.parse(fs.readFileSync(STATE, "utf8")) }; } catch {}
  let ids = [];
  if (MODE === "edit" && st.ids.length === msgs.length) {
    let ok = true;
    for (let i = 0; i < msgs.length && ok; i++) {
      const r = await dReq("PATCH", `${HOOK}/messages/${st.ids[i]}`, bodyOf(msgs[i], true));
      if (!r || !r.ok) ok = false; else await sleep(300);
    }
    if (ok) { ids = st.ids; console.log("Pesan stat diedit."); }
  }
  if (!ids.length) {
    for (const id of st.ids) { await dReq("DELETE", `${HOOK}/messages/${id}`); await sleep(300); }
    for (const b of msgs) {
      const r = await dReq("POST", `${HOOK}?wait=true`, bodyOf(b, false));
      if (!r || !r.ok) throw new Error(`kirim gagal (${r ? r.status : "jaringan"})`);
      ids.push((await r.json()).id); await sleep(400);
    }
    console.log(`Pesan stat baru dikirim (${ids.length}${img ? ", mode gambar" : ", mode teks"}).`);
  }
  fs.mkdirSync(path.dirname(STATE), { recursive: true });
  fs.writeFileSync(STATE, JSON.stringify({ ids, t: Date.now() }));
}

main().catch((e) => { console.error("GAGAL:", e.message); process.exit(1); });
