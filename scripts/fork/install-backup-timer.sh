#!/usr/bin/env bash
# One-time: install the 30-minute backup timer for the learning data.
set -euo pipefail
src="$(cd "$(dirname "$0")/systemd" && pwd)"
mkdir -p ~/.config/systemd/user
cp "$src"/nauka-kopia.service "$src"/nauka-kopia.timer ~/.config/systemd/user/
systemctl --user daemon-reload
systemctl --user enable --now nauka-kopia.timer
systemctl --user list-timers nauka-kopia.timer --no-pager
