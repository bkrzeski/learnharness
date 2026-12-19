#!/usr/bin/env bash
# Start Learn Harness (fork) with learning data kept outside the repo.
#   scripts/fork/start.sh          -> http://localhost:3000 (this PC only)
#   scripts/fork/start.sh --tablet -> also reachable from the home Wi-Fi (NO login! trusted network only)
set -euo pipefail
cd "$(dirname "$0")/../.."
BASE="$(cd .. && pwd)"
export LH_DATA_DIR="${LH_DATA_DIR:-$BASE/dane}"
export LH_AUTH_FILE="${LH_AUTH_FILE:-$BASE/auth.json}"
if [[ "${1:-}" == "--tablet" ]]; then
	ip="$(ip -4 route get 1.1.1.1 2>/dev/null | awk '{for(i=1;i<=NF;i++) if($i=="src") print $(i+1)}')"
	echo "Tablet: http://${ip:-<IP tego komputera>}:3000  (bez logowania – tylko w domowym Wi-Fi)"
	exec npm run dev -- -H 0.0.0.0
fi
exec npm run dev
