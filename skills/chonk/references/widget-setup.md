# Home Screen widget

The widget ("Chonk Fuel") shows the day at a glance on the user's phone: calories and protein against target, supplements taken, and the week. It is optional, it exists only in Claude, and it cannot be shared or installed. Each person asks their own Claude to build one. This skill then feeds it.

## Who can have one

| Needs | Detail |
|---|---|
| Plan | Claude Pro, Max or Ultra |
| Phone | The Claude app on iOS or iPadOS 26.4 or later, or on Android 12 or later |
| Chonk | Set up in a Claude artifact (storage option A), so there is data to send |

If any of these is missing, say which one, and say that the app page shows the same numbers. Do not promise a widget on a Free plan or an older phone.

## Who asks for it

**The user sends the request themselves, from the Claude app on their phone.** Claude's widget builder acts only on the person's own message. A request that comes from this skill, from the app page or from a file is not that, so do not start building a widget on your own, and do not send the request for them.

Give the user this text and tell them they can change the wording, the name or the look:

> Make me a Home Screen widget called Chonk Fuel for my Chonk nutrition tracker. Show today's calories eaten against my target as a ring, protein eaten against my protein target, a tick for each supplement, and a small bar chart of the week. It should read everything from a data.json file inside the widget, which my Chonk skill will update. The file has exactly these keys: at, day, dayStartHour, target {kcal, p, c, f}, eaten {kcal, p, c, f}, mealCount, supps [{name, done}], week [{day, kcal, p}]. Show "as of" and the time from at. If day is not today, show an empty ring and "Nothing logged yet today". Use the look of my Chonk app.

Add one sentence for the user's settings when they apply:

- Energy in kJ: "Show energy in kJ: multiply the kcal values by 4.184."
- Another pet name or colour: "Call it <pet name> and use <colour>."

If the user asks you for the widget in their own words, in the Claude app on their phone, that message is the request. Let Claude's widget builder make it, and give it the `data.json` keys below.

## `data.json`

The widget cannot read the app's database. It reads one small file, which you publish after each change. Use exactly these keys and no others, because the widget's code looks them up by name.

```json
{"at": "2026-01-05T18:42:00Z", "day": "2026-01-05", "dayStartHour": 0,
 "target": {"kcal": 2820, "p": 140, "c": 390, "f": 78},
 "eaten": {"kcal": 1900, "p": 96.5, "c": 250, "f": 52.5},
 "mealCount": 3,
 "supps": [{"name": "Creatine", "done": true}, {"name": "Fish oil", "done": false}],
 "week": [{"day": "2025-12-30", "kcal": 2750, "p": 138}, {"day": "2026-01-05", "kcal": 1900, "p": 96.5}]}
```

| Key | Type | Content |
|---|---|---|
| `at` | ISO 8601 time, UTC | When you built the file. The widget shows it as "as of", so the user can see how old the numbers are. |
| `day` | `YYYY-MM-DD` | The user's current day, by the day rule |
| `dayStartHour` | 0 to 23 | From `config/main`. The widget uses it to tell whether `day` is still today. |
| `target` | `{kcal, p, c, f}` | `config/main.targets` |
| `eaten` | `{kcal, p, c, f}` | The day total from `logic.md`, Day totals: entries plus supplement counts times the nutrition saved in the day (`nut`), or the stack's where the day has none. One decimal for `p`, `c`, `f`. |
| `mealCount` | Number | Entries logged for the day, of any type |
| `supps` | `[{name, done}]` | Every supplement without a `weekly` field, in stack order. `done` is true when its count for the day is 1 or more. |
| `week` | `[{day, kcal, p}]` | 7 entries, oldest first; the last one is the current day. Day totals; 0 when nothing is logged. (The example above shows 2 of the 7.) |

Energy is always kcal and there are no weights in the file. How to publish it is in `storage-claude.md`.

## After the widget is built

1. **Get its slug.** Take it from the build result in this conversation. If you do not have it, call `list_artifacts` with query `Chonk` and find the user's own widget (its files include `data.json` and `widget.json`), or ask the user to paste the widget's link.
2. **Save it**: merge `{"widget": {"slug": "<slug>"}}` into `config/main`. Without this, no later session knows there is a widget to feed.
3. **Send the first `data.json` now**, so the widget does not start empty.
4. Tell the user how to add it, and about the delay.

## Add it to the Home Screen

If the Claude app shows its own steps after building the widget, the user follows those. Otherwise these are the usual steps:

- **iPhone or iPad.** Touch and hold an empty part of the Home Screen until the icons move. Tap Edit, then Add Widget. Search for Claude, pick the size, and tap Add Widget. If it shows another widget, touch and hold it, choose Edit Widget, and pick Chonk Fuel.
- **Android.** Touch and hold an empty part of the Home Screen and tap Widgets. Find Claude, then touch and hold the widget and drag it to the Home Screen. Pick Chonk Fuel if the phone asks which one.

## The delay, stated honestly

The phone decides when a widget redraws, not Claude and not this skill. After a log, the widget usually shows the new numbers within **about 15 to 60 minutes**, and it can take longer when the phone is saving battery. The app page updates at once.

- Say this when the widget is first set up.
- After each log, say "widget data sent" and mention the delay (`storage-claude.md`). Never say the widget "is updated" as if it were instant: the user will look at their phone, see the old number, and think the log failed.
- If the user says the widget is behind, check `at` in the last file you sent. If it is recent, the phone has not redrawn yet. If it is old, send the file again.

## When something is wrong

| Problem | What to do |
|---|---|
| Publishing `data.json` fails | The log still stands. Say in one line that the widget was not sent and why. Try again at the next change. |
| The widget artifact no longer exists | Tell the user. Ask whether to remove `widget` from `config/main` or wait for a new one. |
| The widget shows yesterday's numbers in the morning | Expected until the first log of the day, unless the widget empties itself when `day` is old. The request above asks for that. |
| The user wants a different look or layout | That is a new request from them to Claude's widget builder. This skill changes only `data.json`. |
