/**
 * Prints a fingerprint of what is in the database: every table's row count
 * and, where it has one, its latest `updatedAt`, then one hash of it all.
 * Two runs with the same hash mean nothing was written in between
 * (docs/postgres-切换当晚.md, steps 2-3: proving writes stopped).
 *
 *   npx tsx scripts/db-watermark.ts
 *
 * Uses whichever Prisma client the image has, so it runs on version A
 * (SQLite) as well as B (Postgres); on A it is piped in over `railway ssh`.
 */
import { createHash } from "node:crypto";

import { Prisma, PrismaClient } from "@prisma/client";

type Delegate = {
  count(): Promise<number>;
  aggregate(args: unknown): Promise<{ _max: Record<string, Date | null> }>;
};

async function main() {
  const prisma = new PrismaClient();
  const lines: string[] = [];
  try {
    for (const model of Prisma.dmmf.datamodel.models) {
      const delegate = (prisma as unknown as Record<string, Delegate>)[model.name.charAt(0).toLowerCase() + model.name.slice(1)];
      const count = await delegate.count();
      const hasUpdatedAt = model.fields.some((field) => field.name === "updatedAt");
      const latest = hasUpdatedAt ? (await delegate.aggregate({ _max: { updatedAt: true } }))._max.updatedAt : null;
      lines.push(`${model.name}\t${count}\t${latest ? latest.toISOString() : "-"}`);
    }
  } finally {
    await prisma.$disconnect();
  }
  for (const line of lines) console.log(line);
  console.log(`[watermark] ${createHash("sha256").update(lines.join("\n")).digest("hex").slice(0, 16)} at ${new Date().toISOString()}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
