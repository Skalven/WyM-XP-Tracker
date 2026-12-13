// Laporan live "Skill Rank (Live)" ke Discord, dijalankan oleh GitHub Actions.
// Tanpa dependensi: cukup Node 20 atau lebih baru.
import fs from "node:fs";
import path from "node:path";

const env = process.env;
const HOOK = (env.DISCORD_WEBHOOK_URL || "").trim();
const HS = (env.HS_BASE || "https://www.curseofaros.com").replace(/\/$/, "");
const LW = /^(1|true|ya)$/i.test(env.LONE_WOLF || "") ? 1 : 0;
const MODE = (env.LIVE_MODE || "edit").toLowerCase() === "replace" ? "replace" : "edit";
const EVERY = Number(env.INTERVAL_MIN) || 5;
const PLAYERS_FILE = env.PLAYERS_FILE || "players.txt";
const STATE_FILE = env.STATE_FILE || "state/live.json";
const DRY = env.DRY_RUN === "1";
const MAXP = 1000, CONC = 40, LIMIT = 20;

const SK = ["overall", "melee", "magic", "mining", "smithing", "woodcutting", "crafting", "fishing", "cooking", "tailoring", "alchemy"];
const LVT = [0, 46, 99, 159, 229, 309, 401, 507, 628, 768, 928, 1112, 1324, 1567, 1847, 2168, 2537, 2961, 3448, 4008, 4651, 5389, 6237, 7212, 8332, 9618, 11095, 12792, 14742, 16982, 19555, 22510, 25905, 29805, 34285, 39431, 45342, 52132, 59932, 68892, 79184, 91006, 104586, 120186, 138106, 158690, 182335, 209496, 240696, 276536, 317705, 364996, 419319, 481720, 553400, 635738, 730320, 838966, 963768, 1107128, 1271805, 1460969, 1678262, 1927866, 2214586, 2543940, 2922269, 3356855, 3856063, 4429503, 5088212, 5844870, 6714042, 7712459, 8859339, 10176758, 11690075, 13428420, 15425254, 17719014, 20353852, 23380486, 26857176, 30850844, 35438364, 40708040, 46761308, 53714688, 61702024, 70877064, 81416417, 93522954, 107429714, 123404386, 141754466, 162833172, 187046247, 214859767, 246809111, 283509271, 325666684, 374092835, 429719875, 493618564, 567018884, 651333710, 748186012, 859440093, 987237472, 1134038112, 1302667765, 1496372370, 1718880532, 1974475291, 2268076571, 2605335878, 2992745089, 3437761413, 3948950932, 4536153492];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fmt = (n) => (n == null ? "-" : Number(n).toLocaleString("id-ID"));
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const level = (xp) => { let l = 1; for (let i = 0; i < LVT.length; i++) { if (xp >= LVT[i]) l = i + 1; else break; } return l; };

/* ---------- pemain dan state ---------- */
function readPlayers() {
  if (!fs.existsSync(PLAYERS_FILE)) throw new Error(`File ${PLAYERS_FILE} tidak ditemukan.`);
  const seen = new Set(), out = [];
  for (let s of fs.readFileSync(PLAYERS_FILE, "utf8").split(/\r?\n/)) {
    s = s.trim();
    if (!s || s.startsWith("#")) continue;
    const k = s.toLowerCase();
    if (!seen.has(k)) { seen.add(k); out.push(s); }
  }
  return out;
}

function loadState() {
  try { const s = JSON.parse(fs.readFileSync(STATE_FILE, "utf8")); return { ids: s.ids || [], rk: s.rk || {}, sz: s.sz || {} }; }
  catch { return { ids: [], rk: {}, sz: {} }; }
}

function saveState(st) {
  fs.mkdirSync(path.dirname(STATE_FILE), { recursive: true });
  fs.writeFileSync(STATE_FILE, JSON.stringify(st));
}

/* ---------- pemuat highscore (batas 20 permintaan bersamaan) ---------- */
let active = 0; const waiting = [];
function slot() { return new Promise((r) => { const go = () => { active++; r(); }; active < LIMIT ? go() : waiting.push(go); }); }
function release() { active--; const n = waiting.shift(); if (n) n(); }

async function getJson(url) {
  await slot();
  try {
    for (let a = 0; a < 4; a++) {
      try {
        const r = await fetch(url, { signal: AbortSignal.timeout(20000), headers: { "user-agent": "coa-xp-tracker-live" } });
        if (r.ok) return await r.json();
      } catch { /* coba lagi */ }
      await sleep(400 * (a + 1));
    }
    return null;
  } finally { release(); }
}

async function scan(skill, players, st) {
  const want = new Map(players.map((n) => [n.toLowerCase(), n]));
  const res = {}, pages = new Map();
  const szk = LW + "|" + skill;
  let size = st.sz[szk] || 0;
  const get = (p) => { if (!pages.has(p)) pages.set(p, getJson(`${HS}/highscores-${skill}.json?p=${p}&lw=${LW}`)); return pages.get(p); };
  const absorb = (j, p) => {
    if (!Array.isArray(j) || !j.length) return;
    j.forEach((it, k) => {
      const key = String(it.name).toLowerCase();
      if (want.has(key) && !res[key]) res[key] = { name: want.get(key), rank: p * size + k + 1, xp: Number(it.xp) };
    });
  };
  const miss = () => [...want.keys()].filter((k) => !res[k]);
  const hint = (sz) => {
    const ps = new Set();
    miss().forEach((k) => { const r = st.rk[`${LW}|${skill}|${k}`]; if (r) { const p = Math.floor((r - 1) / sz); [p - 1, p, p + 1].forEach((x) => { if (x > 0 && x < MAXP) ps.add(x); }); } });
    return [...ps];
  };
  const pre = size ? hint(size) : [];
  const got = await Promise.all([get(0), ...pre.map(get)]);
  const first = got[0];
  if (!Array.isArray(first) || !first.length) return null;
  size = first.length; st.sz[szk] = size;
  absorb(first, 0); pre.forEach((p, i) => absorb(got[i + 1], p));
  let m = miss();
  if (m.length) { const arr = hint(size).filter((p) => !pages.has(p)); if (arr.length) { const out = await Promise.all(arr.map(get)); arr.forEach((p, i) => absorb(out[i], p)); } m = miss(); }
  let page = 1, done = false;
  while (m.length && !done && page < MAXP) {
    const batch = [];
    for (let i = 0; i < CONC && page + i < MAXP; i++) if (!pages.has(page + i)) batch.push(page + i);
    if (!batch.length) { page += CONC; continue; }
    const out = await Promise.all(batch.map(get));
    for (let b = 0; b < out.length; b++) { const j = out[b]; if (Array.isArray(j) && !j.length) { done = true; break; } absorb(j, batch[b]); }
    page += CONC; m = miss();
  }
  for (const k in res) st.rk[`${LW}|${skill}|${k}`] = res[k].rank;
  return res;
}

/* ---------- isi pesan (sama dengan laporan live di aplikasi) ---------- */
function build(players, data) {
  const now = new Date();
  const boards = SK.map((s) => {
    const d = data[s] || {};
    const rows = players.map((n) => {
      const r = d[n.toLowerCase()];
      let lv = null;
      if (r) {
        if (s === "overall") {
          let sum = 0, ok = true;
          for (const x of SK) { if (x === "overall") continue; const q = (data[x] || {})[n.toLowerCase()]; if (!q) { ok = false; break; } sum += level(q.xp); }
          lv = ok ? sum : null;
        } else lv = level(r.xp);
      }
      return { n, r, lv };
    });
    rows.sort((a, b) => (a.r ? a.r.rank : 1e12) - (b.r ? b.r.rank : 1e12));
    return { s, rows };
  });
  let totalXp = 0, totalLv = 0, found = 0;
  boards[0].rows.forEach((x) => { if (x.r) { found++; totalXp += x.r.xp; totalLv += x.lv || 0; } });
  const w = Math.min(20, Math.max(...players.map((n) => n.length)));
  const line = (x, i) => String(i + 1).padStart(2) + ". " + x.n.slice(0, w).padEnd(w) + " " + (x.lv == null ? "-" : String(x.lv)).padStart(4) + " " + (x.r ? "#" + fmt(x.r.rank) : "-").padStart(7) + " " + (x.r ? fmt(x.r.xp) : "-").padStart(12);
  const sumF = [
    { name: "Jumlah anggota", value: String(players.length) + (found < players.length ? ` (${found} ditemukan)` : ""), inline: true },
    { name: "Total XP (overall)", value: fmt(totalXp), inline: true },
    { name: "Total level", value: fmt(totalLv), inline: true },
  ];
  const title = "Skill Rank (Live)" + (LW ? " - Lone Wolf" : "");
  const desc = "Urut sesuai rank pemain di highscore. Kolom: No, Nama, Lv, Rank, XP.";
  const hm = now.toLocaleTimeString("id-ID", { timeZone: "Asia/Jakarta", hour: "2-digit", minute: "2-digit" }).replace(":", ".");
  const foot = `Diperbarui ${hm} WIB | otomatis tiap ${EVERY} menit | CoA XP Tracker`;
  const mk = (R) => {
    const f = boards.map((b) => {
      const l = b.rows.slice(0, R).map(line);
      if (b.rows.length > R) l.push("... +" + (b.rows.length - R) + " pemain lain");
      return { name: cap(b.s), value: "```\n" + l.join("\n") + "\n```" };
    });
    return f.concat(sumF);
  };
  const size = (f) => title.length + desc.length + foot.length + f.reduce((a, x) => a + x.name.length + x.value.length, 0);
  let R = Math.min(players.length, 25), f = mk(R);
  while (R > 1 && size(f) > 5800) { R--; f = mk(R); }
  return { found, body: { username: "CoA XP Tracker", content: "**Skill Rank (Live)**", embeds: [{ title, description: desc, color: 0xfbbf24, fields: f, footer: { text: foot }, timestamp: now.toISOString() }] } };
}

/* ---------- Discord ---------- */
async function dReq(method, url, body) {
  for (let a = 0; a < 4; a++) {
    const r = await fetch(url, { method, headers: body ? { "Content-Type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(20000) });
    if (r.status === 429) {
      let w = 2; try { const j = await r.json(); w = Math.min(15, Math.max(1, j.retry_after || 2)); } catch { /* abaikan */ }
      await sleep(w * 1000); continue;
    }
    return r;
  }
  return null;
}

async function postNew(body) {
  const r = await dReq("POST", HOOK + "?wait=true", body);
  if (!r || !r.ok) throw new Error("Kirim gagal (" + (r ? r.status : "jaringan") + ")");
  return (await r.json()).id;
}

async function main() {
  const hookOk = /^https:\/\/(discord|discordapp)\.com\/api\/webhooks\/\d+\/[\w-]+$/.test(HOOK) || (env.ALLOW_TEST_HOOK === "1" && /^http:\/\/127\.0\.0\.1/.test(HOOK));
  if (!DRY && !hookOk) throw new Error("Secret DISCORD_WEBHOOK_URL kosong atau formatnya salah (https://discord.com/api/webhooks/ID/TOKEN).");
  const players = readPlayers();
  if (!players.length) throw new Error(`${PLAYERS_FILE} kosong. Isi satu nick per baris.`);
  const st = loadState();
  const data = {};
  await Promise.all(SK.map(async (s) => { const r = await scan(s, players, st); if (r) data[s] = r; }));
  const { found, body } = build(players, data);
  console.log(`Skill termuat: ${Object.keys(data).length}/${SK.length}, pemain ditemukan (overall): ${found}/${players.length}`);
  if (!Object.keys(data).length || !found) { console.log("Data highscore kosong atau gagal dimuat. Pesan Discord tidak diubah."); return; }
  if (DRY) { console.log(JSON.stringify(body, null, 1)); return; }

  let ids = [];
  if (MODE === "edit" && st.ids.length === 1) {
    const r = await dReq("PATCH", `${HOOK}/messages/${st.ids[0]}`, { content: body.content, embeds: body.embeds });
    if (r && r.ok) { ids = st.ids; console.log("Pesan diedit."); }
  }
  if (!ids.length) {
    for (const id of st.ids) { await dReq("DELETE", `${HOOK}/messages/${id}`); await sleep(300); }
    ids = [await postNew(body)];
    console.log("Pesan baru dikirim.");
  }
  st.ids = ids;
  saveState(st);
}

main().catch((e) => { console.error("GAGAL:", e.message); process.exit(1); });
