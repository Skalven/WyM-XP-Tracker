// Laporan "Skill Rank (Live)" ke Discord dari GitHub Actions.
// Sumber data: history.json (dibuat scripts/history-build.mjs). Webhook: secret DISCORD_LIVE_WEBHOOK_URL.
// Tanpa membuka aplikasi dan tanpa login. Pesan lama diedit di tempat agar chat tidak menumpuk.
import fs from "node:fs";
import path from "node:path";

const env = process.env;
const HOOK = (env.DISCORD_LIVE_WEBHOOK_URL || "").trim();
const FILE = env.HISTORY_FILE || "history.json";
const PLAYERS = env.PLAYERS_FILE || "players.txt";
const STATE = env.STATE_FILE || "state/live.json";
const MODE = env.LIVE_MODE === "replace" ? "replace" : "edit";
const LW = env.LONE_WOLF === "1" ? "lw" : "n";
const INTERVAL = env.INTERVAL_MIN || "30";
const TZ_H = env.TZ_OFFSET_H ? +env.TZ_OFFSET_H : 7;
const RESET_H = env.RESET_HOUR ? +env.RESET_HOUR : 6;
const DRY = env.DRY_RUN === "1";
const PER_EMBED = +(env.PER_EMBED || 25);
const SK = ["overall", "melee", "magic", "mining", "smithing", "woodcutting", "crafting", "fishing", "cooking", "tailoring", "alchemy"];
const EMO = { overall: "\u{1F31F}", melee: "\u{1F5E1}\uFE0F", magic: "\u{1F52E}", mining: "\u26CF\uFE0F", smithing: "\u{1F528}", woodcutting: "\u{1FA93}", crafting: "\u{1F6E0}\uFE0F", fishing: "\u{1F3A3}", cooking: "\u{1F373}", tailoring: "\u{1F9F6}", alchemy: "\u2697\uFE0F" };
const LVT = [0, 46, 99, 159, 229, 309, 401, 507, 628, 768, 928, 1112, 1324, 1567, 1847, 2168, 2537, 2961, 3448, 4008, 4651, 5389, 6237, 7212, 8332, 9618, 11095, 12792, 14742, 16982, 19555, 22510, 25905, 29805, 34285, 39431, 45342, 52132, 59932, 68892, 79184, 91006, 104586, 120186, 138106, 158690, 182335, 209496, 240696, 276536, 317705, 364996, 419319, 481720, 553400, 635738, 730320, 838966, 963768, 1107128, 1271805, 1460969, 1678262, 1927866, 2214586, 2543940, 2922269, 3356855, 3856063, 4429503, 5088212, 5844870, 6714042, 7712459, 8859339, 10176758, 11690075, 13428420, 15425254, 17719014, 20353852, 23380486, 26857176, 30850844, 35438364, 40708040, 46761308, 53714688, 61702024, 70877064, 81416417, 93522954, 107429714, 123404386, 141754466, 162833172, 187046247, 214859767, 246809111, 283509271, 325666684, 374092835, 429719875, 493618564, 567018884, 651333710, 748186012, 859440093, 987237472, 1134038112, 1302667765, 1496372370, 1718880532, 1974475291, 2268076571, 2605335878, 2992745089, 3437761413, 3948950932, 4536153492];
const NUM = "id-ID";

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const fmt = (n) => (n == null ? "-" : Number(n).toLocaleString(NUM));
const padR = (s, w) => { s = String(s); return s.length >= w ? s.slice(0, w) : s + " ".repeat(w - s.length); };
const padL = (s, w) => { s = String(s); return s.length >= w ? s : " ".repeat(w - s.length) + s; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const level = (xp) => { if (xp == null) return null; let l = 1; for (let i = 0; i < LVT.length; i++) { if (xp >= LVT[i]) l = i + 1; else break; } return l; };

function players() {
  if (!fs.existsSync(PLAYERS)) throw new Error(`${PLAYERS} tidak ditemukan.`);
  const seen = new Set(), out = [];
  for (let s of fs.readFileSync(PLAYERS, "utf8").split(/\r?\n/)) {
    s = s.replace(/^\uFEFF/, "").trim();
    if (!s || s.startsWith("#")) continue;
    const k = s.toLowerCase();
    if (!seen.has(k)) { seen.add(k); out.push(s); }
  }
  return out;
}

const lastOf = (h, s, k) => { const a = h[`${LW}|${s}|${k}`] || []; return a.length ? a[a.length - 1] : null; };

function lvNum(h, s, k) {
  if (s !== "overall") { const e = lastOf(h, s, k); return e ? level(e[1]) : null; }
  let sum = 0;
  for (const x of SK) { if (x === "overall") continue; const e = lastOf(h, x, k); if (!e) return null; sum += level(e[1]); }
  return sum;
}

function iconBase() {
  const b = (env.ICON_BASE || "").trim();
  if (b) return b.endsWith("/") ? b : b + "/";
  const repo = env.GITHUB_REPOSITORY;
  return repo ? `https://raw.githubusercontent.com/${repo}/main/.github/skill/` : "";
}
function icons() {
  const base = iconBase(), dir = env.ICONS_DIR || ".github/skill", out = {};
  if (!base) return out;
  for (const s of SK) if (s !== "overall" && fs.existsSync(path.join(dir, s + ".png"))) out[s] = base + s + ".png";
  return out;
}

const dayStart = (now) => Math.floor((now + TZ_H * 3600e3 - RESET_H * 3600e3) / 864e5) * 864e5 + RESET_H * 3600e3 - TZ_H * 3600e3;
const weekStart = (now) => { const d = new Date(dayStart(now) + TZ_H * 3600e3), dow = (d.getUTCDay() + 6) % 7; return dayStart(now) - dow * 864e5; };
const monthStart = (now) => { const d = new Date(now + TZ_H * 3600e3); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) - TZ_H * 3600e3 + RESET_H * 3600e3; };

function gainOf(h, k, from) {
  const a = h[`${LW}|overall|${k}`] || [];
  if (!a.length) return null;
  let b = null;
  for (const x of a) if (x[0] <= from) b = x;
  const ap = !b;
  if (!b) b = a[0];
  return { g: Math.max(0, a[a.length - 1][1] - b[1]), ap };
}

function build(h, ns, now) {
  const ic = icons(), ds = dayStart(now), ws = weekStart(now), ms = monthStart(now);
  const boards = SK.map((s) => {
    const rows = ns.map((n) => { const e = lastOf(h, s, n.toLowerCase()); return { n, e, lv: lvNum(h, s, n.toLowerCase()) }; });
    rows.sort((a, b) => (a.e ? a.e[2] : 1e12) - (b.e ? b.e[2] : 1e12));
    return { s, rows };
  });
  let totalXp = 0, totalLv = 0, found = 0;
  boards[0].rows.forEach((x) => { if (x.e) { found++; totalXp += x.e[1]; totalLv += x.lv || 0; } });
  const w = Math.min(20, Math.max(...ns.map((n) => n.length)));
  const line = (x, i) => padL(i + 1, 2) + ". " + padR(x.n.slice(0, w), w) + " " + padL(x.lv == null ? "-" : x.lv, 4) + " " + padL(x.e ? "#" + fmt(x.e[2]) : "-", 7) + " " + padL(x.e ? fmt(x.e[1]) : "-", 12);
  const sum = { d: { g: 0 }, w: { g: 0 }, m: { g: 0 } };
  for (const n of ns) for (const [p, from] of [["d", ds], ["w", ws], ["m", ms]]) {
    const q = gainOf(h, n.toLowerCase(), from);
    if (!q) continue;
    sum[p].g += q.g; sum[p].any = true; sum[p].ap = sum[p].ap || q.ap;
  }
  const gv = (x) => (x.any ? "+" + fmt(x.g) + (x.ap ? " *" : "") : "-");
  const anyAp = !!(sum.d.ap || sum.w.ap || sum.m.ap);
  const t = new Date(now + TZ_H * 3600e3), clock = String(t.getUTCHours()).padStart(2, "0") + "." + String(t.getUTCMinutes()).padStart(2, "0");
  const foot = `Diperbarui ${clock} | otomatis tiap ${INTERVAL} menit | CoA XP Tracker` + (anyAp ? " | * riwayat belum penuh" : "");
  const sumF = [
    { name: "Jumlah anggota", value: String(ns.length) + (found < ns.length ? ` (${found} ditemukan)` : ""), inline: true },
    { name: "Total XP (overall)", value: fmt(totalXp) + (sum.d.any ? ` (+${fmt(sum.d.g)}${sum.d.ap ? "*" : ""})` : ""), inline: true },
    { name: "Total level", value: fmt(totalLv), inline: true },
    { name: "Gain hari ini", value: gv(sum.d), inline: true },
    { name: "Gain minggu ini", value: gv(sum.w), inline: true },
    { name: "Gain bulan ini", value: gv(sum.m), inline: true },
  ];
  const emb = (b, first, last) => {
    const l = b.rows.slice(0, PER_EMBED).map(line);
    if (b.rows.length > PER_EMBED) l.push("... +" + (b.rows.length - PER_EMBED) + " pemain lain");
    const u = b.s === "overall" ? null : ic[b.s];
    const e = { color: 0xfbbf24, author: u ? { name: cap(b.s), icon_url: u } : { name: `${EMO[b.s]} ${cap(b.s)}` }, description: "```\n" + l.join("\n") + "\n```" };
    if (first) e.title = "Skill Rank (Live)" + (LW === "lw" ? " - Lone Wolf" : "");
    if (last) { e.fields = sumF; e.footer = { text: foot }; e.timestamp = new Date(now).toISOString(); }
    return e;
  };
  const a = boards.slice(0, 6), z = boards.slice(6);
  return [
    { username: "CoA XP Tracker", content: "**Skill Rank (Live)**", embeds: a.map((b, i) => emb(b, i === 0, false)) },
    { username: "CoA XP Tracker", embeds: z.map((b, i) => emb(b, false, i === z.length - 1)) },
  ];
}

async function dReq(method, url, body) {
  for (let a = 0; a < 3; a++) {
    const r = await fetch(url, { method, headers: body ? { "content-type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
    if (r.status === 429) { let w = 2; try { w = Math.min(15, Math.max(1, (await r.json()).retry_after || 2)); } catch {} await sleep(w * 1000); continue; }
    return r;
  }
  return null;
}

async function main() {
  if (!fs.existsSync(FILE)) throw new Error(`${FILE} belum ada. Jalankan scripts/history-build.mjs dulu.`);
  const h = JSON.parse(fs.readFileSync(FILE, "utf8")).h || JSON.parse(fs.readFileSync(FILE, "utf8"));
  const msgs = build(h, players(), Date.now());
  if (DRY) { console.log(JSON.stringify(msgs, null, 1)); return; }
  if (!HOOK) { console.log("DISCORD_LIVE_WEBHOOK_URL kosong. Tambahkan secret di Settings > Secrets and variables > Actions."); process.exit(1); }
  if (!/^https:\/\/(discord|discordapp)\.com\/api\/webhooks\/\d+\/[\w-]+$/.test(HOOK) && env.ALLOW_TEST_HOOK !== "1") throw new Error("DISCORD_LIVE_WEBHOOK_URL tidak valid. Harus https://discord.com/api/webhooks/ID/TOKEN");
  let st = { ids: [] };
  try { st = { ids: [], ...JSON.parse(fs.readFileSync(STATE, "utf8")) }; } catch {}
  let ids = [];
  if (MODE === "edit" && st.ids.length === msgs.length) {
    let ok = true;
    for (let i = 0; i < msgs.length && ok; i++) {
      const r = await dReq("PATCH", `${HOOK}/messages/${st.ids[i]}`, { content: msgs[i].content || "", embeds: msgs[i].embeds });
      if (!r || !r.ok) ok = false; else await sleep(300);
    }
    if (ok) { ids = st.ids; console.log("Pesan laporan live diedit."); }
  }
  if (!ids.length) {
    for (const id of st.ids) { await dReq("DELETE", `${HOOK}/messages/${id}`); await sleep(300); }
    for (const b of msgs) {
      const r = await dReq("POST", `${HOOK}?wait=true`, b);
      if (!r || !r.ok) throw new Error(`kirim gagal (${r ? r.status : "jaringan"})`);
      ids.push((await r.json()).id); await sleep(400);
    }
    console.log("Pesan laporan live baru dikirim.");
  }
  fs.mkdirSync(path.dirname(STATE), { recursive: true });
  fs.writeFileSync(STATE, JSON.stringify({ ids, t: Date.now() }));
  console.log(`Selesai: ${ids.length} pesan, ${msgs.reduce((a, m) => a + m.embeds.length, 0)} embed.`);
}

main().catch((e) => { console.error("GAGAL:", e.message); process.exit(1); });
