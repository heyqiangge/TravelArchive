# Source this file from the repository root.
base="$(cd "$(dirname "${BASH_SOURCE[0]:-$0}")/.." && pwd)"
source "$base/.local/secrets"
unset MYSQL_ADMIN
export DB_USER=archive PORT=5173 UPLOAD_DIR="$base/.local/uploads"
db_name=travel_archive
if [[ "${1:-}" = test ]]; then
  export DB_USER=archive_test PORT=5174 UPLOAD_DIR="$base/.local/test-uploads" DB_PASSWORD="$TEST_PASSWORD"
  db_name=travel_test
fi
unset TEST_PASSWORD
export DB_URL="jdbc:mysql://127.0.0.1:33517/$db_name?allowPublicKeyRetrieval=true&sslMode=DISABLED&connectionTimeZone=UTC"
export TMPDIR="$base/.local/tmp" JAVA_TOOL_OPTIONS="-Djava.io.tmpdir=\"$base/.local/tmp\""
if [[ "$db_name" = travel_test ]]; then
  export TEST_DB_URL="$DB_URL" TEST_DB_USER="$DB_USER" TEST_DB_PASSWORD="$DB_PASSWORD"
else
  export DEMO_ENABLED=true
fi
