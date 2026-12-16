/**
 * A consistent copy of the live SQLite database, checked, for the move to
 * Postgres (docs/postgres-迁移方案.md, 2.2 step 0 and 2.3 step 3).
 *
 *   npx tsx scripts/sqlite-snapshot.ts /app/data/tato-prod-final.db
 *
 * Run it in the container once TATO_MAINTENANCE=migrating has taken effect
 * and nothing writes any more. Not `cp`: the database runs in WAL mode, and
 * committed writes can still sit in the -wal file beside it. `VACUUM INTO`
 * reads through SQLite and writes one self-contained file.
 *
 * Then, on the copy: `integrity_check`, `foreign_key_check`, and the Turo
 * duplicate check the Postgres unique index needs (plan 4b). Exits non-zero
 * if any of them finds something, and prints every table's row count for
 * the copy script to compare against.
 */
import { existsSync, renameSync, rmSync, statSync, statfsSync } from "node:fs";
import path from "node:path";

import { Prisma, PrismaClient } from "@prisma/client";

async function main() {
  const target = process.argv[2];
  if (!target || !path.isAbsolute(target) || !target.endsWith(".db")) {
    throw new Error("Usage: npx tsx scripts/sqlite-snapshot.ts /absolute/path/to/snapshot.db");
  }
  const source = process.env.DATABASE_URL ?? "";
  if (!source.startsWith("file:")) throw new Error("DATABASE_URL is not a SQLite file; nothing to snapshot.");
  if (existsSync(target)) throw new Error(`${target} already exists; refusing to overwrite it.`);
  if (/['\\]/.test(target)) throw new Error("The snapshot path may not contain quotes or backslashes.");

  // Room for the copy, twice over: the 2026-10-19 outage was a copy that
  // filled the volume.
  const sourcePath = path.resolve(path.dirname(path.resolve("prisma/schema.prisma")), source.slice("file:".length));
  const size = statSync(sourcePath).size;
  const free = (() => {
    const stats = statfsSync(path.dirname(target));
    return stats.bavail * stats.bsize;
  })();
  if (free < size * 2) {
    throw new Error(`Only ${Math.round(free / 1e6)} MB free for a ${Math.round(size / 1e6)} MB database; free space first.`);
  }

  // Written beside the target under a temporary name and moved into place
  // only once every check has passed, so a failed or interrupted run
  // leaves no file under the real name to block the next attempt.
  const pending = `${target}.pending`;
  rmSync(pending, { force: true });
  const live = new PrismaClient();
  try {
    await live.$executeRawUnsafe(`VACUUM INTO '${pending}'`);
  } finally {
    await live.$disconnect();
  }
  console.log(`[snapshot] wrote ${pending} (${Math.round(statSync(pending).size / 1e6)} MB)`);

  const copy = new PrismaClient({ datasourceUrl: `file:${pending}` });
  const problems: string[] = [];
  try {
    const integrity = await copy.$queryRawUnsafe<Array<{ integrity_check: string }>>("PRAGMA integrity_check");
    if (integrity.length !== 1 || integrity[0].integrity_check !== "ok") {
      problems.push(`integrity_check: ${JSON.stringify(integrity.slice(0, 5))}`);
    }

    const orphans = await copy.$queryRawUnsafe<unknown[]>("PRAGMA foreign_key_check");
    if (orphans.length) problems.push(`foreign_key_check: ${orphans.length} rows, e.g. ${JSON.stringify(orphans.slice(0, 5), bigints)}`);

    // As the unique index will see them after the boot that follows:
    // bootstrap-workspaces moves orders without a workspace into the
    // default one, so a NULL-workspace order clashes with any workspace.
    const duplicates = await copy.$queryRawUnsafe<Array<{ externalOrderId: string; a: string; b: string }>>(
      `SELECT o1."externalOrderId", o1."id" AS a, o2."id" AS b
       FROM "Order" o1 JOIN "Order" o2
         ON o1."externalOrderId" = o2."externalOrderId" AND o1."id" < o2."id"
        AND (o1."workspaceId" = o2."workspaceId" OR o1."workspaceId" IS NULL OR o2."workspaceId" IS NULL)
       WHERE o1."source" = 'turo' AND o2."source" = 'turo' AND o1."externalOrderId" IS NOT NULL`,
    );
    if (duplicates.length) {
      problems.push(`duplicate Turo reservations: ${duplicates.length}, e.g. ${JSON.stringify(duplicates.slice(0, 5), bigints)}`);
    }

    console.log("[snapshot] row counts:");
    for (const model of Prisma.dmmf.datamodel.models) {
      const table = model.dbName ?? model.name;
      const [row] = await copy.$queryRawUnsafe<Array<{ n: bigint }>>(`SELECT count(*) AS n FROM "${table}"`);
      console.log(`  ${table}\t${row.n}`);
    }
  } finally {
    await copy.$disconnect();
  }

  if (problems.length) {
    for (const problem of problems) console.error(`[snapshot] FAILED ${problem}`);
    console.error(`[snapshot] the copy stays at ${pending} for inspection; delete it before the next run`);
    process.exit(1);
  }
  renameSync(pending, target);
  console.log(`[snapshot] ${target}: integrity ok, no orphans, no duplicate Turo reservations`);
}

function bigints(_key: string, value: unknown) {
  return typeof value === "bigint" ? Number(value) : value;
}

main().catch((error) => {
  console.error(`[snapshot] ${error instanceof Error ? error.message : error}`);
  process.exit(1);
});
