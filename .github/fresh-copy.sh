#!/usr/bin/env bash
# Make a copy of this repository with no history, ready for its first and only commit.
#   .github/fresh-copy.sh <new-folder>
# The public repository starts from that one commit. The history of the working repository stays private, because
# old commits can hold personal examples that the current files no longer have.
# Copies the files that ship (tracked files and new files that are not ignored), runs the release scan on the copy,
# and stages everything in a new git repository. It does not commit or push: the last lines say how.
set -euo pipefail
REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
dest="${1:?Usage: .github/fresh-copy.sh <new-folder>}"
if [[ -e "$dest" ]]; then echo "$dest already exists. Name a folder that does not exist yet." >&2; exit 1; fi
mkdir -p "$dest"; dest="$(cd "$dest" && pwd)"
(cd "$REPO" && git ls-files -co --exclude-standard) | while IFS= read -r f; do
  [[ -f "$REPO/$f" ]] || continue
  mkdir -p "$dest/$(dirname "$f")"; cp -p "$REPO/$f" "$dest/$f"
done
(cd "$dest" && git init -q -b main && git add -A && .github/scan.sh)
echo "Fresh copy with no history: $dest"
echo "Next: cd $dest && git commit -m 'Chonk' && git remote add origin <address> && git push -u origin main"
