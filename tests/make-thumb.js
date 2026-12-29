#!/usr/bin/env node
/* Draws skills/chonk/assets/app/thumb.png, the 1200x630 picture shown for the artifact.
 *
 *   node tests/make-thumb.js            writes the file beside index.html
 *   node tests/make-thumb.js --out=/some/file.png
 *
 * The picture is the page's own sample preview (invented data, no database): the Fuel screen in a phone frame
 * beside the name and one line. Colours are read from the page, so the picture follows the Sunset look: the neutral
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
  /* 1. the Fuel screen of the sample preview, at phone size. A fixed clock keeps the picture the same from run to run. */
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
    locale: "en-GB", timezoneId: "Europe/Berlin", colorScheme: "light", reducedMotion: "reduce" });
  const p = await phone.newPage();
  await p.clock.install({ time: new Date("2026-06-10T12:30:00") });
  await p.goto("file://" + APP);
  await p.waitForSelector('#ftux:not([hidden]) [data-act="sample"]');
  await p.click('[data-act="sample"]');
  await p.waitForSelector("#sample-bar:not([hidden])"); await p.click("#tour-x");
  await p.waitForTimeout(400);
  const css = await p.evaluate(() => { const s = getComputedStyle(document.body), g = n => s.getPropertyValue(n).trim();
    return { bg: g("--bg"), cell: g("--cell"), label: g("--label"), label2: g("--label-2"), sep: g("--sep"), p: g("--p"), c: g("--c"), f: g("--f"), font: s.fontFamily }; });
  const shot = (await p.screenshot({ type: "png" })).toString("base64");
  await phone.close();

  /* 2. the card */
  const card = await browser.newContext({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1, colorScheme: "light" });
  const c = await card.newPage();
  await c.setContent(`<!DOCTYPE html><html><head><meta charset="utf-8"><style>
    html,body{margin:0;height:100%}
    body{width:1200px;height:630px;overflow:hidden;background:${css.bg};color:${css.label};font-family:${css.font};position:relative}
    .txt{position:absolute;left:96px;top:0;bottom:0;width:560px;display:flex;flex-direction:column;justify-content:center}
    h1{margin:0;font-size:136px;line-height:1;font-weight:700;letter-spacing:-.03em;color:${css.label}}
    p{margin:24px 0 0;font-size:44px;line-height:1.15;font-weight:600;color:${css.label2}}
    .bar{display:flex;gap:8px;width:240px;margin-bottom:40px}
    .bar i{display:block;height:14px;border-radius:7px}
    .phone{position:absolute;left:748px;top:54px;width:332px;height:720px;border-radius:52px;background:${css.label};box-shadow:0 30px 60px rgba(0,0,0,.18)}
    .phone img{position:absolute;left:11px;top:11px;width:310px;height:auto;border-radius:42px;display:block}
  </style></head><body>
    <div class="txt"><div class="bar"><i style="flex:2;background:${css.p}"></i><i style="flex:5;background:${css.c}"></i><i style="flex:3;background:${css.f}"></i></div><h1>Chonk</h1><p>Calorie &amp; macro tracker</p></div>
    <div class="phone"><img alt="" src="data:image/png;base64,${shot}"></div></body></html>`);
  await c.waitForFunction(() => { const i = document.querySelector("img"); return i.complete && i.naturalWidth > 0; });
  await c.screenshot({ path: OUT, type: "png", clip: { x: 0, y: 0, width: 1200, height: 630 } });
  await browser.close();
  const b = fs.readFileSync(OUT);
  console.log(OUT + ": " + b.readUInt32BE(16) + "x" + b.readUInt32BE(20) + ", " + b.length + " bytes");
  if (b.length >= 1e6) { console.error("thumb.png is 1 MB or more"); process.exit(1); }
})();
