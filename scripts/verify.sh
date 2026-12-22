#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p docs/evidence
# A failed rerun must not leave passing evidence from an earlier run.
for name in format build e2e restart; do
  printf '等待本次执行结果\n' > "docs/evidence/$name.txt"
done
bash scripts/mysql-local.sh
source scripts/env.sh test
source scripts/service.sh
export DEMO_ENABLED=false
if [[ ! -x node_modules/.bin/vite ]]; then npm ci --cache .local/npm --no-audit --no-fund; fi
npm run format:check | tee docs/evidence/format.txt
build_app 2>&1 | tee .local/verify-build.log
grep -E '(tsc --noEmit|vite v|modules transformed|built in|Tests run:|BUILD SUCCESS|Finished at:)' .local/verify-build.log > docs/evidence/build.txt
start_app
node scripts/persistence.mjs create
npm run e2e 2>&1 | tee .local/verify-e2e.log
cp .local/verify-e2e.log docs/evidence/e2e.txt
stop_app
start_app
node scripts/persistence.mjs check | tee docs/evidence/restart.txt

