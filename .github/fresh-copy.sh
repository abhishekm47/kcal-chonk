#!/usr/bin/env bash
# Publish from this working repository without publishing its history. Old commits here can hold personal examples
# that the current files no longer have, so this history is never pushed to the public address.
#   .github/fresh-copy.sh <new-folder>          first publication: a new repository with no history, ready for its one commit
#   .github/fresh-copy.sh --onto <public-clone>  an update: put the current files over a clone of the public repository,
#                                                ready for one new commit on top of the public history
# Both copy the files that ship (tracked files and new files that are not ignored; links stay links), stage everything
# and run the release scan there. Neither commits or pushes: the last lines say how.
set -euo pipefail
REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
usage() { sed -n '4,6p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//' >&2; exit 2; }
copy_into() {  # $1: destination folder
  (cd "$REPO" && git ls-files -co --exclude-standard) | while IFS= read -r f; do
    if [[ -L "$REPO/$f" ]]; then mkdir -p "$1/$(dirname "$f")"; cp -P "$REPO/$f" "$1/$f"      # a link, such as .claude/skills/chonk
    elif [[ -f "$REPO/$f" ]]; then mkdir -p "$1/$(dirname "$f")"; cp -p "$REPO/$f" "$1/$f"; fi
  done
}
version=$(sed -n 's/^  version: *"\{0,1\}\([0-9][0-9.]*\)"\{0,1\} *$/\1/p' "$REPO/skills/chonk/SKILL.md" | head -1)
if [[ "${1:-}" == "--onto" ]]; then
  [[ $# -eq 2 ]] || usage
  dest="$2"
  if [[ ! -d "$dest/.git" ]]; then echo "$dest is not a clone. Clone the public repository first: git clone <public address> $dest" >&2; exit 1; fi
  dest="$(cd "$dest" && pwd)"
  if [[ "$dest" == "$REPO" ]]; then echo "That is this working repository. Name a clone of the public one." >&2; exit 1; fi
  if [[ -n "$(git -C "$dest" status --porcelain)" ]]; then echo "$dest has changes that are not committed. Start from a clean clone." >&2; exit 1; fi
  # take out every file the clone tracks, then put the current files in: a file that no longer ships is removed too
  git -C "$dest" rm -rq --ignore-unmatch . >/dev/null
  copy_into "$dest"
  (cd "$dest" && git add -A && .github/scan.sh)
  echo "Current files (version ${version:-unknown}) staged over the clone: $dest"
  echo "Next: cd $dest && git status --short && git commit -m 'Chonk ${version:-<version>}' && git push origin main"
  echo "The release workflow then builds the zips and creates release v${version:-<version>}."
  exit 0
fi
[[ $# -eq 1 && "$1" != -* ]] || usage
dest="$1"
if [[ -e "$dest" ]]; then echo "$dest already exists. Name a folder that does not exist yet." >&2; exit 1; fi
mkdir -p "$dest"; dest="$(cd "$dest" && pwd)"
copy_into "$dest"
(cd "$dest" && git init -q -b main && git add -A && .github/scan.sh)
echo "Fresh copy with no history: $dest"
echo "Next, for a repository that has no commits yet:"
echo "  cd $dest && git commit -m 'Chonk ${version:-<version>}' && git remote add origin <address> && git push -u origin main"
echo "The public repository already has commits? Do not force this over it. Use: .github/fresh-copy.sh --onto <public-clone>"
