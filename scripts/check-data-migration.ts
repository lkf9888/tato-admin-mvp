/**
 * Boot guard (docs/postgres-迁移方案.md): serve only a database the copy was
 * verified into. `scripts/migrate-db.ts verify --mark` writes the row; a new,
 * deliberately empty install sets TATO_FRESH_DATABASE=1 once instead.
 */
import { prisma } from "../lib/prisma";

async function main() {
  const marker = await prisma.dataMigration.findUnique({ where: { id: "sqlite-to-postgres" } });
  if (marker) {
    console.log(`[entrypoint] data verified ${marker.verifiedAt.toISOString()} (${marker.rowCount} rows from ${marker.source})`);
    return;
  }
  if (process.env.TATO_FRESH_DATABASE === "1") {
    console.log("[entrypoint] TATO_FRESH_DATABASE=1: starting on a database without a verified copy.");
    return;
  }
  console.error("[entrypoint] Refusing to start: this database has no verified copy of the data.");
  console.error("Run the copy with TATO_MAINTENANCE=migrating, then `migrate-db.ts verify --mark`.");
  process.exit(1);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
