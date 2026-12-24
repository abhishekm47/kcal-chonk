# Chonk

This repository (https://github.com/abhishekm47/kcal-chonk) holds one Agent Skill, `chonk`, a calorie and macro tracker (public name: "Chonk: Calorie & Macro Tracker"). The plugin and the skill are both named `chonk`.

- The skill is at `skills/chonk/`. `.agents/skills/chonk` and `.claude/skills/chonk` are links to it.
- When the user logs food, a supplement or a weight, asks about calories or macros, or says "set up Chonk", read `skills/chonk/SKILL.md` and follow it.
- Personal data is never stored in this repository. It lives in the user's own storage, as `skills/chonk/SKILL.md` section 1 describes. Examples in docs and tests use round invented numbers, never a real person's data, name or handle. The repository address above is the only place the owner's handle appears.
- The app page is `skills/chonk/assets/app/index.html`: one self-contained HTML file, no build step.
- The repository root is a plugin in two formats. `plugin.json` at the root is the Agent Plugins manifest used for the ChatGPT and Codex package. `.claude-plugin/plugin.json` is the Claude manifest, and `.claude-plugin/marketplace.json` lists this repository as a one-plugin Claude marketplace.
- One version, four places: `metadata.version` in `skills/chonk/SKILL.md`, `version` in `plugin.json`, in `.claude-plugin/plugin.json` and in the plugin entry of `.claude-plugin/marketplace.json`. Raise them together. `./install.sh --zip` stops if they differ.
- After every change, update every surface: the stored record always, and in Claude also the Home Screen widget when `config/main.widget.slug` exists (`skills/chonk/SKILL.md` section 1, rule 5).
