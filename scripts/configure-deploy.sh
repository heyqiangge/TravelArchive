#!/bin/sh
# Run on the destination host. Never rewrite an existing volume's credentials.
set -eu
cd "$(dirname "$0")/.."
umask 077
site=${1:-}
if ! printf '%s\n' "$site" | LC_ALL=C grep -Eq '^([a-zA-Z0-9]([a-zA-Z0-9-]*[a-zA-Z0-9])?\.)+[a-zA-Z]{2,63}$' || [ "${#site}" -gt 253 ] || [ "$(printf '%s' "$site" | wc -l)" -ne 0 ]; then
  echo '用法：sh scripts/configure-deploy.sh 你的完整域名（不带协议、端口和路径）' >&2
  exit 2
fi
if [ -e .env ] || [ -L .env ]; then
  echo '.env 已存在，保留原配置。' >&2
  exit 1
fi
db_password="$(openssl rand -hex 32)"
root_password="$(openssl rand -hex 32)"
set -C
{
  printf 'SITE_HOST=%s\n' "$site"
  printf 'ARCHIVE_DB_PASSWORD=%s\n' "$db_password"
  printf 'ARCHIVE_ROOT_PASSWORD=%s\n' "$root_password"
  sed -n '/^BUSINESS_ZONE=/,$p' .env.example
} > .env
echo '已生成 .env，请妥善备份。继续前运行 docker compose config --quiet。'

