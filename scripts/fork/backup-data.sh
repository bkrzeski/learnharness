#!/usr/bin/env bash
# Commit the learning-data folder if anything changed (run by a systemd user timer).
set -euo pipefail
DATA="${LH_DATA_DIR:-$(cd "$(dirname "$0")/../../.." && pwd)/dane}"
cd "$DATA"
git add -A
git diff --cached --quiet && exit 0
git commit -q -m "Kopia automatyczna $(date '+%Y-%m-%d %H:%M')"
# Push only if a remote is configured.
if git remote | grep -q .; then git push -q 2>/dev/null || echo "push nieudany, spróbuję przy następnej kopii"; fi
