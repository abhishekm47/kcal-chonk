/* Scenarios for tests/run.js. Each one: {db: harness options, run: async t => {...}} plus optional
 * locale, tz, dark, sizes, embed (snapshot data), hash, clock, before(page), context, clipboard.
 * Numbers used here are invented and round. */
"use strict";

const S = {};
const KG_LB = 2.2046226, KJ = 4.184;

/* ---------- the contract, worked out independently of the page ---------- */
function expected(a) {
  const kg = a.unitW === "lb" ? a.weight / KG_LB : a.weight;
  const cm = a.unitH === "ft" ? (a.ft * 12 + (a.inch || 0)) * 2.54 : a.cm;
  const now = new Date();
  let age = now.getFullYear() - a.born[0];
  if (now.getMonth() + 1 < a.born[1] || (now.getMonth() + 1 === a.born[1] && now.getDate() < a.born[2])) age--;
  const bmr = 10 * kg + 6.25 * cm - 5 * age + (a.sex === "female" ? -161 : 5);
  const n = (a.days || []).length;
  const act = (a.job || n >= 6) ? 1.725 : n >= 4 ? 1.55 : n >= 1 ? 1.375 : 1.2;
  const logOnly = (a.gate || []).some(g => g === "pregnant" || g === "medical" || g === "ed");
  const goal = logOnly ? "hold" : a.goal;
  const rate = goal === "hold" ? 0 : a.pace;
  const ppk = { gain: 2, lose: 2.2, hold: 1.6 }[goal];
  let kcal = Math.round((bmr * act + kg * rate / 100 * 7700 / 7) / 10) * 10, floored = false;
  if (kcal < bmr) { kcal = Math.ceil(bmr / 10) * 10; floored = true; }
  const p = Math.round(ppk * kg), f = Math.round(kcal * 0.25 / 9), c = Math.max(0, Math.round((kcal - 4 * p - 9 * f) / 4));
  return { kg, cm, age, bmr, act, goal, rate, ppk, logOnly, floored, targets: { kcal, p, c, f } };
}

/* ---------- driving the setup form ---------- */
const at = (t, step) => t.page.waitForSelector('form[data-step="' + step + '"]', { timeout: 4000 });
const next = async t => { await t.page.click("#fx-next"); await t.wait(50); };
/* The Set up tap writes config/probe and deletes it again, to find out whether this copy accepts writes.
   "Nothing written" in these scenarios means nothing apart from that probe; the probe itself is checked in
   setup-gain-kg (written, deleted, nothing left) and visitor-readonly (refused). */
const ownWrites = async t => (await t.writes()).filter(w => w.path !== "config/probe");
/* The one write the page makes without a tap: "nut" (the supplement values of the moment) added to a day before today
   that counts a supplement and has none. It is an update of that field alone. See the seal-past scenarios. */
const isSeal = w => w.op === "update" && /^days\/\d{4}-\d\d-\d\d$/.test(w.path) && Object.keys(w.data || {}).join() === "nut";
const seals = async t => (await t.writes()).filter(isSeal);
const tapWrites = async t => (await t.writes()).filter(w => w.path !== "config/probe" && !isSeal(w));
const curStep = t => t.page.evaluate(() => { const f = document.querySelector("#ftux:not([hidden]) form[data-step]"); return f ? f.getAttribute("data-step") : null; });
const headFocused = t => t.page.evaluate(() => document.activeElement && document.activeElement.id === "fx-h");

/* answers: {gate, unitW, unitH, unitE, cm | ft+inch, weight, born:[y,m,d], sex, goal, pace, days, job, late, zone}
   opts: {shots: bool, stopAt: step name (returns with that step on screen), viaEnter: bool} */
async function setup(t, a, opts) {
  const o = opts || {}, p = t.page;
  let n = 1;
  const shot = async label => { if (o.shots) await t.shot(String(n++).padStart(2, "0") + "-" + label); };
  const go = async () => { if (o.viaEnter) { await p.keyboard.press("Enter"); await t.wait(50); } else await next(t); };
  const here = async name => { await at(t, name); t.check(await headFocused(t), name + ": focus is on the screen heading"); if (o.overflow) await t.noOverflow(name, "#ftux"); };

  await p.waitForSelector('[data-act="setup"]', { timeout: 4000 });
  await shot("welcome");
  await p.click('[data-act="setup"]');

  await here("safety");
  for (const g of (a.gate && a.gate.length ? a.gate : ["none"])) await p.check('input[name="gate"][value="' + g + '"]');
  await shot("safety");
  if (o.stopAt === "safety") return;
  await next(t);
  if ((a.gate || []).includes("minor")) return;
  if ((a.gate || []).some(g => g !== "none")) { await here("logonly"); await shot("logonly"); if (o.stopAt === "logonly") return; await next(t); }

  await here("units");
  await p.check('input[name="uW"][value="' + (a.unitW || "kg") + '"]');
  await p.check('input[name="uH"][value="' + (a.unitH || "cm") + '"]');
  await p.check('input[name="uE"][value="' + (a.unitE || "kcal") + '"]');
  await shot("units");
  if (o.stopAt === "units") return;
  await next(t);

  await here("height");
  if (a.unitH === "ft") { await p.fill("#f-hFt", String(a.ft)); await p.fill("#f-hIn", String(a.inch == null ? "" : a.inch)); }
  else await p.fill("#f-hCm", String(a.cm));
  await shot("height");
  if (o.stopAt === "height") return;
  await go();

  await here("weight");
  await p.fill("#f-w", String(a.weight));
  await shot("weight");
  if (o.stopAt === "weight") return;
  await go();

  await here("born");
  await p.fill("#f-bD", String(a.born[2]));
  await p.selectOption("#f-bM", String(a.born[1]));
  await p.fill("#f-bY", String(a.born[0]));
  await shot("born");
  if (o.stopAt === "born") return;
  await go();
  if (o.minorByDate) return;

  await here("sex");
  await p.check('input[name="sex"][value="' + a.sex + '"]');
  await shot("sex");
  if (o.stopAt === "sex") return;
  await next(t);

  const logOnly = (a.gate || []).some(g => g === "pregnant" || g === "medical" || g === "ed");
  if (!logOnly) {
    await here("goal");
    await p.check('input[name="goal"][value="' + a.goal + '"]');
    await shot("goal");
    if (o.stopAt === "goal") return;
    await next(t);
    if (o.blocked) return;
    if (a.goal !== "hold") {
      await here("pace");
      if (a.pace != null) await p.check('input[name="pace"][value="' + a.pace + '"]');
      await shot("pace");
      if (o.stopAt === "pace") return;
      await next(t);
    }
  }

  await here("train");
  for (const d of (a.days || [])) await p.check('input[name="days"][value="' + d + '"]');
  await shot("train");
  if (o.stopAt === "train") return;
  await next(t);

  await here("job");
  await p.check('input[name="job"][value="' + (a.job ? "yes" : "no") + '"]');
  await shot("job");
  if (o.stopAt === "job") return;
  await next(t);

  await here("daystart");
  if (a.late != null) { await p.check('input[name="late"][value="yes"]'); await p.selectOption("#f-startHour", String(a.late)); }
  await shot("daystart");
  if (o.stopAt === "daystart") return;
  await next(t);

  await here("zone");
  if (a.zone) { await p.check('input[name="tzOk"][value="no"]'); await p.selectOption("#f-tzPick", a.zone); }
  await shot("zone");
  if (o.stopAt === "zone") return;
  await next(t);

  await here("review");
  await shot("review");
  if (o.stopAt === "review") return;
  await next(t);                       // Save
  await p.waitForSelector("#ftux #cp-msg", { timeout: 4000 });
}

const A = {
  gain: { unitW: "kg", unitH: "cm", cm: 175, weight: 70, born: [1996, 6, 15], sex: "male", goal: "gain", pace: 0.4, days: [1, 2, 3, 4, 5] },
  loseUS: { unitW: "lb", unitH: "ft", ft: 5, inch: 10, weight: 230, born: [1986, 3, 20], sex: "male", goal: "lose", pace: -0.5, days: [1, 3, 5] },
  hold: { unitW: "kg", unitH: "cm", cm: 165, weight: 60, born: [1990, 1, 10], sex: "female", goal: "hold", days: [] }
};
/* the request text the skill gives for the widget, so the page and the skill cannot drift apart */
function widgetRecipe() {
  try {
    const md = require("fs").readFileSync(require("path").resolve(__dirname, "../skills/chonk/references/widget-setup.md"), "utf8");
    const m = md.match(/^> (Make me a Home Screen widget.*)$/m);
    /* the skill fills the six colour marks from the saved palette; the page does the same. These scenarios use sunset. */
    const fill = { "<P dark>": "#FF6B57", "<C dark>": "#FFC24D", "<F dark>": "#F3D9C2", "<P light>": "#E2452F", "<C light>": "#D9960A", "<F light>": "#B98F6B" };
    return m ? m[1].trim().replace(/<[PCF] (?:dark|light)>/g, k => fill[k]) : null;
  } catch (_) { return null; }
}
/* the character of older versions is gone: no drawing, no voice, no wording about it, in what is shown or read out */
const MASCOT_RE = /mascot|spirit animal|pet name|unicorn|panda|\bfrog\b|veggie|bowl of vegetables|Chonk says|Chonk approves|Feed Chonk|Certified chonk|gets rounder|Chonk remembers|Chonk felt|Chonk went|Full Chonk|Chonk is (?:asleep|rounding|very flat)|Chonk has started|eat the future|Too chonk/i;
async function noMascot(t, label) {
  const r = await t.page.evaluate(() => ({
    els: [...document.querySelectorAll('.chonk, [class*="mascot"], [id*="mascot"], svg[class^="m-"], .zz, .mane, .bite, .spark, [name="animal"], [name="petName"], [name="pet"]')].map(e => e.tagName + "." + e.className),
    text: document.title + " " + document.body.innerText + " " + [...document.querySelectorAll("[aria-label],[alt],[title],[placeholder]")].map(e => ["aria-label", "alt", "title", "placeholder"].map(a => e.getAttribute(a) || "").join(" ")).join(" ")
  }));
  t.equal(r.els, [], label + ": no mascot element");
  const m = r.text.match(MASCOT_RE);
  t.check(!m, label + ": no mascot wording" + (m ? " (found: " + m[0] + ")" : ""));
}
const state = t => t.page.evaluate(() => document.documentElement.getAttribute("data-state"));
const layer = t => t.page.evaluate(() => { const f = document.getElementById("ftux"); return f.hidden ? null : ((f.querySelector("form[data-step]") || {}).getAttribute ? f.querySelector("form[data-step]").getAttribute("data-step") : (f.querySelector("#fx-h") || {}).textContent || "skeleton"); });
const view = async (t, v) => { await t.page.evaluate(x => { location.hash = x; }, v); await t.wait(250); };
function checkConfig(t, cfg, a, label) {
  const e = expected(a);
  t.check(!!cfg, label + ": config/main was written");
  if (!cfg) return e;
  t.equal(cfg.targets, e.targets, label + ": targets follow the contract");
  t.equal(cfg.person.goal, e.goal, label + ": goal");
  t.equal(cfg.person.gainRatePct, e.rate, label + ": rate sign and size");
  t.equal(cfg.person.proteinPerKg, e.ppk, label + ": protein per kg by goal");
  t.equal(cfg.person.activity, e.act, label + ": activity factor");
  t.check(Math.abs(cfg.person.weightKg - e.kg) < 0.01, label + ": weight stored in kg (" + cfg.person.weightKg + ")");
  t.check(Math.abs(cfg.person.heightCm - e.cm) < 0.06, label + ": height stored in cm (" + cfg.person.heightCm + ")");
  t.equal(cfg.units, { weight: a.unitW || "kg", height: a.unitH || "cm", energy: a.unitE || "kcal" }, label + ": units block");
  t.equal([cfg.setup.by, cfg.setup.version, cfg.setup.mode], ["page", 1, e.logOnly ? "log-only" : "full"], label + ": setup block");
  t.check(!isNaN(Date.parse(cfg.setup.at)), label + ": setup.at is a time");
  t.equal(cfg.setup.gate, (a.gate || []).filter(g => g !== "none" && g !== "minor"), label + ": setup.gate");
  t.equal(cfg.gymDays, (a.days || []).slice().sort((x, y) => x - y), label + ": gym days");
  t.equal(Object.keys(cfg).sort(), ["dayStartHour", "gymDays", "notes", "person", "refs", "setup", "slots", "supplements", "targets", "theme", "timezone", "units"], label + ": fields are the template's plus units and setup");
  return e;
}

/* ---------- 1. existing user: nothing changes, no Welcome ---------- */
S["existing-user"] = {
  db: { seed: "existing" },
  async run(t) {
    await t.page.waitForFunction(() => document.documentElement.getAttribute("data-state") === "ready");
    await t.wait(300);
    t.equal(await layer(t), null, "no first-run layer for an existing user");
    t.equal(await t.visible("#home-top .chk-row"), false, "no checklist for a user who never ran the new setup");
    await t.shot("fuel");
    for (const v of ["stack", "trends", "profile"]) { await view(t, v); await t.noOverflow(v, "#main"); await t.shot(v); }
    t.equal((await tapWrites(t)).length, 0, "an existing user opening the page writes nothing but the saved supplement values of past days");
    const sw = await seals(t), td0 = await t.page.evaluate(() => window.__fake.ymd(0));
    t.check(sw.length > 0 && sw.length <= 34 && new Set(sw.map(w => w.path)).size === sw.length && sw.every(w => w.ok && w.path.slice(5) < td0), "those are past days, each once, never today: " + sw.length);
    t.check(/Steady gain/.test(await t.text("#profile-a")), "an older free-text goal still shows as written");
  }
};

/* the things an existing user does still save the way they did */
S["existing-user-actions"] = {
  db: { seed: "existing" },
  async run(t) {
    const p = t.page;
    await p.waitForFunction(() => document.documentElement.getAttribute("data-state") === "ready"); await t.wait(300);
    const today = await p.evaluate(() => window.__fake.ymd(0));
    await view(t, "stack");
    await p.click('#supps [data-supp="creatine"][data-delta="1"]'); await t.wait(900);
    /* since the release-gate work the day also carries "nut": each taken item's per-serving nutrition at the time of the save */
    t.equal((await t.store())["days/" + today], { date: today, supps: { creatine: 1 }, nut: { creatine: { kcal: 0, p: 0, c: 0, f: 0 } } }, "a supplement tap saves the day, with the item's nutrition as of now");
    t.check(await p.evaluate(() => document.activeElement && document.activeElement.getAttribute("data-supp") === "creatine"), "the tapped button keeps focus across the redraw");
    await view(t, "profile"); await t.wait(200);
    await p.click("#w-plus"); await p.click("#w-save"); await t.wait(200);
    const w = (await t.store())["weights/" + today];
    t.check(w && w.date === today && w.kg > 60 && w.kg < 80 && Math.abs(w.kg * 10 - Math.round(w.kg * 10)) < 1e-6, "a weigh-in saves kg to one decimal: " + JSON.stringify(w));
    const before = (await t.store())["config/main"];
    await p.click('[data-checkin="accept"]'); await t.wait(300);
    const st = await t.store(), cfg = st["config/main"];
    t.equal(Object.keys(cfg.targets).sort(), ["c", "f", "kcal", "p"], "accepted targets hold only kcal, p, c, f");
    t.equal(cfg.lastCheckin, today, "check-in date saved");
    t.check(!!st["checkins/" + today] && st["checkins/" + today].accepted === true, "check-in record written");
    t.equal([cfg.person.goal, cfg.supplements.length, cfg.theme.palette], [before.person.goal, before.supplements.length, before.theme.palette], "the rest of the settings are untouched");
    await p.click('[data-rate="0.05"]'); await t.wait(200);
    t.equal([(await t.store())["config/main"].person.gainRatePct, (await t.store())["config/main"].person.goal], [0.45, "Steady gain"], "the stepper changes the rate and leaves an older free-text goal alone");
    await p.focus('#week [data-day]:nth-child(2)').catch(() => {});
    await view(t, "today");
    await p.focus('#week button:nth-child(2)'); await p.keyboard.press("Enter"); await t.wait(100);
    t.check(await p.evaluate(() => document.activeElement && document.activeElement.classList.contains("sel")), "a day picked by keyboard keeps focus");
  }
};

/* a cold cache says "nothing here" first; the page must wait for the server before deciding */
S["existing-user-cold-cache"] = {
  db: { seed: "existing", cacheFirst: true, cacheDelay: 900 },
  async run(t) {
    let sawWelcome = false;
    for (let i = 0; i < 14; i++) {
      const s = await t.page.evaluate(() => ({ st: document.documentElement.getAttribute("data-state"), h: (document.querySelector("#ftux:not([hidden]) #fx-h") || {}).textContent || "" }));
      if (s.st === "first-run" || /Chonk$/.test(s.h)) sawWelcome = true;
      if (i === 3) await t.shot("while-loading");
      await t.wait(100);
    }
    t.check(!sawWelcome, "Welcome never flashed while the cache was empty");
    t.equal(await state(t), "ready", "ends in the app");
    t.equal((await tapWrites(t)).length, 0, "nothing written but the saved supplement values of past days");
  }
};

/* ---------- 2. first run: welcome, every step, save, handover, home ---------- */
S["setup-gain-kg"] = {
  repo: "example-owner/chonk",
  db: {},
  async run(t) {
    const p = t.page;
    await setup(t, A.gain, { shots: true, overflow: true });
    let st = await t.store();
    const e = checkConfig(t, st["config/main"], A.gain, "gain");
    t.equal(e.act, 1.55, "five training days is 1.55");
    const wk = Object.keys(st).filter(k => k.startsWith("weights/"));
    t.equal(wk.length, 1, "one first weigh-in");
    t.equal(st[wk[0]], { date: wk[0].slice(8), kg: 70 }, "first weigh-in holds the typed weight");
    t.equal((await ownWrites(t)).map(w => w.op + " " + w.path.split("/")[0]), ["set config", "set weights"], "exactly two writes, both set()");
    t.equal((await t.writes()).filter(w => w.path === "config/probe").map(w => w.op + ":" + w.ok), ["set:true", "delete:true"], "the Set up probe was written and deleted");
    t.check(!(await t.store())["config/probe"], "no probe document is left behind");
    t.equal(st["config/main"].timezone, "Europe/Berlin", "time zone detected and saved");
    await t.noOverflow("connect", "#ftux");
    await t.shot("15-connect");
    await p.click('[data-copy="cp-msg"]'); await t.wait(100);
    const clip = await p.evaluate(() => navigator.clipboard.readText()).catch(() => null);
    if (clip !== null) t.check(/^Use Chonk\. My app is already set up/.test(clip), "Copy puts the first message on the clipboard");
    t.equal(await t.text("#cp-msg"), "Use Chonk. My app is already set up in my artifact (link: paste it here). Log this meal: 2 eggs, toast and a coffee.", "the same text is visible");
    t.equal(await t.text("#cp-skill"), "https://github.com/example-owner/chonk/releases/latest", "install address comes from the chonk:repo tag");
    await p.click('[data-copy="cp-skill"]'); await t.wait(100);
    const clip2 = await p.evaluate(() => navigator.clipboard.readText()).catch(() => null);
    if (clip2 !== null) t.equal(clip2, "https://github.com/example-owner/chonk/releases/latest", "Copy address copies the address");
    t.check(/Copied/.test(await t.text('[data-copy="cp-skill"]')), "the button says Copied");
    await p.click('[data-act="to-widget"]'); await t.wait(80);
    t.check(await headFocused(t), "widget: focus is on the heading");
    await t.noOverflow("widget", "#ftux");
    await t.shot("16-widget");
    const recipe = widgetRecipe();
    if (recipe) t.equal(await t.text("#cp-widget"), recipe, "the widget request is word for word the one in references/widget-setup.md");
    const wtxt = await t.text("#ftux");
    t.check(/Pro, Max or Ultra/.test(wtxt) && /iOS 26\.4/.test(wtxt) && /Android 12/.test(wtxt) && /15 to 60 minutes/.test(wtxt), "widget requirements are all shown");
    await p.click('[data-act="done"]'); await t.wait(250);
    t.equal(await layer(t), null, "layer closes");
    t.equal(await state(t), "ready", "state is ready");
    const rows = await p.evaluate(() => [].map.call(document.querySelectorAll("#home-top .chk-row"), r => r.className + "|" + r.innerText.replace(/\s+/g, " ")));
    t.equal(rows.length, 3, "home shows a three-item checklist");
    t.check(rows[1] && /done/.test(rows[1]), "the first weigh-in is already ticked");
    await t.noOverflow("home", "#main");
    await t.shot("17-home");
    for (const v of ["stack", "trends", "profile"]) { await view(t, v); await t.noOverflow(v, "#main"); await t.shot("18-" + v); }
    t.check(/Weekly gain/.test(await t.text("#profile-a")) && /gained a week/.test(await t.text("#profile-a")), "Me shows a gain in words");
    t.check(!/Creatine|Collagen/.test(await t.text("#tiles-habits") || ""), "no Creatine or Collagen habit tile without those supplements");
    t.check(/No supplements yet/.test(await t.evaluateText("#supps")), "Stack has an empty state");
    /* the checklist goes away when dismissed */
    await view(t, "today");
    await p.click('[data-home="dismiss"]'); await t.wait(100);
    t.equal(await t.visible("#home-top .chk-row"), false, "dismissing removes the checklist");
    st = await t.store();
    t.equal(Object.keys(st).length, 2, "dismissing writes nothing");
  }
};

/* reload after setup: straight to the app */
S["after-setup-reload"] = {
  db: { seed: "setup" },
  async run(t) {
    await t.page.waitForFunction(() => document.documentElement.getAttribute("data-state") === "ready");
    await t.wait(200);
    t.equal(await layer(t), null, "no Welcome after setup");
    t.equal(await t.page.evaluate(() => document.querySelectorAll("#home-top .chk-row").length), 3, "checklist shown");
    await t.shot("home");
    /* the checklist rows lead somewhere */
    await t.page.click('[data-home="meal"]'); await t.wait(100);
    t.check(/Connect your Claude/.test(await t.text("#fx-h")), "first-meal row opens the handover");
    await t.shot("connect-from-home");
    await t.page.click('[data-act="done"]'); await t.wait(100);
    await t.page.click('[data-home="widget"]'); await t.wait(100);
    t.check(/Add the widget/.test(await t.text("#fx-h")), "widget row opens the widget screen");
    await t.page.click('[data-act="done"]'); await t.wait(100);
    /* all three done: it disappears */
    await t.page.evaluate(() => {
      const d = window.__fake.ymd(0);
      window.__fake.externalSet("meals/" + d + "-0800-x", { date: d, time: "08:00", type: "meal", name: "Eggs on toast", kcal: 400, p: 24, c: 30, f: 20 });
      const c = JSON.parse(JSON.stringify(window.__store["config/main"])); c.widget = { slug: "abc" };
      window.__fake.externalSet("config/main", c);
    });
    await t.wait(300);
    t.equal(await t.visible("#home-top .chk-row"), false, "checklist disappears when all three are done");
    await t.shot("home-done");
    t.equal((await ownWrites(t)).length, 0, "nothing written");
  }
};

/* ---------- 3. US user: lb, ft-in, lose ---------- */
S["setup-lose-lb"] = {
  locale: "en-US", tz: "America/Chicago",
  db: {},
  async run(t) {
    const p = t.page;
    await p.waitForSelector('[data-act="setup"]'); await p.click('[data-act="setup"]'); await at(t, "safety");
    await p.check('input[name="gate"][value="none"]'); await next(t); await at(t, "units");
    t.equal(await p.evaluate(() => [document.querySelector('[name="uW"]:checked').value, document.querySelector('[name="uH"]:checked').value, document.querySelector('[name="uE"]:checked').value]), ["lb", "ft", "kcal"], "en-US starts on lb and ft");
    await p.click('[data-act="back"]'); await at(t, "safety"); await p.click('[data-act="back"]');
    await setup(t, A.loseUS, { shots: true, overflow: true });
    const st = await t.store(), cfg = st["config/main"];
    const e = checkConfig(t, cfg, A.loseUS, "lose-lb");
    t.check(cfg.person.gainRatePct < 0, "a loss is saved as a negative rate");
    t.equal(cfg.person.heightLabel, "5 ft 10 in", "height label in feet and inches");
    t.equal(cfg.timezone, "America/Chicago", "device zone");
    await p.click('[data-act="done"]'); await t.wait(200);
    await t.shot("15-home");
    await view(t, "profile"); await t.wait(200);
    const me = (await t.text("#profile-top")) + "\n" + (await t.text("#profile-a"));
    t.check(/Lose fat/.test(me) && /Weekly loss/.test(me) && /lb lost a week/.test(me) && /5 ft 10 in/.test(me), "Me speaks of loss, in lb and ft");
    t.check(/−0\.50%/.test(me), "stepper shows the minus sign");
    t.equal(await p.inputValue("#w-val"), "230.0", "ruler starts on the weight in lb");
    await t.shot("16-profile");
    /* one tap must not erase the loss */
    await p.click('[data-rate="-0.05"]'); await t.wait(150);
    t.equal((await t.store())["config/main"].person.gainRatePct, -0.55, "minus goes further into loss");
    await p.click('[data-rate="0.05"]'); await t.wait(150);
    await p.click('[data-rate="0.05"]'); await t.wait(150);
    t.equal((await t.store())["config/main"].person.gainRatePct, -0.45, "plus eases the loss and keeps the sign");
    for (let i = 0; i < 9; i++) { if (await p.isDisabled('[data-rate="-0.05"]')) break; await p.click('[data-rate="-0.05"]'); await t.wait(80); }
    t.equal((await t.store())["config/main"].person.gainRatePct, -0.75, "stops at -0.75");
    t.equal(await p.evaluate(() => document.querySelector('[data-rate="-0.05"]').disabled), true, "minus is disabled at the limit");
    /* typed weigh-in in lb, stored in kg */
    await p.fill("#w-val", "228.4"); await p.keyboard.press("Tab"); await p.click("#w-save"); await t.wait(200);
    /* the day already has the setup weigh-in: the page asks first, and saves on the second tap */
    const wk0 = "weights/" + Object.keys(st).find(k => k.startsWith("weights/")).slice(8);
    t.check(/already has a weigh-in/.test(await t.text("#w-note")) && Math.abs((await t.store())[wk0].kg - 230 / KG_LB) < 0.006, "replacing the day's weigh-in asks first and saves nothing yet");
    await p.click("#w-save"); await t.wait(200);
    const w = (await t.store())[wk0];
    t.check(Math.abs(w.kg - 228.4 / KG_LB) < 0.006, "228.4 lb is stored as " + w.kg + " kg");
    t.check(/228\.4 lb/.test(await t.text("#w-note")), "confirmation is in lb");
    await view(t, "trends"); await p.click('[data-detail-go="w"]'); await t.wait(200);
    t.check(/lb/.test(await t.text("#detail-unit")) && /lb trend/.test(await t.text("#tiles-main")), "Trends shows weight in lb");
    await t.shot("17-trends-weight");
  }
};

/* ---------- 4. hold, no training ---------- */
S["setup-hold"] = {
  db: {},
  async run(t) {
    await setup(t, A.hold, { shots: false });
    const cfg = (await t.store())["config/main"];
    const e = checkConfig(t, cfg, A.hold, "hold");
    t.equal([e.rate, e.act, e.ppk], [0, 1.2, 1.6], "hold: rate 0, activity 1.2, protein 1.6");
    await t.page.click('[data-act="done"]'); await t.wait(200);
    await view(t, "profile");
    t.check(/Hold my weight/.test(await t.text("#profile-a")) && /eating at maintenance/.test(await t.text("#profile-a")), "Me says hold");
    await t.shot("profile");
    await view(t, "stack"); await t.shot("stack-empty");
    await view(t, "trends"); await t.shot("trends-empty");
  }
};

/* ---------- 5. under 18: stops, writes nothing ---------- */
S["under-18-tick"] = {
  db: {},
  async run(t) {
    await setup(t, Object.assign({}, A.gain, { gate: ["minor"] }), {});
    await t.wait(100);
    t.check(/Chonk is for adults/.test(await t.text("#fx-h")), "stop screen");
    t.check(await headFocused(t), "focus on the heading");
    await t.shot("stop");
    t.equal((await ownWrites(t)).length, 0, "nothing written");
    await t.page.click('[data-act="back-stop"]'); await at(t, "safety");
    t.equal(await t.page.isChecked('input[name="gate"][value="minor"]'), true, "Back returns to the answer");
  }
};
S["under-18-by-date"] = {
  db: {},
  async run(t) {
    const y = new Date().getFullYear() - 16;
    await setup(t, Object.assign({}, A.gain, { born: [y, 6, 15] }), { minorByDate: true });
    await t.wait(100);
    t.check(/Chonk is for adults/.test(await t.text("#fx-h")), "a date of birth under 18 stops setup");
    await t.shot("stop");
    t.equal((await ownWrites(t)).length, 0, "nothing written");
    t.equal(Object.keys(await t.store()).length, 0, "store is empty");
  }
};

/* ---------- 6. log-only ---------- */
S["log-only"] = {
  db: {},
  async run(t) {
    const a = Object.assign({}, A.hold, { gate: ["pregnant", "ed"], goal: "lose", pace: -0.5, days: [1, 3] });
    await setup(t, a, { shots: true, stopAt: "review" });
    const txt = await t.text("#ftux");
    t.check(/Targets should come from a clinician/.test(txt), "review carries the clinician line");
    await next(t); await t.page.waitForSelector("#cp-msg");
    const cfg = (await t.store())["config/main"];
    const e = checkConfig(t, cfg, a, "log-only");
    t.equal([cfg.setup.mode, cfg.person.goal, cfg.person.gainRatePct], ["log-only", "hold", 0], "log-only: hold, rate 0");
    t.equal(cfg.setup.gate, ["pregnant", "ed"], "gate saved");
    await t.page.click('[data-act="done"]'); await t.wait(200);
    await t.shot("14-home");
    await view(t, "profile");
    const me = await t.text("#profile-a") + await t.text("#profile-b");
    t.check(/Log only/.test(me) && /Targets should come from a clinician/.test(me), "Me shows log-only and the clinician line");
    t.equal(await t.page.evaluate(() => document.querySelectorAll("[data-rate]").length), 0, "no rate stepper in log-only mode");
    await t.shot("15-profile");
  }
};

/* ---------- 7. BMI under 18.5 and lose: blocked ---------- */
S["bmi-block"] = {
  db: {},
  async run(t) {
    const a = Object.assign({}, A.gain, { cm: 175, weight: 53.6, goal: "lose" });   // BMI 17.5
    await setup(t, a, { blocked: true });
    t.equal(await curStep(t), "goal", "stays on the goal step");
    t.check(/BMI is 17\.5/.test(await t.text("#fx-err")) && /Hold my weight or Gain muscle/.test(await t.text("#fx-err")), "says why and offers hold or gain");
    await t.shot("blocked");
    await next(t);
    t.equal(await curStep(t), "goal", "cannot be confirmed through");
    await t.page.check('input[name="goal"][value="hold"]'); await next(t);
    t.equal(await curStep(t), "train", "hold is accepted");
    t.equal((await ownWrites(t)).length, 0, "nothing written");
  }
};

/* ---------- 8. floor: small, older, sedentary, -0.75% ---------- */
S["floor"] = {
  db: {},
  async run(t) {
    const a = { unitW: "kg", unitH: "cm", cm: 152, weight: 62, born: [1958, 2, 2], sex: "female", goal: "lose", pace: -0.75, days: [] };
    const e = expected(a);
    t.check(e.floored, "this profile needs the floor (test is meaningful)");
    await setup(t, a, { stopAt: "review" });
    t.check(/Raised to your resting burn/.test(await t.text("#ftux")), "the floor is explained");
    t.equal(await t.page.inputValue("#f-tK"), String(e.targets.kcal), "calories are the resting burn, rounded up to 10");
    await t.page.click(".how summary"); await t.wait(100);
    await t.shot("review-floor", { fullPage: false });
    /* typing a lower number is not accepted either */
    await t.page.fill("#f-tK", "900"); await next(t);
    t.equal(await curStep(t), "review", "a target under the floor is not saved");
    t.check(/below your resting burn/.test(await t.text("#fx-err")), "and the page says so");
    t.equal(await t.page.inputValue("#f-tK"), String(e.targets.kcal), "and puts the floor back");
    await t.shot("review-floor-typed");
    await next(t); await t.page.waitForSelector("#cp-msg");
    const cfg = (await t.store())["config/main"];
    t.equal(cfg.targets.kcal, e.targets.kcal, "saved at the floor");
    t.check(cfg.targets.kcal >= e.bmr, "never below the resting burn");
  }
};

/* ---------- first page demo and the tour ---------- */
S["ftux-demo-plays"] = {
  db: {}, motion: true, sizes: [[390, 844], [320, 568], [1280, 800]],
  async run(t) {
    const p = t.page, ph = () => p.evaluate(() => document.getElementById("demo").getAttribute("data-phase"));
    await p.waitForSelector("#demo");
    t.equal(await ph(), "0", "the demo starts before the meal");
    t.equal(await t.text("#demo-left"), "1,350", "kcal left before the meal");
    await p.waitForFunction(() => document.getElementById("demo").getAttribute("data-phase") === "2", null, { timeout: 4000 }); await t.wait(1300);
    t.equal(await t.text("#demo-left"), "930", "the meal takes 420 kcal off what is left");
    t.equal(await p.evaluate(() => [...document.querySelectorAll(".demo-leg b")].map(b => b.textContent).join(",")), "81,184,46", "the legend counts up to the day after the meal");
    t.check(await p.evaluate(() => getComputedStyle(document.querySelector(".demo-meal")).opacity === "1" && getComputedStyle(document.querySelector(".demo-bub")).opacity === "1"), "the chat line and the entry are shown");
    await t.noOverflow("welcome with the demo", "#ftux"); await t.shot("day");
    await p.click("#demo-pp"); const held = await ph(); await t.wait(4500);
    t.equal(await ph(), held, "Pause holds the demo where it is");
    t.equal(await p.getAttribute("#demo-pp", "aria-pressed"), "true", "Pause says it is pressed"); t.equal(await t.text("#demo-pp"), "Play", "and offers Play");
    await p.click("#demo-pp");
    await p.waitForFunction(() => document.getElementById("demo").getAttribute("data-phase") === "3", null, { timeout: 8000 }); await t.wait(1700);
    t.check(await p.evaluate(() => getComputedStyle(document.querySelector(".demo-s.s-trend")).opacity === "1" && getComputedStyle(document.querySelector(".demo-s.s-day")).opacity === "0"), "the week takes the place of the day");
    t.check(await p.evaluate(() => [...document.querySelectorAll(".demo-bars rect")].every(r => r.getBoundingClientRect().height > 20)), "the week bars are grown");
    await t.shot("week");
    await p.waitForFunction(() => document.getElementById("demo").getAttribute("data-phase") === "0", null, { timeout: 8000 });
    t.equal(await t.text("#demo-left"), "1,350", "the loop starts again from the first state");
    await p.click('[data-act="setup"]'); await at(t, "safety"); await t.wait(6500);
    t.equal(await p.evaluate(() => !!document.getElementById("demo")), false, "the demo is gone in setup, and its timers raise no error");
    t.equal((await t.writes()).filter(w => !/^probe|_probe/.test(w.path || "")).filter(w => /meals|days/.test(w.path || "")).length, 0, "the demo writes no meal");
  }
};
S["ftux-demo-still"] = {
  db: {}, sizes: [[390, 844], [320, 568]],
  async run(t) {
    const p = t.page; await p.waitForSelector("#demo"); await t.wait(2500);
    t.equal(await p.evaluate(() => document.getElementById("demo").getAttribute("data-phase")), "2", "with reduced motion the demo shows the result");
    t.equal(await t.text("#demo-left"), "930", "with the day after the meal");
    t.equal(await t.visible("#demo-pp"), false, "and no Pause control, because nothing moves");
    t.check(/2 eggs, toast and a coffee/.test(await p.getAttribute(".demo-stage", "aria-label")), "the demo has a text alternative");
    t.equal(await t.text('[data-act="sample"]'), "Take a tour", "the second button is the tour");
    t.check(!/sample data/i.test(await t.text("#ftux")), "the first page does not say sample data");
    await t.noOverflow("welcome, still demo", "#ftux");
  }
};
S["tour"] = {
  db: {}, sizes: [[390, 844], [320, 568], [1280, 800]],
  async run(t) {
    const p = t.page, cur = () => p.evaluate(() => document.querySelector(".shell").getAttribute("data-cur"));
    await p.waitForSelector('[data-act="sample"]'); await p.click('[data-act="sample"]'); await t.wait(300);
    t.equal(await t.visible("#tour"), true, "the tour note is up");
    t.equal(await t.visible("#sample-bar"), true, "the line under the app is up");
    t.check(!/sample/i.test(await t.text("#sample-bar")) && !/sample/i.test(await t.text("#tour")), "neither says sample");
    t.check(await p.evaluate(() => { const b = document.getElementById("sample-bar").getBoundingClientRect(), s = document.getElementById("shell").getBoundingClientRect(); return b.top >= s.bottom - 1 && b.bottom <= innerHeight + 1; }), "the line sits under the app, on screen");
    const seen = [];
    for (let i = 0; i < 4; i++) {
      seen.push(await cur());
      t.check((await t.text("#tour-p")).length > 20, "screen " + (i + 1) + " has its sentence");
      t.equal(await p.evaluate(() => [...document.querySelectorAll("#tour-dots i")].findIndex(d => d.classList.contains("on"))), i, "dot " + (i + 1) + " is on");
      t.check(await p.evaluate(() => { const a = document.getElementById("tour").getBoundingClientRect(), tb = document.querySelector(".tabbar"), b = tb.getBoundingClientRect(); return getComputedStyle(tb).display === "none" || a.bottom <= b.top + 1; }), "the note does not cover the tab bar");
      await t.noOverflow("tour, screen " + (i + 1), "#shell");
      if (i === 0) await t.shot("note");
      if (i < 3) { t.equal(await t.text("#tour-next"), "Next", "Next"); await p.click("#tour-next"); await t.wait(300); }
    }
    t.equal(seen.join(","), "today,stack,trends,profile", "Next walks the four screens in order");
    t.equal(await t.text("#tour-next"), "Set up", "the last step offers Set up where setup is possible");
    await view(t, "stack");
    t.equal(await p.evaluate(() => [...document.querySelectorAll("#tour-dots i")].findIndex(d => d.classList.contains("on"))), 1, "the note follows a tab the visitor opens");
    await p.click("#tour-x"); await t.wait(200);
    t.equal(await t.visible("#tour"), false, "the note can be closed");
    t.equal(await t.visible("#sample-bar"), true, "and the way out stays"); await t.shot("closed");
    await p.click("#sample-exit"); await t.wait(300);
    t.check(await t.visible("#demo"), "Exit tour goes back to the first page");
    await p.click('[data-act="sample"]'); await t.wait(300);
    t.equal(await t.visible("#tour"), true, "a new tour shows the note again");
    for (let i = 0; i < 3; i++) { await p.click("#tour-next"); await t.wait(200); }
    await p.click("#tour-next"); await at(t, "safety");
    t.equal(await t.visible("#sample-bar"), false, "Set up leaves the tour and opens setup");
    t.equal((await t.writes()).filter(w => /meals|days|weights|config\/main/.test(JSON.stringify(w))).length, 0, "the tour wrote no record");
  }
};
S["tour-lines-draw"] = {
  db: {}, motion: true, sizes: [[390, 844], [1280, 800]],
  async run(t) {
    const p = t.page; await p.waitForSelector('[data-act="sample"]'); await p.click('[data-act="sample"]'); await t.wait(300);
    await view(t, "trends");
    await p.evaluate(() => { const b = [...document.querySelectorAll("button.tile")].find(x => /weight/i.test(x.textContent)); if (b) b.click(); }); await t.wait(150);
    const read = () => p.evaluate(() => { const w = document.querySelector(".chart .wline"); if (!w) return null; const c = getComputedStyle(w); return { name: c.animationName, off: parseFloat(c.strokeDashoffset), len: w.getAttribute("pathLength") }; });
    const a = await read();
    t.check(!!a, "the weight chart has its trend line");
    t.equal(a && a.name, "rdraw", "in the tour the weight line is drawn in");
    t.equal(a && a.len, "1", "over its whole length");
    t.check(a && a.off > 0.2, "it starts undrawn (offset " + (a && a.off) + ")");
    await t.wait(1700);
    const b = await read();
    t.check(b && b.off < 0.01, "and ends fully drawn (offset " + (b && b.off) + ")");
    t.check(await p.evaluate(() => [...document.querySelectorAll(".chart .wline ~ circle")].every(c => getComputedStyle(c).opacity === "1")), "its points are shown at the end");
    await p.click("#sample-exit"); await t.wait(200);
  }
};
S["tour-preview"] = {
  db: { mode: "null" }, sizes: [[390, 844]],
  async run(t) {
    const p = t.page; await p.waitForSelector('[data-act="sample"]'); await p.click('[data-act="sample"]'); await t.wait(300);
    for (let i = 0; i < 3; i++) { await p.click("#tour-next"); await t.wait(200); }
    t.equal(await t.text("#tour-next"), "Done", "where nothing can be saved the last step says Done");
    await p.click("#tour-next"); await t.wait(200);
    t.equal(await t.visible("#tour"), false, "Done closes the note"); t.equal(await t.visible("#sample-bar"), true, "the tour goes on");
    t.equal((await t.writes()).length, 0, "no writes");
  }
};

/* ---------- 9. sample preview writes nothing ---------- */
S["sample"] = {
  db: {},
  async run(t) {
    const p = t.page;
    await p.waitForSelector('[data-act="sample"]'); await p.click('[data-act="sample"]'); await t.wait(300);
    t.equal(await t.text("#sample-msg"), "Example numbers. Nothing is saved.", "the line under the tour");
    t.equal(await t.visible("#sample-bar"), true, "banner is up");
    t.check((await p.evaluate(() => document.querySelectorAll("#meals .meal").length)) >= 2, "today has sample meals");
    await t.noOverflow("sample fuel", "#main");
    await t.shot("fuel");
    await p.click("#btn-prev"); await t.wait(200);
    t.check((await p.evaluate(() => document.querySelectorAll("#week .meter i").length)) === 7, "last week renders");
    await t.shot("fuel-last-week");
    await p.click("#btn-next"); await t.wait(150);
    await view(t, "stack");
    await p.click('#supps [data-delta="1"]'); await t.wait(700);
    t.equal(await t.visible("#sample-bar"), true, "banner stays on Stack");
    await t.shot("stack");
    await view(t, "trends"); await t.shot("trends");
    await p.click('[data-range="month"]'); await t.wait(200); await t.shot("trends-month");
    await view(t, "profile"); await t.wait(200);
    /* the sample's today already has a weigh-in, so the first tap asks and the second one logs */
    await p.click("#w-plus"); await p.click("#w-save"); await t.wait(100); await p.click("#w-save"); await t.wait(200);
    t.check(/not saved/.test(await t.text("#w-note")), "logging a weight says it is not saved");
    await p.click('[data-rate="0.05"]'); await t.wait(100);
    const ck = await p.$('[data-checkin="accept"]'); if (ck) { await ck.click(); await t.wait(100); }
    t.equal(await t.visible("#sample-bar"), true, "banner stays on Me");
    await t.shot("profile");
    t.equal((await t.writes()).length, 0, "the sample preview attempted no write at all");
    t.equal(Object.keys(await t.store()).length, 0, "the database is still empty");
    await p.click("#sample-exit"); await t.wait(250);
    t.equal(await t.visible("#sample-bar"), false, "Exit removes the banner");
    t.check(/Chonk/.test(await t.text("#fx-h")) && await t.visible('[data-act="setup"]'), "back on Welcome");
    await t.shot("after-exit");
    /* then a real setup: no sample documents */
    await setup(t, A.gain, {});
    const st = await t.store();
    t.equal(Object.keys(st).map(k => k.split("/")[0]).sort(), ["config", "weights"], "after sample then setup, only config and one weight exist");
    await p.click('[data-act="done"]'); await t.wait(250);
    t.equal(await p.evaluate(() => document.querySelectorAll("#meals .meal").length), 0, "no sample meals in the real app");
    t.check(!/Vitamin D/.test(await t.evaluateText("#supps")), "no sample supplements in the real app");
  }
};

/* ---------- 10. signed-out visitor: db is null ---------- */
S["preview-signed-out"] = {
  db: { mode: "null" },
  async run(t) {
    await t.page.waitForSelector("#fx-h"); await t.wait(100);
    t.equal(await state(t), "preview-signed-out", "state");
    t.equal(await t.visible('[data-act="setup"]'), false, "no Set up button where nothing can be saved");
    t.check(/shared preview/.test(await t.text("#ftux")) && /make your own copy/i.test(await t.text("#ftux")), "says it is the preview and what to do");
    await t.shot("welcome");
    await t.page.click('[data-act="sample"]'); await t.wait(300);
    await t.shot("sample");
    await view(t, "profile"); await t.page.click("#w-save"); await t.wait(100);
    await t.page.click("#sample-exit"); await t.wait(200);
    t.check(await t.visible('[data-act="sample"]'), "back on Welcome");
    t.equal((await t.writes()).length, 0, "no writes");
  }
};
S["preview-no-claude"] = {
  db: { mode: "absent" },
  async run(t) {
    await t.page.waitForSelector("#fx-h"); await t.wait(100);
    t.equal(await state(t), "preview-signed-out", "a page opened outside Claude is a preview");
    await t.shot("welcome");
  }
};

/* ---------- 11. signed-in visitor on the shared page: writes are refused ---------- */
S["visitor-readonly"] = {
  db: { mode: "readonly" },
  async run(t) {
    const p = t.page;
    await p.waitForSelector('[data-act="setup"]', { timeout: 4000 });
    await p.click('[data-act="setup"]'); await t.wait(300);
    t.equal(await state(t), "preview-visitor", "the refused probe marks this as the shared preview");
    t.equal(await curStep(t), null, "no setup question is shown");
    t.check(/This is the shared preview\. Changes aren't saved here\. Make your own copy\./.test(await t.text("#ftux")), "the message shows before any body data is asked for");
    t.equal(await p.evaluate(() => !!document.querySelector('[data-act="setup"]')), false, "Set up is no longer offered");
    t.equal(await p.evaluate(() => !!document.querySelector('[data-act="sample"]')), true, "the sample preview is still offered");
    t.equal((await t.writes()).map(x => x.op + " " + x.path + ":" + x.ok), ["set config/probe:false"], "one refused probe write, nothing else");
    t.equal(Object.keys(await t.store()).length, 0, "database still has 0 documents");
    await t.shot("preview");
  }
};
/* writes start being refused after the probe passed: the refusal is still caught at Save and nothing typed is lost */
S["refused-at-save"] = {
  db: {},
  async run(t) {
    await setup(t, A.gain, { stopAt: "review" });
    await t.page.evaluate(() => window.__fake.setMode("readonly"));
    await t.page.fill("#f-tP", "150");
    await next(t); await t.wait(300);
    t.equal(await curStep(t), "review", "stays on the review");
    t.equal(await t.text("#fx-err"), "This is the shared preview. Changes aren't saved here. Make your own copy.", "exact message");
    t.equal(await t.page.inputValue("#f-tP"), "150", "typed numbers are kept");
    t.equal(await t.page.evaluate(() => document.getElementById("fx-next").disabled), false, "Save can be tried again");
    await t.shot("refused");
    await t.page.click('[data-act="back"]'); await at(t, "zone"); await t.page.click('[data-act="back"]'); await at(t, "daystart");
    for (const s of ["job", "train", "pace", "goal", "sex", "born", "weight"]) { await t.page.click('[data-act="back"]'); await at(t, s); }
    t.equal(await t.page.inputValue("#f-w"), "70", "earlier answers are kept too");
    t.equal(Object.keys(await t.store()).length, 0, "database still has 0 documents");
    const w = await ownWrites(t);
    t.equal(w.map(x => x.op + ":" + x.ok), ["set:false"], "one refused set, nothing before Save");
  }
};
S["save-network-drop"] = {
  db: {},
  async run(t) {
    await setup(t, A.gain, { stopAt: "review" });
    await t.page.evaluate(() => window.__fake.failWrites(1, { code: "unavailable", message: "network error" }));
    await next(t); await t.wait(300);
    t.check(/Not saved\. Check your connection/.test(await t.text("#fx-err")), "a network failure is not called a preview");
    await t.shot("not-saved");
    await next(t); await t.page.waitForSelector("#cp-msg");
    t.check(!!(await t.store())["config/main"], "second try saves");
  }
};

/* ---------- 12. loading: never resolves, slow, failing ---------- */
S["loading-never"] = {
  clock: true,
  db: { mode: "never" },
  async run(t) {
    await t.wait(50);
    t.equal(await state(t), "loading", "loading");
    t.equal(await t.visible(".fx-skel"), true, "skeleton, not Welcome");
    await t.shot("skeleton");
    await t.page.clock.fastForward(9000); await t.wait(50);
    t.equal(await t.visible('[data-act="retry"]'), false, "no retry before 10 s");
    await t.page.clock.fastForward(1500); await t.wait(50);
    t.check(/Still loading/.test(await t.text("#fx-h")) && await t.visible('[data-act="retry"]'), "after 10 s: Still loading, with Retry");
    t.equal(await state(t), "loading", "still not treated as a new user");
    await t.shot("still-loading");
    await t.page.evaluate(() => window.__fake.setMode("ok"));
    await t.page.click('[data-act="retry"]'); await t.page.clock.fastForward(200); await t.wait(100);
    t.equal(await state(t), "first-run", "Retry asks again and gets an answer");
    t.equal(await t.page.evaluate(() => window.__fake.useCalls), 2, "use() was called again");
  }
};
S["loading-slow"] = {
  db: { mode: "slow", delay: 1500 },
  async run(t) {
    await t.wait(700);
    t.equal(await state(t), "loading", "still loading at 0.7 s");
    t.equal(await t.visible('[data-act="setup"]'), false, "no Welcome while loading");
    await t.page.waitForSelector('[data-act="setup"]', { timeout: 4000 });
    t.equal(await state(t), "first-run", "then first run");
  }
};
S["storage-error"] = {
  db: { mode: "reject" },
  async run(t) {
    await t.page.waitForSelector('[data-act="retry"]'); await t.wait(50);
    t.equal(await state(t), "storage-error", "state");
    t.check(/can't be reached/.test(await t.text("#fx-h")), "heading");
    const tx = await t.text("#ftux");
    t.check(/keep logging in chat/.test(tx), "says that chat still works");
    t.check(!/set up chonk/i.test(tx), "and does not point at setup: the visitor may be an existing user whose data did not load");
    await t.shot("error");
  }
};
S["storage-read-error"] = {
  db: { readError: true },
  async run(t) {
    await t.page.waitForSelector('[data-act="retry"]'); await t.wait(50);
    t.equal(await state(t), "storage-error", "a failed read is an error, not a new user");
    t.equal((await ownWrites(t)).length, 0, "nothing written");
  }
};

/* ---------- 13/14/15. setup finished in chat while the page is open ---------- */
const CHAT_CFG = { timezone: "Europe/Berlin", dayStartHour: 0, gymDays: [2, 4], targets: { kcal: 2300, p: 130, c: 290, f: 64 },
  person: { weightKg: 68, heightCm: 172, heightLabel: "172 cm", born: "1992-04-04", sex: "female", goal: "hold", gainRatePct: 0, proteinPerKg: 1.6, activity: 1.375 },
  notes: "", slots: [], supplements: [], refs: {}, theme: { appName: "chonk", petName: "Chonk", animal: "cat", palette: "coral" },
  units: { weight: "kg", height: "cm", energy: "kcal" }, setup: { by: "chat", at: new Date().toISOString(), version: 1, gate: [], mode: "full" } };
S["chat-finishes-first"] = {
  db: {},
  async run(t) {
    await setup(t, A.gain, { stopAt: "goal" });
    await t.page.evaluate(c => window.__fake.externalSet("config/main", c), CHAT_CFG);
    await t.wait(300);
    t.equal(await layer(t), null, "the page moves to Home");
    t.equal(await state(t), "ready", "ready");
    t.check(/set up while this page was open/.test(await t.text("#status")), "and says what happened");
    t.equal((await ownWrites(t)).length, 0, "the page wrote nothing");
    t.equal((await t.store())["config/main"].targets.kcal, 2300, "chat's settings stand");
    await t.shot("home");
  }
};
S["race-at-save"] = {
  db: { readDelay: 60 },
  async run(t) {
    await setup(t, A.gain, { stopAt: "review" });
    /* chat writes and the user taps Save in the same instant */
    await t.page.evaluate(c => { window.__store["config/main"] = c; document.getElementById("fx-next").click(); }, CHAT_CFG);
    await t.wait(500);
    t.equal((await ownWrites(t)).length, 0, "race guard: the page re-read, saw settings, and wrote nothing");
    t.equal((await t.store())["config/main"].setup.by, "chat", "one config, chat's");
    t.equal(await layer(t), null, "loaded and showing Home");
    t.equal(Object.keys(await t.store()).length, 1, "no stray weigh-in");
  }
};
S["abandon-and-reload"] = {
  db: {},
  async run(t) {
    await setup(t, A.gain, { stopAt: "goal" });
    t.equal((await ownWrites(t)).length, 0, "nothing is written before Save");
    t.equal(Object.keys(await t.store()).length, 0, "no partial config");
    await t.page.reload(); await t.page.waitForSelector('[data-act="setup"]');
    t.equal(Object.keys(await t.store()).length, 0, "still nothing after reload");
    t.equal(await state(t), "first-run", "reload starts at Welcome again");
  }
};
/* changing units after typing converts what was typed; hold has no pace step */
S["units-switch-mid-setup"] = {
  db: {},
  async run(t) {
    const p = t.page;
    await setup(t, A.hold, { stopAt: "born" });
    for (const s of ["weight", "height", "units"]) { await p.click('[data-act="back"]'); await at(t, s); }
    await p.check('input[name="uW"][value="lb"]'); await p.check('input[name="uH"][value="ft"]'); await next(t); await at(t, "height");
    t.equal([await p.inputValue("#f-hFt"), await p.inputValue("#f-hIn")], ["5", "5"], "165 cm becomes 5 ft 5 in");
    await next(t); await at(t, "weight");
    t.equal(await p.inputValue("#f-w"), "132.3", "60 kg becomes 132.3 lb");
    await t.shot("weight-lb");
    await next(t); await at(t, "born"); await next(t); await at(t, "sex"); await p.check('input[name="sex"][value="female"]'); await next(t);
    await at(t, "goal"); await p.check('input[name="goal"][value="hold"]'); await next(t);
    t.equal(await curStep(t), "train", "hold skips the pace step");
    t.check(/of 12/.test(await t.text("#fx-count")), "and the step count says 12");
    t.equal((await ownWrites(t)).length, 0, "still nothing written");
  }
};
S["zone-not-detected"] = {
  sizes: [[390, 844]],
  db: {},
  async before(page) { await page.addInitScript(() => { const o = Intl.DateTimeFormat.prototype.resolvedOptions; Intl.DateTimeFormat.prototype.resolvedOptions = function () { const r = o.call(this); r.timeZone = undefined; return r; }; }); },
  async run(t) {
    await setup(t, A.gain, { stopAt: "zone" });
    t.check(/Which time zone are you in\?/.test(await t.text("#fx-h")), "asks instead of confirming");
    await next(t);
    t.equal(await curStep(t), "zone", "a zone is required");
    t.check(/Choose a time zone/.test(await t.text("#fx-err")), "and says so");
    await t.shot("zone-ask");
    await t.page.selectOption("#f-tzPick", "America/Toronto"); await next(t); await at(t, "review"); await next(t); await t.page.waitForSelector("#cp-msg");
    t.equal((await t.store())["config/main"].timezone, "America/Toronto", "the picked zone is saved");
  }
};

/* an unfinished record (no calorie target) counts as first run, and is completed, not wiped */
S["unfinished-config"] = {
  db: { docs: { "config/main": { timezone: "", dayStartHour: 0, targets: { kcal: 0, p: 0, c: 0, f: 0 }, person: {}, theme: { appName: "chonk", petName: "Biscuit", animal: "cat", palette: "lime" }, supplements: [{ id: "zinc", name: "Zinc", dose: "1 tablet", slot: "am" }], slots: [{ id: "am", label: "Morning", time: "08:00" }] } } },
  async run(t) {
    await t.page.waitForSelector('[data-act="setup"]');
    t.equal(await state(t), "first-run", "kcal 0 is first run");
    await t.shot("welcome-unfinished");
    await setup(t, A.gain, {});
    const cfg = (await t.store())["config/main"];
    t.equal([cfg.theme.appName, cfg.theme.palette, cfg.supplements.length, cfg.targets.kcal > 0], ["chonk", "lime", 1, true], "app name, saved palette name and supplements kept, targets added");
    t.equal(["petName", "animal", "emoji"].filter(k => k in cfg.theme), [], "the character fields of older versions are not written back");
  }
};

/* the file as it is in the repository, before the address is filled in: no broken link is shown */
S["connect-no-address"] = {
  repo: "OWNER/chonk",          /* the tag as it is before publishing: no address may be shown */
  db: { seed: "setup" },
  async run(t) {
    await t.page.waitForSelector('[data-home="meal"]'); await t.page.click('[data-home="meal"]'); await t.wait(100);
    const txt = await t.text("#ftux");
    t.check(!/OWNER/.test(txt) && !/github\.com/.test(txt), "no placeholder address on screen");
    t.check(/Customize > Skills/.test(txt) && /chonk-skill\.zip/.test(txt), "install steps are still there");
    t.check(await t.visible('[data-copy="cp-msg"]'), "the first message can still be copied");
    await t.shot("connect");
  }
};

/* kJ, a day that starts at 6 AM, and a time zone picked by hand */
S["setup-kj-night-shift"] = {
  db: {},
  async run(t) {
    const a = Object.assign({}, A.gain, { unitE: "kJ", late: 6, zone: "Australia/Sydney", days: [1, 2, 3, 4, 5, 6], pace: 0.15 });
    await setup(t, a, { shots: true, stopAt: "review" });
    const e = expected(a);
    t.equal(await t.page.inputValue("#f-tK"), String(Math.round(e.targets.kcal * KJ / 10) * 10), "the review shows energy in kJ, rounded to 10");
    t.check(/kJ/.test(await t.text("#ftux")) && !/kcal/.test(await t.text("#ftux")), "no kcal on a kJ review");
    await next(t); await t.page.waitForSelector("#cp-msg");
    const st = await t.store(), cfg = st["config/main"];
    checkConfig(t, cfg, a, "kJ");
    t.equal([cfg.dayStartHour, cfg.timezone, cfg.person.activity], [6, "Australia/Sydney", 1.725], "day start, zone, six days");
    const want = await t.page.evaluate(() => new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Sydney", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(Date.now() - 6 * 3600e3)));
    t.equal(Object.keys(st).filter(k => k.startsWith("weights/")), ["weights/" + want], "the first weigh-in is filed under the user's own day");
    await t.page.click('[data-act="to-widget"]'); await t.wait(80);
    t.check(/Show energy in kJ: multiply the kcal values by 4\.184 and write kJ in place of kcal\./.test(await t.text("#cp-widget")), "the widget request adds the kJ sentence");
    await t.page.click('[data-act="done"]'); await t.wait(200);
    t.check(/You seem to be in Europe\/Berlin\. Keep Australia\/Sydney or switch\?/.test(await t.text("#home-top")), "zone prompt, since the device is elsewhere");
    await t.shot("home");
    await t.page.click('[data-zone="keep"]'); await t.wait(100);
    t.equal(await t.visible("#home-top .prompt"), false, "Keep is remembered");
    t.equal((await t.store())["config/main"].timezone, "Australia/Sydney", "and writes nothing");
  }
};

/* ---------- snapshot mode ---------- */
S["snapshot"] = {
  noHarness: true,
  embed: { exportedAt: "2026-01-05 09:00", docs: {
    "config/main": { dayStartHour: 0, gymDays: [1, 3, 5], targets: { kcal: 2600, p: 140, c: 340, f: 72 }, person: { weightKg: 70, heightCm: 175, heightLabel: "175 cm", born: "1995-01-01", sex: "male", goal: "Steady gain", gainRatePct: 0.4, proteinPerKg: 2, activity: 1.55 }, slots: [], supplements: [], refs: {} } } },
  async run(t) {
    await t.wait(300);
    t.equal(await state(t), "snapshot", "state");
    t.equal(await layer(t), null, "no setup in a snapshot");
    t.check(/Snapshot from 2026-01-05/.test(await t.text("#status")), "snapshot note");
    await t.shot("fuel");
  }
};
S["snapshot-empty"] = {
  noHarness: true,
  embed: { exportedAt: "", docs: {} },
  async run(t) {
    await t.wait(300);
    t.equal(await state(t), "snapshot", "a snapshot without settings still shows the app, with no setup");
    await view(t, "profile");
    t.check(/Not set up yet/.test(await t.text("#profile-a")), "Me hides the goal and target controls until setup exists");
    t.equal(await t.page.evaluate(() => document.querySelectorAll("[data-rate],[data-checkin]").length), 0, "no stepper, no check-in buttons");
    await t.shot("profile");
  }
};

/* ---------- units everywhere, for an existing user ---------- */
S["units-lb-kj"] = {
  locale: "en-US",
  db: { seed: "existing", seedConfig: { units: { weight: "lb", height: "ft", energy: "kJ" }, person: { goal: "gain" } } },
  async run(t) {
    await t.page.waitForFunction(() => document.documentElement.getAttribute("data-state") === "ready"); await t.wait(300);
    const fuel = await t.text("#main");
    t.check(/kJ/.test(fuel) && !/kcal/.test(fuel), "Fuel shows kJ, no kcal");
    await t.shot("fuel");
    await view(t, "stack"); t.check(!/kcal/.test(await t.text("#supps")), "Stack shows kJ"); await t.shot("stack");
    await view(t, "trends"); t.check(!/kcal/.test(await t.text('[data-view="trends"]')), "Trends shows kJ"); await t.shot("trends");
    await t.page.click('[data-detail-go="w"]'); await t.wait(200); await t.shot("trends-weight");
    t.check(/Scale lb/.test(await t.evaluateText("#tbl-main")), "weight table in lb");
    await view(t, "profile"); await t.wait(200);
    const me = await t.text('[data-view="profile"]');
    t.check(!/kcal/.test(me) && !/\bkg\b/.test(me) && /5 ft 9 in/.test(me) && /g per lb/.test(me), "Me shows lb, ft and kJ only");
    t.equal(await t.text("#w-unit"), "lb", "ruler unit");
    t.equal(await t.page.getAttribute("#ruler", "aria-valuemax"), "772", "ruler reaches 350 kg in lb");
    await t.shot("profile");
  }
};
S["units-extremes"] = {
  db: {},
  async run(t) {
    for (const [w, cm] of [[40, 150], [180, 210]]) {
      const a = Object.assign({}, A.gain, { weight: w, cm: cm, goal: "hold" });
      await setup(t, a, { overflow: true });
      const cfg = (await t.store())["config/main"];
      checkConfig(t, cfg, a, w + " kg");
      await t.page.click('[data-act="done"]'); await t.wait(200);
      await view(t, "profile"); await t.wait(200);
      t.equal(await t.page.inputValue("#w-val"), w.toFixed(1), "ruler shows " + w);
      await t.noOverflow("profile " + w, "#main");
      await t.shot("profile-" + w + "kg");
      await t.page.evaluate(() => { window.__fake.externalDelete("config/main"); Object.keys(window.__store).forEach(k => delete window.__store[k]); window.__writes.length = 0; });
      await t.page.reload();
    }
  }
};

/* ---------- the rate stepper for an existing loss goal ---------- */
S["stepper-signs"] = {
  db: { seed: "setup", seedConfig: { person: { goal: "lose", gainRatePct: -0.05, proteinPerKg: 2.2 } } },
  async run(t) {
    const p = t.page, rate = async () => (await t.store())["config/main"].person;
    await p.waitForFunction(() => document.documentElement.getAttribute("data-state") === "ready");
    await view(t, "profile");
    await p.click('[data-rate="0.05"]'); await t.wait(150);
    t.equal([(await rate()).gainRatePct, (await rate()).goal, (await rate()).proteinPerKg], [0, "hold", 1.6], "reaching zero becomes hold, protein 1.6");
    /* leaving zero turns the goal into gaining: the first tap asks, the second one saves */
    await p.click('[data-rate="0.05"]'); await t.wait(150);
    t.equal([(await rate()).gainRatePct, (await rate()).goal], [0, "hold"], "the first tap past zero saves nothing");
    t.check(/sets a weekly gain\. Tap \+ again to confirm/.test(await t.text("#profile-a")), "and asks to confirm the new direction");
    await p.click('[data-rate="0.05"]'); await t.wait(150);
    t.equal([(await rate()).gainRatePct, (await rate()).goal, (await rate()).proteinPerKg], [0.05, "gain", 2], "above zero becomes gain, protein 2.0");
    t.check(await p.evaluate(() => document.activeElement && document.activeElement.getAttribute("data-rate") === "0.05"), "the plus button keeps focus across the redraw");
    for (let i = 0; i < 22; i++) { if (await p.isDisabled('[data-rate="0.05"]')) break; await p.click('[data-rate="0.05"]'); await t.wait(80); }
    t.equal(await p.isDisabled('[data-rate="0.05"]'), true, "plus is disabled at the limit");
    t.equal((await rate()).gainRatePct, 1, "stops at +1");
  }
};
S["stepper-bmi-guard"] = {
  db: { seed: "setup", seedConfig: { person: { weightKg: 53, heightCm: 175, goal: "hold", gainRatePct: 0, proteinPerKg: 1.6 } }, docs: {} },
  async run(t) {
    const p = t.page;
    await p.waitForFunction(() => document.documentElement.getAttribute("data-state") === "ready");
    await p.evaluate(() => { const d = window.__fake.ymd(0); window.__fake.externalSet("weights/" + d, { date: d, kg: 53 }); });
    await view(t, "profile"); await t.wait(200);
    await p.click('[data-rate="-0.05"]'); await t.wait(150);
    t.equal((await t.store())["config/main"].person.gainRatePct, 0, "no loss rate when BMI is under 18.5");
    t.check(/BMI is under 18\.5/.test(await t.text("#profile-a")), "and the page says why");
    await t.shot("guard");
  }
};

/* ---------- time zone: saved zone differs from the device ---------- */
S["zone-prompt"] = {
  tz: "Asia/Tokyo",
  db: { seed: "setup", seedConfig: { timezone: "Europe/Berlin", dayStartHour: 6 } },
  async run(t) {
    const p = t.page;
    await p.waitForFunction(() => document.documentElement.getAttribute("data-state") === "ready"); await t.wait(200);
    t.check(/You seem to be in Asia\/Tokyo\. Keep Europe\/Berlin or switch\?/.test(await t.text("#home-top")), "one-line prompt");
    const want = await p.evaluate(() => { const d = new Date(Date.now() - 6 * 3600e3); const f = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit" }); return f.format(d); });
    t.equal(await p.evaluate(() => document.querySelector("#week .is-today").getAttribute("data-day")), want, "today follows the saved zone and day start, not the device");
    await t.shot("prompt");
    await p.click('[data-zone="switch"]'); await t.wait(200);
    t.equal((await t.store())["config/main"].timezone, "Asia/Tokyo", "Switch saves the device zone");
    t.equal(await t.visible("#home-top .prompt"), false, "prompt gone");
  }
};

/* ---------- keyboard and accessibility ---------- */
S["keyboard-a11y"] = {
  db: {},
  async run(t) {
    const p = t.page;
    await p.waitForSelector('[data-act="setup"]');
    t.equal(await p.getAttribute("#status", "role"), "status", "#status has role=status");
    t.check(/viewport-fit=cover/.test(await p.getAttribute('meta[name="viewport"]', "content")), "viewport-fit=cover for safe areas");
    t.equal(await p.title(), "Chonk: Calorie & Macro Tracker", "public title");
    t.check(/^Chonk: Calorie &(amp;)? Macro Tracker/.test(await p.getAttribute('meta[name="claude:search"]', "content")), "search description leads with the public name");
    t.equal(await p.evaluate(() => document.getElementById("shell").hasAttribute("inert")), true, "the app behind the layer is inert");
    const audit = () => p.evaluate(() => {
      const root = document.getElementById("ftux"), out = [];
      root.querySelectorAll("input,select,textarea").forEach(el => {
        const lab = el.labels && el.labels.length ? el.labels[0].innerText.trim() : (el.getAttribute("aria-label") || "");
        if (!lab) out.push("no label: " + (el.name || el.id));
      });
      root.querySelectorAll("button,label.opt,.segr label,.chips label,.inp,summary").forEach(el => {
        const r = el.getBoundingClientRect();
        if (r.width && (r.height < 43.5 || r.width < 43.5)) out.push("small target " + Math.round(r.width) + "x" + Math.round(r.height) + ": " + (el.innerText || el.className).trim().slice(0, 30));
      });
      const h = root.querySelectorAll("h1"); if (h.length !== 1) out.push("headings: " + h.length);
      return out;
    });
    t.equal(await audit(), [], "welcome: labels and 44 px targets");
    /* the whole form by keyboard: Space picks, Enter submits */
    await p.focus('[data-act="setup"]'); await p.keyboard.press("Enter"); await at(t, "safety");
    t.equal(await audit(), [], "safety: labels and targets");
    await p.keyboard.press("Enter"); await t.wait(50);
    t.equal(await curStep(t), "safety", "Enter with nothing ticked does not pass");
    t.check(/Tick what applies/.test(await t.text("#fx-err")) && (await p.getAttribute("#fx-err", "role")) === "alert", "the error is announced");
    await t.shot("error-safety");
    await p.focus('input[name="gate"][value="none"]'); await p.keyboard.press("Space"); await p.keyboard.press("Enter"); await at(t, "units");
    t.equal(await audit(), [], "units: labels and targets");
    await p.focus('input[name="uW"]'); await t.shot("focus-ring");
    await p.keyboard.press("Enter"); await at(t, "height");
    t.equal(await audit(), [], "height");
    await p.keyboard.press("Enter"); await t.wait(50);
    t.check(/between 100 and 250/.test(await t.text("#fx-err")), "empty height is refused");
    t.equal(await p.evaluate(() => document.activeElement.id), "f-hCm", "focus goes to the field");
    t.equal(await p.getAttribute("#f-hCm", "aria-invalid"), "true", "field marked invalid");
    await t.shot("error-height");
    await p.keyboard.type("175"); await p.keyboard.press("Enter"); await at(t, "weight");
    await p.focus("#f-w"); await p.keyboard.type("70,5"); await p.keyboard.press("Enter"); await at(t, "born");
    t.equal(await audit(), [], "born");
    await p.focus("#f-bD"); await p.keyboard.type("31"); await p.selectOption("#f-bM", "2"); await p.focus("#f-bY"); await p.keyboard.type("1990"); await p.keyboard.press("Enter"); await t.wait(50);
    t.check(/real date/.test(await t.text("#fx-err")), "31 February is refused");
    await p.fill("#f-bD", "15"); await p.focus("#f-bY"); await p.keyboard.press("Enter"); await at(t, "sex");
    t.equal(await audit(), [], "sex");
    await p.keyboard.press("Enter"); await t.wait(50); t.equal(await curStep(t), "sex", "sex is required");
    await p.focus('input[name="sex"][value="male"]'); await p.keyboard.press("Space"); await p.keyboard.press("Enter"); await at(t, "goal");
    await p.focus('input[name="goal"][value="gain"]'); await p.keyboard.press("Space"); await p.keyboard.press("Enter"); await at(t, "pace");
    t.equal(await audit(), [], "pace");
    t.equal(await p.evaluate(() => document.querySelector('[name="pace"]:checked').value), "0.4", "moderate is preselected");
    await p.focus('input[name="pace"]:checked'); await p.keyboard.press("Enter"); await at(t, "train");
    t.equal(await audit(), [], "train");
    await p.focus('input[name="days"][value="1"]'); await p.keyboard.press("Space"); await p.keyboard.press("Enter"); await at(t, "job");
    await p.focus('input[name="job"]:checked'); await p.keyboard.press("Enter"); await at(t, "daystart");
    t.equal(await audit(), [], "daystart");
    await p.focus('input[name="late"]:checked'); await p.keyboard.press("Enter"); await at(t, "zone");
    t.equal(await audit(), [], "zone");
    await p.focus('input[name="tzOk"]:checked'); await p.keyboard.press("Enter"); await at(t, "review");
    t.equal(await audit(), [], "review");
    await p.focus("#f-tK"); await p.keyboard.press("Enter"); await p.waitForSelector("#cp-msg");
    t.equal(await audit(), [], "connect");
    const cfg = (await t.store())["config/main"];
    t.equal(cfg.person.weightKg, 70.5, "a decimal comma is read as a decimal");
    await p.click('[data-act="to-widget"]'); await t.wait(60);
    t.equal(await audit(), [], "widget");
    await p.click('[data-act="done"]'); await t.wait(150);
    t.equal(await p.evaluate(() => document.activeElement.id), "title", "closing moves focus to the app's heading");
    t.equal(await p.evaluate(() => document.getElementById("shell").hasAttribute("inert")), false, "the app is usable again");
    /* app targets */
    const small = await p.evaluate(() => [].filter.call(document.querySelectorAll("#shell button"), b => { const r = b.getBoundingClientRect(); return r.width && (r.height < 43.5 || r.width < 43.5); }).map(b => (b.getAttribute("aria-label") || b.innerText).slice(0, 30)));
    t.equal(small, [], "app buttons are at least 44 px");
  }
};

/* ---------- clipboard refused, localStorage throwing ---------- */
S["clipboard-refused"] = {
  clipboard: false,
  db: { seed: "setup" },
  async before(page) { await page.addInitScript(() => { Object.defineProperty(navigator, "clipboard", { value: { writeText: () => Promise.reject(new Error("denied")) }, configurable: true }); document.execCommand = () => false; }); },
  async run(t) {
    await t.page.waitForSelector('[data-home="meal"]'); await t.page.click('[data-home="meal"]'); await t.wait(100);
    await t.page.click('[data-copy="cp-msg"]'); await t.wait(150);
    t.check(/Select the text above/.test(await t.text('[data-copy="cp-msg"]')), "says to copy by hand");
    t.check((await t.page.evaluate(() => String(window.getSelection()))).startsWith("Use Chonk."), "and selects the text");
    await t.shot("fallback");
  }
};
S["localstorage-throws"] = {
  db: { seed: "setup" },
  async before(page) { await page.addInitScript(() => { Object.defineProperty(window, "localStorage", { get() { throw new Error("blocked"); }, configurable: true }); }); },
  async run(t) {
    await t.page.waitForSelector('[data-home="dismiss"]');
    await t.page.click('[data-home="dismiss"]'); await t.wait(100);
    t.equal(await t.visible("#home-top .chk-row"), false, "dismiss still works for this visit");
    await t.page.click("#btn-theme"); await t.wait(50);
    t.equal(await t.page.evaluate(() => document.documentElement.getAttribute("data-theme")), "dark", "appearance toggle still works");
  }
};

/* ---------- looks: the six palettes in both appearances, other sizes, a custom theme ---------- */
/* protein, carbs, fats: dark, then light. Written out here, not read from the page. */
const PAL = {
  sunset: ["#FF6B57", "#FFC24D", "#F3D9C2", "#E2452F", "#D9960A", "#B98F6B"],
  orchard: ["#86D162", "#EDB94A", "#EFE2AE", "#3E9A2B", "#C98A0C", "#B09A4A"],
  matcha: ["#A8D672", "#C99A6B", "#EFE6D2", "#5C8F2A", "#9A6A3A", "#B3A27A"],
  berry: ["#F0568C", "#FFB27A", "#F6D6DC", "#D42E6B", "#D9772E", "#C28A98"],
  grape: ["#9B7BFF", "#F28BD0", "#D9CFFA", "#6B45E0", "#D94FA6", "#9C8CD9"],
  lagoon: ["#3DD6C3", "#6AA8FF", "#CDE6F5", "#0E9E8C", "#2F73D9", "#7FA6BF"]
};
const GROUND = {
  dark: { bg: "#0B0B0D", cell: "#1C1C1E", label: "#FFFFFF", "label-2": "#9A9AA0", sep: "#2E2E32" },
  light: { bg: "#F3F2ED", cell: "#FFFFFF", label: "#17171A", "label-2": "#6B6B70", sep: "#E6E4DC" }
};
const hexRgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const lumOf = c => { const v = c.map(x => { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
const contrast = (a, b) => { const x = lumOf(a), y = lumOf(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const near = (a, b) => !!a && !!b && a.every((x, i) => Math.abs(x - b[i]) <= 1);
/* In the page: a CSS colour as [r, g, b, a], a custom property of the root, and for an element the colour its text is
   painted in with the colour behind it (every background up the tree, laid over the page colour). */
const PAGE_TOOLS = () => {
  const c = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  const rgba = v => { c.clearRect(0, 0, 1, 1); c.fillStyle = "#000"; c.fillStyle = v; c.fillRect(0, 0, 1, 1); return [...c.getImageData(0, 0, 1, 1).data]; };
  const tok = n => getComputedStyle(document.documentElement).getPropertyValue("--" + n).trim();
  const behind = el => {
    const chain = []; for (let n = el; n && n.nodeType === 1; n = n.parentNode) chain.unshift(n);
    let back = rgba(tok("bg")).slice(0, 3);
    chain.forEach(n => { const b = rgba(getComputedStyle(n).backgroundColor), a = b[3] / 255; back = back.map((x, i) => a * b[i] + (1 - a) * x); });
    return back;
  };
  const painted = sel => {
    const el = [...document.querySelectorAll(sel)].find(e => e.getClientRects().length); if (!el) return null;
    const back = behind(el.parentNode), own = rgba(getComputedStyle(el).backgroundColor), oa = own[3] / 255, under = back.map((x, i) => oa * own[i] + (1 - oa) * x);
    const tc = rgba(getComputedStyle(el).color), ta = tc[3] / 255;
    return { text: tc.slice(0, 3).map((x, i) => Math.round(ta * x + (1 - ta) * under[i])), back: under.map(Math.round), px: parseFloat(getComputedStyle(el).fontSize) };
  };
  window.__look = { rgba, tok, painted };
};
const tools = t => t.page.evaluate(PAGE_TOOLS);
const token = (t, n) => t.page.evaluate(k => window.__look.tok(k), n);
const paintedAt = (t, sel) => t.page.evaluate(s => window.__look.painted(s), sel);
const cssRgb = (t, sel, prop) => t.page.evaluate(([s, p]) => { const e = [...document.querySelectorAll(s)].find(x => x.getClientRects().length); return e ? window.__look.rgba(getComputedStyle(e)[p]).slice(0, 3) : null; }, [sel, prop]);
/* small text on screen must read 4.5:1 against what is painted behind it */
async function readable(t, label, sels) {
  for (const sel of sels) {
    const q = await paintedAt(t, sel);
    if (!t.check(!!q, label + ": " + sel + " is on screen")) continue;
    const r = contrast(q.text, q.back);
    t.check(r >= 4.5, label + ": " + sel + " reads " + r.toFixed(2) + ":1, at least 4.5:1 is needed");
  }
}
for (const pal of Object.keys(PAL)) {
  for (const dark of [false, true]) {
    S["palette-" + pal + (dark ? "-dark" : "")] = {
      dark, db: { seed: "existing", seedConfig: { theme: { palette: pal }, setup: { by: "chat", at: new Date().toISOString(), version: 1, gate: [], mode: "full" } } },
      async run(t) {
        const p = t.page, mode = dark ? "dark" : "light", G = GROUND[mode], want = PAL[pal].slice(dark ? 0 : 3, dark ? 3 : 6), tag = pal + ", " + mode;
        await p.waitForFunction(() => document.documentElement.getAttribute("data-state") === "ready"); await t.wait(300);
        await tools(t);
        t.equal(await p.evaluate(() => document.documentElement.getAttribute("data-palette")), pal, tag + ": the saved palette is the one applied");
        /* the three macro colours, and the neutral ground that is the same for every palette */
        t.equal([await token(t, "p"), await token(t, "c"), await token(t, "f")].map(v => v.toUpperCase()), want, tag + ": protein, carbs and fats colours");
        for (const k of Object.keys(G)) t.equal((await token(t, k)).toUpperCase(), G[k], tag + ": ground colour --" + k);
        /* where the colours are used: the ring's tracks and fills, the legend dots, the week strip */
        for (const [i, k] of ["p", "c", "f"].entries()) {
          t.check(near(await cssRgb(t, '#totals .ring .rt[data-k="' + k + '"]', "stroke"), hexRgb(want[i])), tag + ": the " + k + " track of the ring is in its colour");
          t.check(near(await cssRgb(t, "#totals .lg:nth-child(" + (i + 1) + ") i", "backgroundColor"), hexRgb(want[i])), tag + ": the " + k + " legend dot is in its colour");
        }
        t.check(near(await cssRgb(t, '#totals .ring .rf[data-k="p"]', "stroke"), hexRgb(want[0])), tag + ": the protein fill of the ring is in the protein colour");
        t.check(near(await cssRgb(t, "#week .day .meter i", "backgroundColor"), hexRgb(want[0])), tag + ": the week-strip bars use the protein colour");
        /* the active section and primary buttons: ink fill, page-coloured text, whatever the palette */
        const nav = t.mobile ? ".tab" : ".side-item";
        const on = await paintedAt(t, nav + '[aria-current="page"]');
        t.check(near(on.back, hexRgb(G.label)) && near(on.text, hexRgb(G.bg)), tag + ": the active section is an ink pill with page-coloured text " + JSON.stringify(on));
        /* nothing decorative: no gradient, no blur, no glow */
        const fx = await p.evaluate(() => [...document.querySelectorAll("body,.topbar,.tabbar,.sidebar,.card,.tab,.side-item,.day .dn,.icon-btn,.btn-primary,.next")].filter(e => {
          const s = getComputedStyle(e); return s.backgroundImage !== "none" || (s.backdropFilter && s.backdropFilter !== "none") || s.filter !== "none"; }).map(e => e.className));
        t.equal(fx, [], tag + ": no gradient, glow or blur on the shell or the cards");
        /* text contrast. The macro colours as text tokens against the page and against a card. */
        for (const k of ["p", "c", "f"]) {
          const tx = hexRgb(await token(t, k + "-text")), r = Math.min(contrast(tx, hexRgb(G.bg)), contrast(tx, hexRgb(G.cell)));
          t.check(r >= 4.5, tag + ": --" + k + "-text reads " + r.toFixed(2) + ":1 on the page and on a card");
        }
        t.check(contrast(hexRgb(G["label-2"]), hexRgb(G.bg)) >= 4.5 && contrast(hexRgb(G["label-2"]), hexRgb(G.cell)) >= 4.5, tag + ": secondary text reads 4.5:1 on the page and on a card");
        await readable(t, tag + ", Fuel", [".top .sub", "#week .day .wd", "#week .day.sel .dn", "#totals .lg .ln", "#totals .lg .lv", "#totals .lg .lv b", "#totals .ring-c b", "#totals .ring-c span", "#totals .coach .line", "#totals .coach .s",
          "#h-meals", "#meal-count", "#meals .meal .n", "#meals .meal .m", "#meals .meal .m b.p", "#meals .meal .m b.c", "#meals .meal .m b.f", "#meals .meal .k small", nav + '[aria-current="page"]', nav + ':not([aria-current])']);
        await t.shot("fuel");
        /* Stack: a ticked circle is the protein colour, and its tick stands out from it (3:1, it is not text) */
        await view(t, "stack"); await p.click('#supps [data-supp="creatine"][data-delta="1"]'); await t.wait(700);
        t.check(near(await cssRgb(t, "#supps .ck.on i", "backgroundColor"), hexRgb(want[0])), tag + ": a ticked supplement is in the protein colour");
        const tick = contrast(await cssRgb(t, "#supps .ck.on i", "color"), hexRgb(want[0]));
        t.check(tick >= 3, tag + ": the tick stands out from its circle (" + tick.toFixed(2) + ":1)");
        t.check(near(await cssRgb(t, "#stack-hero .segs i.on", "backgroundColor"), hexRgb(want[0])), tag + ": the stack card's segments use the protein colour");
        await readable(t, tag + ", Stack", ["#stack-hero .card-head .h", "#stack-hero .card-head > span", "#stack-hero .stack-s", "#supps .slot-name span", "#supps .supp .n", "#supps .supp .d", "#supps .stepper .count", "#actives .act .s", "#explain .ex .so", "#explain .ex .ev"]);
        if (pal === "sunset" || pal === "orchard") await t.shot("stack");
        /* Trends: bars in the protein colour, the weight line in the carbs colour */
        await view(t, "trends"); await t.wait(300);
        t.check(near(await cssRgb(t, "#ch-main rect.col", "fill"), hexRgb(want[0])), tag + ": chart bars use the protein colour");
        const seg = await paintedAt(t, '.seg button[aria-pressed="true"]');
        t.check(near(seg.back, hexRgb(G.label)) && near(seg.text, hexRgb(G.bg)), tag + ": the chosen range is an ink pill");
        await readable(t, tag + ", Trends", ['.seg button[aria-pressed="true"]', '.seg button[aria-pressed="false"]', "#h-detail", "#detail-unit", "#h-range", "#range-tag", "#tiles-main .t-title", "#tiles-main .t-val", "#tiles-main .t-val small", "#tiles-habits .t-sub", "#t-legend-note"]);
        const axis = await p.evaluate(() => { const e = document.querySelector("#ch-main svg text"); return window.__look.rgba(getComputedStyle(e).fill).slice(0, 3); });
        t.check(contrast(axis, hexRgb(G.cell)) >= 4.5, tag + ": chart labels read 4.5:1 on the card");
        if (pal === "sunset" || pal === "orchard") await t.shot("trends");
        await p.click('[data-detail-go="w"]'); await t.wait(300);
        t.check(near(await cssRgb(t, "#ch-main .wline", "stroke"), hexRgb(want[1])), tag + ": the weight line uses the carbs colour");
        /* Me: the bar of the daily targets is split in the three colours, and the save button is an ink pill */
        await view(t, "profile"); await t.wait(300);
        const bar = await p.evaluate(() => [...document.querySelectorAll("#profile-top .mbar i")].map(e => window.__look.rgba(getComputedStyle(e).backgroundColor).slice(0, 3)));
        t.check(bar.length === 3 && bar.every((c, i) => near(c, hexRgb(want[i]))), tag + ": the targets bar is protein, carbs, fats " + JSON.stringify(bar));
        const btn = await paintedAt(t, "#w-save");
        t.check(near(btn.back, hexRgb(G.label)) && near(btn.text, hexRgb(G.bg)), tag + ": the primary button is an ink pill with page-coloured text");
        await readable(t, tag + ", Me", ["#profile-top .t-title", "#profile-top .t-val small", "#profile-top .t-sub", "#profile-top .big-num small", "#profile-top .mrow", "#profile-top .tg-s", "#h-wlog", "#wlog-day", "#w-unit", "#profile-a .row .k", "#profile-a .row .v", "#profile-b .row .v", "#profile-b .group-note", "#w-save", ".btn-quiet"]);
        if (pal === "sunset" || pal === "orchard") await t.shot("profile");
        await t.noOverflow(tag, "#shell");
      }
    };
  }
}
/* text contrast of the first-run screens and their errors, for every palette, in both appearances */
for (const dark of [false, true]) {
  S["contrast-first-run" + (dark ? "-dark" : "")] = {
    dark, sizes: [[390, 844]], db: {},
    async run(t) {
      const p = t.page, tag = "first run, " + (dark ? "dark" : "light");
      await p.waitForSelector('[data-act="setup"]'); await tools(t);
      await readable(t, tag + ", welcome", ["#fx-h", ".fx-lead", ".demo-cap", ".demo-leg .v", ".demo-rc span", ".demo-meal .k", '[data-act="setup"]', '[data-act="sample"]', ".fx-legal"]);
      await p.click('[data-act="setup"]'); await at(t, "safety");
      await p.check('input[name="gate"][value="none"]');
      const mk = await p.evaluate(() => { const e = document.querySelector('.opt input:checked ~ .mk'), s = getComputedStyle(e); return [window.__look.rgba(s.backgroundColor).slice(0, 3), window.__look.rgba(s.color).slice(0, 3), window.__look.rgba(window.__look.tok("p")).slice(0, 3)]; });
      t.check(near(mk[0], mk[2]) && contrast(mk[0], mk[1]) >= 3, tag + ": a ticked choice is the protein colour with a tick that stands out " + JSON.stringify(mk));
      await readable(t, tag + ", safety", ["#fx-count", "#fx-h", ".fx-lead", ".opt .ot", '[data-act="back"]', "#fx-next"]);
      await next(t); await at(t, "units");
      await readable(t, tag + ", units", [".fgroup legend", ".segr input:checked + span", ".segr input:not(:checked) + span"]);
      await next(t); await at(t, "height"); await next(t); await t.wait(80);
      await readable(t, tag + ", height error", ["#fx-err", ".fld", ".inp .sfx"]);
    }
  };
}
S["dark-first-run"] = {
  dark: true, repo: "example-owner/chonk", db: {},
  async run(t) {
    await t.page.waitForSelector('[data-act="setup"]'); await t.shot("welcome");
    await setup(t, A.loseUS, { shots: true, stopAt: "review" });
    await t.page.click(".how summary"); await t.wait(80); await t.shot("14-review-open");
    await next(t); await t.page.waitForSelector("#cp-msg"); await t.shot("15-connect");
    await t.page.click('[data-act="to-widget"]'); await t.wait(80); await t.shot("16-widget");
    await t.page.click('[data-act="done"]'); await t.wait(200); await t.shot("17-home");
  }
};
/* a theme from an older version: its own app name and section names are honoured, everything about a character is ignored */
S["custom-theme"] = {
  db: { seed: "existing", seedConfig: { theme: { appName: "macro mate", petName: "Sir Rounds-a-Lot", animal: "emoji", emoji: "🐻", palette: "", brand: "#FFE600", sections: { today: "Nourishment1", stack: "Supplements1", trends: "Progression1", profile: "MyProfile123" } },
        setup: { by: "chat", at: new Date().toISOString(), version: 1, gate: [], mode: "full" } } },
  sizes: [[320, 568], [390, 844], [1280, 800]],
  async run(t) {
    await t.page.waitForFunction(() => document.documentElement.getAttribute("data-state") === "ready"); await t.wait(300);
    t.equal(await t.page.title(), "Macro mate", "a chosen app name is still the title");
    t.equal(await t.page.evaluate(() => [...document.querySelectorAll(window.innerWidth < 900 ? ".tab span" : ".side-item span")].map(e => e.textContent)), ["Nourishment1", "Supplements1", "Progression1", "MyProfile123"], "custom section names are still used");
    t.equal(await t.text("#title"), "Nourishment1", "and the title of the first section is the custom one");
    await t.noOverflow("fuel", "#shell");
    await t.shot("fuel");
    await noMascot(t, "custom theme");
    t.check(!/Sir Rounds|🐻/.test(await t.page.evaluate(() => document.body.innerText)), "the saved pet name and emoji are shown nowhere");
    t.equal(await t.page.evaluate(() => document.documentElement.getAttribute("data-palette")), "sunset", "an empty palette name with a brand colour from an older version reads as sunset");
  }
};
/* the one status line under the ring: a plain fact for each kind of day */
S["status-words"] = {
  sizes: [[390, 844]],
  db: { seed: "setup", seedConfig: { theme: { animal: "frog", petName: "Chonk" } } },
  async run(t) {
    const p = t.page;
    await p.waitForFunction(() => document.documentElement.getAttribute("data-state") === "ready"); await t.wait(200);
    const line = () => t.text("#totals .coach .line"), seen = [];
    const td = await p.evaluate(() => window.__fake.ymd(0));
    const meal = async (kcal, pr) => { await p.evaluate(([d, k, q]) => window.__fake.externalSet("meals/" + d + "-1200", { date: d, time: "12:00", type: "meal", name: "Lunch", kcal: k, p: q, c: 50, f: 10 }), [td, kcal, pr]); await t.wait(300); const l = await line(); seen.push(l); return l; };
    seen.push(await line());
    t.equal(await line(), "Nothing logged yet today.", "an empty today");
    t.equal(await p.evaluate(() => [document.querySelectorAll("#totals .coach .line").length, document.querySelectorAll("#totals .coach .s").length]), [1, 1], "one status line and one secondary line under the ring");
    t.equal(await meal(600, 30), "Protein has 110 g to go.", "protein short of the target (140 g)");
    t.equal(await meal(1600, 150), "Protein target reached. 1,000 kcal left.", "protein reached, calories left");
    t.equal(await meal(2600, 140), "Calorie and protein targets reached.", "exactly on both targets");
    t.equal(await meal(2600, 100), "Protein has 40 g to go.", "calories reached, protein short");
    t.equal(await meal(3000, 150), "400 kcal over the calorie target.", "over the calorie target");
    /* a day before today with nothing logged, and a day that has not started */
    await p.click("#btn-prev"); await t.wait(400);
    seen.push(await line()); t.equal(await line(), "Nothing was logged on this day.", "an empty earlier day");
    await p.click("#btn-next"); await t.wait(300); await p.click("#btn-next"); await t.wait(400);
    seen.push(await line()); t.equal(await line(), "This day has not started yet.", "a day in the future");
    const m = seen.join(" ").match(MASCOT_RE);
    t.check(!m && seen.every(l => /\.$/.test(l)), "every line is a plain sentence with no character in it: " + JSON.stringify(seen));
    await noMascot(t, "status lines");
  }
};
S["sizes-first-run"] = {
  sizes: [[320, 568], [360, 640], [375, 667], [430, 932], [844, 390], [768, 1024], [1024, 1366], [1440, 900], [1920, 1080]],
  db: {},
  async run(t) {
    await t.page.waitForSelector('[data-act="setup"]');
    await t.noOverflow("welcome", "#ftux"); await t.shot("welcome");
    await setup(t, A.loseUS, { overflow: true, stopAt: "born" }); await t.shot("born");
    await next(t); await at(t, "sex"); await t.page.check('input[name="sex"][value="male"]'); await next(t);
    await at(t, "goal"); await t.page.check('input[name="goal"][value="lose"]'); await next(t);
    await at(t, "pace"); await t.noOverflow("pace", "#ftux"); await t.shot("pace"); await next(t);
    await at(t, "train"); await t.noOverflow("train", "#ftux"); await t.shot("train"); await next(t);
    await at(t, "job"); await next(t); await at(t, "daystart"); await next(t); await at(t, "zone"); await next(t);
    await at(t, "review"); await t.noOverflow("review", "#ftux"); await t.shot("review");
    await next(t); await t.page.waitForSelector("#cp-msg"); await t.noOverflow("connect", "#ftux"); await t.shot("connect");
    await t.page.click('[data-act="to-widget"]'); await t.wait(60); await t.noOverflow("widget", "#ftux"); await t.shot("widget");
    await t.page.click('[data-act="done"]'); await t.wait(200); await t.noOverflow("home", "#shell"); await t.shot("home");
    await view(t, "profile"); await t.noOverflow("profile", "#shell"); await t.shot("profile");
  }
};
S["sizes-sample"] = {
  sizes: [[320, 568], [844, 390], [768, 1024]],
  db: {},
  async run(t) {
    await t.page.waitForSelector('[data-act="sample"]'); await t.page.click('[data-act="sample"]'); await t.wait(300);
    await t.noOverflow("sample", "body"); await t.shot("fuel");
  }
};
/* 200% text */
S["text-200"] = {
  sizes: [[390, 844]],
  db: {},
  async before(page) { await page.addInitScript(() => { document.addEventListener("DOMContentLoaded", () => { document.documentElement.style.fontSize = "200%"; }); }); },
  async run(t) {
    await t.page.waitForSelector('[data-act="setup"]'); await t.noOverflow("welcome", "#ftux"); await t.shot("welcome");
    await setup(t, A.gain, { overflow: true, stopAt: "review" }); await t.shot("review");
  }
};
S["locale-de"] = {
  locale: "de-DE", sizes: [[390, 844]],
  db: { seed: "existing" },
  async run(t) {
    await t.page.waitForFunction(() => document.documentElement.getAttribute("data-state") === "ready"); await t.wait(300);
    t.check(/2\.010|2\.600/.test(await t.text("#totals")) , "numbers use the browser locale (2.010, not 2,010): " + (await t.text("#totals")).replace(/\s+/g, " ").slice(0, 80));
    await t.shot("fuel");
  }
};

/* ====================================================================================================
 * Release-gate scenarios: the January window, the fixes from the final test round, and the ship-gate rules.
 * ==================================================================================================== */
const ready = async t => { await t.page.waitForFunction(() => document.documentElement.getAttribute("data-state") === "ready"); await t.wait(350); };
const rowText = (t, label) => t.page.evaluate(l => {
  const r = [...document.querySelectorAll("#main .row")].find(x => x.querySelector(".k") && x.querySelector(".k").textContent.trim() === l);
  return r ? r.querySelector(".v").innerText : null;
}, label);
const tileText = (t, label) => t.page.evaluate(l => {
  const r = [...document.querySelectorAll("#profile-top .tile")].find(x => x.querySelector(".t-title") && x.querySelector(".t-title").textContent.trim() === l);
  return r ? r.querySelector(".t-val").innerText : null;
}, label);
const n0 = s => { const m = s == null ? null : String(s).replace(/,/g, "").match(/\d+(\.\d+)?/); return m ? +m[0] : null; };
const dAdd = (s, n) => { const d = new Date(s + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const baseCfg = over => Object.assign({
  timezone: "Europe/Berlin", dayStartHour: 0, gymDays: [1, 3, 5], targets: { kcal: 2600, p: 140, c: 340, f: 72 },
  person: { weightKg: 70, heightCm: 175, heightLabel: "175 cm", born: "1990-06-15", sex: "male", goal: "gain", gainRatePct: 0.4, proteinPerKg: 2, activity: 1.55 },
  notes: "", slots: [{ id: "am", label: "Morning", time: "08:00" }],
  supplements: [{ id: "creatine", name: "Creatine", dose: "1 scoop (3 g)", slot: "am", kcal: 0, p: 0, c: 0, f: 0 }],
  refs: {}, theme: { appName: "chonk", petName: "Chonk", animal: "unicorn", palette: "grape" },
  units: { weight: "kg", height: "cm", energy: "kcal" }, setup: { by: "chat", at: "2026-11-01T08:00:00.000Z", version: 1, gate: [], mode: "full" }
}, over || {});

/* ---------- the January fix: December still counts in early January ---------- */
const JAN = (() => {
  const docs = { "config/main": baseCfg() }, kcalOf = {}, kgOf = {};
  for (let i = 0, d = "2026-11-01"; d <= "2026-12-31"; i++, d = dAdd(d, 1)) {
    const k = 2400 + (i % 5) * 50;
    kcalOf[d] = k; kgOf[d] = Math.round((70 + i * 0.02) * 100) / 100;
    docs["meals/" + d + "-0800"] = { date: d, time: "08:00", type: "meal", name: "Oats", kcal: 700, p: 30, c: 90, f: 20 };
    docs["meals/" + d + "-1300"] = { date: d, time: "13:00", type: "meal", name: "Rice bowl", kcal: k - 1500, p: 50, c: 100, f: 25 };
    docs["meals/" + d + "-1900"] = { date: d, time: "19:00", type: "meal", name: "Pasta", kcal: 800, p: 40, c: 100, f: 25 };
    docs["days/" + d] = { date: d, supps: { creatine: 1 } };
    docs["weights/" + d] = { date: d, kg: kgOf[d] };
  }
  /* worked out here, not by the page: the 21 days before `td`, the trend as a 20% moving average */
  function expect(td) {
    const tr = {}; let t = kgOf["2026-11-01"];
    for (let d = "2026-11-01"; d <= td; d = dAdd(d, 1)) { if (kgOf[d] != null) t += 0.2 * (kgOf[d] - t); tr[d] = t; }
    let n = 0, k = 0, wi = 0, last30 = 0;
    for (let i = 1; i <= 21; i++) { const d = dAdd(td, -i); if (kcalOf[d]) { n++; k += kcalOf[d]; } if (kgOf[d] != null) wi++; }
    for (let i = 0; i < 30; i++) if (kcalOf[dAdd(td, -i)]) last30++;
    const dW = tr[dAdd(td, -1)] - tr[dAdd(td, -21)];
    return { n, wi, last30, measured: Math.round(k / n - dW * 7700 / 20) };
  }
  return { docs, expect };
})();
[["dec31", "2026-12-31"], ["jan01", "2027-01-01"], ["jan05", "2027-01-05"]].forEach(([tag, td]) => {
  S["january-window-" + tag] = {
    sizes: [[390, 844]],
    clock: { time: new Date(td + "T12:00:00+01:00") },
    db: { docs: JAN.docs },
    async run(t) {
      await ready(t); await t.wait(400);
      const e = JAN.expect(td);
      t.equal(await t.page.evaluate(() => document.querySelector("#week .is-today").getAttribute("data-day")), td, "the simulated day is today");
      await view(t, "profile"); await t.wait(300);
      const ate = await rowText(t, "You ate"), meas = await rowText(t, "Measured, last 21 days");
      t.check(new RegExp("· " + e.n + " full days").test(ate || ""), "full days in the 21-day window: want " + e.n + ", page says " + ate);
      t.equal(n0(meas), e.measured, "measured maintenance on " + td);
      t.check(new RegExp(e.wi + " weigh-ins \\(8 needed\\)").test(await t.text("#profile-b")), "weigh-ins in the window: " + e.wi);
      await view(t, "trends"); await t.wait(300);
      const lit = await t.page.evaluate(() => [...document.querySelectorAll("#tiles-habits .tile")].map(x => [x.querySelector(".t-title").textContent, x.querySelectorAll('rect[fill="var(--p)"]').length]));
      t.equal(lit.filter(x => x[0] !== "Weigh-Ins").map(x => x[1]), [e.last30, e.last30, e.last30], "30-day tiles (meals, full stack, creatine) keep the December days: " + JSON.stringify(lit));
      if (tag === "jan05") await t.shot("me");
    }
  };
});

/* ---------- fixes from the final test round ---------- */
/* units written in another spelling are read as what they mean */
S["fix-unit-spellings"] = {
  sizes: [[390, 844]],
  db: { seed: "existing", seedConfig: { units: { weight: "lbs", height: "ft-in", energy: "kj" } } },
  async run(t) {
    await ready(t); await view(t, "profile");
    const read = async () => (await t.text("#profile-top")) + (await t.text("#profile-a")) + (await t.text("#profile-b"));
    let me = await read();
    t.check(/ lb\b/.test(me) && /5 ft 9 in/.test(me) && /kJ/.test(me) && !/kcal/.test(me), "lbs, ft-in and kj are read as lb, ft and kJ");
    t.equal(await t.text("#w-unit"), "lb", "the ruler is in lb");
    await t.page.evaluate(() => { const c = JSON.parse(JSON.stringify(window.__store["config/main"])); c.units = { weight: "Pounds", height: "feet and inches", energy: "KJ" }; window.__fake.externalSet("config/main", c); });
    await t.wait(300); me = await read();
    t.check(/ lb\b/.test(me) && /5 ft 9 in/.test(me) && /kJ/.test(me), "Pounds, feet and inches, KJ too");
    await t.page.evaluate(() => { const c = JSON.parse(JSON.stringify(window.__store["config/main"])); c.units = { weight: "stone", height: "m", energy: "cal" }; window.__fake.externalSet("config/main", c); });
    await t.wait(300); me = await read();
    t.check(/ kg\b/.test(me) && /175<\/b> cm|175 cm/.test(me) && /kcal/.test(me), "anything else is metric and kcal");
    t.equal((await tapWrites(t)).length, 0, "reading the settings writes nothing");
  }
};

/* a weekly item is measured against its own number; a daily one has no built-in weekly goal */
S["fix-weekly-own-count"] = {
  sizes: [[390, 844]],
  db: { seed: "existing" },
  async run(t) {
    const p = t.page;
    await ready(t);
    /* collagen daily (no weekly field), zinc twice a week, both taken on every day of this week so far */
    await p.evaluate(() => {
      const f = window.__fake, c = JSON.parse(JSON.stringify(window.__store["config/main"]));
      c.supplements = c.supplements.map(x => { if (x.id === "collagen") { x = Object.assign({}, x); delete x.weekly; x.slot = "wake"; } return x; });
      c.supplements.push({ id: "zinc", name: "Zinc", dose: "1 tablet", slot: "weekly", weekly: 2, kcal: 0, p: 0, c: 0, f: 0 });
      f.externalSet("config/main", c);
      for (let i = 0; i < 7; i++) { const d = f.ymd(i); f.externalSet("days/" + d, { date: d, supps: { creatine: 1, collagen: 1, zinc: i < 1 ? 1 : 0 } }); }
    });
    await view(t, "stack"); await t.wait(300);
    await p.click('#explain details[data-ex="collagen"] summary'); await t.wait(100);
    const col = await t.text('#explain details[data-ex="collagen"]');
    t.check(/Days taken this week/.test(col) && !/of 3\b/.test(col) && !/× 3\b/.test(col), "daily collagen is not measured against 3 a week: " + col.replace(/\s+/g, " "));
    t.check(/of 2 this week/.test(await t.text("#supps")), "the weekly item shows its own number in the list");
    await t.shot("collagen-daily");
    await view(t, "trends"); await t.wait(300);
    const tiles = await p.evaluate(() => [...document.querySelectorAll("#tiles-habits .tile")].map(x => x.querySelector(".t-title").textContent + " " + x.querySelector(".t-val").textContent.replace(/\s+/g, " ").trim()));
    t.check(tiles.some(x => /^Zinc \d\/2 this week/.test(x)), "a weekly item gets a tile against its own number: " + JSON.stringify(tiles));
    t.check(tiles.some(x => /^Collagen \d\/7 this week/.test(x)), "daily collagen is counted out of 7");
    /* collagen with weekly 4 is measured against 4 */
    await p.evaluate(() => { const c = JSON.parse(JSON.stringify(window.__store["config/main"])); c.supplements.forEach(x => { if (x.id === "collagen") x.weekly = 4; }); window.__fake.externalSet("config/main", c); });
    await view(t, "stack"); await t.wait(300);
    t.check(/of 4/.test(await t.text('#explain details[data-ex="collagen"]')), "weekly 4 is measured against 4");
  }
};

/* a birth date in the future, and an age under 18, in settings written from chat */
S["fix-birth-date-future"] = {
  db: { seed: "existing", seedConfig: { person: { born: "2090-01-01" } } },
  async run(t) {
    await ready(t); await view(t, "profile"); await t.wait(300);
    const a = await t.text("#profile-a"), b = await t.text("#profile-b");
    t.check(!/Age/.test(a) && !/-\d+\s*years/.test(a), "no age from a future birth date");
    t.check(/Date of birth\s*Needs fixing/.test(a) && /fix my date of birth/.test(a), "the page says the date needs fixing");
    t.check(!/Resting burn|Formula estimate/.test(b), "the formula does not run on a negative age");
    t.check(/needs your weight, height and date of birth/.test(b), "the check-in says why there is no proposal");
    t.equal(await t.page.evaluate(() => document.querySelectorAll("[data-checkin]").length), 0, "no Accept button");
    t.check(/2,600/.test(await t.text("#profile-top")), "the saved daily targets stay on screen");
    t.equal((await tapWrites(t)).length, 0, "nothing written");
    await t.shot("me");
  }
};
S["fix-birth-date-minor"] = {
  db: { seed: "existing", seedConfig: { person: { born: (new Date().getFullYear() - 11) + "-01-01", goal: "gain" } } },
  async run(t) {
    await ready(t);
    const fuel = await t.text("#totals");
    t.check(!/left|over|2,600/.test(fuel) && /logged/.test(fuel), "Fuel shows what was logged and no target: " + fuel.replace(/\s+/g, " ").slice(0, 90));
    t.check(/adults only|Logged:/.test(await t.text("#totals .coach .line")), "the status line is plain");
    await t.shot("fuel");
    await view(t, "profile"); await t.wait(300);
    const a = await t.text("#profile-a");
    t.check(/Targets are for adults/.test(a) && /parent, a doctor or a dietitian/.test(a), "Me says why there are no targets");
    t.check(!/BMI/.test(a), "no BMI row under 18");
    t.equal(await t.page.evaluate(() => document.querySelectorAll("[data-rate],[data-checkin],[data-rate-apply]").length), 0, "no rate stepper and no check-in");
    t.equal((await t.text("#profile-b") || "").trim(), "", "no targets, check-in or maintenance cards");
    t.equal((await t.writes()).length, 0, "nothing written");
    await t.shot("me");
  }
};

/* negative and absurd numbers in meals written from chat */
S["fix-meal-numbers"] = {
  db: { seed: "setup", seedConfig: { targets: { kcal: 2500, p: 140, c: 330, f: 70 } } },
  async run(t) {
    const p = t.page;
    await ready(t);
    const td = await p.evaluate(() => window.__fake.ymd(0));
    await p.evaluate(d => window.__fake.externalSet("meals/" + d + "-neg", { date: d, time: "09:00", type: "meal", name: "Typing slip", kcal: -800, p: -30, c: -90, f: -20 }), td);
    await t.wait(300);
    const neg = (await t.text("#totals")) + " " + (await t.text("#day-tag"));
    t.check(!/[-−]\s?\d/.test(neg), "no negative figure on Fuel: " + neg.replace(/\s+/g, " ").slice(0, 120));
    t.check(/2,500\s*kcal left/.test(neg) && /140 g/.test(neg), "a negative entry counts as 0, so nothing more than the target is left");
    await p.evaluate(d => window.__fake.externalSet("meals/" + d + "-huge", { date: d, time: "10:00", type: "meal", name: "Another slip", kcal: 1e21, p: 1e21, c: 1e21, f: 1e21 }), td);
    await t.wait(300);
    const big = (await t.text("#totals")) + " " + (await t.text("#day-tag")) + " " + (await t.text("#meals"));
    t.check(!/000,000,000/.test(big) && !/e\+/.test(big), "an absurd entry is capped: " + big.replace(/\s+/g, " ").slice(0, 140));
    t.check(!/20,000/.test(await t.text("#day-tag")) && /Not counted/.test(await t.text("#meals")), "an entry above 20,000 kcal is listed as not counted and left out of the total: " + await t.text("#day-tag"));
    const pv = await p.evaluate(() => { const e = document.querySelector("#totals .ring-c b"), r = document.createRange(); r.selectNodeContents(e); return { lines: new Set([...r.getClientRects()].map(q => Math.round(q.top))).size, fits: e.scrollWidth <= e.clientWidth + 1 }; });
    t.equal(pv, { lines: 1, fits: true }, "the big figure in the ring stays on one line inside the ring");
    await t.noOverflow("fuel", "#main"); await t.shot("fuel");
    await view(t, "trends"); await t.wait(300);
    t.check(!/[-−]\d/.test(await t.text("#tiles-main")), "no negative average on Trends");
    await t.noOverflow("trends", "#main");
    /* a target that cannot be right is not a target */
    await p.evaluate(() => { const c = JSON.parse(JSON.stringify(window.__store["config/main"])); c.targets.kcal = 1e9; window.__fake.externalSet("config/main", c); });
    await view(t, "profile"); await t.wait(300);
    t.check(/Targets need fixing/.test(await t.text("#profile-a")), "a target of 1e9 reads as unreadable, not as a number to eat by");
    await p.evaluate(() => { const c = JSON.parse(JSON.stringify(window.__store["config/main"])); c.targets = { kcal: -2000, p: "x", c: null, f: Infinity }; window.__fake.externalSet("config/main", c); });
    await t.wait(300);
    t.check(/Targets need fixing/.test(await t.text("#profile-a")), "negative and non-finite targets too");
    t.equal((await tapWrites(t)).length, 0, "nothing written");
  }
};

/* a stray -0.001 is 0, shown without a sign */
S["fix-tiny-rate"] = {
  sizes: [[390, 844]],
  db: { seed: "setup", seedConfig: { person: { goal: "lose", gainRatePct: -0.001, proteinPerKg: 2.2 } } },
  async run(t) {
    await ready(t); await view(t, "profile"); await t.wait(200);
    const r = await rowText(t, "Weekly change");
    t.check(/0\.00%/.test(r) && !/[-−+]/.test(r.replace(/^[−+]\n/, "").replace(/\n[−+]$/, "")), "0.00% without a sign: " + JSON.stringify(r));
  }
};

/* first run: the four things the last round found */
S["fix-first-run-details"] = {
  sizes: [[320, 568], [844, 390]], tz: "Asia/Calcutta",
  db: {},
  async run(t) {
    const p = t.page;
    await p.waitForSelector('[data-act="setup"]');
    await setup(t, { unitW: "lb", unitH: "ft", unitE: "kJ", ft: 6, inch: 0, weight: 44 }, { stopAt: "weight" }).catch(() => {});
    if (await curStep(t) !== "weight") { t.check(false, "did not reach the weight step: " + await curStep(t)); return; }
    await p.fill("#f-w", "44"); await next(t);
    t.check(await curStep(t) === "weight" && /44\.1 and 771\.6/.test(await t.text("#fx-err")), "44 lb (under 20 kg) is refused, and the message gives the real range");
    await p.fill("#f-w", "772"); await next(t);
    t.equal(await curStep(t), "weight", "772 lb (over 350 kg) is refused");
    await p.fill("#f-w", "396.8"); await next(t);
    t.equal(await curStep(t), "born", "396.8 lb is accepted");
    await p.fill("#f-bD", "15"); await p.selectOption("#f-bM", "6"); await p.fill("#f-bY", "1996"); await next(t);
    await p.check('input[name="sex"][value="male"]'); await next(t);
    await p.check('input[name="goal"][value="gain"]'); await next(t);
    await p.check('input[name="pace"][value="0.5"]'); await next(t);
    for (const d of [1, 2, 3, 4, 5, 6, 0]) await p.check('input[name="days"][value="' + d + '"]');
    await next(t); await next(t); await next(t);
    await at(t, "zone");
    const zt = await t.text("#ftux");
    t.check(zt.includes("Asia/Kol" + "kata") && !/Calcutta/.test(zt), "the current zone name is shown, not the old one");
    await p.check('input[name="tzOk"][value="no"]'); await t.wait(50);
    const names = await p.evaluate(() => [...document.querySelectorAll("#f-tzPick option")].map(o => o.value));
    t.check(names.includes("Asia/Kol" + "kata") && !names.includes("Asia/Calcutta") && !names.includes("Europe/Kiev"), "the list offers current names only");
    await p.check('input[name="tzOk"][value="yes"]'); await next(t);
    await at(t, "review");
    await p.click("details.how summary"); await t.wait(100);
    const rows = await p.evaluate(() => [...document.querySelectorAll("details.how .row")].map(r => [r.querySelector(".k").textContent, r.querySelector(".v").textContent]));
    const kj = k => +String((rows.find(r => r[0].indexOf(k) === 0) || [0, "0"])[1]).replace(/[^\d−-]/g, "").replace("−", "-");
    t.equal(kj("Maintenance") + kj("Gain") + kj("Rounding"), kj("Target"), "in kJ the How we got this rows add up to the target: " + JSON.stringify(rows.slice(2, 6)));
    await t.shot("review-kj");
    await next(t); await p.waitForSelector("#cp-msg");
    t.equal((await t.store())["config/main"].timezone, "Asia/Kol" + "kata", "and the current name is what gets saved");
  }
};
S["fix-preview-note-visible"] = {
  sizes: [[320, 568], [844, 390], [360, 640]],
  db: { mode: "readonly" },
  async run(t) {
    const p = t.page;
    await p.waitForSelector('[data-act="setup"]'); await p.click('[data-act="setup"]'); await t.wait(400);
    t.equal(await state(t), "preview-visitor", "the refused probe turns the page into the preview");
    const r = await p.evaluate(() => { const n = document.getElementById("fx-preview").getBoundingClientRect(), f = document.querySelector("#ftux-body .fx-foot"), b = f.getBoundingClientRect(); return { note: [Math.round(n.top), Math.round(n.bottom)], foot: Math.round(b.top), sticky: getComputedStyle(f).position === "sticky", vh: innerHeight }; });
    t.check(r.note[0] >= 0 && r.note[1] <= (r.sticky ? r.foot : r.vh) + 1, "the whole note is readable above the button bar without scrolling: " + JSON.stringify(r));
    await t.shot("note");
  }
};
S["fix-sample-status-line"] = {
  sizes: [[390, 844]],
  db: { mode: "null" },
  async run(t) {
    await t.page.waitForSelector('[data-act="sample"]'); await t.page.click('[data-act="sample"]'); await t.wait(300);
    const line = await t.text("#totals .coach .line");
    t.check(!/Fix the next plate|not a meal|No regrets|Too chonk/.test(line), "the first line a visitor reads carries no blame: " + line);
    await t.shot("fuel");
  }
};

/* sizes: large text on narrow phones, a short landscape screen, a 280 px side panel */
S["fix-large-text-narrow"] = {
  sizes: [[320, 568], [360, 640]],
  db: { seed: "existing" },
  async run(t) {
    const p = t.page;
    await ready(t);
    const pvNormal = await p.evaluate(() => parseFloat(getComputedStyle(document.querySelector("#totals .ring-c b")).fontSize));
    await p.evaluate(() => { document.documentElement.style.fontSize = "200%"; }); await t.wait(400);
    const one = sel => p.evaluate(s => [...document.querySelectorAll(s)].filter(e => e.clientWidth).map(e => {
      /* every text node of the element must sit on one line, and the element must not be wider than its box */
      const w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT), bad = []; let n;
      while ((n = w.nextNode())) { if (!n.nodeValue.trim()) continue; n.nodeValue.split(/\s+|(?<=-)/).filter(Boolean).forEach(word => { const i = n.nodeValue.indexOf(word), r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + word.length); if (new Set([...r.getClientRects()].map(q => Math.round(q.top))).size > 1) bad.push(word); }); }
      return { text: e.textContent.trim(), broken: bad, wide: e.scrollWidth > e.clientWidth + 1 };
    }).filter(x => x.broken.length || x.wide), sel);
    t.equal(await one("#totals .ring-c b, #totals .lg .lv b"), [], "Fuel: the figures in and beside the ring are not broken inside a number");
    const pvFont = await p.evaluate(() => parseFloat(getComputedStyle(document.querySelector("#totals .ring-c b")).fontSize));
    t.check(pvFont >= 26, "and is still large (" + pvFont + " px)");
    const wd = await p.evaluate(() => { const e = document.querySelector("#week .wd"); return { one: document.getElementById("week").classList.contains("one"), px: parseFloat(getComputedStyle(e, "::after").fontSize), label: e.parentNode.getAttribute("aria-label") }; });
    t.check(wd.one && wd.px >= 24 && /^Mon /.test(wd.label), "week strip: one letter at the user's text size, full name for screen readers: " + JSON.stringify(wd));
    const tab = await p.evaluate(() => [...document.querySelectorAll(".tab span")].map(e => parseFloat(getComputedStyle(e).fontSize)));
    t.check(Math.min.apply(null, tab) >= 18, "tab labels grow with the text size as far as a whole word fits: " + JSON.stringify(tab));
    t.equal(await one(".tab span"), [], "and no tab label is broken inside a word");
    await t.noOverflow("fuel 200%", "#main"); await t.shot("fuel-200");
    await view(t, "trends"); await t.wait(400);
    t.equal(await one("#tiles-main .t-val, #tiles-main .t-title, #tiles-habits .t-val, #tiles-habits .t-title"), [], "Trends: no title or number is broken inside a word");
    await t.noOverflow("trends 200%", "#tiles-main"); await t.noOverflow("trends 200%, habits", "#tiles-habits"); await t.shot("trends-200");
    t.check(await p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), "no sideways scroll at 200%");
    await p.evaluate(() => { document.documentElement.style.fontSize = ""; }); await t.wait(400);
    await view(t, "today"); await t.wait(200);
    /* the number in the ring is fitted to its round hole, so "as before" is its size before the text was enlarged */
    t.equal(await p.evaluate(() => [document.getElementById("week").classList.contains("one"), parseFloat(getComputedStyle(document.querySelector("#totals .ring-c b")).fontSize)]), [false, pvNormal], "back at normal text size the labels and sizes return");
    /* Stack, How It Helps: the chevron stays at the right edge, level with the row */
    await view(t, "stack"); await t.wait(300);
    const chev = await p.evaluate(() => [...document.querySelectorAll("#explain details.ex summary")].map(s => { const a = s.getBoundingClientRect(), c = s.querySelector(".t-chev").getBoundingClientRect(); return { name: s.querySelector(".sn").textContent, fromRight: Math.round(a.right - c.right), offCentre: Math.round(Math.abs((c.top + c.bottom) / 2 - (a.top + a.bottom) / 2)) }; }));
    t.check(chev.length >= 4 && chev.every(c => c.fromRight >= 12 && c.fromRight <= 20 && c.offCentre <= 2), "every How It Helps chevron is at the right edge and centred: " + JSON.stringify(chev));
    await t.shot("stack-chevrons");
    await view(t, "profile"); await t.wait(300);
    const note = await t.text("#profile-b");
    t.check(/\d+ full days \(14 needed\), \d+ weigh-ins \(8 needed\)/.test(note) && !/\d+ of 14 full days/.test(note), "the Maintenance note reads sensibly past the threshold");
  }
};
S["fix-short-landscape"] = {
  sizes: [[844, 390]],
  db: { seed: "existing" },
  async run(t) {
    await ready(t);
    const m = () => t.page.evaluate(() => { const top = document.querySelector(".topbar"), tab = document.querySelector(".tabbar").getBoundingClientRect(), b = top.getBoundingClientRect(); return { pos: getComputedStyle(top).position, room: Math.round(tab.top - Math.max(0, b.bottom)), h: innerHeight }; });
    let r = await m();
    t.check(r.pos === "static" || r.room >= r.h * 0.4, "the header scrolls away where it would leave under 40% for the content: " + JSON.stringify(r));
    await t.page.evaluate(() => { document.documentElement.style.fontSize = "200%"; }); await t.wait(400);
    r = await m();
    t.equal(r.pos, "static", "at 200% text too, without a reload");
    await t.page.evaluate(() => { document.getElementById("main").scrollTop = 400; }); await t.wait(100);
    r = await m();
    t.check(r.room >= r.h * 0.6, "after scrolling, most of the screen is content: " + JSON.stringify(r));
    await t.shot("fuel-200");
  }
};
S["fix-side-panel-280"] = {
  sizes: [[280, 653]],
  db: { seed: "existing" },
  async run(t) {
    await ready(t);
    for (const v of ["today", "stack", "trends", "profile"]) {
      await view(t, v);
      const r = await t.page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, tabs: [...document.querySelectorAll(".tab")].map(x => Math.round(x.getBoundingClientRect().right)), minW: Math.min.apply(null, [...document.querySelectorAll(".tab")].map(x => Math.round(x.getBoundingClientRect().width))) }));
      t.check(r.sw <= r.cw && r.tabs.every(x => x <= 280) && r.minW >= 44, v + ": four tabs inside a 280 px panel, no sideways scroll: " + JSON.stringify(r));
    }
    await t.shot("me");
  }
};

/* themes: coral contrast, long section names */
S["fix-coral-contrast"] = {
  sizes: [[390, 844]],
  db: { docs: { "config/main": { timezone: "", dayStartHour: 0, targets: { kcal: 0, p: 0, c: 0, f: 0 }, person: {}, theme: { palette: "coral" } } } },
  async run(t) {
    await t.page.waitForSelector('[data-act="sample"]'); await t.wait(200);
    /* the quiet button as it is painted: its text colour against its fill laid over the page */
    const px = await t.page.evaluate(() => {
      const b = document.querySelector('.btn-quiet[data-act="sample"]'), cs = getComputedStyle(b), c = document.createElement("canvas").getContext("2d");
      const rgb = v => { c.clearRect(0, 0, 1, 1); c.fillStyle = v; c.fillRect(0, 0, 1, 1); return [...c.getImageData(0, 0, 1, 1).data]; };
      const bg = rgb(getComputedStyle(document.documentElement).getPropertyValue("--bg").trim()), fill = rgb(cs.backgroundColor), a = fill[3] / 255;
      return { text: rgb(cs.color).slice(0, 3), back: [0, 1, 2].map(i => Math.floor(a * fill[i] + (1 - a) * bg[i])) };
    });
    const lum = c => { const v = c.map(x => { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
    const ratio = (lum(px.back) + 0.05) / (lum(px.text) + 0.05);
    t.check(ratio >= 4.6, "an older palette name, light: quiet button text is at least 4.6:1 (" + ratio.toFixed(2) + ")");
    await t.shot("welcome");
  }
};
S["fix-long-section-names"] = {
  sizes: [[320, 568], [1280, 800]],
  db: { seed: "existing", seedConfig: { theme: { sections: { today: "Fuel station", stack: "Supplements!", trends: "Progress log", profile: "Preferences!" } } } },
  async run(t) {
    const p = t.page;
    await ready(t);
    const sel = t.mobile ? ".tab" : ".side-item";
    const look = () => p.evaluate(s => [...document.querySelectorAll(s)].map(b => {
      const sp = b.querySelector("span"), n = sp.firstChild, bad = [];
      sp.textContent.split(/\s+/).filter(Boolean).forEach(word => { const i = n.nodeValue.indexOf(word), r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + word.length); if (new Set([...r.getClientRects()].map(q => Math.round(q.top))).size > 1) bad.push(word); });
      const a = b.getBoundingClientRect(), l = sp.getBoundingClientRect(), svg = b.querySelector("svg");
      return { text: sp.textContent, broken: bad, inside: l.left >= a.left - 1 && l.right <= a.right + 1, icon: svg ? Math.round(svg.getBoundingClientRect().width) : null, px: parseFloat(getComputedStyle(sp).fontSize) };
    }), sel);
    let r = await look();
    /* the side panel keeps its icons; the floating tab bar is words only */
    t.check(r.every(x => !x.broken.length && x.inside && (t.mobile ? x.icon === null : x.icon >= 20)), "12-character names show whole, inside their item" + (t.mobile ? "" : ", icon kept") + ": " + JSON.stringify(r));
    await t.noOverflow("names", "#shell"); await t.shot("names");
    if (!t.mobile) {
      await p.evaluate(() => { const c = JSON.parse(JSON.stringify(window.__store["config/main"])); c.theme.sections = { today: "WWWWWWWWWWWW", stack: "MMMMMMMMMMMM", trends: "WWWWWWWWWWWW", profile: "MMMMMMMMMMMM" }; window.__fake.externalSet("config/main", c); });
      await t.wait(300); r = await look();
      t.check(r.every(x => x.inside && x.icon === 20), "sidebar: wide letters stay inside the item and the icon keeps its size: " + JSON.stringify(r));
      await t.shot("wide-letters");
    }
  }
};

/* ---------- ship gate ---------- */
/* B2: the measured value is held near the formula, the check-in moves in small steps, Accept saves what is shown */
S["gate-checkin-steps"] = {
  db: { seed: "existing", seedConfig: { targets: { kcal: 2000, p: 140, c: 235, f: 56 } } },
  async run(t) {
    const p = t.page;
    await ready(t); await view(t, "profile"); await t.wait(400);
    const used = n0(await rowText(t, "Maintenance used")), prop = await rowText(t, "Proposed target"), b = await t.text("#profile-b");
    t.check(used > 2400, "maintenance is well above the saved target of 2,000 (" + used + ")");
    t.check(/^2,150 kcal · \+150/.test(prop.replace(/\s+/g, " ")), "one check-in moves the target by 150 kcal at most: " + prop);
    t.check(/moves the target by at most 150 kcal, so this is a step toward [\d,]+ kcal/.test(b), "and the page says where it is heading");
    await t.shot("capped");
    const mac = (await rowText(t, "Macros")).replace(/\s+/g, " ").match(/P (\d+) · C (\d+) · F (\d+)/).slice(1).map(Number);
    await p.click('[data-checkin="accept"]'); await t.wait(300);
    const st = await t.store(), td = await p.evaluate(() => window.__fake.ymd(0));
    t.equal(st["config/main"].targets, { kcal: 2150, p: mac[0], c: mac[1], f: mac[2] }, "Accept writes exactly the plan that was on screen");
    t.equal(st["checkins/" + td].proposed, st["config/main"].targets, "and the check-in record holds the same plan");
    t.equal(st["checkins/" + td].previous.kcal, 2000, "with the targets it replaced");
    /* dead band: a target within 50 kcal of where the numbers point is left alone */
    const want = await p.evaluate(() => { const c = JSON.parse(JSON.stringify(window.__store["config/main"])); delete c.lastCheckin; c.targets.kcal = 2150; window.__fake.externalSet("config/main", c); return 0; });
    await t.wait(300);
    const toward = n0(((await t.text("#profile-b")).match(/step toward ([\d,]+)/) || [])[1]);
    t.check(toward > 2300, "still heading up (" + toward + ")");
    await p.evaluate(k => { const c = JSON.parse(JSON.stringify(window.__store["config/main"])); c.targets.kcal = k; window.__fake.externalSet("config/main", c); }, toward - 30);
    await t.wait(300);
    const near = (await rowText(t, "Proposed target")).replace(/\s+/g, " ");
    t.check(new RegExp("^" + (toward - 30).toLocaleString("en-GB") + " kcal · no change").test(near), "under 50 kcal away: no change (" + near + ")");
    /* a week of weigh-ins well above the rest (but not far enough to be left out): the measured value stops at the edge of the band */
    await p.evaluate(() => { const f = window.__fake; for (let i = 1; i <= 6; i++) { const d = f.ymd(i); f.externalSet("weights/" + d, { date: d, kg: 76 }); } });
    await t.wait(400);
    const formula = n0(await rowText(t, "Formula estimate")), meas = n0(await rowText(t, "Measured, last 21 days"));
    t.check(meas >= Math.floor(formula * 0.7) - 1 && meas <= Math.ceil(formula * 1.3) + 1 && Math.abs(meas - formula) > formula * 0.25, "measured (" + meas + ") is held within 30% of the formula (" + formula + ")");
    t.check(/held within 30%/.test(await t.text("#profile-b")), "and the note says so");
    await t.shot("held");
  }
};
/* B2, F1: a mistyped day cannot move maintenance */
S["gate-outlier-day"] = (() => {
  /* ten days ago in the test time zone, worked out here because the seed documents are fixed before the page loads */
  const d = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(Date.now() - 10 * 864e5));
  return {
    sizes: [[390, 844]],
    db: { seed: "existing", docs: { ["meals/" + d + "-slip"]: { date: d, time: "12:00", type: "meal", name: "Typing slip", kcal: 230000, p: 10, c: 10, f: 10 } } },
    async run(t) {
      await ready(t); await view(t, "profile"); await t.wait(400);
      const ate = await rowText(t, "You ate");
      /* the seed has 19 full days in the last 21; the day with the slip is dropped */
      t.check(/· 18 full days/.test(ate), "a day with a 230,000 kcal entry is left out of the average: " + ate);
      t.check(n0(ate) > 2000 && n0(ate) < 2700, "and the average stays where the other days put it (" + n0(ate) + ")");
    }
  };
})();
/* B3: more than 14 days without a weigh-in restarts the trend */
S["gate-trend-restart"] = {
  sizes: [[390, 844]],
  db: { seed: "setup" },
  async run(t) {
    const p = t.page;
    await ready(t);
    await p.evaluate(() => {
      const f = window.__fake; f.externalDelete("weights/" + f.ymd(0));
      for (let i = 40; i >= 30; i--) { const d = f.ymd(i); f.externalSet("weights/" + d, { date: d, kg: 80 }); }
      for (let i = 3; i >= 1; i--) { const d = f.ymd(i); f.externalSet("weights/" + d, { date: d, kg: 70 }); }
    });
    await view(t, "profile"); await t.wait(400);
    t.equal(n0(await rowText(t, "Trend weight")), 70, "after a 26-day break the trend starts at the new weigh-ins, not between the two");
    t.equal(n0(await tileText(t, "Weight")), 70, "the weight tile is the last weigh-in");
    await t.shot("me");
    /* a break of 14 days or less keeps smoothing */
    await p.evaluate(() => { const f = window.__fake; for (let i = 17; i >= 15; i--) { const d = f.ymd(i); f.externalSet("weights/" + d, { date: d, kg: 74 }); } });
    await t.wait(400);
    const tr = n0(await rowText(t, "Trend weight"));
    t.check(tr > 72 && tr < 76, "an 11-day break does not restart it (" + tr + ")");
  }
};
/* B4: nothing is proposed until the history is in; week queries ask for up to 1,000 documents */
S["gate-history-loading"] = {
  sizes: [[390, 844]],
  db: { seed: "existing", getDelay: 1500 },
  async run(t) {
    await ready(t); await view(t, "profile"); await t.wait(200);
    const b = await t.text("#profile-b");
    t.check(/Loading your history/.test(b) && !/Proposed target/.test(b), "while the last 62 days load there is no proposal");
    t.equal(await t.page.evaluate(() => document.querySelectorAll("[data-checkin]").length), 0, "and nothing to accept");
    await t.shot("loading");
    await t.wait(3600);
    t.check(/Proposed target/.test(await t.text("#profile-b")) && await t.visible('[data-checkin="accept"]'), "the proposal appears when the history arrives, without a tap");
    const q = await t.page.evaluate(() => window.__fake.queries);
    t.check(q.length >= 5 && q.every(x => x.limit === 1000), "every collection read asks for up to 1,000 documents: " + JSON.stringify(q.filter(x => x.limit !== 1000)));
  }
};
S["gate-history-fails"] = {
  sizes: [[390, 844]],
  db: { seed: "existing", getError: true },
  async run(t) {
    await ready(t); await view(t, "profile"); await t.wait(300);
    const b = await t.text("#profile-b");
    t.check(/history could not be loaded/.test(b) && !/Proposed target/.test(b), "a failed history read gives a plain line and no proposal");
    t.equal(await t.page.evaluate(() => document.querySelectorAll("[data-checkin]").length), 0, "nothing to accept");
  }
};
S["gate-week-over-100"] = {
  sizes: [[390, 844]],
  db: { seed: "setup", defaultLimit: 100 },
  async run(t) {
    await ready(t);
    await t.page.evaluate(() => { const f = window.__fake, d = f.ymd(0); for (let i = 0; i < 130; i++) window.__store["meals/" + d + "-" + String(i).padStart(3, "0")] = { date: d, time: "12:00", type: "snack", name: "Bite " + i, kcal: 10, p: 0, c: 2, f: 0 }; f.externalSet("meals/" + d + "-last", { date: d, time: "12:30", type: "snack", name: "Bite last", kcal: 10, p: 0, c: 2, f: 0 }); });
    await t.wait(400);
    t.equal(await t.text("#meal-count"), "131 entries", "a week with more than 100 entries is read whole");
    t.check(/1,310 kcal/.test(await t.text("#day-tag")), "and counted whole");
  }
};
/* D1: the ruler */
S["gate-weight-ruler"] = {
  db: { seed: "existing" },
  async run(t) {
    const p = t.page;
    await ready(t);
    const info = await p.evaluate(() => { const f = window.__fake, s = window.__store, ks = Object.keys(s).filter(k => k.indexOf("weights/") === 0).sort(); return { today: f.ymd(0), last: s[ks[ks.length - 1]].kg, n: ks.length }; });
    await view(t, "profile"); await t.wait(300);
    t.equal(await p.inputValue("#w-val"), info.last.toFixed(1), "the ruler opens on the last weigh-in");
    await p.click("#w-save"); await t.wait(200);
    t.check(/Move the ruler or type your weight first/.test(await t.text("#w-note")), "untouched, Log Weight saves nothing and says what to do");
    t.equal((await tapWrites(t)).length, 0, "no write");
    /* more than 5% away from the last weigh-in: asked first */
    const far = Math.round(info.last * 1.08 * 10) / 10;
    await p.fill("#w-val", String(far)); await p.keyboard.press("Tab"); await p.click("#w-save"); await t.wait(200);
    t.check(/8% above your last weigh-in/.test(await t.text("#w-note")) && /Tap Log Weight again/.test(await t.text("#w-note")), "a jump over 5% asks first: " + await t.text("#w-note"));
    t.equal((await tapWrites(t)).length, 0, "and saves nothing yet");
    await t.shot("confirm-jump");
    await p.click("#w-save"); await t.wait(200);
    t.equal((await t.store())["weights/" + info.today], { date: info.today, kg: far }, "the second tap saves it");
    /* within 5%: one tap */
    await p.evaluate(d => window.__fake.externalDelete("weights/" + d), info.today); await t.wait(300);
    const near = Math.round((info.last + 0.4) * 10) / 10;
    await p.fill("#w-val", near.toFixed(1)); await p.keyboard.press("Tab"); await p.click("#w-save"); await t.wait(200);
    t.equal((await t.store())["weights/" + info.today], { date: info.today, kg: near }, "a normal weigh-in saves with one tap");
    /* a second value for a day that already has one: asked too */
    await p.click("#w-plus"); await p.click("#w-save"); await t.wait(200);
    t.check(/already has a weigh-in/.test(await t.text("#w-note")), "a second value for the same day asks first: " + await t.text("#w-note"));
    t.equal((await t.store())["weights/" + info.today].kg, near, "and the first value stays until confirmed");
    await p.click("#w-save"); await t.wait(200);
    t.equal((await t.store())["weights/" + info.today].kg, Math.round((near + 0.1) * 10) / 10, "the second tap replaces it");
  }
};
S["gate-weight-before-loaded"] = {
  sizes: [[390, 844]],
  db: { seed: "existing", readDelay: 900 },
  async run(t) {
    const p = t.page;
    await t.wait(250);
    /* the database is connected, nothing has arrived yet: a tap that gets through must not save the default 60 */
    const note = await p.evaluate(() => { const i = document.getElementById("w-val"); i.value = "60.0"; i.dispatchEvent(new Event("input", { bubbles: true })); document.getElementById("w-save").click(); return document.getElementById("w-note").textContent; });
    t.check(/still loading/.test(note), "before the weigh-ins are in, Log Weight says so: " + note);
    await ready(t);
    t.equal((await tapWrites(t)).length, 0, "and nothing was written");
  }
};
/* C1: the rate crosses zero only on a second tap, and a new rate can be applied at once */
S["gate-rate-apply-now"] = {
  db: { seed: "setup" },
  async run(t) {
    const p = t.page, cfg = async () => (await t.store())["config/main"];
    await ready(t); await view(t, "profile"); await t.wait(200);
    const k0 = (await cfg()).targets.kcal;
    t.equal(await p.evaluate(() => document.querySelectorAll("[data-rate-apply]").length), 0, "nothing to apply before the rate changes");
    await p.click('[data-rate="0.05"]'); await t.wait(150); await p.click('[data-rate="0.05"]'); await t.wait(200);
    t.equal([(await cfg()).person.gainRatePct, (await cfg()).targets.kcal], [0.5, k0], "the stepper changes the rate and leaves the targets");
    const w = 70, kNew = Math.round((k0 + 0.1 * w / 100 * 7700 / 7) / 10) * 10;
    t.check(new RegExp(kNew.toLocaleString("en-GB")).test(await t.text("#profile-a")) && await t.visible("[data-rate-apply]"), "the page offers the target for the new rate: " + kNew);
    await t.shot("offer");
    await p.click("[data-rate-apply]"); await t.wait(300);
    const c = await cfg();
    t.equal(c.targets.kcal, kNew, "Apply New Rate Now moves the calories by the change in daily surplus");
    t.equal([c.targets.p, c.targets.f, c.targets.c], [140, Math.round(kNew * 0.25 / 9), Math.round((kNew - 4 * 140 - 9 * Math.round(kNew * 0.25 / 9)) / 4)], "and rebuilds the macros the usual way");
    t.equal(await p.evaluate(() => document.querySelectorAll("[data-rate-apply]").length), 0, "the offer is gone");
    /* down through zero: stops at 0 freely, asks before a loss */
    for (let i = 0; i < 10; i++) { await p.click('[data-rate="-0.05"]'); await t.wait(60); }
    t.equal([(await cfg()).person.gainRatePct, (await cfg()).person.goal], [0, "hold"], "stepping down stops at 0 and hold without asking");
    await p.click('[data-rate="-0.05"]'); await t.wait(150);
    t.equal((await cfg()).person.gainRatePct, 0, "the first tap below zero saves nothing");
    t.check(/sets a weekly loss\. Tap − again to confirm/.test(await t.text("#profile-a")), "and asks");
    await t.shot("confirm-loss");
    await p.click('[data-rate="-0.05"]'); await t.wait(150);
    t.equal([(await cfg()).person.gainRatePct, (await cfg()).person.goal, (await cfg()).person.proteinPerKg], [-0.05, "lose", 2.2], "the second tap makes it a loss");
  }
};
/* C1: no saved rate means 0, not a default pace */
S["gate-missing-rate"] = {
  sizes: [[390, 844]],
  db: { seed: "setup", seedConfig: { person: { goal: "lose", gainRatePct: null } } },
  async run(t) {
    await ready(t); await view(t, "profile"); await t.wait(200);
    t.check(/0\.00%/.test(await rowText(t, "Weekly change")) && /eating at maintenance/.test(await t.text("#profile-a")), "a missing rate is shown and used as 0");
  }
};
/* A2: log-only mode shows no BMI and no evidence tags */
S["gate-log-only-hides"] = {
  sizes: [[390, 844]],
  db: { seed: "existing", seedConfig: { person: { goal: "hold", gainRatePct: 0, proteinPerKg: 1.6 }, setup: { by: "chat", at: "2026-11-01T08:00:00.000Z", version: 1, gate: ["pregnant"], mode: "log-only" } } },
  async run(t) {
    await ready(t); await view(t, "profile"); await t.wait(200);
    const a = await t.text("#profile-a");
    t.check(!/BMI/.test(a) && /Log only/.test(a), "no BMI row in log-only mode");
    t.equal(await t.page.evaluate(() => document.querySelectorAll("[data-rate],[data-checkin],[data-rate-apply]").length), 0, "no rate stepper, no check-in buttons");
    await view(t, "stack"); await t.wait(200);
    t.equal(await t.page.evaluate(() => [document.querySelectorAll("#explain details.ex").length > 0, document.querySelectorAll("#explain .ev").length]), [true, 0], "How It Helps rows carry no evidence tag");
    await t.shot("stack");
  }
};
/* F2: what a supplement was when it was taken stays with the day */
S["gate-supplement-history"] = {
  sizes: [[390, 844]],
  db: { seed: "setup", seedConfig: { slots: [{ id: "am", label: "Morning", time: "08:00" }], supplements: [{ id: "whey", name: "Whey protein", dose: "1 scoop", slot: "am", kcal: 120, p: 24, c: 3, f: 2 }] } },
  async run(t) {
    const p = t.page;
    await ready(t);
    const td = await p.evaluate(() => window.__fake.ymd(0));
    await view(t, "stack"); await p.click('#supps [data-supp="whey"][data-delta="1"]'); await t.wait(900);
    t.equal((await t.store())["days/" + td], { date: td, supps: { whey: 1 }, nut: { whey: { kcal: 120, p: 24, c: 3, f: 2 } } }, "the day is saved with the item's nutrition as of now");
    /* the supplement is edited afterwards, then removed */
    await p.evaluate(() => { const c = JSON.parse(JSON.stringify(window.__store["config/main"])); c.supplements[0].kcal = 300; c.supplements[0].p = 60; window.__fake.externalSet("config/main", c); });
    await view(t, "today"); await t.wait(300);
    t.check(/120 kcal/.test(await t.text("#day-tag")) && /24\/140 g/.test(await t.text("#totals")), "editing the supplement does not rewrite the day already logged: " + await t.text("#day-tag"));
    await view(t, "stack"); await p.click('#supps [data-supp="whey"][data-delta="1"]'); await t.wait(900);
    t.equal((await t.store())["days/" + td].nut.whey.kcal, 120, "a second serving the same day keeps the day's saved value");
    await p.evaluate(() => { const c = JSON.parse(JSON.stringify(window.__store["config/main"])); c.supplements = []; window.__fake.externalSet("config/main", c); });
    await view(t, "today"); await t.wait(300);
    t.check(/240 kcal/.test(await t.text("#day-tag")), "removing the supplement keeps what was eaten: " + await t.text("#day-tag"));
    /* the assistant rewrites today as counts only: the saved nutrition is kept on screen and put back in the day */
    await p.evaluate(() => { const f = window.__fake, c = JSON.parse(JSON.stringify(window.__store["config/main"])); c.supplements = [{ id: "whey", name: "Whey protein", dose: "1 scoop", slot: "am", kcal: 130, p: 25, c: 3, f: 2 }]; f.externalSet("config/main", c); f.externalSet("days/" + f.ymd(0), { date: f.ymd(0), supps: { whey: 1 } }); });
    await t.wait(500);
    t.check(/120 kcal/.test(await t.text("#day-tag")), "a day rewritten without its saved nutrition keeps the numbers it had: " + await t.text("#day-tag"));
    t.equal(((await t.store())["days/" + td].nut || {}).whey, { kcal: 120, p: 24, c: 3, f: 2 }, "and the saved nutrition is written back into the day");
    /* a day that never had saved nutrition (logged from chat) counts with the settings of the moment... */
    const yd = await p.evaluate(() => { const f = window.__fake, d = f.ymd(1); f.externalSet("days/" + d, { date: d, supps: { whey: 1 } }); return d; });
    await t.wait(400);
    const pick = async () => { let b = await p.$('#week [data-day="' + yd + '"]'); if (!b) { await p.click("#btn-prev"); await t.wait(400); b = await p.$('#week [data-day="' + yd + '"]'); } await b.click(); await t.wait(250); return t.text("#day-tag"); };
    t.check(/130 kcal/.test(await pick()), "a day without saved nutrition uses the current settings: " + await t.text("#day-tag"));
    /* ...and keeps them when the supplement is edited or removed while the page is open */
    await p.evaluate(() => { const c = JSON.parse(JSON.stringify(window.__store["config/main"])); c.supplements[0].kcal = 500; window.__fake.externalSet("config/main", c); });
    await t.wait(500);
    t.check(/130 kcal/.test(await t.text("#day-tag")), "editing the supplement leaves a chat-logged day as it was: " + await t.text("#day-tag"));
    t.equal(((await t.store())["days/" + yd].nut || {}).whey, { kcal: 130, p: 25, c: 3, f: 2 }, "its old numbers are saved in the day at that moment");
    await p.evaluate(() => { const c = JSON.parse(JSON.stringify(window.__store["config/main"])); c.supplements = []; window.__fake.externalSet("config/main", c); });
    await t.wait(400);
    t.check(/130 kcal/.test(await t.text("#day-tag")), "and so does removing it: " + await t.text("#day-tag"));
  }
};
/* ---------- the support line on the log-only screen: names and site addresses checked on each organisation's own site ---------- */
S["support-line"] = {
  sizes: [[320, 568], [390, 844], [1280, 800]],
  db: {},
  async run(t) {
    const p = t.page;
    await p.waitForSelector('#ftux:not([hidden]) [data-act="setup"]'); await p.click('[data-act="setup"]');
    await p.waitForSelector('form[data-step="safety"]'); await p.check('input[name="gate"][value="ed"]'); await p.click("#fx-next");
    await p.waitForSelector('form[data-step="logonly"]'); await t.wait(150);
    const items = await p.evaluate(() => [].map.call(document.querySelectorAll(".fx-orgs li"), li => li.textContent));
    t.equal(items, ["UK: Beat, beateatingdisorders.org.uk", "US: National Eating Disorders Association (NEDA), nationaleatingdisorders.org",
      "Australia: Butterfly Foundation, butterfly.org.au", "Canada: National Eating Disorder Information Centre (NEDIC), nedic.ca"], "four organisations, each with its country and site address");
    const txt = await t.text("#ftux");
    t.check(/Somewhere else\? Ask your doctor about an eating-disorder helpline in your country\./.test(txt), "and a line for everywhere else");
    t.check(!/\d{3}[- .]\d{3,4}/.test(txt) && !/https?:|<a /.test(await p.evaluate(() => document.querySelector(".fx-orgs").innerHTML)), "no phone number and no link: plain text only");
    const fit = await p.evaluate(() => { const vw = document.documentElement.clientWidth; return [].every.call(document.querySelectorAll(".fx-orgs li"), li => { const b = li.getBoundingClientRect(); return b.right <= vw && li.scrollWidth <= li.clientWidth + 1; }) && document.documentElement.scrollWidth <= vw + 1; });
    t.check(fit, "the list fits the screen");
    await p.evaluate(() => document.querySelector(".fx-orgs").scrollIntoView({ block: "center" })); await t.shot("log-only");
    /* without the eating-disorder tick the list is not shown */
    await p.click('[data-act="back"]'); await p.waitForSelector('form[data-step="safety"]');
    await p.uncheck('input[name="gate"][value="ed"]'); await p.check('input[name="gate"][value="pregnant"]'); await p.click("#fx-next");
    await p.waitForSelector('form[data-step="logonly"]'); await t.wait(150);
    t.equal(await p.evaluate(() => document.querySelectorAll(".fx-orgs").length), 0, "not shown for the other reasons");
    t.equal((await ownWrites(t)).length, 0, "nothing written");
  }
};
/* ---------- the artifact picture: named beside the title, never needed by the page ---------- */
const thumbReqs = new WeakMap();
S["thumbnail-optional"] = {
  sizes: [[390, 844]],
  repo: "OWNER/name",            /* run.js then loads a copy of index.html alone in an empty folder: no thumb.png beside it */
  db: { seed: "existing" },
  async before(page) { const all = []; thumbReqs.set(page, all); page.on("request", r => all.push(r.url())); page.on("requestfailed", r => all.push("FAILED " + r.url())); },
  async run(t) {
    await ready(t);
    const head = await t.page.evaluate(() => { const l = document.querySelector('link[rel="artifact-thumbnail"]'), ti = document.querySelector("title");
      return { href: l && l.getAttribute("href"), afterTitle: !!(l && ti && ti.nextElementSibling === l), links: document.querySelectorAll("link").length }; });
    t.equal(head, { href: "thumb.png", afterTitle: true, links: 1 }, "the page names thumb.png right after its title");
    for (const v of ["stack", "trends", "profile", "today"]) { await view(t, v); }
    t.check(/kcal/.test(await t.text("#main")), "the page draws with no thumb.png beside it");
    const reqs = thumbReqs.get(t.page) || [];
    t.equal(reqs.filter(u => /thumb\.png|^FAILED/.test(u)), [], "the page never asks for the picture, and no request fails");
    const fs = require("fs"), path = require("path"), f = path.resolve(__dirname, "../skills/chonk/assets/app/thumb.png");
    if (t.check(fs.existsSync(f), "thumb.png is beside index.html in the skill (node tests/make-thumb.js draws it)")) {
      const b = fs.readFileSync(f);
      t.equal([b.slice(1, 4).toString(), b.readUInt32BE(16), b.readUInt32BE(20)], ["PNG", 1200, 630], "it is a 1200 x 630 PNG");
      t.check(b.length < 1e6, "and under 1 MB (" + b.length + " bytes)");
    }
  }
};
/* ---------- supplement history: a past day written from chat without "nut" is completed on load ----------
   The one write the page makes without a tap (index.html, sealPast). Invented round numbers. */
const SEAL_SUPPS = [{ id: "whey", name: "Whey protein", dose: "1 scoop", slot: "am", kcal: 120, p: 24, c: 3, f: 2 }, { id: "fishoil", name: "Fish oil", dose: "1 capsule", slot: "am", kcal: 10, p: 0, c: 0, f: 1 }];
const sealCfg = { slots: [{ id: "am", label: "Morning", time: "08:00" }], supplements: SEAL_SUPPS };
const sealDay = n => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - n); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
const sealDocs = (n, extra) => { const o = {}; for (let i = 0; i <= n; i++) o["days/" + sealDay(i)] = { date: sealDay(i), supps: { whey: 1, fishoil: 1 } }; return Object.assign(o, extra || {}); };
const WHEY = { kcal: 120, p: 24, c: 3, f: 2 }, FISH = { kcal: 10, p: 0, c: 0, f: 1 };
const sealTag = async (t, day) => { const p = t.page; let b = await p.$('#week [data-day="' + day + '"]'); if (!b) { await p.click("#btn-prev"); await t.wait(400); b = await p.$('#week [data-day="' + day + '"]'); } await b.click(); await t.wait(300); return t.text("#day-tag"); };
const revisit = async (t, change) => { await t.page.evaluate(src => { const d = JSON.parse(JSON.stringify(window.__store)); new Function("d", src)(d); window.__fake.carryOver(d); }, change); await t.page.reload(); await ready(t); await t.wait(700); };
/* the gap this closes: the supplement is edited, then removed, while the page is closed. Three visits. */
S["seal-past-closes-the-gap"] = {
  sizes: [[390, 844]],
  db: { seed: "setup", carry: true, seedConfig: sealCfg, docs: sealDocs(6, {
    /* an older day that already holds a value for one item keeps it and gets the other; an item no longer on the list is left alone */
    ["days/" + sealDay(8)]: { date: sealDay(8), supps: { whey: 2, fishoil: 1, gone: 1 }, nut: { whey: { kcal: 100, p: 20, c: 2, f: 1 } } },
    ["days/" + sealDay(9)]: { date: sealDay(9), supps: { gone: 1 } },
    ["days/" + sealDay(10)]: { date: sealDay(10), supps: { whey: 0 } }
  }) },
  async run(t) {
    const yd = sealDay(1), td = sealDay(0);
    await ready(t); await t.wait(700);
    const first = await sealTag(t, yd);
    t.check(/130 kcal/.test(first), "first visit: yesterday counts 130 kcal of supplements: " + first);
    const st = await t.store(), sw = await seals(t);
    for (let i = 1; i <= 6; i++) t.equal(st["days/" + sealDay(i)], { date: sealDay(i), supps: { whey: 1, fishoil: 1 }, nut: { whey: WHEY, fishoil: FISH } }, "day " + i + " ago now holds the values, counts untouched");
    t.equal(st["days/" + td], { date: td, supps: { whey: 1, fishoil: 1 } }, "today's day is not touched without a tap");
    t.equal(st["days/" + sealDay(8)], { date: sealDay(8), supps: { whey: 2, fishoil: 1, gone: 1 }, nut: { whey: { kcal: 100, p: 20, c: 2, f: 1 }, fishoil: FISH } }, "a value already saved is kept, the missing one is added, an unknown item gets none");
    t.equal(st["days/" + sealDay(9)], { date: sealDay(9), supps: { gone: 1 } }, "a day that only counts an item no longer on the list is not written");
    t.equal(st["days/" + sealDay(10)], { date: sealDay(10), supps: { whey: 0 } }, "a count of 0 is not written");
    t.equal(sw.map(w => w.path).sort(), [1, 2, 3, 4, 5, 6, 8].map(i => "days/" + sealDay(i)).sort(), "one update for each such past day, once");
    t.check(sw.every(w => w.ok && w.op === "update" && Object.keys(w.data).join() === "nut"), "each is an update of nut alone, never a set");
    t.equal((await tapWrites(t)).length, 0, "and nothing else was written");
    await t.shot("first-visit");
    /* second visit: whey was edited from chat while the page was closed */
    await revisit(t, "d['config/main'].supplements[0].kcal = 500; d['config/main'].supplements[0].p = 50;");
    const second = await sealTag(t, yd);
    t.check(/130 kcal/.test(second), "second visit, whey now 500 kcal: yesterday still counts 130: " + second);
    t.equal((await t.writes()).length, 0, "the second visit writes nothing: every past day already has its values");
    await t.shot("second-visit-after-edit");
    /* third visit: the whole list was removed while the page was closed */
    await revisit(t, "d['config/main'].supplements = [];");
    const third = await sealTag(t, yd);
    t.check(/130 kcal/.test(third), "third visit, list emptied: yesterday still counts 130: " + third);
    t.equal((await t.writes()).length, 0, "and the third visit writes nothing");
    await t.shot("third-visit-empty-list");
  }
};
/* the whole history on the first visit: every past day once, one at a time, also the days older than any screen reads */
const sealAll = (t, n) => t.page.waitForFunction(k => window.__writes.length >= k, n, { timeout: 30000 }).catch(() => {});
S["seal-past-whole-history"] = {
  sizes: [[390, 844]],
  db: { seed: "setup", carry: true, cacheFirst: true, cacheDelay: 900, seedConfig: sealCfg, docs: sealDocs(100) },
  async run(t) {
    await t.wait(600);
    t.equal((await t.writes()).length, 0, "nothing is written while only the cache has answered");
    await ready(t); await sealAll(t, 100); await t.wait(800);
    await view(t, "trends"); await t.wait(600); await view(t, "profile"); await t.wait(600); await view(t, "today"); await t.wait(600);
    let sw = await seals(t);
    t.equal(sw.map(w => w.path).sort(), Array.from({ length: 100 }, (_, i) => "days/" + sealDay(i + 1)).sort(), "all 100 past days on the first visit, each once, however long the page stays open");
    t.check(sw.every((w, i) => w.ok && (!i || w.at >= sw[i - 1].at)), "one at a time, all saved");
    t.equal((await tapWrites(t)).length, 0, "nothing else");
    t.equal((await t.store())["days/" + sealDay(0)].nut, undefined, "today is left alone");
    /* whey is edited from chat while the page is closed: a day older than the 62 recent days keeps its total */
    await revisit(t, "d['config/main'].supplements[0].kcal = 500;");
    await t.wait(1200);
    t.equal((await t.store())["days/" + sealDay(90)].nut, { whey: WHEY, fishoil: FISH }, "the day 90 days ago holds the values it was completed with");
    t.equal((await t.writes()).length, 0, "the next visit writes nothing");
    const tag = await sealTag(t, sealDay(1));
    t.check(/130 kcal/.test(tag), "yesterday still counts 130 kcal: " + tag);
  }
};
/* an edit while the page is open: days that already hold their values are not written again, today is written once */
S["seal-past-no-second-write"] = {
  sizes: [[390, 844]],
  db: { seed: "setup", seedConfig: sealCfg, docs: sealDocs(9) },
  async run(t) {
    await ready(t); await sealAll(t, 9); await t.wait(800);
    t.equal((await seals(t)).length, 9, "nine past days completed");
    await t.page.evaluate(() => { const c = JSON.parse(JSON.stringify(window.__store["config/main"])); c.supplements[0].kcal = 300; window.__fake.externalSet("config/main", c); });
    await t.wait(2000);
    for (const v of ["stack", "trends", "profile", "today"]) await view(t, v);
    await t.wait(1000);
    const later = (await t.writes()).slice(9);
    t.equal(later.map(w => w.op + " " + w.path + " " + JSON.stringify(w.data)), ["update days/" + sealDay(0) + " " + JSON.stringify({ nut: { whey: WHEY } })], "after the edit only today is written, once, with the edited item's values from before the edit");
    const st = await t.store();
    for (let i = 1; i <= 9; i++) t.equal(st["days/" + sealDay(i)].nut, { whey: WHEY, fishoil: FISH }, "day " + i + " ago holds both values");
  }
};
/* chat saves a value after this page read the day: the page reads the day again before it writes and leaves the value alone */
S["seal-past-keeps-newer-value"] = {
  sizes: [[390, 844]],
  db: { seed: "setup", seedConfig: sealCfg, docs: { ["days/" + sealDay(20)]: { date: sealDay(20), supps: { zinc: 1 } } } },
  async run(t) {
    const old = sealDay(20);
    await ready(t); await t.wait(1500);
    t.equal((await t.writes()).length, 0, "an item that is not on the list: nothing written");
    await t.page.evaluate(d => window.__fake.externalSet("days/" + d, { date: d, supps: { zinc: 1 }, nut: { zinc: { kcal: 50, p: 5, c: 5, f: 1 } } }), old);
    await t.wait(300);
    await t.page.evaluate(() => { const c = JSON.parse(JSON.stringify(window.__store["config/main"])); c.supplements.push({ id: "zinc", name: "Zinc", dose: "1 tablet", slot: "am", kcal: 80, p: 8, c: 8, f: 2 }); window.__fake.externalSet("config/main", c); });
    await t.wait(2500);
    t.equal((await t.store())["days/" + old].nut, { zinc: { kcal: 50, p: 5, c: 5, f: 1 } }, "the value chat saved is still there");
    t.equal((await t.writes()).length, 0, "and the page wrote nothing");
    const tag = await sealTag(t, old).catch(() => "");
    if (tag) t.check(/50 kcal/.test(tag), "the page shows the saved 50 kcal, not the list's 80: " + tag);
  }
};
/* values already in a day go back exactly as stored: text stays text, an out-of-range number and an extra field stay */
S["seal-past-keeps-stored-form"] = {
  sizes: [[390, 844]],
  db: { seed: "setup", seedConfig: sealCfg, docs: {
    ["days/" + sealDay(1)]: { date: sealDay(1), supps: { whey: 1, fishoil: 1 }, nut: { whey: { kcal: 100.5, p: 20, c: 2, f: 1, label: "old tub" } } },
    ["days/" + sealDay(2)]: { date: sealDay(2), supps: { whey: 1, fishoil: 1 }, nut: { whey: { kcal: "100", p: "20", c: 2, f: 1 } } },
    ["days/" + sealDay(3)]: { date: sealDay(3), supps: { whey: 1, fishoil: 1 }, nut: { whey: { kcal: 6000, p: 20, c: 2, f: 1 } } }
  } },
  async run(t) {
    await ready(t); await sealAll(t, 3); await t.wait(600);
    const w = await seals(t), pay = d => (w.find(x => x.path === "days/" + d) || { data: {} }).data.nut;
    t.equal(w.length, 3, "three days get the missing fish oil value");
    t.equal(pay(sealDay(1)), { whey: { kcal: 100.5, p: 20, c: 2, f: 1, label: "old tub" }, fishoil: FISH }, "an extra field goes back as stored");
    t.equal(pay(sealDay(2)), { whey: { kcal: "100", p: "20", c: 2, f: 1 }, fishoil: FISH }, "numbers stored as text go back as text");
    t.equal(pay(sealDay(3)), { whey: { kcal: 6000, p: 20, c: 2, f: 1 }, fishoil: FISH }, "an out-of-range number goes back unchanged");
    const st = await t.store();
    t.equal([1, 2, 3].map(i => st["days/" + sealDay(i)].nut.whey), [{ kcal: 100.5, p: 20, c: 2, f: 1, label: "old tub" }, { kcal: "100", p: "20", c: 2, f: 1 }, { kcal: 6000, p: 20, c: 2, f: 1 }], "the stored whey values are exactly as before");
  }
};
/* a day rewritten as counts only straight after it was completed gets its values back at once, so a later edit and reload cannot change it */
S["seal-past-rewrite-put-back"] = {
  sizes: [[390, 844]],
  db: { seed: "setup", carry: true, seedConfig: sealCfg, docs: sealDocs(3) },
  async run(t) {
    const yd = sealDay(1);
    await ready(t); await sealAll(t, 3); await t.wait(400);
    await t.page.evaluate(d => window.__fake.externalSet("days/" + d, { date: d, supps: { whey: 1, fishoil: 1 } }), yd);
    await t.wait(600);
    t.equal((await t.store())["days/" + yd].nut, { whey: WHEY, fishoil: FISH }, "the values are stored again within a moment");
    t.equal((await seals(t)).filter(w => w.path === "days/" + yd).length, 2, "by one more update of that day");
    await revisit(t, "d['config/main'].supplements[0].kcal = 300;");
    const tag = await sealTag(t, yd);
    t.check(/130 kcal/.test(tag), "after an edit and a reload yesterday still counts 130 kcal: " + tag);
    t.equal((await t.writes()).length, 0, "and the reload writes nothing");
  }
};
/* a tap on a past day still saves the whole day with its values, and the two writes do not fight */
S["seal-past-then-tap"] = {
  sizes: [[390, 844]],
  db: { seed: "setup", seedConfig: sealCfg, docs: sealDocs(2) },
  async run(t) {
    const p = t.page, yd = sealDay(1);
    await ready(t); await t.wait(600);
    await sealTag(t, yd);
    await view(t, "stack"); await p.click('#supps [data-supp="whey"][data-delta="1"]'); await t.wait(1000);
    t.equal((await t.store())["days/" + yd], { date: yd, supps: { whey: 2, fishoil: 1 }, nut: { whey: WHEY, fishoil: FISH } }, "a tap on a past day saves the count and keeps the saved values");
  }
};
/* where it must not happen */
S["seal-past-not-before-setup"] = {
  sizes: [[390, 844]],
  db: { docs: sealDocs(6) },
  async run(t) {
    await t.page.waitForSelector('#ftux:not([hidden]) [data-act="sample"]'); await t.wait(800);
    t.equal(await state(t), "first-run", "no settings: first run");
    t.equal((await t.writes()).length, 0, "first run writes nothing");
    await t.page.click('[data-act="sample"]'); await t.wait(800);
    for (const v of ["stack", "trends", "profile", "today"]) await view(t, v);
    t.equal((await t.writes()).length, 0, "the sample preview writes nothing");
    await t.page.click("#sample-exit"); await t.wait(800);
    t.equal((await t.writes()).length, 0, "and leaving it writes nothing");
  }
};
/* A snapshot has no database: its documents live in the page. The page's own guard (sealPast returns when snapshotAt is set)
   cannot be seen from outside, so this checks the state, the total, and that the page text does not change on a second look. */
S["seal-past-not-in-snapshot"] = {
  sizes: [[390, 844]],
  noHarness: true,
  embed: { exportedAt: "2026-01-05 09:00", docs: Object.assign({ "config/main": Object.assign({ timezone: "Europe/Berlin", dayStartHour: 0, targets: { kcal: 2000, p: 110, c: 250, f: 56 }, person: { weightKg: 70 } }, sealCfg) }, sealDocs(6)) },
  async run(t) {
    await t.wait(1200);
    t.equal(await state(t), "snapshot", "a saved copy opens as a snapshot");
    const a = await sealTag(t, sealDay(1));
    t.check(/130 kcal/.test(a), "yesterday reads 130 kcal of supplements: " + a);
    for (const v of ["stack", "trends", "profile", "today"]) await view(t, v);
    t.equal(await sealTag(t, sealDay(1)), a, "and reads the same after a look around");
  }
};
S["seal-past-read-only"] = {
  sizes: [[390, 844]],
  db: { mode: "readonly", docs: sealDocs(6) },
  async run(t) {
    const p = t.page;
    /* a signed-in visitor on the shared page: no settings, writes refused. Only the probe at the Set up tap is tried. */
    await p.waitForSelector('#ftux:not([hidden]) [data-act="setup"]'); await t.wait(600);
    t.equal((await t.writes()).length, 0, "nothing is tried before the tap");
    await p.click('[data-act="setup"]'); await t.wait(900);
    t.equal(await state(t), "preview-visitor", "the read-only preview");
    t.equal((await t.writes()).map(x => x.op + " " + x.path + ":" + x.ok), ["set config/probe:false"], "the refused probe is the only attempt");
  }
};
/* Settings exist but every write is refused (a reader of somebody's shared copy). The page cannot know that without
   trying: one attempt on the first visit, no error shown, and no attempt at all on later visits from this device. */
S["seal-past-refused-stops"] = {
  sizes: [[390, 844]],
  db: { seed: "setup", mode: "readonly", carry: true, seedConfig: sealCfg, docs: sealDocs(6) },
  async run(t) {
    await ready(t); await t.wait(1500);
    for (const v of ["trends", "profile", "today"]) await view(t, v);
    const w = await t.writes();
    t.equal(w.map(x => x.op + ":" + x.ok), ["update:false"], "one refused attempt and no more");
    t.check(/130 kcal/.test(await sealTag(t, sealDay(1))), "the day still reads with the current values");
    t.check(!/not saved|couldn.t save|try again/i.test(await t.text("#main")), "no error is shown for a write the user did not ask for");
    await revisit(t, "");
    await t.wait(1500);
    for (const v of ["trends", "profile", "today"]) await view(t, v);
    t.equal((await t.writes()).length, 0, "the next visit from this device tries nothing");
    t.check(/130 kcal/.test(await sealTag(t, sealDay(1))), "and still reads the day");
  }
};
/* a refusal remembered on this device ends with the first saved tap: the owner's days are completed again */
S["seal-past-refusal-forgotten-after-tap"] = {
  sizes: [[390, 844]],
  db: { seed: "setup", mode: "readonly", seedConfig: sealCfg, docs: sealDocs(4) },
  async run(t) {
    await ready(t); await t.wait(1500);
    const mark = () => t.page.evaluate(() => { try { return localStorage.getItem("chonk-seal-refused"); } catch (_) { return "no storage"; } });
    t.equal((await t.writes()).map(x => x.op + ":" + x.ok), ["update:false"], "refused once");
    t.equal(await mark(), (await t.store())["config/main"].setup.at, "the refusal is remembered for this database on this device");
    await t.page.evaluate(() => window.__fake.setMode("ok"));
    await view(t, "stack"); await t.page.click('#supps [data-supp="whey"][data-delta="1"]'); await t.wait(1200);
    t.equal((await t.store())["days/" + sealDay(0)].nut, { whey: WHEY, fishoil: FISH }, "the tap is saved with the day's values");
    t.equal(await mark(), "", "a saved tap clears the mark, so the next visit completes the owner's past days again");
  }
};
/* F2: adding an item today does not turn the earlier days into misses */
S["gate-full-stack-history"] = {
  sizes: [[390, 844]],
  db: { seed: "existing" },
  async run(t) {
    const p = t.page;
    await ready(t); await view(t, "trends"); await t.wait(400);
    const lit = () => p.evaluate(() => { const x = [...document.querySelectorAll("#tiles-habits .tile")].find(e => e.querySelector(".t-title").textContent === "Full Stack"); return x ? x.querySelectorAll('rect[fill="var(--p)"]').length : -1; });
    const before = await lit();
    t.check(before >= 20, "most of the last 30 days are full-stack days (" + before + ")");
    await p.evaluate(() => { const c = JSON.parse(JSON.stringify(window.__store["config/main"])); c.supplements.push({ id: "vitd", name: "Vitamin D", dose: "1 tablet", slot: "wake", kcal: 0, p: 0, c: 0, f: 0 }); window.__fake.externalSet("config/main", c); });
    await t.wait(400);
    t.equal(await lit(), before, "a newly added item leaves the earlier days as they were");
  }
};
/* G2: "no database" answered too early is asked again */
S["gate-null-then-db"] = {
  sizes: [[390, 844]],
  db: { mode: "null" },
  async run(t) {
    await t.page.waitForSelector("#fx-h"); await t.wait(100);
    t.equal(await state(t), "preview-signed-out", "first answer: no database, the preview is shown");
    await t.page.evaluate(() => window.__fake.setMode("ok"));
    await t.page.waitForFunction(() => document.documentElement.getAttribute("data-state") === "first-run", null, { timeout: 6000 });
    t.check(await t.visible('[data-act="setup"]'), "when the database appears the page offers setup, without a reload");
  }
};
/* K3: the address the page gives is the public repository */
S["gate-repo-address"] = {
  sizes: [[390, 844]],
  db: { seed: "setup" },
  async run(t) {
    t.equal(await t.page.getAttribute('meta[name="chonk:repo"]', "content"), "abhishekm47/kcal-chonk", "the chonk:repo tag is filled in");
    await t.page.waitForSelector('[data-home="meal"]'); await t.page.click('[data-home="meal"]'); await t.wait(100);
    t.equal(await t.text("#cp-skill"), "https://github.com/abhishekm47/kcal-chonk/releases/latest", "Connect gives the release address");
    t.check((await t.evaluateText("#cp-code")).includes("/plugin marketplace add abhishekm47/kcal-chonk"), "and the Claude Code commands name the repository");
  }
};

/* ---------- release gate, second round ---------- */
/* a day n days ago in the test time zone, worked out here because seed documents are fixed before the page loads */
const dz = n => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(Date.now() - n * 864e5));
/* adult male, 70 kg, 175 cm: resting burn about 1,640, formula about 2,550 at activity 1.55 */
const gCfg = over => {
  const c = baseCfg({ slots: [], supplements: [], person: { weightKg: 70, heightCm: 175, born: "1995-01-01", sex: "male", goal: "hold", gainRatePct: 0, proteinPerKg: 1.6, activity: 1.55 } });
  for (const k in (over || {})) { if (over[k] && typeof over[k] === "object" && !Array.isArray(over[k]) && c[k] && typeof c[k] === "object" && !Array.isArray(c[k])) c[k] = Object.assign({}, c[k], over[k]); else c[k] = over[k]; }
  return c;
};
/* days 1..n ago: three meals adding up to kcalFn(i) (null: none) and a weigh-in of kgFn(i) (null: none) */
function gHist(cfg, n, kcalFn, kgFn) {
  const docs = { "config/main": cfg };
  for (let i = 1; i <= n; i++) {
    const d = dz(i), k = kcalFn(i), kg = kgFn ? kgFn(i) : null;
    if (k != null) { const a = Math.round(k * 0.25), b = Math.round(k * 0.35);
      docs["meals/" + d + "-0800-a"] = { date: d, time: "08:00", type: "meal", name: "Oats", kcal: a, p: 20, c: 60, f: 10 };
      docs["meals/" + d + "-1300-b"] = { date: d, time: "13:00", type: "meal", name: "Rice bowl", kcal: b, p: 40, c: 90, f: 20 };
      docs["meals/" + d + "-1900-c"] = { date: d, time: "19:00", type: "meal", name: "Pasta", kcal: k - a - b, p: 40, c: 100, f: 25 }; }
    if (kg != null) docs["weights/" + d] = { date: d, kg };
  }
  return docs;
}
const bigText = page => page.addInitScript(() => { document.addEventListener("DOMContentLoaded", () => { document.documentElement.style.fontSize = "200%"; }); });
const meText = async t => { await view(t, "profile"); await t.wait(300); return (await t.text("#profile-top")) + "\n" + (await t.text("#profile-a")) + "\n" + (await t.text("#profile-b")); };

/* B2: one weigh-in far from the trend is left out; three that agree start the trend again */
S["gate2-weighin-outlier"] = {
  sizes: [[390, 844]],
  db: { docs: Object.assign(gHist(gCfg(), 21, () => 2500, () => 70), { ["weights/" + dz(1)]: { date: dz(1), kg: 154 } }) },
  async run(t) {
    const p = t.page;
    await ready(t); let me = await meText(t);
    t.equal(n0(await rowText(t, "Trend weight")), 70, "a single 154 among 70s does not move the trend");
    t.check(/^154(\.0)? kg/.test((await rowText(t, "Left out") || "").replace(/\s+/g, " ")), "it is shown as left out: " + await rowText(t, "Left out"));
    t.check(/more than 10% away from your trend/.test(me), "and Body says why and what to do");
    t.check(Math.abs(n0(await rowText(t, "BMI")) - 22.9) < 0.11 && n0(await rowText(t, "Resting burn")) < 1700, "BMI and resting burn still come from 70 kg");
    const prop = (await rowText(t, "Proposed target") || "").replace(/\s+/g, " ");
    t.equal(n0(prop), 2500, "the proposal follows the 2,500 kcal eaten at a flat weight, not a trend that jumped 16 kg: " + prop);
    await t.shot("left-out");
    /* the next two weigh-ins agree with it: now it is a real level and the trend starts there */
    await p.evaluate(() => { const f = window.__fake; f.externalSet("weights/" + f.ymd(1), { date: f.ymd(1), kg: 80 }); f.externalSet("weights/" + f.ymd(2), { date: f.ymd(2), kg: 80 }); f.externalSet("weights/" + f.ymd(3), { date: f.ymd(3), kg: 80 }); });
    await t.wait(400);
    t.equal(n0(await rowText(t, "Trend weight")), 80, "three readings that agree are taken as the new level");
    t.equal(await rowText(t, "Left out"), null, "and nothing is left out any more");
  }
};
/* A1 with B2: a wrong-unit weigh-in does not lift an underweight person over the BMI limit */
S["gate2-underweight-typo"] = {
  sizes: [[390, 844]],
  db: { docs: gHist(gCfg({ targets: { kcal: 2000, p: 110, c: 250, f: 56 }, person: { weightKg: 50, goal: "lose", gainRatePct: -0.5, proteinPerKg: 2.2 } }), 21, () => 2000, () => 50) },
  async run(t) {
    const p = t.page;
    await ready(t); await view(t, "profile"); await t.wait(300);
    t.check(/Hold my weight/.test(await rowText(t, "Goal")), "BMI 16.3: the loss goal is blocked");
    await p.fill("#w-val", "110"); await p.click("#w-save"); await t.wait(150);
    t.check(/again/.test(await t.text("#w-note")), "110 after 50 is asked about first");
    await p.click("#w-save"); await t.wait(400);
    t.check(/not counted until two more weigh-ins agree/.test(await t.text("#w-note")), "after saving, the note says it is not counted yet: " + await t.text("#w-note"));
    t.check(/Hold my weight/.test(await rowText(t, "Goal")) && (await rowText(t, "Weekly loss")) == null, "the loss goal stays blocked");
    t.equal(n0(await rowText(t, "Trend weight")), 50, "and the trend weight is still 50");
    if (await p.$('[data-checkin="accept"]')) { await p.click('[data-checkin="accept"]'); await t.wait(300); t.check(!((await t.store())["config/main"].person.gainRatePct < 0), "an accepted proposal holds no loss rate"); }
  }
};
/* A2: a saved safety reason means log-only, whatever setup.mode says */
for (const [label, su] of [["no-mode", { by: "chat", at: "2026-11-01T08:00:00.000Z", version: 1, gate: ["pregnant"] }], ["mode-full", { gate: ["ed"], mode: "full" }], ["mode-spelled", { gate: [], mode: "Log only" }], ["gate-word", { gate: "medical", mode: "full" }]]) {
  S["gate2-log-only-" + label] = {
    sizes: [[390, 844]],
    db: { docs: Object.assign(gHist(gCfg({ targets: { kcal: 2000, p: 112, c: 260, f: 56 }, person: { goal: "lose", gainRatePct: -0.75 } }), 21, () => 2000, i => 70 + i * 0.02), { "config/main": Object.assign(gCfg({ targets: { kcal: 2000, p: 112, c: 260, f: 56 }, person: { goal: "lose", gainRatePct: -0.75 } }), { setup: su }) }) },
    async run(t) {
      await ready(t); const me = await meText(t);
      t.check(/Log only/.test(await rowText(t, "Goal")), "Goal reads Log only (" + await rowText(t, "Goal") + ")");
      t.equal((await t.page.$$("[data-rate],[data-checkin],[data-rate-apply]")).length, 0, "no rate control, proposal or Accept");
      t.check(!/Weekly change|Weekly loss|Proposed target|\bBMI\b/.test(me), "no loss rate, proposal or BMI on Me");
      await view(t, "today");
      t.check(/clinician/.test(await t.text("#totals")) && !/check-in is ready/.test(await t.text("#next")), "Fuel carries the clinician line and no check-in prompt");
      t.equal((await t.writes()).length, 0, "the page wrote nothing");
    }
  };
}
/* A1: a saved target below the resting burn is flagged and can be raised at once */
S["gate2-target-below-resting"] = {
  sizes: [[390, 844]],
  db: { docs: { "config/main": gCfg({ targets: { kcal: 800, p: 60, c: 80, f: 25 }, person: { goal: "lose", gainRatePct: -0.75 } }), ["weights/" + dz(0)]: { date: dz(0), kg: 70 } } },
  async run(t) {
    const p = t.page;
    await ready(t);
    t.check(/below your resting burn/.test(await t.text("#next")), "Fuel flags the target: " + (await t.text("#next")).replace(/\s+/g, " ").slice(0, 120));
    const me = await meText(t);
    t.check(/800\s*kcal/.test(await t.text("#profile-top")) && /below your resting burn/.test(await t.text("#profile-top .tg-s.warn")), "Daily Targets flags it too: " + await t.text("#profile-top .tg-s.warn"));
    const prop = n0(await rowText(t, "Proposed target")), rest = n0(await rowText(t, "Resting burn")), formula = n0(await rowText(t, "Formula estimate"));
    t.check(Math.abs(prop - Math.round((formula - 70 * 0.75 / 100 * 1100) / 10) * 10) <= 10 && prop > rest, "the raise goes to the target for the saved rate, not one 150 kcal step (" + prop + ")");
    t.check(n0(await rowText(t, "Weekly loss")) <= 0.53, "the weekly loss shown is within the saved rate (" + await rowText(t, "Weekly loss") + ")");
    t.check(!/would fall below your resting burn/.test(me), "no note claiming the rate itself falls below the resting burn");
    t.check(/Raise Target Now/.test(me) && !/Accept New Targets|Skip This Week/.test(me), "the raise is offered now, without two weeks of data");
    await t.shot("me");
    await p.click('[data-checkin="accept"]'); await t.wait(300);
    const c = (await t.store())["config/main"];
    t.equal(c.targets.kcal, prop, "the tap saves the target that was shown");
    t.check(c.lastCheckin == null && !Object.keys(await t.store()).some(k => k.indexOf("checkins/") === 0), "and it is not recorded as a weekly check-in");
    await view(t, "today");
    t.check(!/resting burn/.test(await t.text("#next")), "the flag is gone");
  }
};
/* B3: food and weight change come from the same days */
S["gate2-one-window"] = {
  sizes: [[390, 844]],
  db: { docs: (() => { const d = gHist(gCfg(), 21, i => (i <= 8 ? 2000 : 4000), i => (i <= 8 ? 70 : null)); for (let i = 40; i <= 60; i++) d["weights/" + dz(i)] = { date: dz(i), kg: 70 }; return d; })() },
  async run(t) {
    await ready(t); const me = await meText(t);
    t.check(/2,000 kcal a day · 8 full days/.test((await rowText(t, "You ate")).replace(/\s+/g, " ")), "the average covers the 8 days of the weight window only: " + await rowText(t, "You ate"));
    t.check(Math.abs(n0(await rowText(t, "Measured, last 21 days")) - 2000) <= 5, "measured maintenance is 2,000, not the 21-day average (" + await rowText(t, "Measured, last 21 days") + ")");
    t.check(/from the last 8 days/.test(await rowText(t, "Measured, last 21 days")) && /from the same days/.test(me), "and the page says which days were used");
    t.check(!/\+/.test((await rowText(t, "Proposed target") || "").split("·")[1] || ""), "no raise is proposed: " + await rowText(t, "Proposed target"));
  }
};
/* A2: eating-disorder mode reports what was logged, in labels and on Trends too */
S["gate2-ed-wording"] = {
  db: { docs: gHist(gCfg({ targets: { kcal: 2000, p: 112, c: 260, f: 56 }, setup: { by: "chat", at: "2026-11-01T08:00:00.000Z", version: 1, gate: ["ed"], mode: "log-only" } }), 25, i => (i % 2 ? 3200 : 1200), null) },
  async run(t) {
    const p = t.page;
    await ready(t);
    const labels = await p.evaluate(() => [...document.querySelectorAll("#week .day")].map(b => b.getAttribute("aria-label")).join(" | "));
    t.check(/kcal/.test(labels) && !/over target|under half|partly there|on target/.test(labels), "week strip labels name the day and the amount, nothing else: " + labels.slice(0, 120));
    t.check(await p.evaluate(() => [...document.querySelectorAll("#week .meter i")].every(i => i.className === "plain")), "and the day bars carry no level colour");
    await view(t, "trends"); await t.wait(300);
    const tr = await t.text('[data-view="trends"]');
    t.check(!/Protein hit|Lowest|lowest|Over 110%|Under 50%/.test(tr), "Trends has no hit count, lowest day or target bands");
    const tips = await p.evaluate(() => [...document.querySelectorAll("#ch-main [data-tip]")].map(x => x.getAttribute("data-tip")).join(" | "));
    t.check(/kcal/.test(tips) && !/% of target/.test(tips), "chart tips give the amount without a share of the target");
    await t.shot("trends");
  }
};
/* C1: a saved goal and rate that disagree are not turned into a plan */
for (const [label, person] of [["hold-minus", { goal: "hold", gainRatePct: -0.5 }], ["lose-plus", { goal: "lose", gainRatePct: 0.5, proteinPerKg: 2.2 }], ["gain-minus", { goal: "gain", gainRatePct: -0.5, proteinPerKg: 2 }]]) {
  S["gate2-goal-rate-" + label] = {
    sizes: [[390, 844]],
    db: { docs: gHist(gCfg({ person }), 21, () => 2500, () => 70) },
    async run(t) {
      const p = t.page;
      await ready(t); const me = await meText(t);
      t.check(/Hold my weight/.test(await rowText(t, "Goal")) && (await rowText(t, "Weekly loss")) == null && (await rowText(t, "Weekly gain")) == null, "the page works at maintenance: " + await rowText(t, "Goal"));
      t.check(/point in different directions/.test(me), "and says that the saved goal and rate do not match");
      t.equal(n0(await rowText(t, "Proposed target")), 2500, "the proposal is maintenance (2,500 eaten at a flat weight), with no deficit or surplus from the mismatched rate: " + await rowText(t, "Proposed target"));
      /* the user settles it with the stepper: two taps, as for any step across zero */
      await p.click('[data-rate="-0.05"]'); await t.wait(150); await p.click('[data-rate="-0.05"]'); await t.wait(300);
      const P = (await t.store())["config/main"].person;
      t.equal([P.goal, P.gainRatePct], ["lose", -0.05], "the stepper saves a goal and a rate that agree");
    }
  };
}
/* F1: a last check-in dated after today is read as no check-in yet */
S["gate2-future-checkin"] = {
  sizes: [[390, 844]],
  db: { docs: gHist(gCfg({ lastCheckin: dz(-30) }), 21, () => 2500, () => 70) },
  async run(t) {
    await ready(t); const me = await meText(t);
    t.check(!/Last: /.test(me) && !/Next check-in/.test(me), "no 'Last: -30 days ago' and no five-week wait");
    t.check(!!(await t.page.$('[data-checkin="accept"]')), "the check-in is on offer");
  }
};
/* B4: more than 1,000 entries in the 62 days are all read */
S["gate2-many-entries"] = {
  sizes: [[390, 844]],
  db: { docs: (() => { const d = { "config/main": gCfg() }; for (let i = 1; i <= 62; i++) { const day = dz(i); for (let j = 0; j < 18; j++) d["meals/" + day + "-" + String(600 + j * 10) + "-x" + j] = { date: day, time: String(6 + Math.floor(j / 2)).padStart(2, "0") + ":" + (j % 2 ? "30" : "00"), type: j % 3 ? "snack" : "meal", name: "Entry", kcal: 140, p: 6, c: 18, f: 5 }; if (i <= 30) d["weights/" + day] = { date: day, kg: 70 }; } return d; })() },
  async run(t) {
    await ready(t); await t.wait(600); await meText(t);
    t.check(/2,520 kcal a day · 21 full days/.test((await rowText(t, "You ate")).replace(/\s+/g, " ")), "all 21 days are in the average: " + await rowText(t, "You ate"));
    const q = await t.page.evaluate(() => window.__fake.queries.filter(x => x.kind === "get"));
    t.check(q.length > 2 && q.every(x => x.limit > 0 && x.limit <= 1000), "the history is read in several limited reads (" + q.length + ")");
  }
};
/* A2: under 18 by the saved date of birth: no coaching anywhere */
S["gate2-minor-quiet"] = {
  sizes: [[390, 844]],
  db: { docs: (() => { const y = new Date().getFullYear() - 11; return gHist(gCfg({ person: { born: y + "-01-01", goal: "gain", gainRatePct: 0.5 }, slots: [{ id: "am", label: "Morning", time: "08:00" }],
    supplements: [{ id: "creatine", name: "Creatine", dose: "1 scoop (3 g)", slot: "am", kcal: 0, p: 0, c: 0, f: 0, actives: [{ k: "creatine", n: "Creatine monohydrate", a: 3, u: "g" }] }, { id: "whey", name: "Whey protein", dose: "1 scoop", slot: "am", kcal: 120, p: 24, c: 3, f: 2 }] }), 10, i => (i % 2 ? 3200 : 1200), null); })() },
  async run(t) {
    const p = t.page;
    await ready(t);
    const bars = await p.evaluate(() => document.querySelector("#totals .ring[aria-label]").getAttribute("aria-label") + " | " + document.querySelector("#totals .leg").innerText.replace(/\s+/g, " "));
    t.check(!/ of 0|\/0/.test(bars) && /logged/.test(bars) && !/NaN|Infinity/.test(bars), "Fuel's ring and legend are labelled with what was logged, not 'of 0': " + bars);
    t.equal(await p.evaluate(() => document.querySelectorAll("#totals .ring .rf").length), 0, "and with no target no part of the ring is filled");
    await view(t, "stack");
    t.check(!(await t.visible("#explain details")) && !/Strong|saturat/i.test(await t.text('[data-view="stack"]')), "Stack shows no evidence badges or how-it-helps cards");
    await view(t, "trends"); await t.wait(300);
    t.check(!(await t.visible("#t-wlog")) && !/target/i.test(await t.text("#t-legend-note")), "Trends has no weigh-in prompt and no word about a target under the charts");
    const tips = await p.evaluate(() => [...document.querySelectorAll("#ch-main [data-tip]")].map(x => x.getAttribute("data-tip")).join(" | "));
    t.check(!/% of target/.test(tips), "and no share of a target in the chart tips");
    t.equal((await t.writes()).length, 0, "the page wrote nothing");
  }
};
/* D1: a weigh-in for a past day picked on Fuel is asked about before it is written */
S["gate2-weigh-past-day"] = {
  sizes: [[390, 844]],
  db: { docs: gHist(gCfg(), 10, () => 2500, i => (i === 3 ? null : 70)) },
  async run(t) {
    const p = t.page, d3 = dz(3);
    await ready(t);
    let b = await p.$('#week [data-day="' + d3 + '"]'); if (!b) { await p.click("#btn-prev"); await t.wait(400); b = await p.$('#week [data-day="' + d3 + '"]'); }
    await b.click(); await view(t, "profile");
    await p.fill("#w-val", "70.5"); await p.click("#w-save"); await t.wait(300);
    t.equal((await t.writes()).filter(w => w.path.indexOf("weights/") === 0).length, 0, "one tap writes nothing for a past day");
    t.check(/not to today/.test(await t.text("#w-note")), "the note names the day and asks: " + await t.text("#w-note"));
    await p.click("#w-save"); await t.wait(300);
    t.equal((await t.store())["weights/" + d3], { date: d3, kg: 70.5 }, "the second tap saves it to that day");
  }
};
/* F1: entries that cannot be read as written */
S["gate2-malformed-entry"] = {
  sizes: [[390, 844]],
  db: { seed: "setup", docs: { ["meals/" + dz(0) + "-0900-ok"]: { date: dz(0), time: "09:00", type: "meal", name: "Porridge", kcal: 500, p: 20, c: 70, f: 12 },
    ["meals/" + dz(0) + "-1000-obj"]: { date: dz(0), time: "10:00", type: "snack", name: { a: 1 }, kcal: -900, p: 5, c: 5, f: 5, items: [{ name: ["x"], qty: { n: 1 }, kcal: 50 }] },
    ["meals/" + dz(0) + "-1100-huge"]: { date: dz(0), time: "11:00", type: "meal", name: "W".repeat(600), kcal: 1e308, p: 10, c: 10, f: 10 } } },
  async run(t) {
    await ready(t);
    const list = await t.text("#meals"), tag = await t.text("#day-tag");
    t.check(!/\[object/.test(list), "a name that is not text is not printed as [object Object]");
    t.check(/Not counted/.test(list) && /left out of the totals/.test(list), "the absurd entry is listed and marked");
    t.check(/· 500 kcal/.test(tag), "and the day total counts neither it nor the negative one: " + tag);
    t.check(list.length < 1200, "a 600-letter name is cut");
    await t.noOverflow("fuel", "#main");
  }
};
/* F1: a macro target that cannot be read is flagged */
S["gate2-macros-unreadable"] = {
  sizes: [[390, 844]],
  db: { seed: "setup", docs: { "config/main": gCfg({ targets: { kcal: 2600, p: -140, c: "x", f: null } }) } },
  async run(t) {
    await ready(t);
    t.check(/protein, carb or fat targets can't be read/.test(await t.text("#totals")), "Fuel says that macro targets need fixing");
    t.check(/protein, carb or fat targets can't be read/.test(await meText(t)), "and so does Daily Targets");
  }
};
/* F1: setup checks calories and grams against each other */
S["gate2-setup-macros"] = {
  sizes: [[390, 844]],
  db: {},
  async run(t) {
    const p = t.page;
    await setup(t, A.gain, { stopAt: "review" });
    const kc = await p.inputValue("#f-tK");
    for (const n of ["tP", "tC", "tF"]) await p.fill("#f-" + n, "0");
    await next(t);
    t.check(/can't all be 0/.test(await t.text("#fx-err")) && (await curStep(t)) === "review", "all-zero grams are refused");
    t.equal((await ownWrites(t)).length, 0, "and nothing is saved");
    await p.fill("#f-tP", "140"); await p.fill("#f-tC", "10"); await p.fill("#f-tF", "10"); await next(t);
    t.check(/within 25%/.test(await t.text("#fx-err")), "grams that add up to a fraction of the calories are refused: " + await t.text("#fx-err"));
    t.equal(await p.inputValue("#f-tK"), kc, "the calorie field is left as it was");
  }
};
/* G2: a safety reason saved from chat is ticked when setup starts on the page, and is not dropped by one tap */
S["gate2-setup-keeps-reason"] = {
  sizes: [[390, 844]],
  db: { docs: { "config/main": { targets: { kcal: 0, p: 0, c: 0, f: 0 }, person: {}, notes: "Keep me", slots: [], supplements: [], refs: {}, setup: { gate: ["medical"], mode: "log-only" } } } },
  async run(t) {
    const p = t.page;
    await p.waitForSelector('[data-act="setup"]'); await p.click('[data-act="setup"]'); await at(t, "safety");
    t.equal(await p.evaluate(() => [...document.querySelectorAll('input[name="gate"]:checked')].map(x => x.value)), ["medical"], "the saved reason starts ticked");
    t.check(/already ticked/.test(await t.text("#ftux")), "and the screen says where the tick comes from");
    await p.check('input[name="gate"][value="none"]'); await next(t);
    t.check((await curStep(t)) === "safety" && /Saved earlier: a medical condition/.test(await t.text("#fx-err")), "taking it off is asked about once: " + await t.text("#fx-err"));
    await p.check('input[name="gate"][value="medical"]'); await next(t);
    t.equal(await curStep(t), "logonly", "ticked again, setup goes on in log-only mode");
  }
};
/* first run: a corrected field loses its error mark; after a refused Next the focused control is on screen */
S["gate2-setup-error-state"] = {
  sizes: [[390, 844], [844, 390]],
  db: {},
  async run(t) {
    const p = t.page;
    await p.waitForSelector('[data-act="setup"]'); await p.click('[data-act="setup"]'); await at(t, "safety");
    await next(t);
    const f = await p.evaluate(() => { const a = document.activeElement, r = (a.closest("label") || a).getBoundingClientRect(), e = document.getElementById("fx-err").getBoundingClientRect(), ft = document.querySelector("#ftux .fx-foot"), bot = (ft && !ft.classList.contains("flow")) ? ft.getBoundingClientRect().top : innerHeight;
      return { name: a.name, top: Math.round(r.top), bottom: Math.round(r.bottom), errTop: Math.round(e.top), errBottom: Math.round(e.bottom), bot: Math.round(bot) }; });
    t.check(f.name === "gate" && f.top >= -1 && f.bottom <= f.bot + 1, "after a refused Next the focused choice is on screen: " + JSON.stringify(f));
    t.check(f.errTop >= -1 && f.errBottom <= f.bot + 1, "and so is the message");
    await p.check('input[name="gate"][value="none"]'); await next(t); await at(t, "units"); await next(t); await at(t, "height"); await next(t);
    t.equal(await p.getAttribute("#f-hCm", "aria-invalid"), "true", "an empty height is marked");
    await p.fill("#f-hCm", "175"); await t.wait(80);
    const s = await p.evaluate(() => ({ err: document.getElementById("fx-err").textContent, bad: !!document.querySelector("#ftux .inp.bad"), invalid: document.getElementById("f-hCm").getAttribute("aria-invalid") }));
    t.equal(s, { err: "", bad: false, invalid: null }, "typing a value clears the message, the red border and the invalid state together");
  }
};
/* first run: the review explains protein in the unit the user chose; the zone list has current names only */
S["gate2-setup-units-zones"] = {
  sizes: [[390, 844]],
  tz: "America/Chicago",
  db: {},
  async run(t) {
    const p = t.page;
    await setup(t, A.loseUS, { stopAt: "zone" });
    await p.check('input[name="tzOk"][value="no"]'); await t.wait(80);
    const names = await p.evaluate(() => [...document.querySelectorAll("#f-tzPick option")].map(o => o.value));
    const old = ["America/Buenos_Aires", "America/Catamarca", "America/Cordoba", "America/Jujuy", "America/Mendoza", "America/Indianapolis", "America/Louisville", "America/Coral_Harbour", "Africa/Asmera", "Pacific/Truk", "Pacific/Ponape", "Asia/Calcutta", "Europe/Kiev"];
    t.check(names.length > 100 && !old.some(z => names.includes(z)), "the list holds no outdated zone name: " + old.filter(z => names.includes(z)).join(", "));
    t.check(names.includes("America/Argentina/Buenos_Aires") && names.includes("America/Indiana/Indianapolis"), "the current names are there instead");
    await p.check('input[name="tzOk"][value="yes"]'); await next(t); await at(t, "review");
    const how = await p.evaluate(() => document.querySelector("details.how").textContent);
    t.check(/g per lb × 230 lb/.test(how) && !/g per kg/.test(how), "the protein row uses pounds for a user who chose pounds: " + (how.match(/Protein,[^g]*g per [^F]*/) || [""])[0]);
  }
};
/* sizes: on a short screen or with large text the header is compact, so the first view shows the day */
for (const [label, size, big, sample] of [["landscape", [844, 390], false, false], ["landscape-big", [844, 390], true, false], ["small-big-sample", [320, 568], true, true], ["landscape-sample", [844, 390], false, true]]) {
  S["gate2-header-room-" + label] = {
    sizes: [size],
    db: sample ? { mode: "null" } : { seed: "existing" },
    before: big ? bigText : undefined,
    async run(t) {
      const p = t.page;
      if (sample) { await p.waitForSelector('[data-act="sample"]'); await p.click('[data-act="sample"]'); await t.wait(500); } else await ready(t);
      const r = await p.evaluate(() => { const tb = document.querySelector(".topbar").getBoundingClientRect(), bt = document.querySelector(".tabbar").getBoundingClientRect().top; return { room: Math.round(bt - tb.bottom), share: Math.round((bt - tb.bottom) / innerHeight * 100), tight: document.querySelector(".topbar").classList.contains("tight") }; });
      t.check(r.share >= 33, "at least a third of the height shows the day before any scrolling: " + JSON.stringify(r));
      t.equal(await p.evaluate(() => [...document.querySelectorAll("#week .day")].filter(b => { const q = b.getBoundingClientRect(); return q.width >= 24 && q.height >= 24; }).length), 7, "all seven days are still there to tap");
      t.check(/\d/.test(await p.evaluate(() => document.getElementById("range").textContent)), "the date range is still in the page for screen readers");
      await t.noOverflow("fuel", "#main"); await t.shot("fuel");
    }
  };
}
/* sizes at 320 px with 200% text: tap targets, whole words, padding, text that grows */
S["gate2-large-text-details"] = {
  sizes: [[320, 568]],
  db: { seed: "setup", docs: { ["meals/" + dz(0) + "-1300-bowl"]: { date: dz(0), time: "13:00", type: "meal", name: "Chicken rice bowl", kcal: 820, p: 52, c: 96, f: 22, items: [{ name: "Vegetables and sauce", qty: "1 portion", kcal: 160 }, { name: "Rice", qty: "250 g", kcal: 330 }] } } },
  before: bigText,
  async run(t) {
    const p = t.page;
    await ready(t);
    const x = await p.evaluate(() => { const q = document.querySelector(".chk-head button.x").getBoundingClientRect(); return [Math.round(q.width), Math.round(q.height)]; });
    t.check(x[0] >= 44 && x[1] >= 44, "the dismiss button of the getting-started list is 44 px: " + x);
    const broken = await p.evaluate(() => { const bad = []; document.querySelectorAll("#meals li span:first-child").forEach(sp => { const n = sp.firstChild; sp.textContent.split(/\s+/).filter(w => /[A-Za-z]{3}/.test(w)).forEach(w => { const i = n.nodeValue.indexOf(w), r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + w.length); if (new Set([...r.getClientRects()].map(c => Math.round(c.top))).size > 1) bad.push(w); }); }); return bad; });
    t.equal(broken, [], "no word of an item name is broken across lines");
    const dn = await p.evaluate(() => parseFloat(getComputedStyle(document.querySelector("#week .dn")).fontSize));
    t.check(dn >= 19.5, "the dates in the week strip grow with the text size (" + dn + " px)");
    await t.noOverflow("fuel", "#main"); await t.shot("fuel");
    await view(t, "trends"); await t.wait(300);
    const gaps = await p.evaluate(() => [...document.querySelectorAll("#tiles-main .t-title")].map(el => { const g = document.createRange(); g.selectNodeContents(el); return Math.round(el.closest(".tile").getBoundingClientRect().right - g.getBoundingClientRect().right); }));
    t.check(gaps.length >= 4 && gaps.every(g => g >= 8), "Trends titles keep the card padding: " + gaps);
  }
};
/* a visitor at 320 px with 200% text: the whole note is on screen after the Set up tap */
S["gate2-visitor-note-large-text"] = {
  sizes: [[320, 568]],
  db: { mode: "readonly" },
  before: bigText,
  async run(t) {
    const p = t.page;
    await p.waitForSelector('[data-act="setup"]'); await p.click('[data-act="setup"]');
    await p.waitForSelector("#fx-preview"); await t.wait(200);
    const top = await p.evaluate(() => Math.round(document.getElementById("fx-preview").getBoundingClientRect().top));
    t.check(top >= 0, "the top of the note is on screen (" + top + ")");
  }
};

/* ---------- Sunset: no character anywhere, older themes, the ring ---------- */
/* settings as an older version left them: a pet name, an animal, and a palette name that no longer exists */
const OLD_THEME = { appName: "chonk", petName: "Biscuit", animal: "cat", emoji: "🐻", palette: "lime", brand: "#1F7AE0" };
S["legacy-theme-no-write"] = {
  db: { seed: "existing", seedConfig: { theme: OLD_THEME, setup: { by: "chat", at: new Date().toISOString(), version: 1, gate: [], mode: "full" } } },
  async run(t) {
    const p = t.page;
    await ready(t); await t.wait(600); await tools(t);
    t.equal(await state(t), "ready", "the app opens on settings that hold theme.animal, theme.petName and an old palette name");
    t.equal(await p.evaluate(() => document.documentElement.getAttribute("data-palette")), "sunset", "a palette name that is not in the list reads as sunset");
    const want = PAL.sunset.slice(3, 6);
    t.equal([await token(t, "p"), await token(t, "c"), await token(t, "f")].map(v => v.toUpperCase()), want, "with the sunset colours");
    t.check(near(await cssRgb(t, '#totals .ring .rt[data-k="p"]', "stroke"), hexRgb(want[0])), "drawn in the ring");
    for (const v of ["today", "stack", "trends", "profile"]) { await view(t, v); await t.wait(200); await noMascot(t, "old theme, " + v); t.check(!/Biscuit|🐻/.test(await p.evaluate(() => document.body.innerText)), v + ": the saved pet name and emoji are shown nowhere"); }
    await t.shot("me");
    /* nothing is written because of it: not the settings, not anything else a tap did not ask for */
    t.equal((await t.writes()).filter(w => /^config\//.test(w.path)), [], "no write to the settings");
    t.equal((await tapWrites(t)).length, 0, "and no other write");
    const themeNow = async () => { const th = (await t.store())["config/main"].theme, o = {}; Object.keys(th).sort().forEach(k => { o[k] = th[k]; }); return o; };
    const themeWas = {}; Object.keys(OLD_THEME).sort().forEach(k => { themeWas[k] = OLD_THEME[k]; });
    t.equal(await themeNow(), themeWas, "the saved theme is left exactly as it was");
    /* a tap that does write settings (the weekly change) sends its own fields only */
    await p.click('[data-rate="0.05"]'); await t.wait(400);
    const w = (await t.writes()).filter(x => x.path === "config/main");
    t.check(w.length === 1 && w[0].op === "update" && !("theme" in w[0].data), "a settings write made by a tap carries no theme: " + JSON.stringify(w.map(x => x.data)));
    t.equal(await themeNow(), themeWas, "so the saved theme is still as it was");
  }
};
/* the same for every other name an older version could have saved, and for values that are not names at all */
S["legacy-palette-names"] = {
  sizes: [[390, 844]],
  db: { seed: "setup" },
  async run(t) {
    const p = t.page;
    await ready(t); await tools(t);
    for (const name of ["grape2", "lime", "cobalt", "coral", "mango", "mint", "ocean", "rose", "slate", "", null, 7, ["orchard"], { a: 1 }, "#FF6B57"]) {
      await p.evaluate(n => { const c = JSON.parse(JSON.stringify(window.__store["config/main"])); c.theme = { appName: "chonk", palette: n }; window.__fake.externalSet("config/main", c); }, name);
      await t.wait(150);
      t.equal([await p.evaluate(() => document.documentElement.getAttribute("data-palette")), (await token(t, "p")).toUpperCase()], ["sunset", PAL.sunset[3]], "palette " + JSON.stringify(name) + " reads as sunset");
    }
    /* a name from the list is matched whatever its letter case or spacing */
    await p.evaluate(() => { const c = JSON.parse(JSON.stringify(window.__store["config/main"])); c.theme = { palette: " Lagoon " }; window.__fake.externalSet("config/main", c); }); await t.wait(150);
    t.equal([await p.evaluate(() => document.documentElement.getAttribute("data-palette")), (await token(t, "p")).toUpperCase()], ["lagoon", PAL.lagoon[3]], "a known name is applied");
    t.equal((await tapWrites(t)).length, 0, "none of this writes anything");
  }
};
/* the page as it is shipped: no character code, drawing or wording left in the file */
S["no-mascot-in-source"] = {
  sizes: [[390, 844]],
  db: { mode: "null" },
  async run(t) {
    const src = require("fs").readFileSync(require("path").resolve(__dirname, "../skills/chonk/assets/app/index.html"), "utf8");
    for (const re of [/chonkSvg/, /class="chonk"|\.chonk\b/, /mascot/i, /spirit animal/i, /unicorn|panda|frog/i, /function pet\(/, /function mood\(/, /m-eat|m-fed|m-sleep/, /Chonk says/, /veggie/i]) t.check(!re.test(src), "index.html has no " + re);
    t.check(!/https?:\/\/(?!github\.com\/)[a-z]/i.test(src.replace(/xmlns='http:\/\/www\.w3\.org\/2000\/svg'|http:\/\/www\.w3\.org\/2000\/svg/g, "")), "and still names no outside address but the repository's");
    t.check(!/@font-face|fonts\.googleapis|url\(["']?https?:/i.test(src), "no web font and no outside stylesheet");
    t.check(!/linear-gradient\((?!90deg,transparent,#000)(?!90deg,var\(--label)/.test(src.replace(/repeating-linear-gradient/g, "")) && !/backdrop-filter/.test(src), "no decorative gradient and no blur in the stylesheet");
    await t.page.waitForSelector('[data-act="sample"]');
    await noMascot(t, "welcome, signed out");
    t.check(!/mascot/i.test(await t.page.evaluate(() => document.querySelector('meta[name="claude:search"]').getAttribute("content"))), "the search description does not promise a mascot");
  }
};
/* every state the page can be in */
S["no-mascot-loading"] = {
  sizes: [[390, 844]], clock: true, db: { mode: "never" },
  async run(t) {
    await t.wait(50);
    t.equal(await state(t), "loading", "loading"); await noMascot(t, "loading");
    await t.page.clock.fastForward(10500); await t.wait(50);
    t.check(/Still loading/.test(await t.text("#fx-h")), "still loading"); await noMascot(t, "still loading");
    await t.shot("still-loading");
  }
};
S["no-mascot-storage-error"] = {
  sizes: [[390, 844]], db: { mode: "reject" },
  async run(t) {
    await t.page.waitForSelector('[data-act="retry"]');
    t.equal(await state(t), "storage-error", "storage error"); await noMascot(t, "storage error");
    await t.shot("error");
  }
};
S["no-mascot-sample"] = {
  db: { mode: "null" },
  async run(t) {
    const p = t.page;
    await p.waitForSelector('[data-act="sample"]');
    t.equal(await state(t), "preview-signed-out", "signed-out preview"); await noMascot(t, "preview, signed out");
    await p.click('[data-act="sample"]'); await p.waitForSelector("#sample-bar:not([hidden])"); await t.wait(300);
    for (const v of ["today", "stack", "trends", "profile"]) { await view(t, v); await t.wait(200); await noMascot(t, "sample preview, " + v); await t.noOverflow("sample, " + v, "#shell"); }
    await view(t, "today");
    t.check(await t.visible("#totals .ring svg") && /kcal (left|over)/.test(await t.text("#totals .ring-c")), "the sample preview opens on the ring");
    t.equal(await p.evaluate(() => document.documentElement.getAttribute("data-palette")), "sunset", "in the sunset palette");
    await t.shot("fuel");
    await p.click("#sample-exit"); await t.wait(200); await noMascot(t, "after the sample");
  }
};
S["no-mascot-snapshot"] = {
  sizes: [[390, 844]], noHarness: true,
  embed: { exportedAt: "2026-01-05 09:00", docs: {
    "config/main": { dayStartHour: 0, gymDays: [1, 3, 5], targets: { kcal: 2600, p: 140, c: 340, f: 72 }, person: { weightKg: 70, heightCm: 175, heightLabel: "175 cm", born: "1995-01-01", sex: "male", goal: "gain", gainRatePct: 0.4, proteinPerKg: 2, activity: 1.55 }, slots: [], supplements: [], refs: {}, theme: { petName: "Biscuit", animal: "panda", palette: "mango" } } } },
  async run(t) {
    await t.wait(300);
    t.equal(await state(t), "snapshot", "snapshot");
    for (const v of ["today", "stack", "trends", "profile"]) { await view(t, v); await noMascot(t, "snapshot, " + v); }
    t.check(!/Biscuit/.test(await t.page.evaluate(() => document.body.innerText)), "a pet name in the exported settings is not shown");
    t.equal(await t.page.evaluate(() => document.documentElement.getAttribute("data-palette")), "sunset", "and its old palette name reads as sunset");
  }
};
S["no-mascot-ready"] = {
  db: { seed: "existing", seedConfig: { theme: { petName: "Biscuit", animal: "unicorn", palette: "grape" } } },
  async run(t) {
    await ready(t);
    for (const v of ["today", "stack", "trends", "profile"]) { await view(t, v); await t.wait(200); await noMascot(t, "ready, " + v); }
    await view(t, "today");
    /* the reminder that used to speak for the character */
    const nx = await t.text("#next");
    t.check(/Up next|Due now|Stack complete/.test(nx) && !/Chonk/.test(nx.replace(/Chonk targets/g, "")), "the supplement reminder is labelled plainly: " + nx.replace(/\s+/g, " ").slice(0, 120));
    t.equal(await t.page.evaluate(() => document.querySelectorAll("#shell button").length - [...document.querySelectorAll("#shell button")].filter(b => b.id || b.hasAttribute("data-go") || b.hasAttribute("data-day") || b.hasAttribute("data-supp") || b.hasAttribute("data-range") || b.hasAttribute("data-detail-go") || b.hasAttribute("data-rate") || b.hasAttribute("data-checkin") || b.hasAttribute("data-home") || b.hasAttribute("data-zone") || b.hasAttribute("data-rate-apply")).length), 0, "no button without a job: there is no add button, logging happens in chat");
  }
};
/* a reminder that is due says "Due now" */
S["reminder-due-now"] = {
  sizes: [[390, 844]], clock: { time: new Date("2026-06-10T12:30:00+02:00") },
  db: { docs: { "config/main": gCfg({ slots: [{ id: "am", label: "Morning", time: "08:00" }, { id: "pm", label: "Evening", time: "21:00" }], supplements: [{ id: "zinc", name: "Zinc", dose: "1 tablet", slot: "am", kcal: 0, p: 0, c: 0, f: 0 }, { id: "magnesium", name: "Magnesium", dose: "1 tablet", slot: "pm", kcal: 0, p: 0, c: 0, f: 0 }] }) } },
  async run(t) {
    const p = t.page;
    await ready(t);
    t.check(/Zinc\s*Due now · Morning, 8:00 AM/.test(await t.text("#next")), "the morning item is due: " + (await t.text("#next")).replace(/\s+/g, " "));
    await view(t, "stack"); await p.click('#supps [data-supp="zinc"][data-delta="1"]'); await t.wait(700); await view(t, "today");
    t.check(/Magnesium\s*Up next · Evening, 9:00 PM/.test(await t.text("#next")), "then the evening item is up next: " + (await t.text("#next")).replace(/\s+/g, " "));
    await view(t, "stack"); await p.click('#supps [data-supp="magnesium"][data-delta="1"]'); await t.wait(700); await view(t, "today");
    t.equal((await t.text("#next")).replace(/\s+/g, " ").trim(), "Stack complete Nothing else is due today.", "and a finished stack is said plainly");
    await noMascot(t, "reminders");
  }
};
/* first run: the steps, their numbering and the progress bar. No step asks for an animal or a pet name. */
S["setup-steps-numbering"] = {
  sizes: [[390, 844]], db: {},
  async before(page) {
    await page.addInitScript(() => { document.addEventListener("DOMContentLoaded", () => {
      window.__steps = [];
      const body = document.getElementById("ftux-body"), note = () => {
        const f = body.querySelector("form[data-step]"); if (!f) return;
        const bar = f.querySelector('[role="progressbar"]'), fill = bar.querySelector("i");
        const s = { step: f.getAttribute("data-step"), count: f.querySelector("#fx-count").textContent, now: +bar.getAttribute("aria-valuenow"), max: +bar.getAttribute("aria-valuemax"), width: parseFloat(fill.style.width),
          names: [...f.querySelectorAll("input,select")].map(e => e.name).filter((n, i, a) => a.indexOf(n) === i), text: f.innerText };
        const last = window.__steps[window.__steps.length - 1];
        if (!last || last.step !== s.step) window.__steps.push(s);
      };
      new MutationObserver(note).observe(body, { childList: true });
    }); });
  },
  async run(t) {
    const p = t.page;
    await p.waitForSelector('[data-act="setup"]'); await noMascot(t, "welcome");
    t.equal(await p.evaluate(() => document.querySelectorAll("#ftux svg:not(.t-chev)").length - document.querySelectorAll("#demo svg").length), 0, "no drawing on the welcome screen but the demo's ring and charts");
    await setup(t, A.gain, { stopAt: "review" });
    let seen = await p.evaluate(() => window.__steps);
    const want = ["safety", "units", "height", "weight", "born", "sex", "goal", "pace", "train", "job", "daystart", "zone", "review"];
    t.equal(seen.map(s => s.step), want, "the steps of a full setup, in order");
    t.equal(seen.map(s => s.count), want.map((_, i) => "Step " + (i + 1) + " of " + want.length), "numbered 1 to 13 with no gap");
    t.check(seen.every((s, i) => s.now === i + 1 && s.max === want.length && Math.abs(s.width - (i + 1) / want.length * 100) < 0.01), "the progress bar agrees with the number on every step: " + JSON.stringify(seen.map(s => [s.now, s.max, Math.round(s.width)])));
    t.equal(seen.filter(s => /animal|pet|mascot|name|emoji|palette|theme/i.test(s.names.join(" "))).map(s => s.step), [], "no step has a field for an animal, a pet name or a look");
    const m = seen.map(s => s.text).join(" ").match(MASCOT_RE);
    t.check(!m, "no step mentions a character" + (m ? " (" + m[0] + ")" : ""));
    await noMascot(t, "review");
    await next(t); await p.waitForSelector("#cp-msg"); await noMascot(t, "connect");
    const cfg = (await t.store())["config/main"];
    t.equal(cfg.theme, { appName: "chonk", palette: "sunset" }, "setup saves the app name and the sunset palette, and no animal or pet name");
    await p.click('[data-act="to-widget"]'); await t.wait(80); await noMascot(t, "widget");
    t.check(/#E2452F/.test(await t.text("#cp-widget")) && !/<[PCF] (dark|light)>/.test(await t.text("#cp-widget")), "the widget request carries the palette's colours");
    await p.click('[data-act="done"]'); await t.wait(200); await noMascot(t, "home after setup");
  }
};
/* log-only and hold: fewer steps, still numbered without a gap */
S["setup-steps-numbering-short"] = {
  sizes: [[390, 844]], db: {},
  async run(t) {
    const p = t.page, seen = [];
    const note = async () => seen.push(await p.evaluate(() => { const f = document.querySelector("#ftux form[data-step]"), b = f.querySelector('[role="progressbar"]'); return [f.getAttribute("data-step"), f.querySelector("#fx-count").textContent, +b.getAttribute("aria-valuenow"), +b.getAttribute("aria-valuemax")]; }));
    await p.waitForSelector('[data-act="setup"]'); await p.click('[data-act="setup"]'); await at(t, "safety");
    /* the count on the first step is drawn before its answer is known, so it is read again on the way back */
    await p.check('input[name="gate"][value="medical"]'); await next(t); await at(t, "logonly"); await note(); await noMascot(t, "log-only");
    await next(t); await at(t, "units"); await note(); await next(t); await at(t, "height"); await note();
    await p.click('[data-act="back"]'); await p.click('[data-act="back"]'); await p.click('[data-act="back"]'); await at(t, "safety"); await note();
    t.equal(seen.map(s => s.slice(0, 2)), [["logonly", "Step 2 of 12"], ["units", "Step 3 of 12"], ["height", "Step 4 of 12"], ["safety", "Step 1 of 12"]], "log-only: 12 steps (the log-only note, no goal and no pace), numbered without a gap");
    t.check(seen.every(s => s[2] === +s[1].match(/\d+/)[0] && s[3] === 12), "and the bar agrees");
    /* under 18: setup stops, on a plain screen */
    await p.uncheck('input[name="gate"][value="medical"]'); await p.check('input[name="gate"][value="minor"]'); await next(t); await t.wait(100);
    t.check(/Chonk is for adults/.test(await t.text("#fx-h")), "under 18 stops setup"); await noMascot(t, "under-18 stop");
    t.equal(await p.evaluate(() => document.querySelectorAll("#ftux svg").length), 0, "with no drawing");
    await t.shot("stop");
  }
};

/* the ring: three segments with gaps, a wide faint track and a narrow fill whose length is eaten over target */
const RING_L = 78 * 104 * Math.PI / 180;      /* one whole segment: radius 78, 104 degrees */
const ringCfg = targets => gCfg({ targets, slots: [], supplements: [] });
const ringRead = t => t.page.evaluate(() => {
  const pt = (el, at) => { const q = el.getPointAtLength(at); return [Math.round(q.x * 10) / 10, Math.round(q.y * 10) / 10]; };
  const o = { viewBox: document.querySelector("#totals .ring svg").getAttribute("viewBox"), svgs: document.querySelectorAll("#totals .ring svg").length, tracks: {}, fills: {} };
  document.querySelectorAll("#totals .ring .rt").forEach(e => { const L = e.getTotalLength(); o.tracks[e.getAttribute("data-k")] = { len: L, w: e.getAttribute("stroke-width"), op: e.getAttribute("stroke-opacity"), cap: e.getAttribute("stroke-linecap"), from: pt(e, 0), to: pt(e, L) }; });
  document.querySelectorAll("#totals .ring .rf").forEach(e => { const L = e.getTotalLength(); o.fills[e.getAttribute("data-k")] = { len: L, w: e.getAttribute("stroke-width"), op: e.getAttribute("stroke-opacity"), cap: e.getAttribute("stroke-linecap"), from: pt(e, 0) }; });
  o.centre = document.querySelector("#totals .ring-c").innerText.replace(/\s+/g, " ").trim();
  o.legend = [...document.querySelectorAll("#totals .lg")].map(e => e.innerText.replace(/\s+/g, " ").trim());
  o.over = [...document.querySelectorAll("#totals .lg")].map(e => e.classList.contains("over") && !!e.querySelector(".ov") && e.querySelector(".ov").textContent === "over");
  o.label = document.querySelector("#totals .ring").getAttribute("aria-label");
  o.html = document.getElementById("totals").innerHTML;
  return o;
});
const ringAt = deg => { const q = (deg - 90) * Math.PI / 180; return [Math.round((100 + 78 * Math.cos(q)) * 10) / 10, Math.round((100 + 78 * Math.sin(q)) * 10) / 10]; };
const close = (a, b, tol) => Math.abs(a - b) <= (tol || 0.6);
const samePt = (a, b) => close(a[0], b[0], 0.3) && close(a[1], b[1], 0.3);
S["ring-arcs"] = {
  db: { docs: { "config/main": ringCfg({ kcal: 2000, p: 100, c: 200, f: 50 }) } },
  async run(t) {
    const p = t.page;
    await ready(t);
    const td = await p.evaluate(() => window.__fake.ymd(0));
    const eat = async (kcal, pr, c, f) => { await p.evaluate(([d, m]) => window.__fake.externalSet("meals/" + d + "-1200", Object.assign({ date: d, time: "12:00", type: "meal", name: "Lunch" }, m)), [td, { kcal, p: pr, c, f }]); await t.wait(300); return ringRead(t); };
    /* nothing eaten: three tracks, no fill at all */
    let r = await ringRead(t);
    t.equal([r.svgs, r.viewBox], [1, "0 0 200 200"], "one SVG with a 200 viewBox");
    t.equal(Object.keys(r.tracks), ["p", "c", "f"], "three segments: protein, carbs, fats");
    const SEG = { p: [8, 112], c: [128, 232], f: [248, 352] };
    for (const k of ["p", "c", "f"]) {
      const q = r.tracks[k];
      t.check(close(q.len, RING_L) && samePt(q.from, ringAt(SEG[k][0])) && samePt(q.to, ringAt(SEG[k][1])), k + " track runs from " + SEG[k][0] + " to " + SEG[k][1] + " degrees at radius 78: " + JSON.stringify(q));
      t.equal([q.w, q.op, q.cap], ["30", ".28", "round"], k + " track: width 30, 28% opacity, round caps");
    }
    t.equal(Object.keys(r.fills), [], "0 eaten: no fill is drawn");
    t.equal([r.centre, r.over], ["2,000 kcal left", [false, false, false]], "centre shows the calories left");
    t.equal(r.legend, ["Protein 0/100 g", "Carbs 0/200 g", "Fats 0/50 g"], "legend: name and eaten/target g");
    /* protein 0, carbs half way, fats exactly on target */
    r = await eat(850, 0, 100, 50);
    t.check(!r.fills.p, "protein at 0 still has no fill");
    t.check(close(r.fills.c.len, RING_L * 0.5), "carbs at half the target fill half the segment (" + r.fills.c.len.toFixed(1) + " of " + RING_L.toFixed(1) + ")");
    t.check(close(r.fills.f.len, RING_L), "fats exactly on target fill the whole segment (" + r.fills.f.len.toFixed(1) + ")");
    t.equal([r.fills.c.w, r.fills.c.op, r.fills.c.cap], ["14", null, "round"], "a fill: width 14, full colour, round caps");
    t.check(samePt(r.fills.c.from, ringAt(128)) && samePt(r.fills.f.from, ringAt(248)), "each fill starts where its segment starts");
    t.equal([r.centre, r.over], ["1,150 kcal left", [false, false, false]], "on target is not over: no 'over' word");
    t.equal(r.legend, ["Protein 0/100 g", "Carbs 100/200 g", "Fats 50/50 g"], "legend follows");
    await t.shot("partial");
    /* a trace of protein shows as a small stub, not as nothing */
    r = await eat(850, 1, 100, 50);
    t.check(r.fills.p && close(r.fills.p.len, RING_L * 0.04, 0.3) && r.fills.p.len > 3, "1 g of 100 shows a small stub (" + (r.fills.p ? r.fills.p.len.toFixed(1) : "none") + ")");
    /* over on everything: fills stop at the segment, the word over appears, the centre shows the amount over */
    r = await eat(2400, 150, 300, 60);
    for (const k of ["p", "c", "f"]) t.check(close(r.fills[k].len, RING_L), k + " over target fills the whole segment and no more (" + r.fills[k].len.toFixed(1) + ")");
    t.equal([r.centre, r.over], ["400 kcal over", [true, true, true]], "centre shows the amount over, and each legend row says over");
    t.equal(r.legend, ["Protein 150/100 g · over", "Carbs 300/200 g · over", "Fats 60/50 g · over"], "legend with the word over");
    t.check(/^400 kcal over\. Calories: 2,400 of 2,000 kcal\. Protein: 150 of 100 g\. Carbs: 300 of 200 g\. Fats: 60 of 50 g\.$/.test(r.label), "the ring is read out with its numbers: " + r.label);
    await t.noOverflow("ring, over", "#main"); await t.shot("over");
    /* one gram over is over; half a gram is not (figures are shown whole) */
    r = await eat(1000, 101, 200.4, 50);
    t.equal(r.over, [true, false, false], "101 of 100 is over, 200.4 of 200 shows as 200/200 and is not");
    /* the legend and ring sit inside their card, beside each other on a phone */
    const box = await p.evaluate(() => { const c = document.querySelector("#totals .card").getBoundingClientRect(), g = document.querySelector("#totals .ring").getBoundingClientRect(), l = document.querySelector("#totals .leg").getBoundingClientRect(), n = document.querySelector("#totals .ring-c b"), nb = n.getBoundingClientRect(), tb = document.querySelector(".tabbar").getBoundingClientRect();
      return { in: g.left >= c.left && g.right <= c.right + 0.5 && l.left >= c.left, side: l.right <= g.left + 0.5, square: Math.abs(g.width - g.height) < 1.5, numIn: nb.left >= g.left + g.width * 0.18 && nb.right <= g.right - g.width * 0.18 && n.scrollWidth <= n.clientWidth + 1, tab: tb.height ? c.bottom <= tb.top || document.getElementById("main").scrollHeight > document.getElementById("main").clientHeight : true }; });
    t.equal(box, { in: true, side: true, square: true, numIn: true, tab: true }, "the ring is round, inside the card beside the legend, and its number fits in the hole");
  }
};
/* ed: the ring shows what was logged against the target with no left or over, and never the word over */
S["ring-ed-wording"] = {
  sizes: [[390, 844]],
  db: { docs: { "config/main": gCfg({ targets: { kcal: 2000, p: 100, c: 200, f: 50 }, setup: { by: "chat", at: "2026-11-01T08:00:00.000Z", version: 1, gate: ["ed"], mode: "log-only" } }), ["meals/" + dz(0) + "-1200"]: { date: dz(0), time: "12:00", type: "meal", name: "Lunch", kcal: 2400, p: 150, c: 300, f: 60 } } },
  async run(t) {
    await ready(t);
    const r = await ringRead(t);
    t.equal(r.centre, "2,400 of 2,000 kcal", "centre: logged of target");
    t.equal([r.over, r.legend], [[false, false, false], ["Protein 150/100 g", "Carbs 300/200 g", "Fats 60/50 g"]], "no row says over");
    t.check(!/\bleft\b|\bover\b|short|to go/i.test((await t.text("#totals")) + " " + r.label), "no left, over or to-go wording on Fuel: " + (await t.text("#totals")).replace(/\s+/g, " "));
  }
};
/* a target that is not set (0, or unreadable): what was logged, an empty ring, never a division by zero */
S["ring-target-not-set"] = {
  db: { docs: { "config/main": gCfg({ targets: { kcal: "plenty", p: 0, c: 0, f: 0 } }), ["meals/" + dz(0) + "-1200"]: { date: dz(0), time: "12:00", type: "meal", name: "Lunch", kcal: 700, p: 40, c: 80, f: 20 } } },
  async run(t) {
    const p = t.page;
    await ready(t);
    let r = await ringRead(t);
    t.equal(await state(t), "ready", "an unreadable calorie target still opens the app");
    t.equal([r.centre, Object.keys(r.fills), Object.keys(r.tracks)], ["700 kcal logged", [], ["p", "c", "f"]], "calorie target not set: the centre shows what was logged, the tracks are drawn and nothing is filled");
    t.equal([r.legend, r.over], [["Protein 40 g logged", "Carbs 80 g logged", "Fats 20 g logged"], [false, false, false]], "the legend shows what was logged, with no target and no over");
    t.check(!/NaN|Infinity|undefined|null/.test(r.html) && !/NaN|Infinity/.test(r.label) && !/\/0 g| of 0\b/.test(r.legend.join(" ") + r.label), "no division by zero anywhere on Fuel: " + r.label);
    t.check(/targets can't be read/.test(await t.text("#totals .coach .line")), "and the status line says the targets need fixing");
    t.equal(await p.evaluate(() => [...document.querySelectorAll("#week .meter i")].map(e => e.style.width).filter(w => /NaN|Infinity/.test(w) || w === "")), [], "the week strip has plain widths too");
    await t.shot("no-calorie-target");
    for (const v of ["stack", "trends", "profile"]) { await view(t, v); await t.wait(250); t.check(!/NaN|Infinity/.test(await p.evaluate(() => document.getElementById("main").innerText + document.getElementById("main").innerHTML.replace(/<[^>]*>/g, m => /NaN|Infinity/.test(m) ? m : ""))), v + ": no NaN with the target not set"); }
    /* the calories are set but one macro target is 0: that segment stays empty and says logged; the others work */
    await p.evaluate(() => { const c = JSON.parse(JSON.stringify(window.__store["config/main"])); c.targets = { kcal: 2000, p: 0, c: 200, f: 50 }; window.__fake.externalSet("config/main", c); });
    await view(t, "today"); await t.wait(300);
    r = await ringRead(t);
    t.equal([r.centre, Object.keys(r.fills)], ["1,300 kcal left", ["c", "f"]], "protein target 0: no protein fill, the rest as usual");
    t.equal(r.legend, ["Protein 40 g logged", "Carbs 80/200 g", "Fats 20/50 g"], "and its legend row says logged");
    t.check(!/NaN|Infinity/.test(r.html), "still no NaN");
    await view(t, "profile"); await t.wait(250);
    t.check(!/NaN|Infinity/.test(await p.evaluate(() => document.getElementById("profile-top").innerHTML)), "the targets bar copes with a 0 too");
    /* every target 0 on a finished setup */
    await p.evaluate(() => { const c = JSON.parse(JSON.stringify(window.__store["config/main"])); c.targets = { kcal: 2000, p: 0, c: 0, f: 0 }; window.__fake.externalSet("config/main", c); });
    await t.wait(300);
    t.check(!/NaN|Infinity/.test(await p.evaluate(() => document.getElementById("profile-top").innerHTML)) && !(await t.visible("#profile-top .mbar")), "with no macro targets the bar is left out, not drawn from 0 / 0");
  }
};
/* phones: nothing important hides behind the floating tab bar, and every screen can be scrolled clear of it */
S["tabbar-clear"] = {
  sizes: [[320, 568], [390, 844], [430, 932]],
  db: { seed: "existing" },
  async run(t) {
    const p = t.page;
    await ready(t);
    const bar = await p.evaluate(() => { const b = document.querySelector(".tabbar"), s = getComputedStyle(b), r = b.getBoundingClientRect(); return { radius: parseFloat(s.borderRadius), floats: r.left > 0 && r.right < window.innerWidth && r.bottom < window.innerHeight, h: r.height, icons: b.querySelectorAll("svg").length }; });
    t.check(bar.floats && bar.radius >= 28 && bar.h >= 56 && bar.icons === 0, "the tab bar is a floating pill of words: " + JSON.stringify(bar));
    for (const v of ["today", "stack", "trends", "profile"]) {
      await view(t, v); await t.wait(250);
      const r = await p.evaluate(() => { const m = document.getElementById("main"); m.scrollTop = m.scrollHeight; const tb = document.querySelector(".tabbar").getBoundingClientRect();
        const last = [...document.querySelectorAll(".view:not([hidden]) .card, .view:not([hidden]) .group-note, .view:not([hidden]) .btn-primary")].filter(e => e.getClientRects().length).map(e => e.getBoundingClientRect().bottom);
        return { lowest: Math.round(Math.max.apply(null, last)), tabTop: Math.round(tb.top) }; });
      t.check(r.lowest <= r.tabTop, v + ": scrolled to the end, the last content is above the tab bar " + JSON.stringify(r));
      await t.noOverflow(v, "#shell");
    }
  }
};

/* ---------- Sunset review fixes ---------- */
/* the number in the ring sits inside the round hole, also with five digits (kJ, or a large target) */
const ringHole = t => t.page.evaluate(() => {
  const g = document.querySelector("#totals .ring").getBoundingClientRect(), n = document.querySelector("#totals .ring-c b"), sp = document.querySelector("#totals .ring-c span");
  const box = e => { const r = document.createRange(); r.selectNodeContents(e); return r.getBoundingClientRect(); };
  const a = box(n), b = box(sp), cx = g.left + g.width / 2, cy = g.top + g.height / 2;
  /* the digits and letters themselves: a line box is about a fifth taller than its glyphs at each end */
  const far = Math.max(...[[a.left, a.top + a.height * 0.2], [a.right, a.top + a.height * 0.2], [b.left, b.bottom - b.height * 0.2], [b.right, b.bottom - b.height * 0.2]].map(q => Math.hypot(q[0] - cx, q[1] - cy)));
  return { text: n.textContent + " " + sp.textContent, far: Math.round(far * 10) / 10, hole: Math.round(g.width * 0.315 * 10) / 10, px: parseFloat(getComputedStyle(n).fontSize), oneLine: n.scrollWidth <= n.clientWidth + 1 };
});
for (const [label, units, targets, eat, want] of [
  ["kj-left", { weight: "kg", height: "cm", energy: "kJ" }, { kcal: 4000, p: 300, c: 500, f: 150 }, [100, 10, 10, 5], "16,320 kJ left"],
  ["kcal-left", { weight: "kg", height: "cm", energy: "kcal" }, { kcal: 15000, p: 999, c: 1500, f: 500 }, [2345, 150, 300, 60], "12,655 kcal left"],
  ["kj-over", { weight: "kg", height: "cm", energy: "kJ" }, { kcal: 2000, p: 100, c: 200, f: 50 }, [9000, 1234, 1234, 1234], "29,290 kJ over"],
  ["four-digits", { weight: "kg", height: "cm", energy: "kcal" }, { kcal: 2000, p: 100, c: 200, f: 50 }, [600, 30, 60, 10], "1,400 kcal left"]]) {
  S["fix-ring-number-in-hole-" + label] = {
    sizes: [[320, 568], [390, 844], [430, 932], [1280, 800]],
    db: { docs: { "config/main": gCfg({ units, targets }), ["meals/" + dz(0) + "-1200"]: { date: dz(0), time: "12:00", type: "meal", name: "Lunch", kcal: eat[0], p: eat[1], c: eat[2], f: eat[3] } } },
    async run(t) {
      await ready(t);
      const r = await ringHole(t);
      t.equal(r.text, want, "centre text");
      t.check(r.far <= r.hole && r.oneLine, "the number and its unit are inside the hole of the ring (farthest corner " + r.far + " px from the centre, tracks begin at " + r.hole + "): " + JSON.stringify(r));
      t.check(r.px >= 18, "and the number is still large (" + r.px + " px)");
      await t.shot("ring");
    }
  };
}
/* tab bar: names at the 12-character limit stay whole and one size; with 200% text the default names are one size too */
const tabLook = t => t.page.evaluate(() => [...document.querySelectorAll(".tab")].map(b => {
  const sp = b.querySelector("span"), n = sp.firstChild, bad = [];
  sp.textContent.split(/\s+/).filter(Boolean).forEach(word => { const i = n.nodeValue.indexOf(word), r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + word.length); if (new Set([...r.getClientRects()].map(q => Math.round(q.top))).size > 1) bad.push(word); });
  const a = b.getBoundingClientRect(), l = sp.getBoundingClientRect();
  return { text: sp.textContent, broken: bad, inside: l.left >= a.left - 1 && l.right <= a.right + 1, px: parseFloat(getComputedStyle(sp).fontSize), w: Math.round(a.width), h: Math.round(a.height) };
}));
S["fix-tab-names-at-the-limit"] = {
  sizes: [[320, 568], [360, 740], [390, 844], [430, 932]],
  db: { seed: "existing", seedConfig: { theme: { sections: { today: "Nourishment", stack: "Supplements", trends: "Progress cha", profile: "Myself" } } } },
  async run(t) {
    const p = t.page;
    await ready(t);
    let r = await tabLook(t);
    t.check(r.every(x => !x.broken.length && x.inside && x.w >= 44 && x.h >= 44), "no name is broken inside a word, each stays inside its tab, tabs keep 44 px: " + JSON.stringify(r));
    t.check(new Set(r.map(x => x.px)).size === 1 && r[0].px >= 11, "the four names are one size, 11 px or more: " + JSON.stringify(r.map(x => x.px)));
    await t.noOverflow("tab bar", "#shell"); await t.shot("names");
    for (const v of ["stack", "trends", "profile"]) { await view(t, v); r = await tabLook(t); t.check(r.every(x => !x.broken.length && x.inside) && new Set(r.map(x => x.px)).size === 1, v + " selected: still whole and one size " + JSON.stringify(r.map(x => x.px))); }
    /* the default names again: full size, the usual roomy tabs */
    await p.evaluate(() => { const c = JSON.parse(JSON.stringify(window.__store["config/main"])); delete c.theme.sections; window.__fake.externalSet("config/main", c); }); await t.wait(300);
    r = await tabLook(t);
    t.check(r.every(x => x.px === 13) && !(await p.evaluate(() => document.querySelector(".tabbar").classList.contains("packed"))), "default names: 13 px, not packed " + JSON.stringify(r.map(x => x.px)));
  }
};
S["fix-tab-names-one-size-large-text"] = {
  sizes: [[320, 568], [390, 844]],
  db: { seed: "existing" },
  before: bigText,
  async run(t) {
    await ready(t);
    for (const v of ["today", "stack", "trends", "profile"]) {
      await view(t, v);
      const r = await tabLook(t);
      t.check(new Set(r.map(x => x.px)).size === 1 && r[0].px >= 18 && r.every(x => !x.broken.length && x.inside), v + ": 200% text, the four names are one size and whole: " + JSON.stringify(r.map(x => x.px)));
    }
    await t.noOverflow("tab bar 200%", "#shell"); await t.shot("tabs");
  }
};
/* keyboard: a control that takes focus is scrolled clear of the floating tab bar */
S["fix-focus-clear-of-tab-bar"] = {
  sizes: [[320, 568], [390, 844], [568, 320]],
  db: { seed: "existing" },
  context: { hasTouch: false, isMobile: false },
  async run(t) {
    const p = t.page;
    await ready(t);
    for (const v of ["today", "stack", "trends", "profile"]) {
      await view(t, v);
      if (v === "stack") { await p.click("#supps button.ck"); await t.wait(200); }
      await p.evaluate(() => { document.getElementById("title").focus(); document.getElementById("main").scrollTop = 0; });
      const hid = []; let seen = 0;
      for (let i = 0; i < 80; i++) {
        await p.keyboard.press("Tab"); await t.wait(30);
        const r = await p.evaluate(() => { const a = document.activeElement; if (!a || !document.getElementById("main").contains(a)) return null; const b = a.getBoundingClientRect(), tb = document.querySelector(".tabbar").getBoundingClientRect();
          return { n: (a.id || a.getAttribute("aria-label") || a.textContent || "").trim().slice(0, 40), cov: Math.round(Math.max(0, Math.min(b.bottom, tb.bottom) - Math.max(b.top, tb.top)) / b.height * 100) }; });
        if (!r) { if (seen) break; continue; }
        seen++; if (r.cov > 0) hid.push(r.n + " " + r.cov + "%");
      }
      t.check(seen >= 3, v + ": Tab reaches the controls (" + seen + ")");
      t.equal(hid, [], v + ": no focused control is under the tab bar");
    }
  }
};
/* Trends: the target's label is clear of the data line (year) and is not drawn in an empty chart */
S["fix-target-label-clear"] = {
  sizes: [[320, 568], [390, 844], [1280, 800]],
  db: { seed: "existing" },
  async run(t) {
    const p = t.page;
    await ready(t); await view(t, "trends");
    const read = () => p.evaluate(() => { const svg = document.querySelector("#ch-main svg"), tl = svg.querySelector("text.tl"); if (!tl) return null; const b = tl.getBoundingClientRect(), sb = svg.getBoundingClientRect(); let line = 0, dots = 0;
      svg.querySelectorAll("path").forEach(pa => { if (pa.getAttribute("fill") !== "none") return; const n = pa.getTotalLength(), m = pa.getScreenCTM(); for (let i = 0; i <= 200; i++) { const q = pa.getPointAtLength(n * i / 200), x = q.x * m.a + m.e, y = q.y * m.d + m.f; if (x >= b.left && x <= b.right && y >= b.top && y <= b.bottom) line++; } });
      svg.querySelectorAll("circle").forEach(c => { const q = c.getBoundingClientRect(); if (q.right > b.left && q.left < b.right && q.bottom > b.top && q.top < b.bottom) dots++; });
      return { text: tl.textContent, line, dots, inside: b.left >= sb.left - 1 && b.right <= sb.right + 1 && b.top >= sb.top - 1 && b.bottom <= sb.bottom + 1, dashed: svg.querySelectorAll(".ref").length }; });
    for (const d of ["kcal", "p"]) {
      await p.click('[data-range="week"]'); await t.wait(200);
      await p.click('[data-detail-go="' + d + '"]'); await t.wait(400);
      await p.click('[data-range="year"]'); await t.wait(600);
      const r = await read();
      t.check(r && / target$/.test(r.text) && r.dashed === 1 && r.inside, "year, " + d + ": the target line has its label, inside the chart " + JSON.stringify(r));
      t.check(r && r.line === 0 && r.dots === 0, "year, " + d + ": the data line and its end dot do not cross the label " + JSON.stringify(r));
      await t.shot("year-" + d);
      await p.click('[data-range="month"]'); await t.wait(500);
      const m = await read();
      t.check(m && m.dashed === 1 && m.inside, "month, " + d + ": label inside the chart " + JSON.stringify(m));
    }
  }
};
S["fix-empty-chart-no-target-line"] = {
  sizes: [[390, 844]],
  db: { docs: { "config/main": gCfg({}) } },
  before: bigText,
  async run(t) {
    const p = t.page;
    await ready(t); await view(t, "trends"); await t.wait(300);
    const r = await p.evaluate(() => ({ msg: (document.querySelector("#ch-main .none") || {}).textContent || "", ref: document.querySelectorAll("#ch-main .ref, #ch-main text.tl").length, px: parseFloat(getComputedStyle(document.querySelector("#ch-main svg text")).fontSize) }));
    t.check(/Nothing logged/.test(r.msg) && r.ref === 0, "nothing in the range: the message stands alone, no target line or label under it " + JSON.stringify(r));
    t.check(r.px > 11 && r.px <= 16, "chart labels grow with the text size, within a limit (" + r.px + " px at 200%)");
    await t.noOverflow("trends empty 200%", "#detail"); await t.shot("empty");
  }
};
/* card headings are ink, not secondary grey; the unticked circle can be seen (3:1 against its card) */
S["fix-heading-ink-and-circle-edge"] = {
  db: { seed: "existing" },
  async run(t) {
    const p = t.page;
    for (const mode of ["light", "dark"]) {
      await p.evaluate(m => { document.documentElement.setAttribute("data-theme", m); }, mode);
      await ready(t); await view(t, "stack");
      const r = await p.evaluate(() => {
        const cv = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
        const rgba = v => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = v; cv.fillRect(0, 0, 1, 1); const d = cv.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
        const lum = c => { const v = c.map(x => { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
        const s = getComputedStyle(document.body), ink = rgba(s.getPropertyValue("--label").trim()), cell = rgba(s.getPropertyValue("--cell").trim()).slice(0, 3);
        const h = rgba(getComputedStyle(document.querySelector("#stack-hero .card-head .h")).color);
        const sh = getComputedStyle(document.querySelector("#supps button.ck i")).boxShadow, e = rgba(/rgba?\([^)]+\)/.exec(sh)[0]);
        const edge = e.slice(0, 3).map((x, i) => e[3] * x + (1 - e[3]) * cell[i]), a = lum(edge), b = lum(cell);
        return { head: h.slice(0, 3).join(), ink: ink.slice(0, 3).join(), edge: Math.round((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) * 100) / 100 };
      });
      t.equal(r.head, r.ink, mode + ": the heading of the stack card is ink");
      t.check(r.edge >= 3, mode + ": the unticked circle stands out 3:1 against its card (" + r.edge + ")");
    }
  }
};
S["fix-getting-started-heading-ink"] = {
  sizes: [[390, 844]],
  db: { seed: "setup" },
  async run(t) {
    const p = t.page;
    await ready(t);
    const r = await p.evaluate(() => { const b = document.querySelector(".chk-head b"); if (!b) return null; const cv = document.createElement("canvas").getContext("2d"); cv.fillStyle = getComputedStyle(document.body).getPropertyValue("--label").trim(); return [b.textContent, getComputedStyle(b).color, cv.fillStyle]; });
    if (!t.check(!!r, "the getting-started card is shown")) return;
    const hex = "#" + r[1].match(/\d+/g).slice(0, 3).map(x => (+x).toString(16).padStart(2, "0")).join("");
    t.equal([r[0], hex], ["Getting started", r[2]], "its heading is ink");
  }
};
/* a short screen or large text: the header is the same on every screen, so the title does not jump on a tab change */
for (const [label, size, big] of [["landscape", [568, 320], false], ["large-text", [320, 568], true], ["phone", [390, 844], false]]) {
  S["fix-header-same-on-every-screen-" + label] = {
    sizes: [size],
    db: { seed: "existing" },
    before: big ? bigText : undefined,
    async run(t) {
      const p = t.page;
      await ready(t);
      const o = [];
      for (const v of ["today", "stack", "trends", "profile", "today"]) {
        await view(t, v);
        o.push(await p.evaluate(() => { const h = document.getElementById("title"), b = h.getBoundingClientRect(), top = document.querySelector(".topbar"); return [parseFloat(getComputedStyle(h).fontSize), Math.round(b.top), top.classList.contains("tight")].join(" "); }));
      }
      t.check(new Set(o).size === 1, "title size, title place and header kind are the same on Fuel, Stack, Trends and Me: " + JSON.stringify(o));
      if (label === "landscape") {
        const r = await p.evaluate(() => { const tb = document.querySelector(".tabbar").getBoundingClientRect(), tabs = [...document.querySelectorAll(".tab")].map(e => Math.round(e.getBoundingClientRect().height)); return { bar: Math.round(tb.height), gap: Math.round(innerHeight - tb.bottom), tabs, room: Math.round(tb.top - Math.max(0, document.querySelector(".topbar").getBoundingClientRect().bottom)) }; });
        t.check(r.bar <= 56 && r.gap <= 8 && r.tabs.every(h => h >= 44), "a phone on its side: a slimmer tab bar near the edge, tabs still 44 px high " + JSON.stringify(r));
        t.check(r.room >= 155, "and at least 155 of the 320 px show content on Fuel before scrolling (" + r.room + ")");
        for (const v of ["today", "stack", "trends", "profile"]) {
          await view(t, v);
          const e = await p.evaluate(() => { const m = document.getElementById("main"); m.scrollTop = m.scrollHeight; const top = document.querySelector(".tabbar").getBoundingClientRect().top;
            const last = [...document.querySelectorAll(".view:not([hidden]) .card, .view:not([hidden]) .group-note, .view:not([hidden]) .btn-primary")].filter(x => x.getClientRects().length).map(x => x.getBoundingClientRect().bottom);
            return { lowest: Math.round(Math.max.apply(null, last)), tabTop: Math.round(top) }; });
          t.check(e.lowest <= e.tabTop, v + ": scrolled to the end, the last content is above the tab bar " + JSON.stringify(e));
        }
      }
      await t.noOverflow(label, "#shell"); await t.shot("header");
    }
  };
}
/* the document is one viewport tall whatever is ticked: only the main area scrolls, so the tab bar cannot be scrolled away */
S["fix-document-one-viewport-tall"] = {
  sizes: [[320, 568], [390, 844]],
  db: { seed: "existing" },
  async run(t) {
    const p = t.page;
    await ready(t); await view(t, "stack");
    for (let i = 0; i < 12; i++) { if (!(await p.$("#supps button.ck"))) break; await p.click("#supps button.ck"); await t.wait(120); }
    t.check((await p.$$("#supps .supp.taken")).length >= 4 && (await p.$$("#supps .supp.taken .vh")).length >= 4, "supplements are ticked, each with its words for screen readers");
    for (const v of ["stack", "profile", "trends", "today"]) {
      await view(t, v);
      const r = await p.evaluate(() => { const o = { tall: document.documentElement.scrollHeight - window.innerHeight, wide: document.documentElement.scrollWidth - window.innerWidth }; window.scrollTo(0, 1e6); o.y = window.scrollY; const tb = document.querySelector(".tabbar").getBoundingClientRect(); o.tabBottom = Math.round(window.innerHeight - tb.bottom); window.scrollTo(0, 0); return o; });
      t.check(r.tall <= 0 && r.wide <= 0 && r.y === 0 && r.tabBottom >= 0, v + ": the document is not taller than the screen and cannot be scrolled; the tab bar stays put " + JSON.stringify(r));
    }
  }
};
/* ed, with supplements: no left, over or to-go wording on Fuel or Stack */
S["fix-ed-wording-with-supplements"] = {
  sizes: [[390, 844]],
  db: { docs: { "config/main": gCfg({ targets: { kcal: 2000, p: 100, c: 200, f: 50 }, slots: [{ id: "am", label: "Morning", time: "08:00" }],
    supplements: [{ id: "creatine", name: "Creatine", dose: "1 scoop (3 g)", slot: "am", kcal: 0, p: 0, c: 0, f: 0 }, { id: "zinc", name: "Zinc", dose: "1 tablet", slot: "am", kcal: 0, p: 0, c: 0, f: 0 }],
    setup: { by: "chat", at: "2026-11-01T08:00:00.000Z", version: 1, gate: ["ed"], mode: "log-only" } }), ["meals/" + dz(0) + "-1200"]: { date: dz(0), time: "12:00", type: "meal", name: "Lunch", kcal: 2400, p: 150, c: 300, f: 60 } } },
  async run(t) {
    const p = t.page;
    await ready(t);
    const BAN = /\bleft\b|\bover\b|short|to go|remaining/i;
    let fuel = (await t.text("#totals")).replace(/\s+/g, " ");
    t.check(!BAN.test(fuel) && /0 of 2 in the stack taken/.test(fuel), "Fuel: the stack is told as what was taken: " + fuel);
    await view(t, "stack");
    let stack = (await t.text("#stack-hero")).replace(/\s+/g, " ");
    t.check(!BAN.test(stack) && /0 of 2 taken today/.test(stack), "Stack: no to-go count: " + stack);
    await p.click("#supps button.ck"); await t.wait(200);
    stack = (await t.text("#stack-hero")).replace(/\s+/g, " ");
    t.check(!BAN.test(stack) && /1 of 2 taken today/.test(stack), "Stack, one ticked: " + stack);
    await p.click("#supps button.ck"); await t.wait(200);
    stack = (await t.text("#stack-hero")).replace(/\s+/g, " ");
    await view(t, "today"); fuel = (await t.text("#totals")).replace(/\s+/g, " ");
    t.check(!BAN.test(stack + fuel) && /Stack done/.test(stack) && /Stack done/.test(fuel), "all ticked: Stack done on both screens: " + stack + " | " + fuel);
  }
};
/* outside that mode the count to go is still told */
S["fix-stack-to-go-kept-outside-ed"] = {
  sizes: [[390, 844]],
  db: { seed: "existing" },
  async run(t) {
    await ready(t);
    t.check(/\d of \d in the stack to go/.test(await t.text("#totals")), "Fuel: N of M in the stack to go");
    await view(t, "stack");
    t.check(/\d to go · 0 of \d taken today/.test(await t.text("#stack-hero")), "Stack: N to go · 0 of M taken today: " + (await t.text("#stack-hero")).replace(/\s+/g, " "));
  }
};
/* the weigh-in ruler: a mouse drags it, and Home, End, Page Up and Page Down work as on any slider */
S["fix-ruler-mouse-and-keys"] = {
  sizes: [[1280, 800]],
  db: { seed: "existing" },
  async run(t) {
    const p = t.page;
    await ready(t); await view(t, "profile"); await t.wait(300);
    const v = () => p.evaluate(() => [+document.getElementById("ruler").getAttribute("aria-valuenow"), +document.getElementById("w-val").value]);
    const box = await p.evaluate(() => { const e = document.getElementById("ruler"); e.scrollIntoView({ block: "center" }); const b = e.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2, cur: getComputedStyle(e).cursor }; });
    const a = (await v())[0];
    t.equal(box.cur, "grab", "the ruler shows a grab cursor");
    await p.mouse.move(box.x, box.y); await p.mouse.down(); await p.mouse.move(box.x - 80, box.y, { steps: 8 });
    t.equal(await p.evaluate(() => getComputedStyle(document.getElementById("ruler")).cursor), "grabbing", "while dragging: grabbing");
    await p.mouse.up(); await t.wait(500);
    let b = await v();
    t.check(Math.abs(b[0] - (a + 0.8)) < 0.051 && b[0] === b[1], "dragging 80 px to the left raises the value by 0.8 (" + a + " -> " + b[0] + "), the field follows");
    await p.mouse.move(box.x, box.y); await p.mouse.down(); await p.mouse.move(box.x + 150, box.y, { steps: 8 }); await p.mouse.up(); await t.wait(500);
    const c = await v();
    t.check(Math.abs(c[0] - (b[0] - 1.5)) < 0.051, "dragging 150 px to the right lowers it by 1.5 (" + b[0] + " -> " + c[0] + ")");
    await p.mouse.move(box.x + 300, box.y + 200); await t.wait(200);
    t.equal((await v())[0], c[0], "after the button is released the mouse no longer moves the scale");
    await p.focus("#ruler");
    const press = async k => { await p.keyboard.press(k); await t.wait(150); return (await v())[0]; };
    t.check(Math.abs((await press("PageUp")) - (c[0] + 1)) < 0.001, "Page Up: one whole unit up");
    t.check(Math.abs((await press("PageDown")) - c[0]) < 0.001, "Page Down: one whole unit down");
    t.check(Math.abs((await press("ArrowRight")) - (c[0] + 0.1)) < 0.001, "an arrow still moves a tenth");
    t.equal(await press("Home"), 20, "Home: the low end of the scale");
    t.equal(await press("End"), 350, "End: the high end");
    t.equal(await p.evaluate(() => document.getElementById("ruler").getAttribute("aria-valuetext")), "350.0 kilograms", "and the slider says its value");
    t.equal((await ownWrites(t)).filter(w => /^weights\//.test(w.path)).length, 0, "moving the ruler saves nothing by itself");
  }
};
/* a ticked supplement with a very long name on a narrow phone: the stepper moves under the text */
S["fix-long-ticked-supplement"] = {
  sizes: [[320, 568], [390, 844]],
  db: { docs: { "config/main": gCfg({ slots: [{ id: "am", label: "Morning", time: "08:00" }], supplements: [
    { id: "a", name: "Magnesium glycinate with zinc and vitamin B6 extended release formula", dose: "2 capsules with a large glass of water after the evening meal, not on an empty stomach", slot: "am", kcal: 0, p: 0, c: 0, f: 0 },
    { id: "b", name: "Creatine", dose: "1 scoop (3 g)", slot: "am", kcal: 0, p: 0, c: 0, f: 0 }] }) } },
  async run(t) {
    const p = t.page;
    await ready(t); await view(t, "stack");
    await p.click("#supps button.ck"); await t.wait(200); await p.click("#supps button.ck"); await t.wait(300);
    const r = await p.evaluate(() => [...document.querySelectorAll("#supps .supp")].map(e => { const i = e.querySelector(".info").getBoundingClientRect(), s = e.querySelector(".stepper").getBoundingClientRect(), b = e.getBoundingClientRect();
      return { drop: e.classList.contains("drop"), info: Math.round(i.width), under: s.top >= i.bottom - 1, beside: s.left >= i.right - 1 && s.top < i.bottom, inside: s.right <= b.right + 0.5 && s.bottom <= b.bottom + 0.5 && s.left >= b.left, h: Math.round(b.height), buttons: [...e.querySelectorAll(".stepper button")].map(x => Math.round(x.getBoundingClientRect().width)) }; }));
    if (t.size.width < 360) t.check(r[0].drop && r[0].under && r[0].info >= 180 && r[0].inside, "320 wide: the long row's stepper sits under the text, which keeps a workable width " + JSON.stringify(r[0]));
    else t.check(r[0].inside && (r[0].under || r[0].info >= 150), "the long row keeps a workable text width " + JSON.stringify(r[0]));
    t.check(!r[1].drop && r[1].beside && r[1].h <= 72, "a short row keeps its stepper beside the name " + JSON.stringify(r[1]));
    t.check(r.every(x => x.buttons.every(w => w >= 44)), "stepper buttons stay 44 px");
    await t.noOverflow("stack", "#main"); await t.shot("long");
    /* remove one: the row goes back to a single check circle */
    await p.click('#supps .supp.drop [data-delta="-1"]'); await t.wait(250);
    t.equal(await p.evaluate(() => [document.querySelectorAll("#supps .supp.drop").length, document.querySelectorAll("#supps .supp.taken").length]), [0, 1], "unticked again: no dropped stepper left behind");
  }
};
/* the widget request tells the same status line as the page */
S["fix-widget-status-line-matches-page"] = {
  sizes: [[390, 844]],
  db: { docs: { "config/main": gCfg({ targets: { kcal: 1500, p: 100, c: 150, f: 50 } }) } },
  async run(t) {
    const p = t.page;
    await ready(t);
    const md = require("fs").readFileSync(require("path").resolve(__dirname, "../skills/chonk/references/widget-setup.md"), "utf8");
    const line = () => p.evaluate(() => document.querySelector("#totals .coach .line").textContent);
    const eat = async (kcal, pr) => { await p.evaluate(([d, k, q]) => window.__fake.externalSet("meals/" + d + "-1200", { date: d, time: "12:00", type: "meal", name: "Lunch", kcal: k, p: q, c: 10, f: 10 }), [dz(0), kcal, pr]); await t.wait(250); return line(); };
    const shape = s => s.replace(/\d[\d,]*/g, "N");
    const seen = [await line(), await eat(1800, 80), await eat(600, 80), await eat(600, 100), await eat(1500, 100)];
    t.equal(seen, ["Nothing logged yet today.", "300 kcal over the calorie target.", "Protein has 20 g to go.", "Protein target reached. 900 kcal left.", "Calorie and protein targets reached."], "the page's status line, case by case");
    seen.forEach(s => t.check(md.indexOf('"' + shape(s) + '"') >= 0, "the widget request names the same line: " + shape(s)));
    const order = seen.map(s => md.indexOf('"' + shape(s) + '"'));
    t.check(order.every((x, i) => !i || x > order[i - 1]), "and in the same order of precedence " + JSON.stringify(order));
  }
};
/* the plugin's brand pictures: the Sunset mark on the neutral ground, no purple gradient and no character */
S["fix-brand-pictures"] = {
  sizes: [[390, 844]],
  noHarness: true,
  async run(t) {
    const fs = require("fs"), path = require("path");
    const manifest = JSON.parse(fs.readFileSync(path.resolve(__dirname, "../plugin.json"), "utf8"));
    const refs = JSON.stringify(manifest).match(/\.\/assets\/[a-z-]+\.png/g) || [];
    t.equal(refs.slice().sort(), ["./assets/icon.png", "./assets/logo.png"], "plugin.json names the two pictures");
    for (const [name, px] of [["logo.png", 512], ["icon.png", 128]]) {
      const b = fs.readFileSync(path.resolve(__dirname, "../assets", name));
      const r = await t.page.evaluate(async src => { const im = new Image(); im.src = src; await im.decode(); const c = document.createElement("canvas"); c.width = im.naturalWidth; c.height = im.naturalHeight; const x = c.getContext("2d"); x.drawImage(im, 0, 0); const d = x.getImageData(0, 0, c.width, c.height).data;
        const at = (px, py) => { const i = (py * c.width + px) * 4; return [d[i], d[i + 1], d[i + 2]].join(); };
        let violet = 0, ground = 0, warm = 0; for (let i = 0; i < d.length; i += 4) { const R = d[i], G = d[i + 1], B = d[i + 2]; if (B > R + 30 && B > G + 30) violet++; if (R === 11 && G === 11 && B === 13) ground++; if (R > 200 && R > B + 30) warm++; }
        return { w: c.width, h: c.height, corners: [at(0, 0), at(c.width - 1, 0), at(0, c.height - 1), at(c.width - 1, c.height - 1), at(c.width >> 1, c.height >> 1)], violet, ground: ground / (c.width * c.height), warm: warm / (c.width * c.height) }; }, "data:image/png;base64," + b.toString("base64"));
      t.equal([r.w, r.h], [px, px], name + ": size");
      t.equal(r.corners, ["11,11,13", "11,11,13", "11,11,13", "11,11,13", "11,11,13"], name + ": the neutral dark ground at the corners and in the middle of the ring");
      t.check(r.violet === 0 && r.ground > 0.5 && r.warm > 0.03, name + ": no violet anywhere, flat ground, the sunset colours of the ring " + JSON.stringify(r));
    }
  }
};

module.exports = S;
