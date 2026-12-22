// Membangun dan memperbarui history.json dari highscore publik Curse of Aros.
// Dijalankan otomatis oleh GitHub Actions (lihat .github/workflows/history.yml).
import fs from "node:fs";

const env = process.env;
const FILE = env.HISTORY_FILE || "history.json";
const PLAYERS = env.PLAYERS_FILE || "players.txt";
const BASE = env.HS_BASE || "https://www.curseofaros.com";
const LW = env.LONE_WOLF === "1" ? 1 : 0;
const CONC = Math.max(1, Math.min(20, +(env.CONC || 8)));
const MAXP = 1000;
const KEEP_DAYS = Math.max(7, +(env.KEEP_DAYS || 120));
const HOURLY_DAYS = 3;
const SK = ["overall", "melee", "magic", "mining", "smithing", "woodcutting", "crafting", "fishing", "cooking", "tailoring", "alchemy"];

function names() {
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

async function getPage(skill, page) {
  const u = `${BASE}/highscores-${skill}.json?p=${page}&lw=${LW}`;
  const r = await fetch(u, { headers: { "user-agent": "coa-history/1.0" } });
  if (!r.ok) throw new Error(`${skill} p${page}: HTTP ${r.status}`);
  const j = await r.json();
  return Array.isArray(j) ? j : [];
}

async function scan(skill, want) {
  const res = {}, found = new Set(), size = {};
  const batch = async (pages) => {
    for (const p of pages) {
      let arr;
      try { arr = await getPage(skill, p); } catch { continue; }
      if (!arr.length) continue;
      size[p] = arr.length;
      arr.forEach((it, i) => {
        const k = String(it.name).toLowerCase();
        if (want.has(k) && !res[k]) { res[k] = { name: want.get(k), xp: Number(it.xp), rank: p * (arr.length || 100) + i + 1 }; found.add(k); }
      });
    }
  };
  await batch([0]);
  let page = 1;
  while (found.size < want.size && page < MAXP) {
    const ps = [];
    for (let i = 0; i < CONC && page + i < MAXP; i++) ps.push(page + i);
    await batch(ps);
    page += CONC;
  }
  return res;
}

function prune(arr, now) {
  const hourlyCut = now - HOURLY_DAYS * 864e5, keepCut = now - KEEP_DAYS * 864e5;
  const hb = (t) => Math.floor(t / 36e5), db = (t) => Math.floor(t / 864e5);
  const recent = arr.filter((x) => x[0] >= hourlyCut);
  const older = arr.filter((x) => x[0] < hourlyCut && x[0] >= keepCut);
  const byHour = new Map(), byDay = new Map();
  recent.forEach((x) => byHour.set(hb(x[0]), x));
  older.forEach((x) => byDay.set(db(x[0]), x));
  return Array.from(byDay.values()).concat(Array.from(byHour.values())).sort((a, b) => a[0] - b[0]);
}

async function main() {
  const list = names();
  if (!list.length) throw new Error(`${PLAYERS} kosong.`);
  const want = new Map(list.map((n) => [n.toLowerCase(), n]));
  const now = Date.now();
  let doc = { v: 1, t: 0, h: {} };
  try { const j = JSON.parse(fs.readFileSync(FILE, "utf8")); if (j && typeof j.h === "object") doc = { v: 1, t: j.t || 0, h: j.h }; } catch {}
  const h = doc.h;
  let added = 0;
  for (const s of SK) {
    const res = await scan(s, want);
    for (const k in res) {
      const key = `${LW ? "lw" : "n"}|${s}|${k}`;
      const arr = h[key] || [];
      const last = arr[arr.length - 1];
      if (last && Math.floor(last[0] / 36e5) === Math.floor(now / 36e5)) last[1] = res[k].xp, last[2] = res[k].rank;
      else arr.push([now, res[k].xp, res[k].rank]);
      h[key] = prune(arr, now);
      added++;
    }
    console.log(`${s}: ${Object.keys(res).length}/${list.length} pemain`);
  }
  doc.t = now;
  fs.writeFileSync(FILE, JSON.stringify(doc));
  const kb = Math.round(fs.statSync(FILE).size / 1024);
  console.log(`history.json diperbarui: ${added} catatan, ${kb} KB.`);
}

main().catch((e) => { console.error("GAGAL:", e.message); process.exit(1); });
