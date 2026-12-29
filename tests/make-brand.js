#!/usr/bin/env node
/* Draws the two brand pictures of the plugin: assets/logo.png (512x512) and assets/icon.png (128x128).
 *
 *   node tests/make-brand.js            writes both files into assets/
 *   node tests/make-brand.js --out=/some/dir
 *
 * The picture is the app's own mark in the Sunset look: the three-part macro ring (protein, carbs, fats) on the neutral
 * dark ground. Flat colour only: no gradient, no glow, no character. The geometry is the hero ring of the app page
 * (viewBox 200, radius 78, tracks 30 wide at 28%, fills 14 wide, round ends). No network.
 */
"use strict";
const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright");
const arg = process.argv.slice(2).find(a => a.startsWith("--out="));
const OUT = path.resolve(arg ? arg.slice(6) : path.resolve(__dirname, "../assets"));
const BG = "#0B0B0D", COL = ["#FF6B57", "#FFC24D", "#F3D9C2"];
/* segment start and end in degrees clockwise from 12 o'clock, and how much of each is filled */
const SEG = [[8, 112, 0.7], [128, 232, 0.55], [248, 352, 0.85]];
const pt = a => { const q = (a - 90) * Math.PI / 180; return (100 + 78 * Math.cos(q)).toFixed(2) + " " + (100 + 78 * Math.sin(q)).toFixed(2); };
const arc = (a, b) => "M" + pt(a) + "A78 78 0 " + (b - a > 180 ? 1 : 0) + " 1 " + pt(b);
const svg = SEG.map((s, i) =>
  '<path d="' + arc(s[0], s[1]) + '" fill="none" stroke="' + COL[i] + '" stroke-opacity=".28" stroke-width="30" stroke-linecap="round"/>' +
  '<path d="' + arc(s[0], s[0] + (s[1] - s[0]) * s[2]) + '" fill="none" stroke="' + COL[i] + '" stroke-width="14" stroke-linecap="round"/>').join("");

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  for (const [name, px] of [["logo.png", 512], ["icon.png", 128]]) {
    const ctx = await browser.newContext({ viewport: { width: px, height: px }, deviceScaleFactor: 1 });
    const p = await ctx.newPage();
    await p.setContent('<!DOCTYPE html><html><head><meta charset="utf-8"><style>html,body{margin:0;width:' + px + 'px;height:' + px + 'px;background:' + BG + ';overflow:hidden}svg{display:block;width:100%;height:100%}</style></head><body>' +
      '<svg viewBox="-28 -28 256 256" aria-hidden="true">' + svg + "</svg></body></html>");
    const f = path.join(OUT, name);
    await p.screenshot({ path: f, type: "png", clip: { x: 0, y: 0, width: px, height: px } });
    await ctx.close();
    const b = fs.readFileSync(f);
    console.log(f + ": " + b.readUInt32BE(16) + "x" + b.readUInt32BE(20) + ", " + b.length + " bytes");
  }
  await browser.close();
})();
