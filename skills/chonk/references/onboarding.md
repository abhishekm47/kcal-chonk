# Setup

Setup has two parts. The **quick path** produces targets and a saved `config/main`: it asks the same questions, with the same defaults, as the setup screens on the app page. The **later path** adds what the page does not ask: supplements, reminders, and the mascot, names and colours.

## Which part to run

Read `config/main` first. The user may already have set up on the page, and asking them again wastes their time and can overwrite good answers.

| What you find | What to do |
|---|---|
| No `config/main`, or `targets.kcal` is 0 | Run the quick path, then offer the later path. |
| `targets.kcal` is not a number, or there is no `targets` block, but `setup.at` or `person.weightKg` is saved | The record is damaged, not new. The page opens with the user's data and says "Targets need fixing". Do not interview. Work out the targets again from the saved answers with `logic.md`, show them, and write `targets` when the user agrees. |
| `targets.kcal` above 0 and `setup.by` is `page` | Do not interview. Setup is done. Log what the user asked for. Offer the later path once (see "When to offer it"). |
| `targets.kcal` above 0, anything else (`setup.by` is `chat`, or an older config with no `setup` block) | Setup is done. Run a later-path step only when the user asks for it. |
| The user says "set up Chonk" and targets exist | Do not start again. Show their targets in two lines and ask what they want to change or add: a later-path step, or one of the "Later changes". |
| No `config/main` found, but the user says the app is already set up | Do not start setup and do not log yet. You are looking in the wrong place, and a second setup would make a second store. With Claude's artifact tools, ask for the link to their page and read `config/main` there (`storage-claude.md`, Find the artifact). Without them, say that you cannot read their page from here, and ask whether to use Chonk in Claude or keep a separate log here. Run the quick path only if they choose a separate log or say they have no page. |

An older config with no `setup` block means `mode` is `full` and `gate` is empty. One with no `units` block means kg, cm and kcal. Do not add these blocks unless something changes.

## How to run it

- Ask **one question at a time** and wait for the answer. Two exceptions: the units question covers three choices in one message, and if your app has a question or form tool, one group (body, goal, training, day) can be one form. Never send the whole list as text; people answer half of it.
- Offer the default where the tables below give one, so a quick "yes" is enough.
- If an answer is vague ("average height"), ask again with an example. A guessed height gives wrong targets for months.
- **Explain before you ask.** When a question uses a technical idea, first explain it in one or two plain sentences with an example in the user's own numbers. Use "Plain words" below. Never ask "what rate do you want?" cold.
- **Speak in the user's units from the units question on.** Store kilograms, centimetres and kcal (`logic.md`, Units).
- After each step that produces a number, show the number and how you got it.
- Write nothing until the user says "save" at the end of the quick path. An abandoned setup must leave no half-made `config/main`. The page would still show its first-run screens (it reads `targets.kcal` 0 as "not set up"), but the next session would find answers that nobody confirmed.
- Accept "skip" in the later path. Never skip a quick-path question; each one feeds the formula.

## Plain words

Adapt these to the user's numbers and units. Keep each to two sentences. The figures here are invented examples.

| Idea | Say it like this |
|---|---|
| BMI | "BMI compares your weight with your height. It is a quick screen, and it cannot tell muscle from fat, so a muscular person can read high." |
| Formula version | "The energy formula has a male and a female version, because bodies of the same size burn slightly different amounts on average. This only picks the version." |
| Resting burn (BMR) | "This is what your body burns in a day doing nothing at all: breathing, keeping warm, running your organs. For you it is about 1,600 kcal." |
| Activity factor | "I multiply your resting burn by a number for how much you move. Training four days a week is 1.55, so 1,600 becomes about 2,480." |
| Maintenance | "Maintenance is the calories that keep your weight the same. Eat more and you gain, eat less and you lose." |
| Gain or loss rate | "The rate is how fast your weight should change, as a share of your body weight each week. At 0.4% and 70 kg that is about 0.3 kg a week, which takes about 310 extra kcal a day. Slower means more of the gain is muscle; faster means more of it is fat." |
| Surplus and deficit | "A surplus is eating above maintenance to gain. A deficit is eating below it to lose." |
| Protein per kg | "Protein is set by body weight, because muscle needs it in proportion to your size. 2 g per kg at 70 kg is 140 g a day." |
| Carbs and fat | "Fat gets a quarter of your calories, which covers hormones and vitamins. Carbs get whatever is left, and they fuel training." |
| The floor | "I never set calories below your resting burn. If the sums come out lower, I raise the target to that number and tell you." |
| Day start hour | "Your day does not have to end at midnight. If you go to bed at 1 AM, I start the day at 3 AM, so a late snack counts for the day you were awake in." |
| Trend weight | "Your scale reading swings a kilo or more from water and food. The trend is a smoothed line through your weigh-ins, and it shows the real direction." |
| Measured maintenance | "After two weeks I stop guessing. If you ate 2,500 a day and your trend went up 0.2 kg a week, then you burn about 2,280. That replaces the formula." |
| Weekly check-in | "Once a week I compare what you ate with what your weight did, and suggest new targets. You can accept or skip." |
| Full day | "A day only counts in your averages if you logged at least one meal. A half-logged day would make it look like you ate too little." |
| Log-only | "I will keep your food and weight log and show maintenance figures. I will not set a gain or loss plan; that should come from a clinician who knows your situation." |
| Label values and actives | "The front of a pack is marketing; the table on the back is what counts. For fish oil the number that matters is EPA plus DHA, not the capsule size. For magnesium it is the elemental amount, not the compound." |

## Quick path

First, decide the storage option from `SKILL.md` section 1 by checking your own tools. Tell the user in one line where their data will live and who can see it. Do not ask them to choose unless two options are available.

Then ask these, in this order.

| # | Question | Choices | Default | Stored as |
|---|---|---|---|---|
| S | "Before we set targets, does any of this apply? I'm under 18. I'm pregnant or breastfeeding. I have a medical condition or take medication that affects my diet. I have or had an eating disorder. None of these." | Any number of them | None. An answer is required. | `setup.gate`: a list holding any of `pregnant`, `medical`, `ed`, written exactly like that; empty for "None of these". Under 18 saves nothing. |
| 1 | "Which units do you use?" | kg or lb; cm or feet and inches; kcal or kJ | The units the user already wrote in, or their locale's (lb and feet for the United States); kcal | `units`: `weight` is `"kg"` or `"lb"`, `height` is `"cm"` or `"ft"`, `energy` is `"kcal"` or `"kJ"` |
| 2 | "What is your height?" | Typed | None | `person.heightCm`, and `person.heightLabel` in their units ("170 cm", "5 ft 7 in") |
| 3 | "What do you weigh right now?" | Typed. Accept 20 to 350 kg, or 44 to 772 lb. | None | `person.weightKg`, and the first `weights/<date>` |
| 4 | "What is your date of birth?" | A date | None | `person.born`. Store the date, not the age, so the age stays correct. |
| 5 | "Which version of the energy formula should I use? It has a male and a female version. This only picks the version." | Male, Female | None | `person.sex` |
| 6 | "What do you want from the next few months?" | Gain muscle, Lose fat, Hold my weight | None | `person.goal`: `gain`, `lose` or `hold`; and `person.proteinPerKg`: 2.0, 2.2 or 1.6 |
| 7 | "How fast?" Show each choice per week in their units, for their weight. | Gain: 0.15, 0.4, 0.5. Lose: −0.25, −0.5, −0.75. Not asked for hold. | Moderate: 0.4 for gain, −0.5 for loss | `person.gainRatePct`, negative for loss, 0 for hold |
| 8 | "Which days do you train?" | Days of the week, or none | None | `gymDays`, 0 = Sunday |
| 9 | "Is your job physical?" | Yes, No | No | `person.activity`: 1.2 for no training days, 1.375 for 1 to 3, 1.55 for 4 to 5, 1.725 for 6 to 7 or a physical job |
| 10 | "Does your day run past midnight?" If yes: "What hour should a new day start? About 2 hours after your usual bedtime works." | No, or an hour from 1 to 11 in the morning | No (0) | `dayStartHour`: 0, or 1 to 11 |
| 11 | "Your time zone looks like <zone>. Correct?" | Confirm or change | The zone you worked out | `timezone`, as an IANA name such as `Europe/Berlin` |

Rules for single questions:

- **S, under 18.** Stop here. Follow `logic.md`, Safety rules: say it kindly, write nothing, and do not go on to the other questions. The same applies if the date of birth in question 4 gives an age under 18, whatever they answered at S.
- **S, pregnant, medical or eating disorder.** Tell the user in the "Log-only" plain words. Skip questions 6 and 7: the goal is `hold` and the rate is 0. Ask the rest, because maintenance still needs them.
- **1. Write the unit values exactly as in the table**, in that letter case: `"lb"`, not `"lbs"` or `"pounds"`; `"ft"`, not `"ft-in"` or `"feet"`; `"kJ"`, not `"kj"`. The page understands the usual other spellings, but the tools and other readers may not, and a value nobody recognises reads as kg, cm or kcal with no sign, so the user would see metric numbers after choosing pounds.
- **S. Write the gate values exactly as in the table, as a list, and write `setup.mode` with them.** The page treats any saved reason as log-only and reads a few other spellings, but do not rely on that: `ed` is the string every reader of the record looks for.
- **2 and 3.** A number that looks impossible is usually a unit slip ("170" with feet chosen, "150" with kg chosen for a short person). Check before you go on.
- **After 3,** show BMI and its band, with the BMI plain words.
- **6, BMI under 18.5 and "Lose fat".** Blocked, not a confirm. Say why in one sentence and offer hold or gain.
- **7.** Offer only the three rates in the table. `logic.md` allows a gain rate above 0.5, up to 1, but do not offer it: save one only when the user names that faster rate themselves, and say once that most of the extra gain will be fat. Recommend the moderate rate and say why. If BMI is 30 or over and they pick the fastest gain, say that it conflicts with the screen and suggest a slower one; they may keep their choice.
- **10. Offer 1 to 11 only**, as the page does. Everything before the start hour is dated the day before, so an afternoon or evening hour would date most of the user's waking day as yesterday. If they name a later hour, say that in one sentence and ask when they usually go to bed. `dayStartHour` can hold up to 23, and the app follows whatever is saved, but do not save 12 or more unless the user insists after hearing this.
- **11. Confirm the zone; do not make the user name one.** Work it out from what you have: the date and time your app gives you, the user's locale, a city they mentioned, or the time on a message. Only if you have nothing, ask "Which city are you in or nearest to?" and turn the answer into the IANA name yourself. People do not know IANA names.

### Targets review

Compute with `logic.md` and show the working in the user's units:

1. Resting burn, from the formula.
2. Maintenance: resting burn × activity factor.
3. Surplus or deficit from the rate.
4. Calories: maintenance plus or minus that, rounded to 10. If that is below the resting burn, use the resting burn rounded up to the next 10 instead, and say that you raised it.
5. Protein, fat and carbs.

Say that maintenance is a formula estimate, and that Chonk replaces it with a measured value after about 2 weeks of full logging and regular weigh-ins. In log-only mode, show the maintenance figures with the line "Targets should come from a clinician".

Ask: "Do these look right, or do you want to change one?" Every number can be changed. If they change calories, recompute fat and carbs and show them. The floor applies to typed numbers too.

### Save

1. Show one compact summary: units, body, goal and rate, training days, day start, time zone, targets.
2. Ask: "Save this?"
3. On yes, **read `config/main` once more.** If it now has a calorie target, the user finished setup on the page while you were talking. Do not overwrite it: show what is saved and go to the later path.
4. Otherwise write `config/main` from `assets/config.template.json`, with `setup` as `{"by": "chat", "at": "<now, ISO 8601>", "version": 1, "gate": [...], "mode": "full" or "log-only"}`. Then write the first weigh-in.
5. **Show the app.** Follow `show-the-app.md`. Setup is not finished until the user has a link or a file, or you have said plainly that this assistant cannot show the app.
6. Tell the user three things: how to log food and drink (send a photo or a description), how to log weight ("70.4 this morning"), and how to open the app again.
7. Ask for the next thing they eat and log it, so they see one full round trip.
8. Offer the later path in one line.

## Later path

### When to offer it

- Right after the quick path.
- When `setup.by` is `page`: once, in the reply to the first meal you ever log for this user (no `meals` documents existed before it). One line is enough: "Your targets are set. I can also add your supplements from label photos, set reminders, or change the mascot and colours. Want any of those?"
- Whenever the user asks for one of the steps.

Do not repeat the offer in later sessions. Run only the steps the user picks, in any order. Each step ends with one write to `config/main`.

### Supplements, from label photos

1. "Which supplements and daily extras do you take? List everything: protein powder, capsules, anything you take on a schedule." An empty list is a fine answer.
2. For **each** item, one at a time: "Send a photo of the nutrition or supplement-facts panel on the pack. I need the table, not the front."
3. From each photo, read: serving size, energy, protein, carbohydrate, fat, and every active ingredient with its amount and unit. Read elemental amounts where the label gives them. For fish oil, read EPA and DHA, not the capsule weight.
4. Ask: "How much do you actually take, and when?" Record what they take. Scale the label values if their serving differs from the label serving, and say that you scaled. Do not suggest a different amount (`logic.md`, "What you must never do"). If what they take is more than the label's daily serving, or they name a prescription medicine, follow `safety-scripts.md` (scripts 1 and 3). A prescription medicine is not added to the stack.
5. If a photo is unreadable or missing, say what you could not read and ask again. If the user cannot supply it, use a database value, mark it `est: true`, and tell them it is an estimate. Never invent a label value.
6. Show a one-line summary per item and ask "Correct?" before you move on.
7. Write the "How It Helps" row for each item as `how-it-helps.md` describes.
8. Add a reference amount only if you can name its source (`logic.md`, Reference amounts). Otherwise leave `refs` alone.

Give each supplement an `id`: a short lowercase word. Use `creatine`, `whey`, `fishoil`, `magnesium` or `collagen` when they apply, because the app has its own rows for those five and for no other id. Those rows read the label amount from `actives` by key: `creatine`; `omega3` for EPA and DHA added together, or `epa` and `dha` as two actives; `magnesium` for the elemental amount; `collagen` (`data-model.md`).

Group the items into time slots (`slots`), using the times the user gave: for example after waking, with breakfast, after training, before bed, weekly.

### Allergies and foods not eaten

Ask once: "Any allergies, or foods you don't eat?" "None" is a fine answer. Save allergies and avoided foods as `person.avoid`, a list of plain words (`["peanuts", "shellfish"]`), and an eating pattern as `person.diet` (`"vegetarian"`). Read both before you suggest any food (`safety-scripts.md`, script 4). If the user mentions an allergy at any other time, save it then.

### Reminders

"Do you want reminders for supplements or meals?" If yes, and your app can schedule messages, set them at the slot times in the user's time zone. If it cannot, say so and suggest a phone reminder. A reminder checks `days/<today>` first and names only what is still at zero.

### Mascot, names and colours

Explain: "The app has a mascot that gets rounder as you eat, a name, and a colour. Pick a set or build your own." The app name shows as the window title; the screens show their own names.

| Option | Mascot | Pet name | App name |
|---|---|---|---|
| 1 | Unicorn | Chonk | chonk |
| 2 | Cat | Biscuit | biscuit |
| 3 | Panda | Dumpling | dumpling |
| 4 | Frog | Pesto | pesto |
| Build your own | Any of the four animals, or any single emoji | Their own word | Their own word |

The user can mix: a panda named "Tank" in an app called "fuel" is fine. Names are at most 18 characters. For an emoji mascot, set `animal` to `emoji` and store the emoji.

| Palette | Colour |
|---|---|
| `grape` | Violet tile on lavender (the default) |
| `lime` | Acid lime tile on graphite and off-white |
| `cobalt` | Cobalt blue tile on cool white |
| `coral` | Coral tile on warm white |
| Build your own | Any colour as a six-digit hex code, for example `#C2410C`. If they name a colour in words, pick a hex and tell them which. |

Each palette has fixed, tested colours for light and dark appearance. For a custom hex the app works out readable colours itself. The older names `mango`, `mint`, `ocean`, `rose` and `slate` still work; do not offer them to new users.

**Screen names (optional).** The four screens are called Fuel, Stack, Trends and Me. Offer other words only if the user shows interest in naming things, and store them as `theme.sections`.

Store the answer as `theme` in `config/main`:

```json
{"theme": {"appName": "dumpling", "petName": "Dumpling", "animal": "panda", "palette": "cobalt"}}
```

For a custom colour use `"brand": "#C2410C"` in place of `palette`. For an emoji mascot add `"emoji": "🦊"`. From here on, use the pet name in your replies where this skill says "Chonk".

### Home Screen widget

Not part of the offer. If the user asks for one, or asks why their phone shows nothing, follow `widget-setup.md`.

## Later changes

A change after setup never needs the interview again. Ask only what the change needs, show the changed numbers in the user's units, and write `config/main`.

| Change | What to do |
|---|---|
| New goal or pace | Ask questions 6 and 7 again. Set `goal`, `gainRatePct` and `proteinPerKg` together, recompute the targets, and apply the safety rules. Not available in log-only mode. |
| New training days or job | Set `gymDays` and `person.activity`, then recompute. |
| Units | Change `units` only. Stored values stay metric; nothing is converted in the store. |
| Time zone or day start | Confirm the new value and write it. If the user is travelling, ask whether to switch or keep the saved zone; a switched zone moves which day late meals land in. |
| Supplements, reminders, look | The matching later-path step. |
| A condition, pregnancy or eating disorder mentioned later | `logic.md`, Safety rules: switch to log-only mode and say what changed. |
| An allergy, a food not eaten, or a new eating pattern | Update `person.avoid` or `person.diet`. Nothing else changes. |
