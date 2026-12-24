# Logic

Every number Chonk shows comes from the rules below. The app page uses the same rules, so your answers and the page agree. Do not improvise a formula: a number that differs from the page makes the user distrust both.

## Units

Everything is stored in kilograms, centimetres and kcal. `config/main.units` only changes what the user types and reads. A missing `units` block means kg, cm and kcal.

| Setting | Convert for display | Show as |
|---|---|---|
| `weight: "lb"` | `lb = kg × 2.20462` | One decimal: "154.3 lb" |
| `height: "ft"` | `inches = cm ÷ 2.54`, then feet and whole inches | "5 ft 7 in" |
| `energy: "kJ"` | `kJ = kcal × 4.184` | Rounded to 10: "10,460 kJ" |

- Convert what the user gives you back to metric before you save. Save `kg` to two decimals, so a reading in pounds reads back as the same number.
- Protein, carbs and fat are always grams.
- Do all arithmetic in metric and kcal, then convert the result. Converting first and rounding twice drifts.
- If a number only makes sense in the other unit (the user's unit is lb, their last weight was 154, and they say "70"), ask which unit before you save. A wrong unit bends the trend for weeks.

## Day totals

`total = sum of meals for the date + sum over supplements of (count × supplement nutrition)`

- **Supplement nutrition comes from the day, not from today's settings.** A `days` document keeps, for each supplement taken, the per-serving `kcal`, `p`, `c` and `f` as they were when the day was written, in its `nut` field (`data-model.md`, days). Use `nut[<id>]` when it is there, and the supplement's entry in `config/main` only when it is not. A supplement that was later edited or removed from the stack still counts on the days it was taken, with the numbers of that time. Past days do not change when the stack changes.
- **An entry above 20,000 kcal is a typing slip.** It is not counted in any total, and its day is not a full day (below), because the real meal is missing from it. The page lists the entry as "Not counted". Tell the user and fix the entry.

A **full day** has at least one entry of type `meal` (an entry with no type counts as a meal). Snacks, drinks, desserts and one-off supplements still count toward the day's totals, but alone they do not make the day full. Averages, the weekday chart and measured maintenance use full days only. A day with only supplements is incomplete.

## Body

- `BMI = kg ÷ (height in m)²`. Standard adult bands: under 18.5 underweight, 18.5 to 24.9 healthy range, 25 to 29.9 overweight, 30 and over obese. BMI cannot tell muscle from fat, so it is a screen, not a verdict.
- Age comes from the date of birth and today's date.
- Body weight for formulas is the **trend weight** when weigh-ins exist, otherwise the saved weight. Wherever a rule in this file says "weight" or "kg" (BMI, the resting burn, the goal rate, protein per kg), it means this body weight.

## Trend weight

Go through the days from the first weigh-in to today. On a day with a weigh-in:

`trend = trend + 0.2 × (weigh-in − trend)`

On a day without one, the trend stays. The first weigh-in starts the trend. This is a standard exponential average. It filters water swings; it lags a steady change by a small amount.

Two guards keep one bad reading or a long break from bending it. Apply them in date order, before the formula above:

1. **Restart after a gap.** If more than 14 days have passed since the last weigh-in that counted, the old trend says nothing about now. The trend starts again at this weigh-in: `trend = weigh-in`. The day is the new **trend start**.
2. **Leave out a wild reading.** A weigh-in more than 10% away from the trend (above or below) is far more often a wrong unit or a typing slip than a real change. It does not count: the trend stays, and it is not one of the weigh-ins counted below. The exception: if the **next two** weigh-ins are each within 10% of it, the level is real, and the trend starts again at that reading (a new trend start). So one 154 in a row of 70s is left out for good, and a person whose setup weight was wrong is picked up at the third right reading.

A reading that is left out stays stored. The page shows it in Body as "Left out" with what to do. In chat, say the same: "That is more than 10% from your trend, so I have not counted it. Was it a typing slip?" Body weight, BMI, the resting burn and the BMI rule under Safety rules all use the trend, so one wrong weigh-in cannot unblock a loss goal.

## Maintenance (energy expenditure)

**Formula estimate** (Mifflin-St Jeor):

- male: `resting burn (BMR) = 10 × kg + 6.25 × cm − 5 × age + 5`
- female: `resting burn (BMR) = 10 × kg + 6.25 × cm − 5 × age − 161`
- `formula maintenance = BMR × activity factor`

| Activity factor (`person.activity`) | Use for |
|---|---|
| 1.2 | No training days |
| 1.375 | Training 1 to 3 days a week. Also the default when the value is missing. |
| 1.55 | Training 4 to 5 days a week |
| 1.725 | Training 6 to 7 days a week, or a physical job with any number of training days |

**Measured value**, over one window that ends yesterday:

`measured = average kcal on full days − (trend change in kg × 7,700 ÷ span)`

- **One window for everything.** The window runs from the day 21 days ago to yesterday. If the trend start (the first weigh-in, or the last restart under Trend weight) is later than the day 21 days ago, the window starts at the trend start instead. The average, the full days, the weigh-ins and the trend change are all taken from this window and from nowhere else. Food eaten before the window is never set against a weight change inside it.
- With no weigh-ins at all there is no measured value; the average shown is over the 21 days.
- **A day above 15,000 kcal is a typing slip.** Leave it out of the average and out of the count of full days.
- **`span` is the number of days from the first day of the window to its last day: last date minus first date.** For a full window that is 20, not 21, because 21 dates are 20 days apart. The page prints it in its "Trend moved" row ("in 20 days"). Use the same count everywhere below.
- `span` must be at least 7; with less there is no measured value yet.
- "Trend change" is the trend weight on the last day of the window minus the trend weight on its first day.
- **Band.** The measured value is held within 30% of the formula estimate: below `formula × 0.7` use `formula × 0.7`, above `formula × 1.3` use `formula × 1.3`, and say that it was held. (With no formula estimate, hold it between 1,000 and 6,000.) A mistyped meal or weigh-in can then never run away with the result.

**Blend.** The measured value takes over gradually:

`confidence = min(1, full days ÷ 14) × min(1, weigh-ins ÷ 8) × min(1, span ÷ 14)`

Full days and weigh-ins are counted over the same window as the measured value. Weigh-ins that were left out as wild readings are not counted.

`maintenance = formula × (1 − confidence) + measured × confidence`

7,700 kcal per kg is the common rule for mixed tissue. Lean gain stores less energy per kg, so a slow gain can run slightly faster than this predicts.

## Goal rate

`person.goal` is `gain`, `lose` or `hold`. `person.gainRatePct` is the rate as a percentage of body weight per week: **positive for gain, negative for loss, 0 for hold**. The allowed range is −0.75 to 1. Refuse anything outside it and offer the nearest allowed rate, because faster loss costs muscle and faster gain is mostly fat.

`kg per week = weight × rate ÷ 100`  
`kcal per day = kg per week × 7,700 ÷ 7` (negative for a loss)

Rates to offer:

| Goal | Conservative | Moderate (the default) | Aggressive |
|---|---|---|---|
| `gain` | 0.15 | 0.4 | 0.5 |
| `lose` | −0.25 | −0.5 | −0.75 |
| `hold` | 0 | 0 | 0 |

Newer lifters can use the higher gain rates; experienced lifters gain less muscle per week and should use the lower ones.

Offer only the rates in the table. A rate between two of them is fine when the user asks for it (the app's stepper moves in steps of 0.05). A gain rate above 0.5, up to the limit of 1, is saved only when the user names that faster rate themselves; say once that most of the extra gain will be fat, then save it.

Older settings may hold free text in `person.goal`, such as "Slow gain". Show it as it is and do not rewrite it. Read the direction from the sign of `gainRatePct`.

**Goal and rate must agree.** Save them together, always: `gain` with a positive rate, `lose` with a negative one, `hold` with 0. If you find a stored pair that disagrees (`hold` with −0.5, `lose` with +0.5, `gain` with a negative rate), do not turn it into a plan. Work at rate 0, tell the user the two do not match, ask which they mean, and save the corrected pair. The page does the same: it shows "Hold my weight", works at maintenance and asks the user to set the weekly change.

## Targets

1. `calories = maintenance + kcal per day from the rate`
2. Round to 10.
3. **Floor.** If the rounded figure is below the resting burn (the BMR above, with no activity factor), use the resting burn rounded **up to the next 10** instead, and say that you raised it. Rounding up matters: rounding 1,403 to the nearest 10 gives 1,400, which is below the resting burn again.

| Macro | Rule |
|---|---|
| Protein | `person.proteinPerKg × weight`, rounded to 1 g. 2.0 g per kg for `gain`, 2.2 for `lose`, 1.6 for `hold`. Set `proteinPerKg` whenever the goal changes. |
| Fat | 25% of calories, ÷ 9, rounded to 1 g |
| Carbs | the remaining calories, ÷ 4, rounded to 1 g, never below 0 |

Worked example with invented numbers: 70 kg, 170 cm, age 30, male formula, training 4 days, gain at 0.4.

- Resting burn: `10 × 70 + 6.25 × 170 − 5 × 30 + 5 = 1,618`
- Maintenance: `1,618 × 1.55 = 2,507`
- Rate: `70 × 0.4 ÷ 100 = 0.28 kg a week`, `0.28 × 7,700 ÷ 7 = 308 kcal a day`
- Calories: `2,507 + 308 = 2,815`, rounded to **2,820**, which is above the resting burn of 1,618
- Protein `2.0 × 70 = 140 g`; fat `2,820 × 0.25 ÷ 9 = 78 g`; carbs `(2,820 − 560 − 702) ÷ 4 = 390 g`

Floor example with invented numbers: 60.3 kg, 160 cm, age 41, male formula, no training days, lose at −0.75.

- Resting burn: `10 × 60.3 + 6.25 × 160 − 5 × 41 + 5 = 1,403`
- Maintenance: `1,403 × 1.2 = 1,684`
- Rate: `60.3 × −0.75 ÷ 100 × 7,700 ÷ 7 = −497 kcal a day`
- Calories: `1,684 − 497 = 1,187`, rounded to 1,190. That is below the resting burn of 1,403, so the target is 1,403 rounded up to the next 10: **1,410**. Tell the user it was raised.

## Safety rules

These are the same rules the app page applies. Apply them in setup, in every target change and in every weekly check-in.

| Case | Rule | Why |
|---|---|---|
| Under 18, by their own statement or by date of birth | Stop setup. Write nothing: no `config/main`, no weigh-in. Say kindly that Chonk is for adults and that a parent, doctor or dietitian is the right help. If it comes up after setup, stop setting targets and stop coaching. | Growing bodies need different guidance, and the service is for adults. |
| Pregnant or breastfeeding, a medical condition or medication that affects diet, or a current or past eating disorder | **Log-only mode.** `setup.mode` is `log-only`, `person.goal` is `hold`, `gainRatePct` is 0, `proteinPerKg` is 1.6. Targets are the maintenance figures, always shown with the line "Targets should come from a clinician". Record the reasons in `setup.gate` (`pregnant`, `medical`, `ed`). | A formula cannot see the condition. A deficit or surplus set here could do harm. |
| BMI under 18.5 and goal `lose` | Blocked. This is not a confirm question. Offer `hold` or `gain`. | Losing weight from underweight is a health risk. |
| Calorie target below the resting burn | Raise it to the resting burn, rounded up to the next 10 (Targets, step 3), and tell the user: "I raised this to your resting burn of N; Chonk does not go below it." This holds for computed targets, for numbers the user types, and for the weekly check-in. **A stored target that is already below the resting burn is fixed at once**, without waiting for a check-in: work out the targets from maintenance and the rate (floor included, no 150 kcal step), tell the user, and save on their yes. The page flags such a target on its first screen and in Daily Targets and offers "Raise Target Now". Not in log-only mode, where the numbers may be a clinician's. | Eating under the resting burn for long is not something a tracker should set. |
| Rate outside −0.75 to 1 | Refuse and offer the nearest allowed rate. | See Goal rate. |

**Log-only mode in daily use.**

- Log food, drinks, supplements and weigh-ins as usual. Give totals when asked.
- Never set or propose a gain or loss rate, a deficit or a surplus, even if the user asks. Say that this needs a clinician.
- If the user gives numbers that their clinician set, save them as `targets` and write where they came from in `notes`. The goal stays `hold` and the rate stays 0. The floor still applies, and when `setup.gate` contains `ed`, do not save calories below maintenance. Do not adjust those numbers yourself.
- The weekly check-in may report measured maintenance. It proposes no new targets and no change of goal or rate, and it has nothing to accept. The app page does the same: in log-only mode it shows the maintenance estimate and no Accept button.
- If `setup.gate` contains `ed`: report what was logged without judging it, do not suggest eating less, skipping or "making up" for a meal, and do not prompt for weigh-ins. The app page does the same: its first screen shows what was logged beside each target with no "left" or "over", and it has no weigh-in item in the getting-started list, no weigh-in tile and no "Log Today's Weight" button. A weight the user chooses to give is still saved. If the user describes restricting, purging or distress about food, stop the numbers, say you are concerned, and suggest they contact their clinician or a local eating-disorder helpline.
- The user leaves log-only mode only by saying the reason no longer applies. Then run the goal and pace questions again and set `setup.mode` to `full`.

**If a reason appears after setup** (the user mentions a pregnancy, a diagnosis, a new medication, or an eating disorder): add it to `setup.gate`, switch to log-only mode, recompute the targets as maintenance, tell the user what changed and why, and save.

**What you must never do**, in any mode:

1. Diagnose a condition or explain a symptom. Say what was logged, and point to a doctor.
2. Prescribe a dose of a supplement or medicine, judge a medicine or supplement interaction, or give insulin or carb-dose advice. You may state the label amount and a sourced reference range; the choice is the user's. The scripts for these cases are in `safety-scripts.md`.
3. Set a deficit, a surplus or a rate in log-only mode.
4. Present a photo estimate as exact. Say "about", and put the assumption in `note`.
5. Tell the user to skip a meal, to "burn off" food, or to "make up" for a high day.

## Weekly check-in

Offer it when 7 days have passed since `config/main.lastCheckin` and confidence is at least 0.25. A `lastCheckin` after today cannot be right: treat it as no check-in yet.

1. Compute maintenance (band included) and the targets above. Call the calories the **wanted target**. Then apply the step limits against the current calorie target, in this order:
   - **Dead band.** If the wanted target is less than 50 kcal from the current one, propose no change.
   - **Step.** If it is more than 150 kcal away, propose the current target plus or minus 150, rounded to 10, and say that it is a step toward the wanted target.
   - **Floor.** If the result is below the resting burn, raise it to the resting burn rounded up to the next 10.
   - The dead band and the step do not apply when the current target is below the resting burn, or when rule 2 below turns a loss into `hold`.
   - Work out protein, fat and carbs from the proposed calories, as under Targets.
2. If the goal is `lose` (or the stored rate is negative) and the BMI from the trend weight is now under 18.5, propose `hold` at rate 0 instead, and say why. The targets are then maintenance with protein at 1.6 g per kg. On accept, also save `person.goal` `hold`, `gainRatePct` 0 and `proteinPerKg` 1.6.
3. Show the measured maintenance, the proposed calories and macros, and the change from the current target, in the user's units.
4. On accept, write the new `targets` and `lastCheckin` first. Only when that write has succeeded, write the `checkins/<date>` record. On skip, write `lastCheckin` only: no `checkins` record, so a skipped week is never counted as a check-in.

The check-in is based on what the user ate and weighed, not on how closely they followed the last target. Do not ask them to "make up" for a high or low week.

## Alcohol

Alcohol carries 7 kcal per gram and is not protein, carbohydrate or fat.

`alcohol grams = volume in ml × ABV % ÷ 100 × 0.789`  
`kcal = alcohol grams × 7 + carbs × 4`

Put the full figure in `kcal` and only the real sugar and starch in `c`. The entry's calories will be higher than its macros add up to; that is correct, so say it in `note` ("includes about N kcal from alcohol"). Rough sizes when the user gives no detail: a 330 ml beer at 5% is about 140 kcal, a 150 ml glass of wine at 12.5% about 120, a 40 ml measure of spirit at 40% about 90.

## Reference amounts for supplements

Reference amounts are optional. `config/main.refs` starts empty and the app works without it. Add an entry only when the user takes something with that active **and** you can name where the amount comes from. Put the source in the text (`t`), because the app shows that text next to the number.

`refs` maps an active's key to `{lo, hi, t, days}`. The app uses it in two places:

- **The Actives list on the Stack screen reads any key**, `creatine` included. With an entry it shows the amount taken against `hi` with a bar, prints `t`, and with `days: true` adds "N of 7 days this week".
- **The app's own How It Helps rows read two keys: `omega3` (EPA and DHA together) and `magnesium`.** With no entry, the row shows the amount taken and no bar. With one, it draws the bar against `lo` for `omega3` and against `hi` for `magnesium`, and prints your `t` under it as "Reference: ...". The creatine How It Helps row does not read `refs`; it is the same with or without an entry.

`t` must say what kind of figure it is ("at most", "adequate intake") and whose. An upper level is saved as `{"lo": 0, "hi": 350, "t": "At most 350 mg a day from supplements (US National Academies upper level)"}`.

These have sources you can cite:

| Active | Reference | Source to name |
|---|---|---|
| Creatine monohydrate | 3 to 5 g a day | International Society of Sports Nutrition position stand, 2017. It works by saturation: 3 g a day fills muscle stores in about 28 days (Hultman 1996). |
| EPA + DHA | 250 mg a day | European Food Safety Authority adequate intake for adults, 2010. Other bodies give 250 to 500 mg. |
| Protein per meal | 0.4 g per kg | Schoenfeld and Aragon 2018. About four such meals reach 1.6 g per kg a day. |
| Magnesium from supplements | At most 350 mg a day | US National Academies upper level for supplemental magnesium. The European Food Safety Authority's is 250 mg. Say which one you used. |

For vitamins and minerals (magnesium, vitamin C, vitamin D, potassium, iron and the rest), recommended daily amounts differ by country, sex and age. Do not assume one country's table. Ask which country's guidance the user follows, or use the one for where they live, look up the amount, and name the table in `t`. If you cannot name a source, save no reference: the app then shows the amount taken with no bar, which is honest.

A reference range describes what studies or public bodies use. It is never a dose you recommend to this user.

**Creatine saturation model**, used by the app's Stack screen, over the last 60 days:

- day taken: `S = S + (1 − S) × 0.105`
- day skipped: `S = S × 0.905`

It is a simple model fitted to the Hultman result, not a measurement.
