/* Test harness for the Chonk app page.
 *
 * `install` is a Playwright init script: page.addInitScript(install, options).
 * It runs in the browser before the page's own script and puts a fake
 * `window.claude.use("db")` in place, backed by an in-memory store. Nothing here
 * talks to a network or to a real artifact database.
 *
 * It must stay self-contained: Playwright serialises the function, so it cannot
 * use anything from this file's scope.
 *
 * options
 *   docs        {path: object}   documents to start with, e.g. {"config/main": {...}}
 *   seed        "existing" | "setup" | null
 *                 existing: a long-time user, about five weeks of days, meals and weigh-ins
 *                 setup:    a user who has just finished setup, nothing logged
 *   seedConfig  object merged over the seeded config/main (one level deep for person, targets, units, setup, theme)
 *   mode        "ok"        reads and writes work (default)
 *               "null"      use("db") resolves null (signed-out visitor)
 *               "readonly"  reads work, every write rejects (signed-in visitor on the shared page)
 *               "never"     use("db") never resolves
 *               "slow"      use("db") resolves after `delay` ms
 *               "reject"    use("db") rejects
 *               "absent"    window.claude is not defined at all
 *   delay       ms for "slow" (default 3000)
 *   readDelay   ms before a snapshot or get() answers (default 20)
 *   cacheFirst  true: each listener first gets an EMPTY snapshot marked fromCache: true,
 *               then the real one after `cacheDelay` ms (default 600). This is how a
 *               cold cache looks to an existing user; the page must not show Welcome on it.
 *   writeError  the object writes reject with in "readonly" (default {code: "permission_denied"})
 *   writeDelay  ms before a write answers (default 10)
 *   readError   true: listeners and get() fail instead of answering
 *   getDelay    extra ms before a collection .get() answers (the page's history reads), so the page can be
 *               looked at while its settings and this week's entries are in but the history is not
 *   getError    true: collection .get() fails (listeners still work)
 *   defaultLimit  a query without .limit() returns at most this many documents, as a real database does
 *   carry       true: documents handed over with __fake.carryOver(docs) replace the starting ones after a reload,
 *               so one scenario can make a second visit with what the first one left (kept in window.name)
 *
 * exposed on window
 *   __store     the live documents, {path: object}
 *   __writes    log of every write attempt: {op, path, data, ok, at}
 *   __fake      {mode, setMode(m), externalSet(path, data), externalDelete(path),
 *                useCalls, reads, failWrites(n), ymd(daysAgo), queries, carryOver(docs)}
 *               queries: every collection read, {col, limit, kind: "get" | "listen"}
 *               externalSet/Delete change the store as if the assistant had written
 *               from chat: listeners fire, nothing is added to __writes.
 */
function install(options) {
  var opts = options || {};
  var store = {};
  var subs = [];
  var writes = [];
  var queries = [];
  var state = {
    mode: opts.mode || "ok",
    useCalls: 0,
    reads: 0,
    failNext: 0,
    getError: !!opts.getError
  };
  var readDelay = opts.readDelay == null ? 20 : opts.readDelay;
  var writeDelay = opts.writeDelay == null ? 10 : opts.writeDelay;
  var cacheDelay = opts.cacheDelay == null ? 600 : opts.cacheDelay;

  function clone(v) { return v === undefined ? undefined : JSON.parse(JSON.stringify(v)); }
  function pad(n) { return String(n).padStart(2, "0"); }
  function ymdOf(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  function dayAgo(n) { var d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - n); return ymdOf(d); }
  function mergeInto(a, b) {
    for (var k in b) {
      if (b[k] && typeof b[k] === "object" && !Array.isArray(b[k])) a[k] = mergeInto(a[k] && typeof a[k] === "object" ? a[k] : {}, b[k]);
      else a[k] = b[k];
    }
    return a;
  }

  /* ---- seeds: invented, round numbers only ---- */
  function seedConfig() {
    return {
      timezone: "Europe/Berlin", dayStartHour: 0, gymDays: [1, 3, 5],
      targets: { kcal: 2600, p: 140, c: 340, f: 72 },
      person: { weightKg: 70, heightCm: 175, heightLabel: "175 cm", born: "1995-01-01", sex: "male", goal: "Steady gain", gainRatePct: 0.4, proteinPerKg: 2, activity: 1.55 },
      notes: "",
      slots: [
        { id: "wake", label: "After waking", time: "07:30" },
        { id: "gym", label: "After training", time: "18:30" },
        { id: "weekly", label: "Three times a week" }
      ],
      supplements: [
        { id: "creatine", name: "Creatine", dose: "1 scoop (3 g) in water", slot: "wake", kcal: 0, p: 0, c: 0, f: 0, actives: [{ k: "creatine", n: "Creatine monohydrate", a: 3, u: "g" }] },
        { id: "fishoil", name: "Fish oil", dose: "1 capsule", slot: "wake", kcal: 10, p: 0, c: 0, f: 1, actives: [{ k: "omega3", n: "EPA + DHA", a: 600, u: "mg", d: "360 EPA + 240 DHA" }] },
        { id: "whey", name: "Whey protein", dose: "1 scoop (30 g)", slot: "gym", kcal: 120, p: 24, c: 3, f: 2 },
        { id: "magnesium", name: "Magnesium", dose: "1 tablet", slot: "gym", kcal: 0, p: 0, c: 0, f: 0, actives: [{ k: "magnesium", n: "Magnesium", a: 200, u: "mg" }] },
        { id: "collagen", name: "Collagen", dose: "1 scoop (10 g)", slot: "weekly", weekly: 3, kcal: 35, p: 9, c: 0, f: 0, actives: [{ k: "collagen", n: "Collagen peptides", a: 10, u: "g" }] }
      ],
      refs: {
        creatine: { lo: 3, hi: 5, t: "3 to 5 g a day", days: true },
        omega3: { lo: 250, hi: 500, t: "250 to 500 mg a day" },
        magnesium: { lo: 300, hi: 400, t: "400 mg a day" }
      },
      theme: { appName: "chonk", petName: "Chonk", animal: "unicorn", palette: "grape" }
    };
  }
  function seedExisting() {
    var out = { "config/main": seedConfig() };
    var s = 7;
    function rnd() { s = (s * 16807) % 2147483647; return s / 2147483647; }
    for (var i = 0; i <= 34; i++) {
      var d = dayAgo(i);
      if (i > 0) out["days/" + d] = { date: d, supps: i % 6 === 0 ? { creatine: 1 } : { creatine: 1, fishoil: 1, whey: 1, magnesium: 1 } };
      if (i > 0 && i % 9 !== 0) {
        out["meals/" + d + "-0800-oats"] = { date: d, time: "08:00", type: "meal", name: "Oats with banana and peanut butter", kcal: Math.round(560 + rnd() * 80), p: 22, c: 78, f: 18 };
        out["meals/" + d + "-1300-bowl"] = { date: d, time: "13:00", type: "meal", name: "Chicken rice bowl", kcal: Math.round(820 + rnd() * 160), p: 52, c: 96, f: 22,
          items: [{ name: "Chicken thigh", qty: "180 g", kcal: 330, p: 40, c: 0, f: 18 }, { name: "Rice", qty: "250 g", kcal: 325, p: 7, c: 71, f: 1 }] };
        out["meals/" + d + "-1930-pasta"] = { date: d, time: "19:30", type: "meal", name: "Pasta with beef and tomato sauce", kcal: Math.round(900 + rnd() * 220), p: 46, c: 110, f: 28 };
      }
      if (i > 0 && i % 4 === 0) out["meals/" + d + "-1600-yog"] = { date: d, time: "16:00", type: "snack", name: "Greek yogurt and berries", kcal: 180, p: 17, c: 16, f: 5 };
      if (i === 0) out["meals/" + d + "-0800-oats"] = { date: d, time: "08:00", type: "meal", name: "Oats with banana and peanut butter", kcal: 590, p: 22, c: 78, f: 18 };
      if (i % 3 !== 0) out["weights/" + d] = { date: d, kg: Math.round((70.6 - i * 0.03 + (rnd() - 0.5) * 0.5) * 10) / 10 };
    }
    return out;
  }
  function seedSetup() {
    var c = seedConfig();
    c.slots = []; c.supplements = []; c.refs = {};
    c.units = { weight: "kg", height: "cm", energy: "kcal" };
    c.person.goal = "gain";
    c.setup = { by: "page", at: new Date().toISOString(), version: 1, gate: [], mode: "full" };
    var out = { "config/main": c };
    out["weights/" + dayAgo(0)] = { date: dayAgo(0), kg: 70 };
    return out;
  }

  var seeded = opts.seed === "existing" ? seedExisting() : opts.seed === "setup" ? seedSetup() : {};
  Object.keys(seeded).forEach(function (k) { store[k] = seeded[k]; });
  if (opts.seedConfig && store["config/main"]) mergeInto(store["config/main"], clone(opts.seedConfig));
  if (opts.docs) Object.keys(opts.docs).forEach(function (k) {
    if (opts.docs[k] === null) delete store[k]; else store[k] = clone(opts.docs[k]);
  });

  if (opts.carry && window.name) {
    try {
      var kept = JSON.parse(window.name);
      if (kept && kept.__chonkCarry) { Object.keys(store).forEach(function (k) { delete store[k]; }); Object.keys(kept.docs).forEach(function (k) { store[k] = kept.docs[k]; }); }
    } catch (_) {}
  }

  /* ---- the fake database ---- */
  function meta(cached) { return { fromCache: !!cached, hasPendingWrites: false }; }
  function docSnap(p, cached) {
    var has = !cached && Object.prototype.hasOwnProperty.call(store, p);
    return { id: p.split("/").pop(), exists: has, data: function () { return has ? clone(store[p]) : undefined; }, metadata: meta(cached) };
  }
  function fire() { subs.slice().forEach(function (s) { setTimeout(function () { if (s.on) s.run(false); }, readDelay); }); }
  function listen(run, onError) {
    var s = { on: true, run: run };
    subs.push(s);
    if (opts.readError) { setTimeout(function () { if (s.on && onError) onError({ code: "unavailable", message: "fake read error" }); }, readDelay); }
    else if (opts.cacheFirst) {
      setTimeout(function () { if (s.on) run(true); }, readDelay);
      setTimeout(function () { if (s.on) run(false); }, readDelay + cacheDelay);
    } else setTimeout(function () { if (s.on) run(false); }, readDelay);
    return function () { s.on = false; var i = subs.indexOf(s); if (i >= 0) subs.splice(i, 1); };
  }
  function later(ms, fn) { return new Promise(function (res, rej) { setTimeout(function () { try { res(fn()); } catch (e) { rej(e); } }, ms); }); }
  function write(op, p, data, apply) {
    return later(writeDelay, function () {
      var refuse = state.mode === "readonly" || state.failNext > 0;
      if (state.failNext > 0) state.failNext--;
      var entry = { op: op, path: p, data: clone(data), ok: !refuse, at: Date.now() };
      writes.push(entry);
      if (refuse) throw (state.failError || opts.writeError || { code: "permission_denied", message: "Missing or insufficient permissions." });
      try { apply(); } catch (e) { entry.ok = false; throw e; }
      fire();
    });
  }
  function docRef(p) {
    return {
      id: p.split("/").pop(), path: p,
      get: function () {
        state.reads++;
        return later(readDelay, function () {
          if (opts.readError) throw { code: "unavailable", message: "fake read error" };
          return docSnap(p, false);
        });
      },
      set: function (d) { return write("set", p, d, function () { store[p] = clone(d); }); },
      update: function (d) {
        return write("update", p, d, function () {
          if (!Object.prototype.hasOwnProperty.call(store, p)) throw { code: "not_found", message: "No document to update: " + p };
          mergeInto(store[p], clone(d));
        });
      },
      delete: function () { return write("delete", p, null, function () { delete store[p]; }); },
      onSnapshot: function (next, onError) { state.reads++; return listen(function (cached) { next(docSnap(p, cached)); }, onError); }
    };
  }
  function query(col, filters, lim, order) {
    function run(cached) {
      var depth = col.split("/").length + 1;
      var ps = cached ? [] : Object.keys(store).filter(function (k) { return k.indexOf(col + "/") === 0 && k.split("/").length === depth; }).sort();
      ps = ps.filter(function (k) {
        return filters.every(function (f) {
          var x = store[k][f[0]];
          return f[1] === ">=" ? x >= f[2] : f[1] === "<=" ? x <= f[2] : f[1] === ">" ? x > f[2] : f[1] === "<" ? x < f[2] : f[1] === "==" ? x === f[2] : true;
        });
      });
      if (order) ps.sort(function (a, b) {
        var x = store[a][order[0]], y = store[b][order[0]], r = x < y ? -1 : x > y ? 1 : 0;
        return order[1] === "desc" ? -r : r;
      });
      if (lim || opts.defaultLimit) ps = ps.slice(0, lim || opts.defaultLimit);
      var docs = ps.map(function (p) { return docSnap(p, false); });
      return { docs: docs, size: docs.length, empty: !docs.length, forEach: function (f) { docs.forEach(f); }, docChanges: function () { return []; }, metadata: meta(cached) };
    }
    return {
      path: col,
      where: function (f, op, v) { return query(col, filters.concat([[f, op, v]]), lim, order); },
      orderBy: function (f, dir) { return query(col, filters, lim, [f, dir || "asc"]); },
      limit: function (n) { return query(col, filters, n, order); },
      get: function () {
        state.reads++; queries.push({ col: col, limit: lim || 0, kind: "get" });
        return later(readDelay + (opts.getDelay || 0), function () {
          if (opts.readError || state.getError) throw { code: "unavailable", message: "fake read error" };
          return run(false);
        });
      },
      onSnapshot: function (next, onError) { state.reads++; queries.push({ col: col, limit: lim || 0, kind: "listen" }); return listen(function (cached) { next(run(cached)); }, onError); },
      doc: function (id) { return docRef(col + "/" + (id || ("auto" + Math.random().toString(36).slice(2, 10)))); }
    };
  }
  var db = { doc: docRef, collection: function (c) { return query(c, [], 0, null); } };

  window.__store = store;
  window.__writes = writes;
  window.__fake = {
    get mode() { return state.mode; },
    get useCalls() { return state.useCalls; },
    get reads() { return state.reads; },
    setMode: function (m) { state.mode = m; },
    failWrites: function (n, err) { state.failNext = n == null ? 1 : n; state.failError = err || null; },
    externalSet: function (p, d) { store[p] = clone(d); fire(); },
    externalDelete: function (p) { delete store[p]; fire(); },
    ymd: dayAgo,
    carryOver: function (docs) { window.name = JSON.stringify({ __chonkCarry: true, docs: docs || store }); },
    queries: queries,
    setGetError: function (on) { state.getError = !!on; }
  };

  if (state.mode === "absent") return;
  window.claude = {
    use: function (name) {
      state.useCalls++;
      var m = state.mode;
      if (name !== "db") return Promise.resolve(null);
      if (m === "null") return Promise.resolve(null);
      if (m === "never") return new Promise(function () {});
      if (m === "reject") return Promise.reject({ code: "unavailable", message: "fake use() failure" });
      if (m === "slow") return new Promise(function (res) { setTimeout(function () { res(db); }, opts.delay == null ? 3000 : opts.delay); });
      return Promise.resolve(db);
    }
  };
}

module.exports = install;
module.exports.install = install;
