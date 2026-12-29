#!/usr/bin/env node
/* Draws skills/chonk/assets/app/thumb.png, the 1200x630 picture shown for the artifact.
 *
 *   node tests/make-thumb.js            writes the file beside index.html
 *   node tests/make-thumb.js --out=/some/file.png
 *
 * The picture is the page's own tour (invented data, no database): the Fuel and Trends screens in phone frames
 * beside the ring, the name and two lines. Colours are read from the page, so the picture follows the Sunset look: the neutral
 * ground and the three macro colours of the sunset palette. There is no character in it. No network.
 */
"use strict";
const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright");
const APP = path.resolve(__dirname, "../skills/chonk/assets/app/index.html");
const arg = process.argv.slice(2).find(a => a.startsWith("--out="));
const OUT = path.resolve(arg ? arg.slice(6) : path.join(path.dirname(APP), "thumb.png"));

(async () => {
  const browser = await chromium.launch();
  /* 1. the Fuel and Trends screens of the tour, at phone size, dark. A fixed clock keeps the picture the same from run to run. */
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
    locale: "en-GB", timezoneId: "Europe/Berlin", colorScheme: "dark", reducedMotion: "reduce" });
  const p = await phone.newPage();
  await p.clock.install({ time: new Date("2026-06-10T12:30:00") });
  await p.goto("file://" + APP);
  await p.waitForSelector('#ftux:not([hidden]) [data-act="sample"]');
  await p.click('[data-act="sample"]');
  await p.waitForSelector("#sample-bar:not([hidden])"); await p.click("#tour-x");
  await p.waitForTimeout(400);
  const css = await p.evaluate(() => { const s = getComputedStyle(document.body), g = n => s.getPropertyValue(n).trim();
    return { bg: g("--bg"), cell: g("--cell"), label: g("--label"), label2: g("--label-2"), sep: g("--sep"), p: g("--p"), c: g("--c"), f: g("--f"), font: s.fontFamily }; });
  const clip = { x: 0, y: 0, width: 390, height: 800 };   /* without the line under the app */
  const fuel = (await p.screenshot({ type: "png", clip })).toString("base64");
  await p.click('.tabbar [data-go="trends"]'); await p.waitForTimeout(400);
  const trends = (await p.screenshot({ type: "png", clip })).toString("base64");
  await phone.close();

  /* 2. the card: the ring and the name on the left, two phones on the right */
  const arc = (a0, a1, col, w, op) => { const r = 78, pt = d => { const t = (d - 90) * Math.PI / 180; return (100 + r * Math.cos(t)).toFixed(2) + " " + (100 + r * Math.sin(t)).toFixed(2); };
    return `<path d="M${pt(a0)} A${r} ${r} 0 0 1 ${pt(a1)}" fill="none" stroke="${col}" stroke-width="${w}" stroke-linecap="round" opacity="${op}"/>`; };
  const seg = [[8, 112, css.p, .62], [128, 232, css.c, .55], [248, 352, css.f, .7]];
  const ring = `<svg width="104" height="104" viewBox="0 0 200 200">${seg.map(q => arc(q[0], q[1], q[2], 30, .28)).join("")}${seg.map(q => arc(q[0], q[0] + (q[1] - q[0]) * q[3], q[2], 14, 1)).join("")}</svg>`;
  const ph = (b64, left, top) => `<div style="position:absolute;left:${left}px;top:${top}px;width:292px;padding:9px;border-radius:44px;background:#2E2E32;box-sizing:border-box;box-shadow:0 30px 60px rgba(0,0,0,.45)"><img alt="" src="data:image/png;base64,${b64}" style="display:block;width:100%;border-radius:36px"></div>`;
  const card = await browser.newContext({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1, colorScheme: "dark" });
  const c = await card.newPage();
  await c.setContent(`<!DOCTYPE html><html><head><meta charset="utf-8"><style>
    html,body{margin:0;height:100%}
    body{width:1200px;height:630px;overflow:hidden;background:${css.bg};color:${css.label};font-family:${css.font};position:relative}
    .txt{position:absolute;left:80px;top:0;bottom:0;width:500px;display:flex;flex-direction:column;justify-content:center}
    .nm{display:flex;align-items:center;gap:20px}
    h1{margin:0;font-size:112px;line-height:1;font-weight:700;letter-spacing:-.03em;color:${css.label}}
    p{margin:28px 0 0;font-size:40px;line-height:1.15;font-weight:600;color:${css.label}}
    p.s{margin-top:12px;font-size:26px;font-weight:500;color:${css.label2}}
  </style></head><body>
    <div class="txt"><div class="nm">${ring}<h1>Chonk</h1></div><p>Calorie &amp; macro tracker</p><p class="s">Log meals from a photo or a sentence.</p></div>
    ${ph(fuel, 600, 56)}${ph(trends, 880, 130)}</body></html>`);
  await c.waitForFunction(() => [...document.images].every(i => i.complete && i.naturalWidth > 0));
  await c.screenshot({ path: OUT, type: "png", clip: { x: 0, y: 0, width: 1200, height: 630 } });
  await browser.close();
  const b = fs.readFileSync(OUT);
  console.log(OUT + ": " + b.readUInt32BE(16) + "x" + b.readUInt32BE(20) + ", " + b.length + " bytes");
  if (b.length >= 1e6) { console.error("thumb.png is 1 MB or more"); process.exit(1); }
})();
