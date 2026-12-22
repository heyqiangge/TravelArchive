#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
bash scripts/mysql-local.sh
source scripts/env.sh demo
source scripts/service.sh
if [[ ! -f "$jar" || "${1:-}" == --build ]]; then build_app -DskipTests; fi
start_app
if [[ "${1:-}" == --resume-empty ]]; then
  node scripts/seed.mjs --resume-empty
else
  node scripts/seed.mjs
fi
echo '演示已就绪。按 Ctrl+C 停止应用。'
if [[ "${TRAVEL_OPEN_BROWSER:-}" == 1 && -x /usr/bin/open ]]; then
  /usr/bin/open "http://127.0.0.1:$PORT/" || true
fi
wait "$app_pid"

