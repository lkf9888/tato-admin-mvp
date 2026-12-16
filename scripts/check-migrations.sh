#!/bin/sh
#
# Can this commit's migrations be applied to the database the running deploy
# has, and do they match the schema? (Replaces check-schema-push.sh, which
# guarded `prisma db push` on SQLite; docs/postgres-迁移方案.md, 3.3.)
#
#   DATABASE_URL         an empty Postgres database (the CI service)
#   SHADOW_DATABASE_URL  a second empty one, for `migrate diff`
#   BASE_SHA/BEFORE_SHA  the commit that is deployed now
#
# 1. A migration that was already deployed is never edited or deleted.
# 2. The deployed commit's migrations are applied, then this commit's on top,
#    exactly as `migrate deploy` in the entrypoint will do.
# 3. schema.prisma and the migrations agree: a schema change without its
#    migration fails here, not in production.
# 4. Nothing drops the partial unique index the schema cannot express, and
#    destructive statements are called out.
set -eu

: "${DATABASE_URL:?DATABASE_URL must point at an empty Postgres database}"
: "${SHADOW_DATABASE_URL:?SHADOW_DATABASE_URL must point at a second empty one}"

REF="${BASE_SHA:-}"
[ -n "$REF" ] || REF="${BEFORE_SHA:-}"
case "$REF" in "" | 0000000000000000000000000000000000000000) REF="" ;; esac
# Without the deployed commit the check would only prove the migrations
# apply to an empty database, which is not what production has: a renamed
# or deleted migration would pass and run again there. So that is a failure.
if [ -z "$REF" ] || ! git cat-file -e "${REF}^{commit}" 2>/dev/null; then
  echo "::error::No deployed commit to check against (BASE_SHA/BEFORE_SHA '${REF}'). Rerun on a push to main or a pull request."
  exit 1
fi

PROBE_DIR="$(mktemp -d)"
trap 'rm -rf "$PROBE_DIR"' EXIT

if git show "${REF}:prisma/migrations/migration_lock.toml" 2>/dev/null | grep -q postgresql; then
  echo "1. Already-deployed migrations are unchanged..."
  CHANGED="$(git diff --name-status "$REF" HEAD -- prisma/migrations | awk '$1 != "A" {print}')"
  if [ -n "$CHANGED" ]; then
    echo "::error::Deployed migrations were edited or removed. Add a new migration instead:"
    echo "$CHANGED"
    exit 1
  fi

  echo "2. Applying the deployed commit's migrations (${REF}), then this commit's..."
  mkdir -p "$PROBE_DIR/prisma"
  git archive "$REF" prisma/schema.prisma prisma/migrations | tar -x -C "$PROBE_DIR"
  npx prisma migrate deploy --schema "$PROBE_DIR/prisma/schema.prisma"
else
  # Only the cutover itself: the deployed commit is still on SQLite.
  echo "1-2. The deployed commit (${REF}) predates Postgres migrations; applying this commit's from empty."
fi
npx prisma migrate deploy

echo "3. schema.prisma matches the migrations..."
if ! npx prisma migrate diff \
  --from-migrations prisma/migrations \
  --to-schema-datamodel prisma/schema.prisma \
  --shadow-database-url "$SHADOW_DATABASE_URL" \
  --exit-code >/dev/null; then
  echo "::error::schema.prisma has changes no migration carries. Run: npx prisma migrate dev --create-only --name <what changed>"
  exit 1
fi

echo "4. Guarded statements in new migrations..."
NEW_FILES="$(git diff --name-only --diff-filter=A "$REF" HEAD -- 'prisma/migrations/*.sql')"
for file in $NEW_FILES; do
  if grep -qi 'Order_workspaceId_externalOrderId_turo_key' "$file" && grep -qiE 'DROP[[:space:]]+INDEX' "$file"; then
    echo "::error::$file drops the Turo reservation unique index (see the note on model Order). Remove that statement."
    exit 1
  fi
  if grep -qiE 'DROP[[:space:]]+(TABLE|COLUMN)|ALTER[[:space:]]+COLUMN[^;]*(TYPE|SET[[:space:]]+NOT[[:space:]]+NULL)' "$file"; then
    echo "::warning::$file contains a destructive or blocking statement; the commit message must say why it is safe."
  fi
done

echo "5. The Turo reservation index is in place and valid..."
# Checked on the database itself rather than by reading migration files:
# a DROP split across lines, or a migration that lost the CREATE, would
# pass a text search.
INDEX_DEF="$(psql "$DATABASE_URL" -Atc "SELECT pg_get_indexdef(i.indexrelid) || ' valid=' || i.indisvalid
  FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid
  WHERE c.relname = 'Order_workspaceId_externalOrderId_turo_key'")"
EXPECTED='CREATE UNIQUE INDEX "Order_workspaceId_externalOrderId_turo_key" ON public."Order" USING btree ("workspaceId", "externalOrderId") WHERE (("externalOrderId" IS NOT NULL) AND (source = '"'turo'"'::"OrderSource")) valid=true'
if [ "$INDEX_DEF" != "$EXPECTED" ]; then
  echo "::error::Order_workspaceId_externalOrderId_turo_key is missing or changed: '${INDEX_DEF}'"
  exit 1
fi

echo "Migrations check passed."
