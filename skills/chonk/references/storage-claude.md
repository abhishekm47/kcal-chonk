# Storage option A: Claude artifact

Use this in Claude (the chat apps or Claude Code) when the artifact tools are available. The app page is a private artifact and its database is the store. The page updates live when you write.

Tools: `list_artifacts`, `get_artifact`, `publish_files` or `publish_version`, `declare_capabilities`, `list_files`, `db_get`, `db_list`, `db_query`, `db_write`. If you do not see them, search your tools for `db_write`. If they are not available, use option B or C.

## Find the artifact

The user's app may have been published by this skill (titled "Chonk"), or be their own copy of the shared template (titled something like "Chonk: Calorie & Macro Tracker" or "Copy of Chonk"). Do not look for the exact title.

1. **If the user gave a link to their page, use it.** The slug is in the link. Skip the search.
2. Otherwise call `list_artifacts` with query `Chonk`. It returns every artifact whose title or description contains the word.
3. **Keep only the user's own** (marked `mine`, not deleted). A `shared` one is somebody else's page that the user opened, such as the public template. Never write there: it is not their data, and the write is refused.
4. Check each one with `db_get` path `config/main`. An artifact that answers that it has no database is not the app. It is usually the widget ("Chonk Fuel"); set it aside.
   - One app: use it.
   - Several: use the one whose `config/main` has a calorie target. If more than one has, list their titles and ask the user which is their app. Do not guess. A meal written to the wrong copy disappears from the page the user looks at.
   - None: ask "Do you already have a Chonk page? If so, paste its link." If they renamed it, the search cannot find it; suggest keeping "Chonk" in the title so the next session finds it without asking. If they have no page, do the first-time setup below.
5. Keep the slug for the session.

If the user says a page is their app and it answers that it has no database, look at it with `list_files`. A widget holds `widget.json` and `data.json`; the app is `index.html`, alone or with its picture `thumb.png`. On the user's own app copy, declare the capabilities (step 2 below) and read again.

## First-time setup

Do this only when the user has no Chonk artifact of their own. If they set up on the page, their copy is the app: do not publish a second one.

1. Publish `assets/app/index.html` as a new artifact titled `Chonk`. It starts private to the user.
2. Declare its capabilities as `{"db": {}, "ui": {"claims": "all"}}`.
3. Write `config/main` with `db_write` (`set`).
4. Give the user the artifact link and tell them it is their live app. Do not change its sharing; only the user can. If they ask about sharing, say that anyone they share their own copy with may be able to read their log.

To update the page later, publish `assets/app/index.html` again over the same artifact. The data is kept.

`assets/app/thumb.png` is the picture for the artifact's card (the page names it in `<link rel="artifact-thumbnail">`). It is optional: if your publish tool takes several files, send it beside the page as `thumb.png`; if not, publish `index.html` alone. The page works the same either way.

## Read and write

| Action | Call |
|---|---|
| Read settings | `db_get` path `config/main` |
| Read a day | `db_get` path `days/<date>`; meals with `db_query` on `meals` where `date` equals the day |
| New meal or weigh-in | `db_write` op `set`, no `ifVersion` for a new document |
| Supplement count | Read `days/<date>`. If it exists, `merge` `{"date": "<date>", "supps": {"<id>": <count>}}` with `ifVersion`, and add `"nut": {"<id>": {"kcal": .., "p": .., "c": .., "f": ..}}` (the supplement's per-serving numbers from `config/main`) when the day has no `nut` entry for that id yet. If it does not exist, `set` the object with `date`, `supps` and `nut`. Never `set` over a day that has `nut` without sending its `nut` back: the day's total would then follow later edits of the stack. Always send `date`: the page finds the day by that field. |
| Change an existing document | Read it first, then `merge` or `set` with its `version` as `ifVersion` |
| Correct a meal | Read it, then `set` the whole corrected document with `ifVersion` |
| Delete a meal or weigh-in | Read it, then op `delete` with `ifVersion` |
| Remove a field | `merge` with `{"field": {"__delete__": true}}` |

`supplements` and `slots` are arrays: send the complete array when you change one.

Send one `db_write` call at a time.

## Export

When the user says "export" or asks for their data: read `config/main` and every document in `days`, `meals`, `weights` and `checkins` (`db_list` or `db_query`; keep reading until no more come back). Give them one JSON file keyed by path, in the ledger format of `storage-chat.md`. Say how many meals and weigh-ins it holds and the date range. The file holds body data: give it to the user only, and do not publish it.

## When a write fails

Never tell the user something is saved after a failed write. They will plan the rest of the day on a total that is not there.

| What came back | What to do |
|---|---|
| The document changed since you read it | Read it again, apply the change to the new copy, and send once more. The page may have written in between, for example a supplement tap. |
| The write was refused, or the artifact is not the user's own | Do not retry. This is somebody else's page, not the user's own. Ask them to paste the link to their own page. If they have none, do the first-time setup above. |
| The page declares no database | On the user's own copy, declare the capabilities (first-time setup, step 2) and send again. |
| Too many writes | Wait 2 seconds and send once more. |
| Anything else, or the tools stopped answering | Send once more. If it fails again, stop. |

When you stop, reply with three things: "Not saved", the estimate itself so the work is not lost, and the reason in plain words. Offer to try again. Do not move the entry to another storage option on your own; the user's log would then be split across two places.

## After every change: artifact first, then widget

1. Write the change to the artifact's database with `db_write`. The app page reads the database live, so the page is up to date as soon as the write succeeds. Do not publish the page again for a data change.
2. If `config/main.widget.slug` exists and the change was a meal, a supplement count or the targets, send the widget its data (next section). The widget does not read the database, so it stays old until you do this. The widget shows no weight, so after a weigh-in there is nothing to send.
3. Reply with both results: what was saved, and either "Widget data sent; your Home Screen shows it within about 15 to 60 minutes" or why it was not sent. Do not write "widget updated" on its own: the phone redraws the widget later, and a user who sees the old number will think the log failed.

## Home Screen widget (optional)

The user can have a Home Screen widget that shows the day at a glance. It is a second private artifact. It cannot read the database, so you push a small file to it. Who can have one, how the user asks for it, and what to do after it is built are in `widget-setup.md`.

Do this only if `config/main.widget.slug` exists. After every write that changes a meal, a supplement count or the targets, rebuild `data.json` and publish it to that artifact. Nothing else is sent: `data.json` has no weight in it, so after a weigh-in there is nothing to rebuild. Save the log first. If sending fails, the log still stands: say so in one line and go on.

1. Read `config/main`, and the `meals` and `days` documents for the last 7 days (day rule applies).
2. Build `data.json` with exactly these keys:
   ```json
   {"at": "<now, ISO 8601 UTC>", "day": "YYYY-MM-DD", "dayStartHour": 0,
    "target": {"kcal": 0, "p": 0, "c": 0, "f": 0},
    "eaten": {"kcal": 0, "p": 0, "c": 0, "f": 0},
    "mealCount": 0,
    "supps": [{"name": "Creatine", "done": true}],
    "week": [{"day": "YYYY-MM-DD", "kcal": 0, "p": 0}]}
   ```
   - `eaten`: the day total from `logic.md`, Day totals (entries plus supplement count times the nutrition saved in the day's `nut`, or the stack's where the day has none). One decimal for `p`, `c`, `f`.
   - `mealCount`: entries logged for the day.
   - `supps`: every supplement without a `weekly` field. `done` is true when its count for the day is 1 or more.
   - `week`: 7 entries, oldest first, the last one is the current day. Day totals; 0 when nothing is logged.
   - Energy is always kcal, whatever `units.energy` says.
3. Call `list_files` on the widget artifact to get its live version. Publish only `data.json` with `publish_files`: `mode` `patch`, `base_version` set to that version. Never send or change `widget.js`, `widget.json`, `preview.json` or `index.html`.
4. In your reply, say "Widget data sent" and the 15 to 60 minute delay, as step 3 of "After every change: artifact first, then widget" describes.

This skill only feeds the widget. Building it, or changing how it looks, is the user's own request to Claude in the phone app (`widget-setup.md`).
