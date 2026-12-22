#!/bin/bash
# Run from the project root after loading scripts/env.sh.
set -euo pipefail
jar=backend/target/travel-archive-1.0.0.jar
app_pid=''
stop_app() {
  if [[ -n "$app_pid" ]] && kill -0 "$app_pid" 2>/dev/null; then
    kill "$app_pid" 2>/dev/null || true
    wait "$app_pid" || true
  fi
  app_pid=''
}
start_app() {
  local log=".local/server-$PORT.log"
  if curl -s --connect-timeout 2 "http://127.0.0.1:$PORT/api/v1/health" >/dev/null; then
    echo "端口 $PORT 已被占用，请先确认对应进程。" >&2
    return 1
  fi
  mkdir -p "$UPLOAD_DIR"
  # Sequentially warm the JAR on slow removable storage before class loading.
  cat "$jar" >/dev/null
  java -Djava.awt.headless=true -Dserver.address=127.0.0.1 -jar "$jar" > "$log" 2>&1 &
  app_pid=$!
  echo "正在启动旅迹，日志位于 $log"
  for ((i=0; i<1200; ++i)); do
    if ! kill -0 "$app_pid" 2>/dev/null; then tail -45 "$log"; return 1; fi
    if curl -fs --max-time 3 "http://127.0.0.1:$PORT/api/v1/health" >/dev/null; then
      echo "http://127.0.0.1:$PORT/"
      return
    fi
    sleep 1
  done
  tail -45 "$log"
  return 1
}
build_app() {
  if [[ ! -x node_modules/.bin/vite ]]; then npm ci --cache .local/npm --no-audit --no-fund; fi
  npm run build
  # Move old hashed bundles out of the class path before an incremental Maven build.
  if [[ -d backend/target/classes/static ]]; then
    mv backend/target/classes/static "$(mktemp -d "$base/.local/tmp/old-static.XXXXXX")/static"
  fi
  (cd backend && mvn -B -ntp -Dmaven.repo.local="$base/.local/m2" "$@" package)
}
trap stop_app EXIT
trap 'exit 130' INT TERM

