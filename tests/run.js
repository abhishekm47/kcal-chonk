#!/usr/bin/env node
/* Runs named scenarios against the app page with the fake database in harness.js,
 * checks what the page did, and saves screenshots.
 *
 *   node tests/run.js                 every scenario, at 390x844 and 1280x800
 *   node tests/run.js welcome save    only these scenarios (prefix match)
 *   node tests/run.js --list          names only
 *   node tests/run.js --sizes=320x568,768x1024
 *   node tests/run.js --out=/some/dir   (default: ../chonk-shots/build beside the repository, or $CHONK_SHOTS)
 *   node tests/run.js --no-shots      checks only
 *   node tests/run.js --app=/path/to/index.html   test another copy of the page (for example an older one)
 *
 * Exit code 1 when any check fails. No network is used: the page is loaded from a file.
 */
"use strict";
const fs = require("fs");
const os = require("os");
const path = require("path");
const { chromium } = require("playwright");
const install = require("./harness.js");
const scenarios = require("./scenarios.js");

const args = process.argv.slice(2);
const flag = (n, d) => { const a = args.find(x => x.startsWith("--" + n + "=")); return a ? a.slice(n.length + 3) : d; };
const APP = path.resolve(flag("app", path.resolve(__dirname, "../skills/chonk/assets/app/index.html")));
const OUT = path.resolve(flag("out", process.env.CHONK_SHOTS || path.resolve(__dirname, "../../chonk-shots/build")));
const TMP = [];
const SIZES = flag("sizes", "390x844,1280x800").split(",").map(s => { const m = s.split("x"); return { width: +m[0], height: +m[1] }; });
const NO_SHOTS = args.includes("--no-shots");
const names = args.filter(a => !a.startsWith("--"));

if (args.includes("--list")) { Object.keys(scenarios).forEach(n => console.log(n)); process.exit(0); }

const picked = Object.keys(scenarios).filter(n => !names.length || names.some(x => n === x || n.startsWith(x)));
if (!picked.length) { console.error("No scenario matches: " + names.join(", ")); process.exit(2); }

/* A page with embedded data (snapshot mode), or with the chonk:repo tag filled in, is written to a temp file
   so it still loads from file://. Everything else runs the real file. */
function pageUrl(sc) {
  if (!sc.embed && !sc.repo) return "file://" + APP + (sc.hash ? "#" + sc.hash : "");
  const dir = fs.mkdtempSync(path.join(process.env.CHONK_TMP || os.tmpdir(), "chonk-test-"));
  TMP.push(dir);
  let html = fs.readFileSync(APP, "utf8");
  if (sc.embed) html = html.replace('<script id="chonk-data" type="application/json"></script>',
    '<script id="chonk-data" type="application/json">' + JSON.stringify(sc.embed).replace(/</g, "\\u003c") + "</script>");
  if (sc.repo) html = html.replace(/<meta name="chonk:repo" content="[^"]*">/, '<meta name="chonk:repo" content="' + sc.repo + '">');
  const f = path.join(dir, "index.html");
  fs.writeFileSync(f, html);
  return "file://" + f + (sc.hash ? "#" + sc.hash : "");
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  let failed = 0, checks = 0, shots = 0;
  for (const name of picked) {
    const sc = scenarios[name];
    const sizes = sc.sizes ? sc.sizes.map(s => ({ width: s[0], height: s[1] })) : SIZES;
    for (const size of sizes) {
      const tag = size.width + "x" + size.height;
      const ctx = await browser.newContext(Object.assign({
        viewport: size, deviceScaleFactor: size.width < 700 ? 2 : 1,
        isMobile: size.width < 700, hasTouch: size.width < 700,
        locale: sc.locale || "en-GB", timezoneId: sc.tz || "Europe/Berlin",
        colorScheme: sc.dark ? "dark" : "light", reducedMotion: sc.motion ? "no-preference" : "reduce"
      }, sc.context || {}));
      if (sc.clipboard !== false) await ctx.grantPermissions(["clipboard-read", "clipboard-write"]).catch(() => {});
      const page = await ctx.newPage();
      const errors = [];
      page.on("pageerror", e => errors.push(String(e && e.message || e)));
      page.on("console", m => { if (m.type() === "error") errors.push("console: " + m.text()); });
      if (sc.clock) await page.clock.install(sc.clock === true ? {} : sc.clock);
      if (sc.before) await sc.before(page);
      if (!sc.noHarness) await page.addInitScript(install, sc.db || {});
      const fails = [];
      const t = {
        page, size, name, tag,
        mobile: size.width < 900,
        check(cond, msg) { checks++; if (!cond) { fails.push(msg); } return !!cond; },
        equal(a, b, msg) { return t.check(JSON.stringify(a) === JSON.stringify(b), msg + " (got " + JSON.stringify(a) + ", want " + JSON.stringify(b) + ")"); },
        async shot(label, opts) {
          if (NO_SHOTS) return;
          await page.waitForTimeout(60);
          const f = path.join(OUT, name + (label ? "-" + label : "") + "-" + tag + ".png");
          await page.screenshot(Object.assign({ path: f }, opts || {}));
          shots++;
        },
        store: () => page.evaluate(() => JSON.parse(JSON.stringify(window.__store || {}))),
        writes: () => page.evaluate(() => JSON.parse(JSON.stringify(window.__writes || []))),
        text: sel => page.evaluate(s => { const e = document.querySelector(s); return e ? e.innerText : null; }, sel),
        evaluateText: sel => page.evaluate(s => { const e = document.querySelector(s); return e ? e.textContent : ""; }, sel),
        visible: sel => page.evaluate(s => { const e = document.querySelector(s); if (!e) return false; const r = e.getBoundingClientRect(); return !!(r.width || r.height) && getComputedStyle(e).visibility !== "hidden"; }, sel),
        wait: ms => page.waitForTimeout(ms),
        /* no horizontal overflow, and nothing wider than the viewport inside the given root */
        async noOverflow(label, root) {
          const r = await page.evaluate(sel => {
            const w = document.documentElement.clientWidth, bad = [];
            const el = sel ? document.querySelector(sel) : document.body;
            if (!el) return { bad: ["missing " + sel] };
            el.querySelectorAll("*").forEach(n => {
              if (n.closest(".ruler") || n.closest("svg") || n.closest(".fx") || n.closest("[hidden]")) return;
              const b = n.getBoundingClientRect();
              if (b.width && (b.right > w + 1 || b.left < -1)) bad.push(n.tagName + "." + String(n.className).slice(0, 30) + " " + Math.round(b.left) + ".." + Math.round(b.right));
            });
            return { bad: bad.slice(0, 5), scroll: document.documentElement.scrollWidth > w + 1 };
          }, root || null);
          t.check(!r.bad.length && !r.scroll, label + ": content wider than the screen " + JSON.stringify(r));
        }
      };
      try {
        await page.goto(pageUrl(sc));
        await sc.run(t);
      } catch (e) {
        fails.push("threw: " + (e && e.stack || e));
        try { await t.shot("FAILED"); } catch (_) {}
      }
      if (!sc.allowErrors) errors.forEach(e => fails.push("page error: " + e));
      console.log((fails.length ? "FAIL " : "ok   ") + name + " @" + tag);
      fails.forEach(f => console.log("       - " + f));
      if (fails.length) failed++;
      await ctx.close();
    }
  }
  await browser.close();
  TMP.forEach(d => { try { fs.rmSync(d, { recursive: true, force: true }); } catch (_) {} });
  console.log("\n" + picked.length + " scenarios, " + checks + " checks, " + shots + " screenshots in " + OUT + (failed ? ", " + failed + " FAILED" : ", all passed"));
  process.exit(failed ? 1 : 0);
})();
