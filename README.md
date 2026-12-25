# Chonk: Calorie & Macro Tracker

Log meals by photo or chat, and track calories, protein, supplements and weight.
An Agent Skill for your AI assistant, with an app page that shows your day.

## What you get

- **The skill.** Your assistant estimates calories, protein, carbs and fat from a photo or a description, keeps the day's total, logs supplements and weigh-ins, and proposes updated targets once a week.
- **The app page.** One HTML page with four screens (Fuel, Stack, Trends, Me) and a mascot that fills out as the day's calories come in. In Claude it is a live private artifact. Elsewhere it is a read-only snapshot file.
- **A phone widget (optional, Claude only).** Today's calories, protein and supplements on your Home Screen.

## Install

Download the zips from https://github.com/abhishekm47/kcal-chonk/releases/latest, or build them from a clone with `./install.sh --zip`.

| Provider | How | Status |
|---|---|---|
| Claude (app, web) | Upload `chonk-skill.zip` in the Skills settings. | Documented by vendor, not tested |
| Claude Code | `/plugin marketplace add abhishekm47/kcal-chonk`, then `/plugin install chonk@chonk`. | Manifests pass `claude plugin validate`. Install not tested |
| ChatGPT | Plugins > Add ZIP file with `chonk-plugin.zip`, or Skills > Create > Upload with `chonk-skill.zip`. Which plans allow this is unclear. If neither works, attach `chonk-portable.md` to a Project. | Reported, not tested |
| Codex | Clone this repository and run `./install.sh`. It links the skill into `~/.agents/skills`. | Documented by vendor, not tested |
| Gemini app | Settings > Skills > Upload with `chonk-gemini.zip`. The app page comes as an HTML file, not in Canvas. | Reported, not tested |
| Gemini CLI | `gemini skills install https://github.com/abhishekm47/kcal-chonk --path skills/chonk`, or clone and run `./install.sh`. | Documented by vendor, not tested |
| Meta AI (Muse) | No skills feature found. Paste `chonk-portable.md` into a chat. | Prompt version only |
| Grok | Skills > create, then upload `chonk-gemini.zip`. | Reported, not tested |
| Microsoft Copilot | Agents > More agents > Upload skill with `chonk-gemini.zip`. Reported to need a Premium plan. | Reported, not tested |
| Mistral Le Chat | No zip upload found. Create a Skill and paste `chonk-portable.md` into it. | Prompt version only |
| Perplexity | Computer: Plugins > Add custom > Upload with `chonk-gemini.zip`. Search and Spaces: paste `chonk-portable.md` as the Space instructions. | Reported, not tested |
| Any other Agent Skills client | Copy or link `skills/chonk` to `~/.agents/skills/chonk`. `./install.sh` does this. | Documented by vendor, not tested |

Nothing in this table has been tested in any product yet. If you try one, please open an issue and say what happened.

Which file is which:

| File | Shape | Use it for |
|---|---|---|
| `chonk-skill.zip` | A `chonk/` folder with `SKILL.md` inside | Claude, ChatGPT Skills |
| `chonk-gemini.zip` | `SKILL.md` at the top of the zip, no `.mjs` file | Gemini app, Grok, Microsoft Copilot, Perplexity Computer |
| `chonk-plugin.zip` | `plugin.json` at the top, with `skills/` and `assets/` | ChatGPT Plugins |
| `chonk-portable.md` | One page of instructions, no app page | Assistants with no skill installer |

## First run

Start a new chat and say **set up Chonk**. Setup takes about 2 minutes: a safety check, your units, height, weight, date of birth, goal and training days. The assistant shows your targets with the working and saves only when you say so.

In Claude, the assistant then creates your own private app page and gives you its link. In other assistants you get the page as an HTML file, or a summary in chat where files are not possible.

**Share the app page.** Your page is private by default. If you share your own page, the people you share it with may read your log. To give Chonk to someone else, send them this repository, not your page.

## Example prompts

- "Log this: 2 eggs, toast and a coffee."
- "How much protein do I have left today?"
- "70.4 kg this morning."

A food photo with no text works too.

## Widget

The Home Screen widget exists only in Claude. When this was written it needed a paid Claude plan and the Claude mobile app on iOS or iPadOS 26.4 or later, or Android 12 or later, with Chonk set up in a Claude artifact. It cannot be installed from this repository: you ask Claude on your phone to build it, and the skill then keeps it up to date. Steps: `skills/chonk/references/widget-setup.md`.

## Your data

Chonk stores what you give it: body data, goal, targets, meals, supplement counts and weigh-ins.

| Where you use Chonk | Where the data is kept |
|---|---|
| Claude, with the app page | The database of your own artifact, under your Claude account |
| An agent that can write files | JSON files in `~/chonk-data`, or the folder named in `CHONK_DATA` |
| Any other assistant | One ledger the assistant keeps in that app (a project file, memory or the chat) |

- **Private by default.** Your Claude page starts visible to you alone. If you share it, the people you share it with may be able to read your log.
- **No tracking.** The page loads no outside scripts or fonts and has no analytics. This repository holds no one's personal data.
- **Held by your provider.** Your data is stored by the service you use Chonk in, under that service's terms. Chonk adds no encryption of its own.
- **Export.** Say "export my Chonk data" and the assistant gives you every record as one JSON file. In a data folder the files are already yours to copy. Data does not sync between assistants; to move, export from one and paste the export into the other.
- **Delete.** Delete your artifact, or the `~/chonk-data` folder, or ask the assistant to clear the ledger.

## Safety

- For adults 18 and over. Setup stops for anyone younger and saves nothing.
- General nutrition information, not medical advice. Calorie and macro figures are estimates.
- **Log-only mode.** If you are pregnant or breastfeeding, have a medical condition or take medication that affects your diet, or have or had an eating disorder, Chonk keeps your log and shows maintenance figures. It sets no gain or loss plan; targets should come from a clinician.
- Chonk never sets a calorie target below your estimated resting burn, and it does not set a loss goal when BMI is under 18.5.
- It does not judge medicine or supplement interactions, give insulin or carb-dose advice, or recommend supplement doses. For those, ask a pharmacist or doctor.

## Develop

| Path | What it is |
|---|---|
| `skills/chonk/` | The skill: `SKILL.md`, `references/`, the app page (`assets/app/index.html`, one file, no build step) and two scripts |
| `plugin.json`, `.claude-plugin/` | Plugin manifests (Agent Plugins format, and Claude's) |
| `chonk-portable.md` | The one-page version |
| `tests/` | Browser tests for the app page |

- **Run the tests:** `node tests/run.js --no-shots`. Takes about 3 minutes. Needs Node.js 18 or newer and Playwright with Chromium. Get them once, from the repository root: `npm install --no-save playwright`, then `npx playwright install chromium`.
- **Build the zips:** `./install.sh --zip` writes `chonk-skill.zip`, `chonk-plugin.zip` and `chonk-gemini.zip`. They hold only the files git tracks or would track, never a snapshot page or a data folder left in the skill folder. `./install.sh --check` shows what is installed where; `./install.sh --help` lists the options.
- **Release scan:** `.github/scan.sh` checks the files that ship, the zips and the git history for private data, and the release workflow stops on a match. Add your own names and numbers as the repository secret `CHONK_DENY` (a regular expression); it is never written into the repository.
- **Publish without the working history.** Old commits of a working repository can hold personal examples, so its history is never pushed to the public address. Both commands below copy the files that ship, stage them and run the release scan. Neither commits or pushes; the last lines they print say how.
  - **First publication:** `.github/fresh-copy.sh <new-folder>` makes a new repository with no history, ready for its one commit.
  - **An update of a public repository that already has commits:** clone the public repository, then run `.github/fresh-copy.sh --onto <public-clone>` from the working repository. It puts the current files over the clone (a file that no longer ships is removed), so you add one commit on top of the public history and push without force. A push to `main` with a new version makes the release.
- **Version rule:** one version in four places, always equal: `metadata.version` in `skills/chonk/SKILL.md`, `version` in `plugin.json`, in `.claude-plugin/plugin.json`, and in the plugin entry of `.claude-plugin/marketplace.json`. `./install.sh --zip` stops if they differ.
- All formulas are in `skills/chonk/references/logic.md`.

Questions and bugs: https://github.com/abhishekm47/kcal-chonk/issues. Please do not post your own body data or food logs in an issue.

## License

MIT. See `LICENSE`.
