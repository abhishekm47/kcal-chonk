#!/usr/bin/env bash
# Install the chonk skill for the agents on this machine, or build the upload zips.
#   ./install.sh          link into every agent skills folder that applies
#   ./install.sh --copy   copy instead of linking. Run it again to bring a copy up to date.
#   ./install.sh --check  show what is installed where and whether it is current. Changes nothing.
#   ./install.sh --zip    write chonk-skill.zip (skill upload), chonk-plugin.zip (ChatGPT or Codex plugin) and
#                         chonk-gemini.zip (SKILL.md at the zip root: Gemini app and other flat-zip uploads)
#   ./install.sh --help   show this text
set -euo pipefail
REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SRC="$REPO/skills/chonk"

usage() { sed -n '2,8p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'; }
if [[ $# -gt 1 ]]; then echo "One option at a time." >&2; usage >&2; exit 2; fi
mode="${1:-link}"
case "$mode" in
  link|--copy|--check|--zip) ;;
  -h|--help) usage; exit 0 ;;
  *) echo "Unknown option: $mode. Nothing was installed." >&2; usage >&2; exit 2 ;;
esac

# The files that ship, relative to the repository root. In a git checkout: tracked files plus new files that are not
# ignored (git ls-files), so a snapshot page, a data folder or a cache left in the skill folder is never packed or
# copied. Without git (a downloaded copy): every file, minus what .gitignore names (notes, pictures other than the
# page's thumb.png and the plugin's assets/*.png, zips, snapshot pages, ledgers, data folders, caches).
ship_files() {  # $1..: paths under the repository root
  if git -C "$REPO" rev-parse --is-inside-work-tree >/dev/null 2>&1; then
    (cd "$REPO" && git ls-files -co --exclude-standard -- "$@" | while IFS= read -r f; do [[ -f "$f" ]] && printf '%s\n' "$f"; done)
  else
    (cd "$REPO" && find "$@" -type f \
      ! -name '.DS_Store' ! -name '*.pyc' ! -name '*.zip' ! -name 'chonk*.html' ! -name 'ledger*.json' ! -name 'notes.md' \
      ! \( -name '*.png' ! -path 'assets/*.png' ! -path 'skills/chonk/assets/app/thumb.png' \) \
      ! -path '*/__pycache__/*' ! -path '*/chonk-data/*' ! -path '*/node_modules/*' | sort)
  fi
}
# Copy the skill's shipped files into a new folder.
copy_skill() {  # $1: destination folder
  mkdir -p "$1"
  ship_files skills/chonk | while IFS= read -r f; do
    rel="${f#skills/chonk/}"; mkdir -p "$1/$(dirname "$rel")"; cp "$REPO/$f" "$1/$rel"
  done
  cp "$REPO/LICENSE" "$1/LICENSE"
}
skill_version() { sed -n 's/^  version: *"\{0,1\}\([0-9][0-9.]*\)"\{0,1\} *$/\1/p' "$1" 2>/dev/null | head -1 || true; }

if [[ "$mode" == "--zip" ]]; then
  # The skill, the ChatGPT plugin manifest, the Claude plugin manifest and the Claude marketplace entry
  # must all carry the same version. SKILL.md metadata.version is the reference.
  json_version() { sed -n 's/^ *"version": *"\([0-9][0-9.]*\)",*$/\1/p' "$1" 2>/dev/null | head -1 || true; }
  sv=$(skill_version "$SRC/SKILL.md")
  if [[ -z "$sv" ]]; then echo "No metadata.version found in $SRC/SKILL.md" >&2; exit 1; fi
  bad=0
  for f in plugin.json .claude-plugin/plugin.json .claude-plugin/marketplace.json; do
    v=$(json_version "$REPO/$f")
    if [[ "$v" != "$sv" ]]; then
      echo "Version mismatch: SKILL.md $sv, $f ${v:-missing}" >&2
      bad=1
    fi
  done
  if [[ "$bad" -ne 0 ]]; then exit 1; fi
  # No file may still carry a placeholder repository address or a placeholder template link.
  # A build that carries one says so, because the page then shows install steps with no address.
  # The brackets keep this script from matching its own check.
  left=$(cd "$REPO" && grep -lE 'OWN[E]R/[a-z-]*chonk|TEMPLATE[_]LINK' README.md AGENTS.md GEMINI.md chonk-portable.md plugin.json .claude-plugin/plugin.json .claude-plugin/marketplace.json .github/workflows/release.yml skills/chonk/assets/app/index.html 2>/dev/null | tr '\n' ' ' || true)
  if [[ -n "$left" ]]; then
    echo "Warning: placeholder address or link still in: $left" >&2
    echo "         Set the real repository address before a public release." >&2
  fi
  rm -f "$REPO/chonk-skill.zip" "$REPO/chonk-plugin.zip" "$REPO/chonk-gemini.zip"
  stage=$(mktemp -d); trap 'rm -rf "$stage"' EXIT
  # Skill zip: for the Skills upload in Claude or ChatGPT, or an agent's skills folder. One folder, chonk/, with LICENSE inside.
  copy_skill "$stage/skill/chonk"
  (cd "$stage/skill" && zip -qr "$REPO/chonk-skill.zip" chonk)
  # Plugin zip: plugin.json at the root, with LICENSE, skills/ and assets/, per the Agent Plugins layout.
  mkdir -p "$stage/plugin"
  ship_files plugin.json LICENSE skills assets | while IFS= read -r f; do mkdir -p "$stage/plugin/$(dirname "$f")"; cp "$REPO/$f" "$stage/plugin/$f"; done
  (cd "$stage/plugin" && zip -qr "$REPO/chonk-plugin.zip" .)
  # Flat zip: SKILL.md at the top of the zip, and only file types the Gemini app accepts (no .mjs).
  # The README names this one for the Gemini app and for every other upload that wants SKILL.md at the zip root.
  copy_skill "$stage/flat"
  find "$stage/flat" -name '*.mjs' -delete
  (cd "$stage/flat" && zip -qr "$REPO/chonk-gemini.zip" .)
  echo "Wrote $REPO/chonk-skill.zip, $REPO/chonk-plugin.zip and $REPO/chonk-gemini.zip (version $sv)"
  exit 0
fi

# ~/.agents/skills is read by Codex, Gemini CLI and Grok Build. ~/.claude/skills is read by Claude Code.
targets=("$HOME/.agents/skills" "$HOME/.claude/skills")
# Agent-specific folders, only where that agent is already set up.
for d in "$HOME/.codex" "$HOME/.gemini" "$HOME/.grok"; do
  [[ -d "$d" ]] && targets+=("$d/skills")
done
# Antigravity CLI keeps its own global skills folder.
[[ -d "$HOME/.gemini/antigravity-cli" ]] && targets+=("$HOME/.gemini/antigravity-cli/skills")

here_v=$(skill_version "$SRC/SKILL.md")
if [[ "$mode" == "--check" ]]; then
  for t in "${targets[@]}"; do
    dest="$t/chonk"
    if [[ -L "$dest" ]]; then
      if [[ "$(readlink "$dest")" == "$SRC" ]]; then echo "linked  $dest -> this folder (version ${here_v:-unknown}), always current"
      else echo "linked  $dest -> $(readlink "$dest"), another folder"; fi
    elif [[ -d "$dest" ]]; then
      v=$(skill_version "$dest/SKILL.md")
      if [[ -n "$v" && "$v" == "$here_v" ]] && diff -rq -x LICENSE -x '*.pyc' -x '__pycache__' "$SRC" "$dest" >/dev/null 2>&1; then echo "copy    $dest (version $v), same as this folder"
      else echo "copy    $dest (version ${v:-unknown}), differs from this folder (version ${here_v:-unknown}). Update it with: ./install.sh --copy"; fi
    else echo "missing $dest"; fi
  done
  echo "Nothing was changed."
  exit 0
fi

for t in "${targets[@]}"; do
  mkdir -p "$t"
  dest="$t/chonk"
  if [[ -e "$dest" && ! -L "$dest" ]]; then
    if [[ "$mode" == "--copy" && -d "$dest" && -f "$dest/SKILL.md" ]]; then
      # an earlier copy of the skill: replace it with the current files
      rm -rf "$dest"; copy_skill "$dest"; echo "updated $dest"
    elif [[ "$mode" == "--copy" ]]; then
      echo "skip    $dest exists and is not a copy of the skill. Remove it yourself to replace it."
    else
      echo "skip    $dest is a copy, not a link, so it was left as it is. Update it with: ./install.sh --copy"
    fi
    continue
  fi
  rm -f "$dest"
  if [[ "$mode" == "--copy" ]]; then copy_skill "$dest"; echo "copied  $dest"
  else ln -s "$SRC" "$dest"; echo "linked  $dest"; fi
done
echo "Done. Start a new session in your agent and say: set up Chonk"
