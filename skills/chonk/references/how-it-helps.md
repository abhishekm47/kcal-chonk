# How It Helps entries

The Stack screen has a "How It Helps" row for each supplement: a small visual, the arithmetic with the user's own numbers, and how strong the evidence is. The app has rows of its own for five ids and no others: `creatine`, `whey`, `fishoil`, `magnesium`, `collagen`.

Those rows read the label amount from the supplement's `actives` by key, so use these keys (`data-model.md`): `creatine`; for fish oil either one active `omega3` (EPA and DHA added together, in mg) or two actives `epa` and `dha`; `magnesium` (elemental, in mg); `collagen`. The whey row reads the supplement's own `p`. The fish oil and magnesium rows draw a bar only against a reference saved in `config/main.refs` (`logic.md`, Reference amounts). If one of those two finds no label amount under its keys, the app shows your `help` row for it instead.

For **every other supplement**, you write the row. Do it whenever a supplement is added or the amount the user takes changes, in setup and later. Save it as `help` on that supplement in `config/main.supplements`. If you are not sure whether the app has its own row for an id, write one anyway: the app uses its own where it has one and yours everywhere else.

## Shape

```json
"help": {
  "one": "Tops up vitamin D when sun is short",
  "level": "diet",
  "meters": [
    {"name": "Against 600 IU a day", "value": "1,000 IU", "pct": 100}
  ],
  "formula": [
    "1 capsule = **1,000 IU** (25 mcg)",
    "1,000 ÷ 600 IU = **1.7×** the daily amount"
  ],
  "note": "600 IU is the US adult daily amount and 4,000 IU the US upper level, from all sources. Other countries set other figures."
}
```

| Field | Rule |
|---|---|
| `one` | What it does for this user, in at most 60 characters. Plain words, no promise of an outcome. |
| `level` | One of the values in the table below. |
| `meters` | Up to 3. `name` says what is measured against what. `value` is the amount with its unit. `pct` is 0 to 100, the share of the reference that one day's dose supplies; use 100 when the dose meets or passes it. |
| `formula` | Up to 4 short lines of arithmetic with the user's numbers. Put the result in `**bold**`. Each line must fit a phone screen: about 40 characters. |
| `note` | Optional. One sentence, at most 220 characters: a limit, a timing fact, or what the evidence does not show. |

## Evidence levels

| `level` | Shown as | Use when |
|---|---|---|
| `strong` | Strong | Repeated controlled trials and position statements agree for this use and dose |
| `moderate` | Moderate | Good trials exist but results vary by dose, population or outcome |
| `general` | General health | It covers a recognized daily need; no performance effect is established |
| `diet` | Depends on diet | It helps only if food leaves a gap |
| `limited` | Limited | Few or small studies, or mostly animal and lab work |
| `food` | Food | It is a food taken on a schedule, not a supplement |
| `unknown` | Not measured | You have no label value or no reliable reference |

Choose the lower level when you are unsure. A proprietary blend with no amounts on the label is `unknown`.

## Rules

1. **Numbers come from the label** and from the user's saved body data and targets. If a value is not from the label, say so in `note`.
2. **References must be real, general and named.** Use the recommended daily amount for the user's country, sex and age, or a widely used research amount, and name the source in `note` (the country's table, or the study). Do not assume one country's table for everyone. If you cannot name where a reference comes from, leave the meter out and use `formula` only. A reference is what public bodies or studies use; it is never a dose you recommend to this user.
3. **Say what it does not do.** If people take it for an effect the evidence does not support, put that in `note`.
4. **Include a well-established upper limit** in `note` when one exists and the user's total could approach it.
5. **No medical claims.** Do not say it treats, cures or prevents a condition. Do not advise on prescription medicines and do not judge an interaction; if the user mentions a medicine, tell them to ask a pharmacist or doctor (`safety-scripts.md`, script 3).
6. **Keep it short.** This is a card in an app, not an article. No paragraphs.
7. After saving, tell the user in one line what the row says and its evidence level.

## When the supplement has several actives

Pick the one or two that matter for why the user takes it. Put those in `meters`. Mention the rest in `note` only if they change a decision.

## Stimulants, hormones and anything risky

For pre-workouts, fat burners, prohormones, or products with undisclosed blends: set `level` to `unknown` or `limited`, state the caffeine or active dose per serving if the label gives it, and add a `note` that the user should check the label's warnings. Do not encourage higher doses. If the user takes more than the label's daily serving, follow `safety-scripts.md`, script 1.
