#!/bin/zsh -l
set -eu
cd "$(dirname "$0")"
export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
if curl -fs --max-time 3 http://127.0.0.1:5173/api/v1/health | grep -q '"UP"'; then
  if curl -fs --max-time 5 http://127.0.0.1:5173/api/v1/auth/csrf | grep -q '"demoEnabled":true'; then
    echo '旅迹正在运行。http://127.0.0.1:5173/'
    /usr/bin/open 'http://127.0.0.1:5173/' || true
    exit 0
  fi
  echo '本机端口 5173 已被其他服务占用，请核对后重试。'
  exit 1
fi
echo '首次启动需要初始化独立的 MySQL 数据目录。请保持此窗口打开。'
export TRAVEL_OPEN_BROWSER=1
exec /bin/bash scripts/start.sh

