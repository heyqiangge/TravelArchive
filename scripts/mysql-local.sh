#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
umask 077
base="$PWD/.local"
mkdir -p "$base/mysql" "$base/tmp"
socket="$base/mysql.sock"
if [[ ! -d "$base/mysql/mysql" ]]; then
  mysqld --no-defaults --initialize-insecure --datadir="$base/mysql" --tmpdir="$base/tmp" --log-error="$base/mysql.log"
fi
if [[ ! -e "$base/secrets" ]]; then
  printf 'export MYSQL_ADMIN=%s\nexport DB_PASSWORD=%s\nexport TEST_PASSWORD=%s\n' "$(openssl rand -hex 24)" "$(openssl rand -hex 24)" "$(openssl rand -hex 24)" > "$base/secrets"
fi
source "$base/secrets"
if [[ ${1:-} == stop ]]; then
  MYSQL_PWD="$MYSQL_ADMIN" mysqladmin --no-defaults --socket="$socket" -uroot shutdown
  exit
fi
if ! MYSQL_PWD="$MYSQL_ADMIN" mysqladmin --no-defaults --socket="$socket" -uroot ping >/dev/null 2>&1; then
  # A remounted disk can leave a stale local socket while the previous
  # database still owns the port. Do not start a second server over it.
  if /usr/sbin/lsof -nP -iTCP:33517 -sTCP:LISTEN >/dev/null 2>&1; then
    echo '项目数据库的端口仍在使用，但原连接文件不可用。请先安全退出旧进程或重启 Mac 再启动，勿拔盘。' >&2
    exit 1
  fi
  if [[ -f "$base/mysql.pid" ]]; then
    existing_pid=$(cat "$base/mysql.pid")
    if [[ "$existing_pid" =~ ^[0-9]+$ ]] && kill -0 "$existing_pid" 2>/dev/null && [[ "$(ps -p "$existing_pid" -o comm=)" == *mysqld ]]; then
      echo '项目数据库仍在启动或恢复，稍后再试。' >&2
      exit 1
    fi
  fi
  mysqld --no-defaults --datadir="$base/mysql" --socket="$socket" --port=33517 --bind-address=127.0.0.1 --mysqlx=0 --skip-log-bin --tmpdir="$base/tmp" --log-error="$base/mysql.log" --pid-file="$base/mysql.pid" --daemonize
fi
if [[ ! -e "$base/initialized" ]]; then
  mysql --no-defaults --socket="$socket" -uroot <<SQL
ALTER USER 'root'@'localhost' IDENTIFIED BY '$MYSQL_ADMIN';
CREATE DATABASE travel_archive CHARACTER SET utf8mb4;
CREATE DATABASE travel_test CHARACTER SET utf8mb4;
CREATE USER 'archive'@'127.0.0.1' IDENTIFIED BY '$DB_PASSWORD';
CREATE USER 'archive_test'@'127.0.0.1' IDENTIFIED BY '$TEST_PASSWORD';
GRANT ALL ON travel_archive.* TO 'archive'@'127.0.0.1';
GRANT ALL ON travel_test.* TO 'archive_test'@'127.0.0.1';
SQL
  touch "$base/initialized"
fi
MYSQL_PWD="$TEST_PASSWORD" mysql --no-defaults -uarchive_test -h127.0.0.1 -P33517 travel_test -e 'SELECT VERSION(), DATABASE()'
