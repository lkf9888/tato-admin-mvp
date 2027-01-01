#!/bin/sh
#
# Restore one dump from R2. Two uses:
#
#   drill      RESTORE_DATABASE_URL not set: into a throwaway Postgres inside
#              this container. pg-backup.sh ends with this on the dump it has
#              just uploaded, so a green run means "downloaded again and
#              restored", not only "uploaded".
#   for real   RESTORE_DATABASE_URL set to a new, EMPTY database. One that
#              already holds tables is refused; nothing is ever dropped.
#
#   pg-restore.sh [key]     default: the newest dump under R2_PREFIX
#
# Needs the R2_* and AWS_* variables of pg-backup.sh (read access is enough).
# Steps for a real restore: docs/postgres-备份与恢复.md
set -eu
: "${R2_ACCOUNT_ID:?}" "${R2_BUCKET:?}" "${AWS_ACCESS_KEY_ID:?}" "${AWS_SECRET_ACCESS_KEY:?}"
ENDPOINT="${R2_ENDPOINT:-https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com}"
export AWS_DEFAULT_REGION=auto AWS_REQUEST_CHECKSUM_CALCULATION=when_required AWS_RESPONSE_CHECKSUM_VALIDATION=when_required

WORK="$(mktemp -d)"
SCRATCH=""
cleanup() {
  [ -z "$SCRATCH" ] || as_pg "pg_ctl -D '$WORK/pg' -m immediate stop" >/dev/null 2>&1 || true
  rm -rf "$WORK"
}
trap cleanup EXIT
# Postgres refuses to run as root, which is what the container is.
as_pg() { if [ "$(id -u)" = 0 ]; then su postgres -s /bin/sh -c "$1"; else sh -c "$1"; fi; }

# The timestamp in the name sorts, and R2 lists by name.
KEY="${1:-$(aws s3api list-objects-v2 --bucket "$R2_BUCKET" --prefix "${R2_PREFIX:-}tato-" --endpoint-url "$ENDPOINT" --query 'Contents[-1].Key' --output text)}"
[ -n "$KEY" ] && [ "$KEY" != None ] || { echo "[pg-restore] no dump under ${R2_BUCKET}/${R2_PREFIX:-}"; exit 1; }

echo "[pg-restore] downloading ${KEY}"
FILE="$WORK/dump"
aws s3 cp "s3://${R2_BUCKET}/${KEY}" "$FILE" --endpoint-url "$ENDPOINT" --only-show-errors
WANT="$(aws s3api head-object --bucket "$R2_BUCKET" --key "$KEY" --endpoint-url "$ENDPOINT" --query Metadata.sha256 --output text)"
GOT="$(sha256sum "$FILE" | cut -d' ' -f1)"
[ "$WANT" = "$GOT" ] || { echo "[pg-restore] sha256 ${GOT} is not the ${WANT} recorded at backup"; exit 1; }

if [ -n "${RESTORE_DATABASE_URL:-}" ]; then
  TARGET="$RESTORE_DATABASE_URL"
else
  SCRATCH=1
  # libpq lets these override the socket below; the drill must stay in here.
  unset PGHOSTADDR PGPORT PGSERVICE PGSERVICEFILE
  mkdir "$WORK/pg"
  if [ "$(id -u)" = 0 ]; then chown -R postgres "$WORK"; fi
  as_pg "initdb -D '$WORK/pg' -U postgres -A trust -E UTF8" >/dev/null
  as_pg "pg_ctl -D '$WORK/pg' -w -l '$WORK/pg.log' -o \"-c listen_addresses='' -c unix_socket_directories='$WORK/pg' -c fsync=off\" start" >/dev/null || { cat "$WORK/pg.log"; exit 1; }
  TARGET="postgresql:///postgres?host=$WORK/pg&user=postgres"
fi

EXISTING="$(psql "$TARGET" -Atc "select count(*) from pg_tables where schemaname not in ('pg_catalog','information_schema')")"
[ "$EXISTING" = 0 ] || { echo "[pg-restore] the target already has ${EXISTING} tables; restore only into an empty database"; exit 1; }

# One transaction: it is all there or nothing is.
# Postgres quotes the offending row in its errors, and these logs are not the
# place for guests' details: keep the message, drop everything it quotes.
pg_restore --no-owner --no-privileges --exit-on-error --single-transaction --dbname="$TARGET" "$FILE" 2>"$WORK/restore.err" || {
  grep '^pg_restore: error:' "$WORK/restore.err" | sed -E 's/(ERROR: +[^:"]*).*/\1/'
  echo "[pg-restore] ${KEY} did not restore; nothing was kept in the target"
  exit 1
}
TABLES="$(psql "$TARGET" -Atc "select count(*) from pg_tables where schemaname = 'public'")"
WANTED="$(pg_restore --list "$FILE" | grep -c ' TABLE DATA ')"
[ "$TABLES" = "$WANTED" ] || { echo "[pg-restore] ${TABLES} tables restored, the dump has ${WANTED}"; exit 1; }
ORDERS="$(psql "$TARGET" -Atc 'select count(*) || $$ orders, newest created $$ || coalesce(max("createdAt")::text, $$never$$) from "Order"')"
echo "[pg-restore] ${KEY}: ${TABLES} tables, ${ORDERS} UTC"
echo "[pg-restore] restored into ${SCRATCH:+a throwaway database (drill)}${RESTORE_DATABASE_URL:+the target database}"
