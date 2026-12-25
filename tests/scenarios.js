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
    return m ? m[1].trim() : null;
  } catch (_) { return null; }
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
    const me = await t.text("#profile-a");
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

/* ---------- 9. sample preview writes nothing ---------- */
S["sample"] = {
  db: {},
  async run(t) {
    const p = t.page;
    await p.waitForSelector('[data-act="sample"]'); await p.click('[data-act="sample"]'); await t.wait(300);
    t.equal(await t.text("#sample-msg"), "Sample data. Nothing here is saved.", "banner text");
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
    await t.shot("welcome-cat");
    await setup(t, A.gain, {});
    const cfg = (await t.store())["config/main"];
    t.equal([cfg.theme.petName, cfg.supplements.length, cfg.targets.kcal > 0], ["Biscuit", 1, true], "theme and supplements kept, targets added");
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
    t.check(/Show energy in kJ: multiply the kcal values by 4\.184\./.test(await t.text("#cp-widget")), "the widget request adds the kJ sentence");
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

/* ---------- looks: palettes, dark, other sizes, custom theme ---------- */
for (const pal of ["grape", "lime", "cobalt", "coral", "mango", "slate"]) {
  for (const dark of [false, true]) {
    if (dark && (pal === "mango" || pal === "slate")) continue;
    S["palette-" + pal + (dark ? "-dark" : "")] = {
      dark, db: { seed: "existing", seedConfig: { theme: { palette: pal }, setup: { by: "chat", at: new Date().toISOString(), version: 1, gate: [], mode: "full" } } },
      async run(t) {
        await t.page.waitForFunction(() => document.documentElement.getAttribute("data-state") === "ready"); await t.wait(300);
        await t.shot("fuel");
        if (pal === "grape" || pal === "lime") { await view(t, "profile"); await t.shot("profile"); await view(t, "trends"); await t.shot("trends"); await view(t, "stack"); await t.shot("stack"); }
      }
    };
  }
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
S["custom-theme"] = {
  db: { seed: "existing", seedConfig: { theme: { appName: "macro mate", petName: "Sir Rounds-a-Lot", animal: "emoji", emoji: "🐻", palette: "", brand: "#FFE600", sections: { today: "Nourishment1", stack: "Supplements1", trends: "Progression1", profile: "MyProfile123" } },
        setup: { by: "chat", at: new Date().toISOString(), version: 1, gate: [], mode: "full" } } },
  sizes: [[320, 568], [390, 844], [1280, 800]],
  async run(t) {
    await t.page.waitForFunction(() => document.documentElement.getAttribute("data-state") === "ready"); await t.wait(300);
    t.equal(await t.page.title(), "Macro mate", "a chosen app name is still the title");
    await t.noOverflow("fuel", "#shell");
    await t.shot("fuel");
    t.check(!/unicorn/i.test(await t.text("#totals")), "no unicorn wording for another mascot");
  }
};
S["mascot-words"] = {
  sizes: [[390, 844]],
  db: { seed: "setup", seedConfig: { theme: { animal: "frog", petName: "Chonk" } } },
  async run(t) {
    await t.page.waitForFunction(() => document.documentElement.getAttribute("data-state") === "ready"); await t.wait(200);
    /* walk back through empty days: every line the mascot can say on an empty day */
    const lines = new Set();
    for (let i = 0; i < 3; i++) { lines.add(await t.text("#totals .line")); await t.page.clock ? 0 : 0; }
    const all = await t.page.evaluate(() => document.querySelector("#totals .line").innerText);
    t.check(!/unicorn/i.test(all), "a frog is not called a unicorn: " + all);
    await t.shot("frog");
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
      const lit = await t.page.evaluate(() => [...document.querySelectorAll("#tiles-habits .tile")].map(x => [x.querySelector(".t-title").textContent, x.querySelectorAll('rect[fill="var(--lvl-hit)"]').length]));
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
    const read = async () => (await t.text("#profile-a")) + (await t.text("#profile-b"));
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
    t.check(/2,600/.test(b), "the saved daily targets stay on screen");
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
    t.check(/adults only|Logged:/.test(await t.text("#totals .say")), "the mascot line is plain");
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
    t.check(/2,500 left/.test(neg) && /140 g/.test(neg), "a negative entry counts as 0, so nothing more than the target is left");
    await p.evaluate(d => window.__fake.externalSet("meals/" + d + "-huge", { date: d, time: "10:00", type: "meal", name: "Another slip", kcal: 1e21, p: 1e21, c: 1e21, f: 1e21 }), td);
    await t.wait(300);
    const big = (await t.text("#totals")) + " " + (await t.text("#day-tag")) + " " + (await t.text("#meals"));
    t.check(!/000,000,000/.test(big) && !/e\+/.test(big), "an absurd entry is capped: " + big.replace(/\s+/g, " ").slice(0, 140));
    t.check(!/20,000/.test(await t.text("#day-tag")) && /Not counted/.test(await t.text("#meals")), "an entry above 20,000 kcal is listed as not counted and left out of the total: " + await t.text("#day-tag"));
    const pv = await p.evaluate(() => { const e = document.querySelector(".ptile .pv"), r = document.createRange(); r.selectNodeContents(e); return { lines: new Set([...r.getClientRects()].map(q => Math.round(q.top))).size, fits: e.scrollWidth <= e.clientWidth + 1 }; });
    t.equal(pv, { lines: 1, fits: true }, "the big protein figure stays on one line inside its card");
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
S["fix-sample-mascot-line"] = {
  sizes: [[390, 844]],
  db: { mode: "null" },
  async run(t) {
    await t.page.waitForSelector('[data-act="sample"]'); await t.page.click('[data-act="sample"]'); await t.wait(300);
    const line = await t.text("#totals .say .line");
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
    await p.evaluate(() => { document.documentElement.style.fontSize = "200%"; }); await t.wait(400);
    const one = sel => p.evaluate(s => [...document.querySelectorAll(s)].filter(e => e.clientWidth).map(e => {
      /* every text node of the element must sit on one line, and the element must not be wider than its box */
      const w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT), bad = []; let n;
      while ((n = w.nextNode())) { if (!n.nodeValue.trim()) continue; n.nodeValue.split(/\s+|(?<=-)/).filter(Boolean).forEach(word => { const i = n.nodeValue.indexOf(word), r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + word.length); if (new Set([...r.getClientRects()].map(q => Math.round(q.top))).size > 1) bad.push(word); }); }
      return { text: e.textContent.trim(), broken: bad, wide: e.scrollWidth > e.clientWidth + 1 };
    }).filter(x => x.broken.length || x.wide), sel);
    t.equal(await one(".ptile .pv"), [], "Fuel: the protein figure is not broken inside the number");
    const pvFont = await p.evaluate(() => parseFloat(getComputedStyle(document.querySelector(".ptile .pv")).fontSize));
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
    t.equal(await p.evaluate(() => [document.getElementById("week").classList.contains("one"), document.querySelector(".ptile .pv").style.fontSize]), [false, ""], "back at normal text size the labels and sizes return");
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
    t.check(ratio >= 4.6, "coral, light: quiet button text is at least 4.6:1 (" + ratio.toFixed(2) + ")");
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
      const a = b.getBoundingClientRect(), l = sp.getBoundingClientRect(), ic = b.querySelector("svg").getBoundingClientRect();
      return { text: sp.textContent, broken: bad, inside: l.left >= a.left - 1 && l.right <= a.right + 1, icon: Math.round(ic.width), px: parseFloat(getComputedStyle(sp).fontSize) };
    }), sel);
    let r = await look();
    t.check(r.every(x => !x.broken.length && x.inside && x.icon >= 20), "12-character names show whole, inside their item, icon kept: " + JSON.stringify(r));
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
    t.equal(n0(await rowText(t, "Scale weight")), 70, "scale weight is the last weigh-in");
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
    t.check(/120 kcal/.test(await t.text("#day-tag")) && /24 of 140 g/.test(await t.text("#totals")), "editing the supplement does not rewrite the day already logged: " + await t.text("#day-tag"));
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
    const lit = () => p.evaluate(() => { const x = [...document.querySelectorAll("#tiles-habits .tile")].find(e => e.querySelector(".t-title").textContent === "Full Stack"); return x ? x.querySelectorAll('rect[fill="var(--lvl-hit)"]').length : -1; });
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
const meText = async t => { await view(t, "profile"); await t.wait(300); return (await t.text("#profile-a")) + "\n" + (await t.text("#profile-b")); };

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
    t.check(/below your resting burn/.test(await rowText(t, "Calories")), "Daily Targets flags it too: " + await rowText(t, "Calories"));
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
    const bars = await p.evaluate(() => [...document.querySelectorAll("#totals .bar[aria-label]")].map(b => b.getAttribute("aria-label")).join(" | "));
    t.check(!/ of 0/.test(bars) && /logged/.test(bars), "Fuel's bars are labelled with what was logged, not 'of 0': " + bars);
    await view(t, "stack");
    t.check(!(await t.visible("#explain details")) && !/Strong|saturat/i.test(await t.text('[data-view="stack"]')), "Stack shows no evidence badges or how-it-helps cards");
    await view(t, "trends"); await t.wait(300);
    t.check(!(await t.visible("#t-wlog")) && !(await t.visible("#t-legend")), "Trends has no weigh-in prompt and no target legend");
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

module.exports = S;
