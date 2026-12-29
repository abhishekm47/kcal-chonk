#!/usr/bin/env node
/* Draws the pictures the README shows, into docs/media/. All data is the page's own sample preview (invented).
 *
 *   node tests/make-media.js [--widgets=<folder with small.svg, medium.svg, large.svg and the -dark ones>]
 *
 * screens-dark.png, screens-light.png   the four screens at phone size
 * desktop-dark.png, desktop-light.png   the Fuel screen at 1280x800
 * wordmark-dark.png, wordmark-light.png the name with the ring, for a dark and a light page
 * social-preview.png                    1280x640, for the repository's social preview setting
 * widget.png                            the Home Screen widget in three sizes (only with --widgets)
 * No network.
 */
"use strict";
const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright");
const APP = path.resolve(__dirname, "../skills/chonk/assets/app/index.html");
const OUT = path.resolve(__dirname, "../docs/media");
const warg = process.argv.slice(2).find(a => a.startsWith("--widgets="));
const WID = warg ? path.resolve(warg.slice(10)) : null;
const FONT = '-apple-system,BlinkMacSystemFont,"SF Pro Text","Inter","Segoe UI",Roboto,Helvetica,Arial,sans-serif';
const G = { dark: { bg: "#0B0B0D", card: "#1C1C1E", ink: "#FFFFFF", sub: "#9A9AA0", frame: "#2E2E32", p: "#FF6B57", c: "#FFC24D", f: "#F3D9C2" },
            light: { bg: "#F3F2ED", card: "#FFFFFF", ink: "#17171A", sub: "#6B6B70", frame: "#17171A", p: "#E2452F", c: "#D9960A", f: "#B98F6B" } };
const SCREENS = [["today", "Fuel"], ["stack", "Stack"], ["trends", "Trends"], ["profile", "Me"]];

function ring(g, size) { // the three-part ring: protein, carbs, fats, clockwise from 12
  const arc = (a, b, col, w, op) => { const r = 78, pt = d => { const t = (d - 90) * Math.PI / 180; return (100 + r * Math.cos(t)).toFixed(2) + " " + (100 + r * Math.sin(t)).toFixed(2); };
    return `<path d="M${pt(a)} A${r} ${r} 0 0 1 ${pt(b)}" fill="none" stroke="${col}" stroke-width="${w}" stroke-linecap="round" opacity="${op}"/>`; };
  const seg = [[8, 112, g.p, 0.62], [128, 232, g.c, 0.55], [248, 352, g.f, 0.7]];
  return `<svg width="${size}" height="${size}" viewBox="0 0 200 200">` + seg.map(s => arc(s[0], s[1], s[2], 30, 0.28)).join("") +
    seg.map(s => arc(s[0], s[0] + (s[1] - s[0]) * s[3], s[2], 14, 1)).join("") + "</svg>";
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  const shots = {};
  for (const mode of ["dark", "light"]) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
      locale: "en-GB", timezoneId: "Europe/Berlin", colorScheme: mode, reducedMotion: "reduce" });
    const p = await ctx.newPage();
    await p.clock.install({ time: new Date("2026-06-10T12:30:00") });
    await p.goto("file://" + APP);
    await p.click('#ftux:not([hidden]) [data-act="sample"]');
    await p.waitForSelector("#sample-bar:not([hidden])"); await p.click("#tour-x");
    shots[mode] = [];
    for (const [go] of SCREENS) {
      await p.click('.tabbar [data-go="' + go + '"]');
      await p.waitForTimeout(400);
      shots[mode].push((await p.screenshot({ type: "png" })).toString("base64"));
    }
    await ctx.close();
    const wide = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2, locale: "en-GB", timezoneId: "Europe/Berlin", colorScheme: mode, reducedMotion: "reduce" });
    const w = await wide.newPage();
    await w.clock.install({ time: new Date("2026-06-10T12:30:00") });
    await w.goto("file://" + APP);
    await w.click('#ftux:not([hidden]) [data-act="sample"]');
    await w.waitForSelector("#sample-bar:not([hidden])"); await w.click("#tour-x");
    await w.waitForTimeout(400);
    await w.screenshot({ path: path.join(OUT, "desktop-" + mode + ".png"), type: "png" });
    await wide.close();
  }

  const draw = async (name, width, height, scale, html, clear) => {
    const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale });
    const pg = await ctx.newPage();
    const file = path.join(OUT, "_" + name + ".html");
    fs.writeFileSync(file, `<!DOCTYPE html><html><head><meta charset="utf-8"><style>html,body{margin:0}body{width:${width}px;height:${height}px;overflow:hidden;font-family:${FONT};position:relative}</style></head><body>${html}</body></html>`);
    await pg.goto("file://" + file);
    await pg.waitForFunction(() => [...document.images].every(i => i.complete && i.naturalWidth > 0));
    await pg.screenshot({ path: path.join(OUT, name + ".png"), type: "png", omitBackground: !!clear, clip: { x: 0, y: 0, width, height } });
    await ctx.close();
    fs.unlinkSync(file);
  };
  const phone = (g, b64, w) => `<div style="width:${w}px;padding:${Math.round(w * 0.03)}px;border-radius:${Math.round(w * 0.15)}px;background:${g.frame};box-sizing:border-box;flex:none">
    <img alt="" src="data:image/png;base64,${b64}" style="display:block;width:100%;border-radius:${Math.round(w * 0.12)}px"></div>`;

  for (const mode of ["dark", "light"]) {
    const g = G[mode];
    await draw("screens-" + mode, 1280, 676, 2, `<div style="position:absolute;inset:0;background:${g.bg};display:flex;gap:32px;align-items:flex-start;justify-content:center;padding-top:44px">
      ${shots[mode].map((s, i) => `<div style="text-align:center">${phone(g, s, 272)}<div style="margin-top:14px;font-size:17px;font-weight:600;color:${g.sub}">${SCREENS[i][1]}</div></div>`).join("")}</div>`);
    await draw("wordmark-" + mode, 520, 140, 2, `<div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;gap:22px;background:transparent">
      ${ring(g, 104)}<div style="font-size:92px;font-weight:700;letter-spacing:-.03em;color:${g.ink};line-height:1">Chonk</div></div>`, true);
  }
  {
    const g = G.dark;
    await draw("social-preview", 1280, 640, 1, `<div style="position:absolute;inset:0;background:${g.bg}"></div>
      <div style="position:absolute;left:88px;top:0;bottom:0;width:640px;display:flex;flex-direction:column;justify-content:center">
        <div style="display:flex;align-items:center;gap:22px">${ring(g, 112)}<div style="font-size:120px;font-weight:700;letter-spacing:-.03em;color:${g.ink};line-height:1">Chonk</div></div>
        <div style="margin-top:30px;font-size:42px;line-height:1.15;font-weight:600;color:${g.ink}">Calorie &amp; macro tracker skill</div>
        <div style="margin-top:14px;font-size:27px;line-height:1.3;font-weight:500;color:${g.sub}">for Claude, ChatGPT, Codex and Gemini.<br>Log meals from a photo or a sentence.</div>
      </div>
      <div style="position:absolute;left:800px;top:60px;display:flex;gap:28px">${phone(g, shots.dark[0], 300)}${phone(g, shots.dark[2], 300).replace("flex:none", "flex:none;margin-top:70px")}</div>`);
  }
  if (WID) {
    const svg = n => "data:image/svg+xml;base64," + fs.readFileSync(path.join(WID, n)).toString("base64");
    const tile = (n, w, h) => `<img alt="" src="${svg(n)}" style="width:${w}px;height:${h}px;border-radius:38px;display:block;box-shadow:0 12px 30px rgba(0,0,0,.25)">`;
    await draw("widget", 1280, 520, 2, `<div style="position:absolute;inset:0;background:linear-gradient(160deg,#3a3d46,#1d1f25)"></div>
      <div style="position:absolute;inset:0;display:flex;gap:40px;align-items:center;justify-content:center">
        <div style="display:flex;flex-direction:column;gap:34px">
          <div style="display:flex;gap:34px;width:358px">${tile("small-dark.svg", 162, 162)}${tile("small.svg", 162, 162)}</div>
          ${tile("medium.svg", 358, 170)}
        </div>
        ${tile("large-dark.svg", 342, 358)}${tile("large.svg", 342, 358)}
      </div>`);
  }
  await browser.close();
  for (const f of fs.readdirSync(OUT).sort()) { const b = fs.readFileSync(path.join(OUT, f)); console.log(f + ": " + b.readUInt32BE(16) + "x" + b.readUInt32BE(20) + ", " + b.length + " bytes"); }
})();
