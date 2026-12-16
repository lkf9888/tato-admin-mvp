#!/bin/sh
set -eu

# Postgres since the move off SQLite (docs/postgres-迁移方案.md). The
# database is a Railway Postgres service reached over the private network;
# the volume at /app/data still holds every uploaded file.
case "${DATABASE_URL:-}" in
  postgres://*|postgresql://*) ;;
  *)
    echo "Refusing to start: DATABASE_URL must be a postgresql:// URL (the Railway Postgres service)."
    exit 1
    ;;
esac

if [ "${NODE_ENV:-production}" = "production" ] && [ -n "${RAILWAY_ENVIRONMENT:-}" ]; then
  if [ -z "${RAILWAY_VOLUME_MOUNT_PATH:-}" ]; then
    echo "Refusing to start on Railway without a mounted persistent volume."
    echo "Attach a Railway Volume and mount it to /app/data: the uploaded files live there."
    exit 1
  fi

  if [ "${RAILWAY_VOLUME_MOUNT_PATH}" != "/app/data" ]; then
    echo "Refusing to start because Railway volume is mounted at ${RAILWAY_VOLUME_MOUNT_PATH}."
    echo "This app requires the volume mount path to be /app/data."
    exit 1
  fi
fi

mkdir -p /app/data

UPLOAD_ROOT="${TATO_UPLOAD_DIR:-/app/data/uploads}"

if [ "${NODE_ENV:-production}" = "production" ]; then
  case "$UPLOAD_ROOT" in
    /app/data|/app/data/*) ;;
    *)
      echo "Refusing to start because TATO_UPLOAD_DIR is not using the persistent data directory."
      echo "Set TATO_UPLOAD_DIR to a path under /app/data, or leave it empty to use /app/data/uploads."
      exit 1
      ;;
  esac
fi

mkdir -p "$UPLOAD_ROOT"

# Only the migrations not yet applied run; nothing is computed from a diff,
# so nothing destructive happens unless a reviewed migration file says so.
# Backups are Railway's own (Postgres and the volume) plus the daily
# pg_dump to R2 -- not a copy taken here.
if ! npx prisma migrate deploy; then
  echo "Prisma migrations failed. On Postgres a migration is not wrapped in a transaction, so the"
  echo "failed one may be partly applied; it is recorded as failed and every later boot stops here (P3009)."
  echo "  Inspect the database, undo or finish the partial change by hand, then:"
  echo "  npx prisma migrate resolve --rolled-back <migration> (or --applied) and redeploy."
  echo "Never edit a migration that has already been applied."
  exit 1
fi

# The bootstrap scripts write to the database on every boot. While it is
# being moved (TATO_MAINTENANCE=migrating, docs/postgres-迁移方案.md) that
# would put rows into a snapshot already taken, or into an empty target
# before the copy, so they wait for the next boot.
if [ "${TATO_MAINTENANCE:-}" = "migrating" ]; then
  echo "[entrypoint] Maintenance (migrating): skipping the bootstrap scripts."
else
  # Not before the data is in: an empty or half-copied database would
  # otherwise get a fresh admin and workspace and answer the health check.
  npx tsx scripts/check-data-migration.ts || exit 1
  npx tsx prisma/bootstrap-admins.ts
  npx tsx prisma/bootstrap-workspaces.ts
fi

PORT="${PORT:-3000}"

exec npx next start -H 0.0.0.0 -p "$PORT"
