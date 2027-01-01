#!/bin/sh
#
# One dump per run, checked before and after upload, then downloaded again and
# restored into a throwaway database (pg-restore.sh). Exits non-zero on any
# failure so the Railway cron run shows as failed.
#
#   DATABASE_URL          the Postgres to dump (reference ${{Postgres.DATABASE_URL}})
#   R2_ACCOUNT_ID         Cloudflare account id
#   R2_BUCKET             bucket name
#   R2_PREFIX             e.g. production/ or staging/
#   AWS_ACCESS_KEY_ID     R2 API token, Object Read & Write on this bucket only
#   AWS_SECRET_ACCESS_KEY (set in Railway by the owner; never in git)
#
# Retention is the bucket's lifecycle rule, not this script.
set -eu
: "${DATABASE_URL:?}" "${R2_ACCOUNT_ID:?}" "${R2_BUCKET:?}" "${AWS_ACCESS_KEY_ID:?}" "${AWS_SECRET_ACCESS_KEY:?}"
PREFIX="${R2_PREFIX:-}"
ENDPOINT="${R2_ENDPOINT:-https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com}"
# The CLI's own extra checksums are not all supported by R2; the sha256 below
# is what is checked.
export AWS_DEFAULT_REGION=auto AWS_REQUEST_CHECKSUM_CALCULATION=when_required AWS_RESPONSE_CHECKSUM_VALIDATION=when_required

STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
KEY="${PREFIX}tato-${STAMP}.dump"
FILE="/tmp/tato-${STAMP}.dump"

echo "[pg-backup] dumping"
pg_dump --format=custom --no-owner --no-privileges --file="$FILE" "$DATABASE_URL"
# A dump pg_restore cannot list is not a backup.
TABLES="$(pg_restore --list "$FILE" | grep -c ' TABLE DATA ')"
SIZE="$(wc -c < "$FILE" | tr -d ' ')"
SHA="$(sha256sum "$FILE" | cut -d' ' -f1)"
[ "$TABLES" -gt 0 ] || { echo "[pg-backup] dump has no table data"; exit 1; }
echo "[pg-backup] ${SIZE} bytes, ${TABLES} tables, sha256 ${SHA}"

aws s3 cp "$FILE" "s3://${R2_BUCKET}/${KEY}" --endpoint-url "$ENDPOINT" --metadata "sha256=${SHA}" --only-show-errors
REMOTE="$(aws s3api head-object --bucket "$R2_BUCKET" --key "$KEY" --endpoint-url "$ENDPOINT" --query ContentLength --output text)"
[ "$REMOTE" = "$SIZE" ] || { echo "[pg-backup] uploaded size ${REMOTE} != ${SIZE}"; exit 1; }
rm -f "$FILE"
echo "[pg-backup] uploaded s3://${R2_BUCKET}/${KEY}"

# Always the drill here, whatever else is set.
RESTORE_DATABASE_URL="" "$(dirname "$0")/pg-restore.sh" "$KEY"
echo "[pg-backup] done"
