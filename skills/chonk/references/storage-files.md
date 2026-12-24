# Storage option B: data folder

Use this in any assistant that can read and write files or run commands (coding agents, desktop agents). The store is a folder of JSON files. Each document path is a file: `meals/2026-01-05-1940-rice-bowl` is `chonk-data/meals/2026-01-05-1940-rice-bowl.json`.

## Where the folder is

1. If the environment variable `CHONK_DATA` is set, use it.
2. Otherwise use `chonk-data/` in the user's home folder (`~/chonk-data`), unless the user names another place.

Ask once during onboarding and tell the user the path. Suggest they keep the folder in a private repository or a synced drive if they want history and backup. Do not put it in a public repository.

## With Node.js (18 or newer)

`scripts/chonk.mjs` has no dependencies. Run it by its path; you do not need to be in the skill's folder. Never write the user's data, a snapshot page or a ledger inside the skill's folder: that folder is copied and zipped as it is. `export` refuses a path inside it.

```sh
node scripts/chonk.mjs init                                   # create the folder and an empty config
node scripts/chonk.mjs get config/main
node scripts/chonk.mjs set meals/2026-01-05-1940-rice-bowl '{"date":"2026-01-05","time":"19:40","type":"meal","name":"Chicken rice bowl","kcal":640,"p":46,"c":70,"f":18}'
node scripts/chonk.mjs merge days/2026-01-05 '{"date":"2026-01-05","supps":{"creatine":1}}'
node scripts/chonk.mjs set weights/2026-01-05 '{"date":"2026-01-05","kg":70.4}'
node scripts/chonk.mjs delete meals/2026-01-05-1940-rice-bowl   # remove an entry logged by mistake
node scripts/chonk.mjs list meals 2026-01-01 2026-01-07        # documents whose date is in the range
node scripts/chonk.mjs day 2026-01-05                          # totals against targets
node scripts/chonk.mjs export ~/chonk.html                     # the app page with the data inside (no name: chonk.html beside the data folder)
```

`merge` creates the document if it is missing and merges objects field by field. `set` replaces the whole document. Add `--data <folder>` to any command to use another folder.

For a `days` document, `set` and `merge` also write `nut`: the per-serving nutrition of each supplement counted, taken from `config/main` at that moment, and kept from the stored day where it is already there (`data-model.md`, days). `day` counts with it, so the tool and the app page give the same total.

**Every `days`, `weights` and `meals` document carries a `date` field.** The app page finds a day's documents by that field, not by the file name, so a document without it is not shown on the page. Always send `date`. For `days/<date>` and `weights/<date>` the tool also writes it from the path, and it refuses a `date` that differs from the path. For a meal sent without `date`, the tool takes it from the start of the id (`meals/2026-01-05-...`); if the id does not start with a real date, it saves nothing and says so.

- **Correct an entry:** `get` it, change it, and `set` the whole document back under the same path.
- **Remove an entry:** `delete` it. Do not write a second entry to cancel the first.
- **`init` writes empty settings** with a calorie target of 0. That is not a finished setup: run the quick path in `onboarding.md`.
- **If a command fails,** nothing was saved. Tell the user "Not saved", give the estimate and the error in plain words, and offer to try again.

## Without Node.js

Read and write the JSON files directly with your file tools. Keep one document per file, UTF-8, and the schemas in `data-model.md`. Write the `date` field in every `days`, `weights` and `meals` file yourself: a day's supplements file is `{"date": "2026-01-05", "supps": {"creatine": 1}, "nut": {"creatine": {"kcal": 0, "p": 0, "c": 0, "f": 0}}}`, never `{"supps": {...}}` alone. To remove an entry, delete its file. After a write, read the file back once if your tools do not confirm the write; say "Not saved" if it is not there.

## Export

The data folder is the export: plain JSON files the user can copy. If they ask for one file, build one object keyed by path (`config/main`, `meals/<id>` and so on), in the ledger format of `storage-chat.md`.

## Showing the app

Build a snapshot page and deliver it as `show-the-app.md` describes. `node scripts/chonk.mjs export ~/chonk.html` and `python3 scripts/export.py --data <folder> --out ~/chonk.html` produce the same file. Write it outside the skill's folder; both tools refuse a path inside it.

For answers in chat, use `day` or compute from the files with `logic.md`.
