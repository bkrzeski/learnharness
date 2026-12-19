#!/usr/bin/env bash
# Launcher for the "Nauka" desktop app: start the local server if needed, then open its window.
set -uo pipefail
DIR="$(cd "$(dirname "$0")" && pwd)"
URL="http://localhost:3000"
LOG="${XDG_STATE_HOME:-$HOME/.local/state}/nauka/server.log"
mkdir -p "$(dirname "$LOG")"
if ! curl -fs -o /dev/null --max-time 2 "$URL"; then
	# Login-shell PATH so node/npm from mise are found when started from the launcher.
	setsid -f bash -lc "'$DIR/start.sh' >>'$LOG' 2>&1"
	for _ in $(seq 1 90); do
		curl -fs -o /dev/null --max-time 2 "$URL" && break
		sleep 1
	done
	if ! curl -fs -o /dev/null --max-time 2 "$URL"; then
		notify-send "Nauka" "Serwer nie wystartował. Log: $LOG"
		exit 1
	fi
fi
exec omarchy-launch-webapp "$URL"
