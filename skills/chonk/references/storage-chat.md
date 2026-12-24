# Storage option C: chat ledger

Use this only when you have no artifact tools and no file access. The store is one JSON ledger that you keep yourself.

## Where to keep it

Use the most durable place your app offers, in this order:
1. A file or document attached to the project, workspace or notebook that the app lets you update.
2. The app's memory or saved-notes feature, if it has one.
3. The conversation itself.

Tell the user which one you are using. If it is the conversation, say that the data lives in this chat only, and that they should stay in this chat or ask for an export before starting a new one.

## Format

One object with the same documents as the other options, keyed by path:

```json
{
  "config/main": {},
  "days/2026-01-05": {"date": "2026-01-05", "supps": {"creatine": 1}, "nut": {"creatine": {"kcal": 0, "p": 0, "c": 0, "f": 0}}},
  "meals/2026-01-05-1940-rice-bowl": {"date": "2026-01-05", "time": "19:40", "type": "meal", "name": "Chicken rice bowl", "kcal": 640, "p": 46, "c": 70, "f": 18},
  "weights/2026-01-05": {"date": "2026-01-05", "kg": 70.4}
}
```

## Rules

- After each change, restate the day in two lines (total against target, what is left), in the user's units. Do not print the whole ledger unless asked.
- To correct an entry, change it in place under the same key. To remove one, drop its key. Say which entry you changed and the new day total, because the user cannot see the ledger.
- If the place you keep the ledger refuses an update (a memory that is full, a file you cannot write), say "Not saved" and why, and keep the entry in the conversation until it is stored.
- There is no widget and no live page with this option. Say so if the user asks.
- When the user says "export", print the full ledger in one code block. They can paste it into another assistant, or into `chonk-data` files for option B.
- When the user pastes a ledger, load it and confirm the date range and the number of meals and weigh-ins you see.
- If you are not sure the ledger is complete (a long chat, a new session), say so before you give totals.
- To show the app, save the ledger as a file and build a snapshot with `python3 scripts/export.py --ledger ledger.json --out chonk.html`, then deliver it as `show-the-app.md` describes. If you cannot run code or write files, say so and give summaries and simple text tables instead.
