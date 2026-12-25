#!/usr/bin/env bash
# Release scan: stops a release that would publish private data.
#   .github/scan.sh             scan the files that ship, the three zips if they are built, and the git history
#   .github/scan.sh --no-history   leave the history out (for a local check of a work in progress)
# What it looks for:
#   1. Built-in patterns that never belong in this repository: links to private Claude pages and sessions, personal
#      mail addresses, a snapshot page or a data folder among the files that ship.
#   2. The maintainer's own deny list: an extended regular expression in the environment variable CHONK_DENY
#      (in GitHub Actions: the repository secret of that name). It holds names, places and numbers that must not
#      be published, so it is never written into this repository.
# The repository's own address is taken out of every line first, so the owner's handle is allowed there and nowhere else.
# Exit 1 when anything is found.
set -uo pipefail
REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO"
ADDR="${GITHUB_REPOSITORY:-$(sed -n 's/.*name="chonk:repo" content="\([^"]*\)".*/\1/p' skills/chonk/assets/app/index.html | head -1)}"
BUILTIN='claude\.ai/(public|artifact|artifacts|chat|code|share|project)|claude\.site|session_[0]1[A-Za-z0-9]{8,}|[A-Za-z0-9._%+-]+@(gmail|googlemail|outlook|hotmail|yahoo|icloud|proton|protonmail)\.[a-z]+'
PAT="$BUILTIN"; [[ -n "${CHONK_DENY:-}" ]] && PAT="$PAT|$CHONK_DENY"
found=0
strip() { if [[ -n "$ADDR" ]]; then sed "s#${ADDR//./\\.}##g"; else cat; fi; }
scan_dir() {  # $1: label, $2: folder, files listed on stdin (relative to the folder)
  while IFS= read -r f; do
    [[ -f "$2/$f" ]] || continue
    case "$f" in *.png|*.jpg|*.zip|*.pyc) continue ;; esac
    hits=$(strip < "$2/$f" | grep -naiE -- "$PAT" | cut -c1-160 || true)
    if [[ -n "$hits" ]]; then found=1; printf '%s\n' "$hits" | sed "s#^#$1 $f:#"; fi
  done
}
# 1. the files that ship (tracked, and new files that are not ignored). This script holds the patterns, so it is skipped.
# Without git (a downloaded copy): every file, minus the kinds .gitignore keeps out and the folders that never ship.
if git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  files=$(git ls-files -co --exclude-standard | grep -v '^\.github/scan\.sh$' || true)
else
  echo "Not a git checkout: scanning every file in $REPO." >&2
  files=$(find . -type f ! -path './.git/*' ! -path '*/node_modules/*' ! -name '.DS_Store' ! -name '*.zip' | sed 's#^\./##' | grep -v '^\.github/scan\.sh$' || true)
fi
if [[ -z "$files" ]]; then echo "Release scan: could not list any file to scan in $REPO. Nothing was checked." >&2; exit 1; fi
scan_dir "tree" "$REPO" <<< "$files"     # not through a pipe: a pipe would run it in a subshell and lose what it found
# a page with data inside, a ledger or a data folder must never be among them
stray=$(printf '%s\n' "$files" | grep -E '(^|/)(chonk[^/]*\.html|ledger[^/]*\.json)$|(^|/)chonk-data/|__pycache__/' || true)
if [[ -n "$stray" ]]; then found=1; printf '%s\n' "$stray" | sed 's#^#tree: must not ship: #'; fi
# 2. the zips, as built by ./install.sh --zip
for z in chonk-skill.zip chonk-plugin.zip chonk-gemini.zip; do
  [[ -f "$z" ]] || continue
  tmp=$(mktemp -d); unzip -q "$z" -d "$tmp"
  scan_dir "$z" "$tmp" < <(cd "$tmp" && find . -type f | sed 's#^\./##')
  zs=$(cd "$tmp" && find . -type f | grep -E '/(chonk[^/]*\.html|ledger[^/]*\.json)$|/chonk-data/|__pycache__/|\.pyc$' || true)
  if [[ -n "$zs" ]]; then found=1; printf '%s\n' "$zs" | sed "s#^#$z: must not ship: #"; fi
  rm -rf "$tmp"
done
# 3. the history: every line any reachable commit added or removed, and every commit message
if [[ "${1:-}" != "--no-history" ]] && git rev-parse --git-dir >/dev/null 2>&1; then
  n=$(git log -p --all --no-color -- . ':(exclude).github/scan.sh' 2>/dev/null | strip | grep -aciE -- "$PAT" || true)
  if [[ "${n:-0}" -gt 0 ]]; then
    found=1
    echo "history: $n matching lines in 'git log -p --all' ($(git rev-list --all --count) commits)."
    echo "history: publish from one fresh commit instead of pushing this history. See README, Develop."
  fi
fi
if [[ "$found" -ne 0 ]]; then echo "Release scan: found the lines above. Nothing may be published until they are gone." >&2; exit 1; fi
echo "Release scan: clean$([[ -z "${CHONK_DENY:-}" ]] && echo ' (built-in patterns only: CHONK_DENY is not set)')."
