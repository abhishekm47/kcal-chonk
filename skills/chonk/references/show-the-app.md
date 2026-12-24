# Show the app

Setup is not finished until the user is looking at their own app with their own numbers in it. Do this at the end of the quick setup path, and again whenever the user asks to see the app.

If the user set up on the app page itself (`config/main.setup.by` is `page`), they already have the app. Find it (`storage-claude.md`) and give them its link; do not publish a second one.

The app is `assets/app/index.html` in this skill: one self-contained page with four screens (Fuel, Stack, Trends, Me), its own first-run setup screens, the mascot, and the user's chosen name and colours. Do not redesign it, rebuild it from a description, or restyle it. Use the file as it is and only put the data in.

## Which way to use

| Where you are | What to do | What the user gets |
|---|---|---|
| Claude, with artifact tools | Publish the page as a private artifact and write the settings to its database. Steps in `storage-claude.md`. | A live app. It updates as you log. Taps on it are saved. |
| ChatGPT or Codex, with Sites | Build a snapshot (below) and publish it as a Site that only the owner can open. | A private web page. Publish again to refresh it. |
| Gemini app | Build a snapshot (below) with `scripts/export.py` and give the user the HTML file to open or save. Do not open it in Canvas: Canvas is reported not to work together with skills (reported, not tested). | A file they open in a browser. Rebuild it to refresh. |
| Any assistant that can run code or write files | Build a snapshot (below) and give the user the HTML file, or open it in a preview or canvas if the app has one. | A page they open in a browser. |
| None of the above | Say plainly that this assistant cannot show the app, and give a text summary of the day instead. Offer the user's data as an export so they can open the app elsewhere. | A summary in chat. |

Never claim the app is ready unless you have produced a link or a file.

## Build a snapshot

A snapshot is the app page with the user's data embedded. Pick the tool your environment has:

```sh
python3 scripts/export.py --data ~/chonk-data --out ~/chonk.html       # Python 3, data folder
python3 scripts/export.py --ledger ~/ledger.json --out ~/chonk.html    # Python 3, chat ledger saved as a file
node scripts/chonk.mjs export ~/chonk.html                             # Node.js 18+, data folder
```

The snapshot holds the user's data. Write it, and any ledger file, outside the skill's folder: the home folder, or beside the data folder. Both tools refuse an output path inside the skill's folder, and with no path they write `chonk.html` beside the data folder or the ledger.

With no script runner, do the same thing by hand: read `assets/app/index.html`, find the exact text

`<script id="chonk-data" type="application/json"></script>`

and put this JSON between the tags, with every `<` character inside the JSON written as the six characters `\u003c`, so that nothing in the data can end the script tag:

`{"exportedAt": "<date and time>", "docs": { "config/main": {...}, "meals/<id>": {...}, "days/<date>": {...}, "weights/<date>": {...} }}`

Change nothing else in the file.

## Rules for snapshots

- **A snapshot is read-only.** It shows a notice that changes made in it are not saved. Tell the user to keep logging through you.
- **Refresh it** after the user logs something and asks to look again, or once a day if they ask for that. Replace the old file or publish a new version of the Site; do not create a second one.
- **Keep it private.** The page contains the user's body data and food log. Publish it only where the owner alone can open it. Never publish it to the public internet, and never share it with a workspace, unless the user asks for that in their own words.
- **In ChatGPT Sites**, set access to the owner only and confirm the address with the user. This is a personal log for the user's own use: do not use it for anyone else's data.
- If publishing is not available on the user's plan, fall back to the file.
- **In the Gemini app**, hand over the file only. Do not create a public share link for the snapshot; treat anyone who has a public link as able to read what is in the page.
- The page is about 200 KB. Move it as a file. Do not retype it into a chat or a canvas from memory; a retyped copy will not match the real app.
