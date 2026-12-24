#!/usr/bin/env node
// Chonk file storage: one JSON file per document under a data folder. No dependencies. Node 18+.
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
let dataDir = process.env.CHONK_DATA || path.join(os.homedir(), "chonk-data");
const di = args.indexOf("--data");
if (di >= 0) { dataDir = path.resolve(args[di + 1] || ""); args.splice(di, 2); }
const [cmd, a1, a2, a3] = args;

const fail = (m) => { console.error("chonk: " + m); process.exit(1); };
const okPath = (p) => /^[a-z0-9_.~:@+-]+(\/[a-z0-9_.~:@+-]+)+$/i.test(p || "") && !p.split("/").some((s) => s === "." || s === "..");
const file = (p) => { if (!okPath(p)) fail(`bad path "${p}". Use collection/id, for example meals/2026-01-05-1940-rice-bowl`); return path.join(dataDir, p + ".json"); };
const read = (p) => { const f = file(p); return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : null; };
const write = (p, d) => { const f = file(p); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(d, null, 2) + "\n"); };
const parse = (j) => { try { const d = JSON.parse(j); if (!d || typeof d !== "object" || Array.isArray(d)) throw 0; return d; } catch { fail("the document must be a JSON object, in single quotes on the command line"); } };
const merge = (a, b) => { for (const k of Object.keys(b)) { if (b[k] && typeof b[k] === "object" && !Array.isArray(b[k])) a[k] = merge(a[k] && typeof a[k] === "object" && !Array.isArray(a[k]) ? a[k] : {}, b[k]); else a[k] = b[k]; } return a; };
const listCol = (col) => { const d = path.join(dataDir, col); return fs.existsSync(d) ? fs.readdirSync(d).filter((f) => f.endsWith(".json")).sort().map((f) => ({ path: col + "/" + f.slice(0, -5), data: JSON.parse(fs.readFileSync(path.join(d, f), "utf8")) })) : []; };
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
// The app page finds days, weights and meals documents by their date field, not by their path. A document saved
// without it is shown nowhere, so the date is always written. For days, weights and checkins it comes from the path.
// A meal id starts with its date (meals/2026-01-05-1940-rice-bowl): the date is taken from there, or the write is refused.
const realDate = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ""); if (!m) return false; const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])); return d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3]; };
const dated = (p, d) => {
  const m = /^(days|weights|checkins)\/(\d{4}-\d{2}-\d{2})$/.exec(p || "");
  if (m) { if (d.date && d.date !== m[2]) fail(`the date in the document (${d.date}) is not the date in the path (${m[2]})`); return { date: m[2], ...d }; }
  if (/^meals\//.test(p || "")) {
    if (realDate(d.date)) return d;
    if (d.date) fail(`"${d.date}" is not a real date. Use YYYY-MM-DD. Nothing was saved.`);
    const id = /^meals\/(\d{4}-\d{2}-\d{2})(-|$)/.exec(p);
    if (!id || !realDate(id[1])) fail("a meal needs a date field (YYYY-MM-DD), or an id that starts with the date. Nothing was saved.");
    return { date: id[1], ...d };
  }
  return d;
};
// Supplement history stays as logged: a days document keeps, for each supplement taken, its per-serving nutrition as it
// was when the day was written ("nut"). The values already in the stored day win; a new id gets today's settings.
const serving = (s) => ({ kcal: num(s.kcal), p: num(s.p), c: num(s.c), f: num(s.f) });
const withNut = (p, d) => {
  if (!/^days\//.test(p || "") || !d.supps || typeof d.supps !== "object") return d;
  const old = (read(p) || {}).nut || {}, given = d.nut && typeof d.nut === "object" ? d.nut : {}, stack = (read("config/main") || {}).supplements || [], nut = {};
  for (const id of Object.keys(d.supps)) {
    if (!(num(d.supps[id]) > 0)) continue;
    const s = stack.find((x) => x && x.id === id);
    if (given[id]) nut[id] = given[id]; else if (old[id]) nut[id] = old[id]; else if (s) nut[id] = serving(s);
  }
  const out = { ...d }; if (Object.keys(nut).length) out.nut = nut; else delete out.nut;
  return out;
};
// An output file never goes inside the skill folder: it would hold the user's data and could be packed into a zip.
const skillRoot = path.resolve(here, "..");
const outside = (f) => { const r = path.relative(skillRoot, f); if (!r.startsWith("..") && !path.isAbsolute(r)) fail(`"${f}" is inside the skill folder. Give a path outside it, for example ~/chonk.html`); return f; };

function dayTotals(date) {
  const cfg = read("config/main") || {}; const t = { kcal: 0, p: 0, c: 0, f: 0 };
  const day = read("days/" + date) || {}, supps = day.supps || {}, nut = day.nut || {}, seen = {};
  // the nutrition saved in the day wins over today's settings, so an edited or removed supplement does not change old days
  for (const s of cfg.supplements || []) { seen[s.id] = 1; const n = num(supps[s.id]), q = nut[s.id] || s; if (n > 0) for (const k of Object.keys(t)) t[k] += n * num(q[k]); }
  for (const id of Object.keys(nut)) { const n = num(supps[id]); if (!seen[id] && n > 0) for (const k of Object.keys(t)) t[k] += n * num(nut[id][k]); }
  const meals = listCol("meals").filter((m) => m.data.date === date);
  for (const m of meals) for (const k of Object.keys(t)) t[k] += num(m.data[k]);
  for (const k of Object.keys(t)) t[k] = Math.round(t[k] * 10) / 10;
  const tg = cfg.targets || {};
  return { date, full: meals.some((m) => !m.data.type || m.data.type === "meal"), entries: meals.length, total: t, target: tg, left: { kcal: Math.round(num(tg.kcal) - t.kcal), p: Math.round(num(tg.p) - t.p), c: Math.round(num(tg.c) - t.c), f: Math.round(num(tg.f) - t.f) }, supplements: supps };
}

switch (cmd) {
  case "init": {
    fs.mkdirSync(dataDir, { recursive: true });
    if (!read("config/main")) write("config/main", JSON.parse(fs.readFileSync(path.join(here, "..", "assets", "config.template.json"), "utf8")));
    console.log("Data folder: " + dataDir); break;
  }
  case "get": { const d = read(a1); if (d === null) fail("no document at " + a1); console.log(JSON.stringify(d, null, 2)); break; }
  case "set": { write(a1, withNut(a1, dated(a1, parse(a2)))); console.log("saved " + a1); break; }
  case "merge": { write(a1, withNut(a1, dated(a1, merge(read(a1) || {}, parse(a2))))); console.log("saved " + a1); break; }
  case "delete": { const f = file(a1); if (fs.existsSync(f)) fs.unlinkSync(f); console.log("deleted " + a1); break; }
  case "list": {
    if (!a1) fail("name a collection: meals, days, weights or checkins");
    const rows = listCol(a1).filter((r) => (!a2 || (r.data.date || "") >= a2) && (!a3 || (r.data.date || "") <= a3));
    console.log(JSON.stringify(rows, null, 2)); break;
  }
  case "day": { if (!/^\d{4}-\d{2}-\d{2}$/.test(a1 || "")) fail("give a date as YYYY-MM-DD"); console.log(JSON.stringify(dayTotals(a1), null, 2)); break; }
  case "export": {
    // default: chonk.html beside the data folder, never in the current folder
    const out = outside(a1 ? path.resolve(a1.replace(/^~(?=\/|$)/, os.homedir())) : path.join(path.dirname(path.resolve(dataDir)), "chonk.html")); const docs = {};
    const cfg = read("config/main"); if (cfg) docs["config/main"] = cfg;
    for (const col of ["days", "meals", "weights", "checkins"]) for (const r of listCol(col)) { const m = /^(days|weights|checkins)\/(\d{4}-\d{2}-\d{2})$/.exec(r.path); const mm = /^meals\/(\d{4}-\d{2}-\d{2})(-|$)/.exec(r.path); docs[r.path] = r.data && !r.data.date && (m || (mm && realDate(mm[1]))) ? { date: (m || mm)[m ? 2 : 1], ...r.data } : r.data; }
    const page = fs.readFileSync(path.join(here, "..", "assets", "app", "index.html"), "utf8");
    const slot = '<script id="chonk-data" type="application/json"></script>';
    if (!page.includes(slot)) fail("the app page has no data slot");
    const json = JSON.stringify({ exportedAt: new Date().toISOString().slice(0, 16).replace("T", " ") + " UTC", docs }).replace(/</g, "\\u003c");
    fs.writeFileSync(out, page.replace(slot, () => '<script id="chonk-data" type="application/json">' + json + "</script>"));
    console.log("Wrote " + out + " with " + Object.keys(docs).length + " documents. Open it in a browser."); break;
  }
  default:
    console.log("Usage: chonk.mjs [--data <folder>] <init | get <path> | set <path> '<json>' | merge <path> '<json>' | delete <path> | list <collection> [from] [to] | day <YYYY-MM-DD> | export [file.html]>\nexport writes chonk.html beside the data folder unless you name a file. It never writes inside the skill folder.");
}
