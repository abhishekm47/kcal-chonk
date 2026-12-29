# Data model

Five kinds of document. The path is the same in every storage option. The app page reads and writes the same documents, so keep to these shapes exactly.

All examples here are invented.

## `config/main`

See `assets/config.template.json` for an empty copy. In the template, `targets.kcal` is 0, which is what marks setup as not done; `units` holds the defaults (the same as a missing block); and `setup.by` and `setup.at` are empty until setup is saved.

```json
{
  "timezone": "Europe/Berlin",
  "dayStartHour": 0,
  "units": {"weight": "kg", "height": "cm", "energy": "kcal"},
  "gymDays": [1, 2, 4, 5],
  "targets": {"kcal": 2820, "p": 140, "c": 390, "f": 78},
  "person": {
    "weightKg": 70, "heightCm": 170, "heightLabel": "170 cm",
    "born": "1996-01-01", "sex": "male",
    "goal": "gain", "gainRatePct": 0.4, "proteinPerKg": 2, "activity": 1.55
  },
  "setup": {"by": "page", "at": "2026-01-05T09:30:00Z", "version": 1, "gate": [], "mode": "full"},
  "notes": "Trains at 18:00. Three meals a day.",
  "slots": [
    {"id": "wake", "label": "After waking", "time": "07:15"},
    {"id": "weekly", "label": "Three times a week"}
  ],
  "supplements": [
    {
      "id": "creatine", "name": "Creatine", "dose": "1 scoop (3 g) in water",
      "slot": "wake", "kcal": 0, "p": 0, "c": 0, "f": 0,
      "actives": [{"k": "creatine", "n": "Creatine monohydrate", "a": 3, "u": "g"}]
    }
  ],
  "refs": {
    "creatine": {"lo": 3, "hi": 5, "t": "3 to 5 g a day (ISSN 2017)", "days": true}
  },
  "theme": {"appName": "chonk", "palette": "sunset"},
  "lastCheckin": "2026-01-05"
}
```

| Field | Meaning |
|---|---|
| `timezone` | IANA name, such as `Europe/Berlin` or `America/Chicago`. With `dayStartHour` it decides which date a meal belongs to. |
| `dayStartHour` | Hour at which a new day starts, 0 to 23. 0 is midnight. Setup offers 0, or 1 to 11 in the morning: everything before this hour is dated the day before, so an afternoon or evening hour would date most of the waking day as yesterday. |
| `units` | How the user types and reads values: `weight` is `kg` or `lb`, `height` is `cm` or `ft`, `energy` is `kcal` or `kJ`. Write these six strings exactly, in this letter case. The page also understands the usual other spellings (`lbs`, `pounds`, `feet`, `ft-in`, `kj`), but the tools and other readers of this file may not, so do not rely on that. A value it does not know reads as the metric one. Missing means kg, cm and kcal. **It never changes what is stored**: every weight in every document is kilograms, every height centimetres, every energy value kcal. Conversions are in `logic.md`. |
| `gymDays` | Weekdays the user trains, 0 = Sunday |
| `targets` | Daily calories (kcal) and grams of protein, carbs, fat, as numbers. `kcal` of 0 means setup has not been done. If `kcal` is not a number, or `targets` is missing, while `setup.at` or `person.weightKg` is saved, the record is damaged, not new: the app opens with the data and says "Targets need fixing" (`onboarding.md`, Which part to run). |
| `person.weightKg`, `person.heightCm` | Body data at setup, metric. `heightLabel` is the height as the user reads it ("170 cm", "5 ft 7 in"). |
| `person.born` | Date of birth, `YYYY-MM-DD` |
| `person.sex` | `male` or `female`; selects the energy formula version only |
| `person.goal` | `gain`, `lose` or `hold`. Older settings may hold free text such as "Slow gain"; leave it and show it as it is. |
| `person.gainRatePct` | Goal rate, percent of body weight per week. Negative for loss, 0 for hold. Allowed range −0.75 to 1. |
| `person.proteinPerKg` | 2.0 for `gain`, 2.2 for `lose`, 1.6 for `hold` |
| `person.diet` | Optional. The eating pattern in the user's words, such as `"vegetarian"`. Read by you before suggesting food; the app page does not show it. |
| `person.avoid` | Optional. A list of allergies and foods the user does not eat, in plain words: `["peanuts", "shellfish"]`. Never suggest anything on it (`safety-scripts.md`, script 4). The app page does not show it. |
| `person.activity` | 1.2 for no training days, 1.375 for 1 to 3, 1.55 for 4 to 5, 1.725 for 6 to 7 or a physical job. Missing means 1.375. |
| `setup` | Who finished setup and under which safety rules. See below. |
| `notes` | Free text about the routine, for you to read. The app does not show it. |
| `slots[]` | Times of day that supplements are grouped under. A slot without `time` is not time-based. |
| `supplements[]` | Supplements and foods taken on a schedule. Never a prescription medicine: Chonk does not track or remind about medicines (`safety-scripts.md`, script 3). |
| `supplements[].weekly` | Set to a number for an item taken that many times a week instead of daily. |
| `supplements[].actives[]` | `k` key, `n` name, `a` amount per serving, `u` unit, `est` true if not from a label, `d` detail text. Any key works in the Actives list. The app's own How It Helps rows read these keys: `creatine` (g); `omega3` (EPA and DHA together, mg), or `epa` and `dha` as two actives; `magnesium` (elemental, mg); `collagen` (g). |
| `supplements[].help` | The "How It Helps" row for a supplement the app has no row of its own for: `{one, level, meters[], formula[], note}`. See `how-it-helps.md`. |
| `refs[key]` | Optional reference amount for an active, under the same key as the active (`creatine`, `omega3`, `magnesium`, or your own): `lo`, `hi` range, `t` text shown (it must name the source), `days` true to show days taken this week. Empty by default. See `logic.md`, Reference amounts. |
| `theme` | `appName` (shown as the browser or window title, not inside the app; at most 18 characters) and `palette`: one of `sunset` (the default), `orchard`, `matcha`, `berry`, `grape`, `lagoon`. A palette is three colours, for protein, carbs and fats; the page background and cards stay neutral. A missing name, or one not in this list (any palette name from an older version), shows as `sunset`; do not rewrite the stored value because of that. `theme.animal` and `theme.petName` are no longer used: ignore them if present and never write them. |
| `theme.sections` | Optional names for the four screens, at most 12 characters each: `{"today": "Fuel", "stack": "Stack", "trends": "Trends", "profile": "Me"}`. The keys are fixed internal names, not what the user sees: `today` is the first screen (shown as Fuel), `stack` is Stack, `trends` is Trends and `profile` is Me. Change only the values. Missing keys use these defaults. |
| `widget` | Optional, Claude only: `{"slug": "<artifact slug>"}` of the user's Home Screen widget. When present, send the widget its data after each change (`storage-claude.md`). |
| `lastCheckin` | Date of the last weekly check-in offered and answered, accepted or skipped. Never a date after today: the page reads a future date as no check-in yet. |

`kcal`, `p`, `c`, `f` on a supplement are per serving as the user takes it.

### `setup`

```json
{"by": "chat", "at": "2026-01-05T09:30:00Z", "version": 1, "gate": ["medical"], "mode": "log-only"}
```

| Field | Values | Meaning |
|---|---|---|
| `by` | `page` or `chat` | Where the quick setup was finished. `page` means the user filled in the app's own setup screens, so do not interview them again. |
| `at` | ISO 8601 time | When it was saved |
| `version` | `1` | Version of the setup questions |
| `gate` | Zero or more of `minor`, `pregnant`, `medical`, `ed`, written exactly like that | What the user ticked in the safety check. Write these strings and a list. The page is forgiving on purpose (it also reads one word in place of a list, and spellings such as `eating disorder`), and **any reason saved here puts the page in log-only mode, whatever `mode` says**. `minor` stops setup before anything is saved, so you should not meet it in a saved config; if you do, set no targets and do not coach. |
| `mode` | `full` or `log-only` | `log-only` whenever `gate` has `pregnant`, `medical` or `ed`: goal `hold`, rate 0, maintenance figures only. Rules in `logic.md`, Safety rules. Always write both fields together. A record with a reason in `gate` and no `mode`, or `mode` `full`, is still log-only. |

A config with targets and no `setup` block is an older one: treat it as `full` with an empty `gate`.

`config/probe` is not settings. The app page writes it and deletes it straight away when the user taps Set up, to find out whether this copy accepts writes before they type any body data. Ignore one if you see it, and never read it as a sign that setup was done.

## `days/YYYY-MM-DD`

```json
{"date": "2026-01-05", "supps": {"creatine": 1, "whey": 1},
 "nut": {"creatine": {"kcal": 0, "p": 0, "c": 0, "f": 0}, "whey": {"kcal": 120, "p": 24, "c": 3, "f": 2}}}
```

| Field | Meaning |
|---|---|
| `supps` | Count per supplement id: the total for the day. Remove a key, or write 0, when the count is zero. |
| `nut` | For each supplement taken that day, its per-serving `kcal`, `p`, `c` and `f` **as they were when the day was written**. Day totals use these numbers (`logic.md`, Day totals), so a day keeps its total when the supplement is later edited or removed from the stack. |

Rules for `nut`:

- **Write it with every count.** When you set a count for a supplement that has no `nut` entry in that day yet, add one, copied from the supplement's entry in `config/main` at that moment. `scripts/chonk.mjs` does this for you on `set` and `merge`.
- **Never drop or change an entry that is already there**, unless the user says the logged day itself was wrong. Change a count with a merge of `supps` only; if you must replace the whole document, read it first and send its `nut` back.
- The app page writes `nut` when the user taps a count. It also fills the old numbers in when a supplement is edited or removed while the page is open, or when a day comes back without them.
- **What the app page writes without a tap.** On the user's own, set-up page, a day before today that counts a supplement on the list and has no `nut` entry for it gets the entry from the settings of that moment. The page reads every past day once per load for this, so a long history is completed on the first visit, one day at a time. Each write is an update of `nut` only: the page reads the day again just before it, adds only the entries the stored day counts and lacks, and sends the entries already there back exactly as stored. Counts, `date` and other fields are not touched. Today's day gets its entries the same way only when a supplement is edited or removed while the page is open, or when the day comes back without entries it had. None of this happens in the sample preview, in a snapshot, before setup, for a user under 18, or before the settings have arrived from the server. The page cannot tell a reader apart from the owner without trying: on a copy that refuses writes it tries once, stops and shows nothing. Where the browser lets the page remember that, it does not try again on that device until a tap is saved there. Everything else the page writes follows a tap.
- That is a safety net, not a reason to leave `nut` out. The page can only save the numbers it sees when it loads: a day it has not loaded since it was written, or one written after the supplement changed, has no old numbers to save.
- **Before you change a supplement's nutrition or remove it from the stack**, any earlier day that counts it and has no `nut` entry for it would change. If the user has such days (written before this field existed, or not opened in the app page since), add the old numbers to them first.

`date` is required and equals the date in the path. The app page finds the day by this field: a document saved as `{"supps": {...}}` alone is not shown on the page, even though the path is right. The same holds for `weights` and `meals`.

## `meals/<id>`

```json
{
  "date": "2026-01-05", "time": "19:40", "type": "meal",
  "name": "Chicken rice bowl with vegetables",
  "kcal": 640, "p": 46, "c": 70, "f": 18,
  "items": [
    {"name": "Grilled chicken", "qty": "150 g", "kcal": 250, "p": 40, "c": 0, "f": 9},
    {"name": "Cooked rice", "qty": "1 cup", "kcal": 270, "p": 5, "c": 58, "f": 1},
    {"name": "Vegetables, stir-fried in oil", "qty": "1 cup", "kcal": 120, "p": 1, "c": 12, "f": 8}
  ],
  "note": "Estimated from photo. Assumed 2 teaspoons of oil."
}
```

This collection holds everything eaten or drunk, not only meals. `type` is one of `meal`, `snack`, `drink`, `dessert`, `supplement`; the app shows it as a tag. An entry with no `type` is treated as a meal. Use `supplement` for a one-off product that is not in the user's stack, such as a sample sachet; stack items are never logged here.

- `date` and `time` (24-hour `HH:MM`) are required. `date` follows the day rule in `SKILL.md`.
- Id: `<date>-<HHMM>-<short-slug>`, lowercase letters, digits and hyphens.
- `kcal`, `p`, `c`, `f` are the totals for the entry and equal the sum of `items`. They are what the user ate, so for a shared dish they hold the user's share only.
- `kcal` may be higher than the macros add up to when the entry contains alcohol (`logic.md`, Alcohol).
- To correct an entry, rewrite the same document. To remove one, delete the document. Never add a second entry or a negative entry to cancel the first: both would show in the app.

## `weights/YYYY-MM-DD`

```json
{"date": "2026-01-05", "kg": 70.4}
```

Always kilograms, whatever `units.weight` says. Two decimals at most. One per day; a second weigh-in on the same day replaces the first.

## `checkins/YYYY-MM-DD`

```json
{"date": "2026-01-05", "accepted": true, "maintenance": 2480, "measuredShare": 60,
 "proposed": {"kcal": 2790, "p": 140, "c": 382, "f": 78},
 "previous": {"kcal": 2820, "p": 140, "c": 390, "f": 78}}
```

Written only when the user accepts a check-in, and only after the new targets are saved. A skipped check-in writes `config/main.lastCheckin` and no record here. A record with `accepted: false` comes from an older version of the app page; do not count it as a check-in.
