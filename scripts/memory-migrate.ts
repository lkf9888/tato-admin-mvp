/**
 * Move the message library to Memory, workspace by workspace.
 *
 *   npx tsx --conditions=react-server scripts/memory-migrate.ts <command> (--workspace ID | --all)
 *
 *   plan      what copying would do; writes nothing (default)
 *   apply     copy the old tables into Memory; the old library is still read
 *   compare   do both stores say the same thing? writes nothing
 *   switch    copy, compare, and read Memory from now on -- all or nothing
 *   rollback  read the old library again; add --accept-loss to go back even
 *             though guests will be told something else: read the list it
 *             prints first. "timed" are the scheduled messages that will go
 *             to more trips than now
 *
 * apply, switch and rollback change the database they are pointed at, and
 * need to be told which workspace, or --all. Exits 1 when a workspace is
 * blocked or differs.
 */

import {
  applyMigration,
  compareWorkspace,
  MigrationBlocked,
  planMigration,
  switchToLegacy,
  switchToMemory,
} from "@/lib/memory-migrate";
import { prisma } from "@/lib/prisma";
import { parseArgs } from "node:util";

const COMMANDS = ["plan", "apply", "compare", "switch", "rollback"] as const;

async function main() {
  // Strict: an option it does not know is an error, never ignored.
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { workspace: { type: "string" }, all: { type: "boolean" }, "accept-loss": { type: "boolean" } },
  });
  const command = (positionals[0] ?? "plan") as (typeof COMMANDS)[number];
  if (positionals.length > 1 || !COMMANDS.includes(command)) {
    throw new Error(`One command, of: ${COMMANDS.join(", ")}`);
  }
  const only = values.workspace;
  if (only === "" || (only && values.all)) throw new Error("Either --workspace ID or --all");
  if (command !== "plan" && command !== "compare" && !only && !values.all) {
    throw new Error(`${command} changes the database: say --workspace ID, or --all`);
  }
  if (values["accept-loss"] && command !== "rollback") throw new Error("--accept-loss is for rollback");

  const workspaces = await prisma.workspace.findMany({
    where: only ? { id: only } : {},
    select: { id: true, slug: true, memorySetting: { select: { reader: true } } },
    orderBy: { createdAt: "asc" },
  });
  if (workspaces.length === 0) throw new Error("No such workspace");

  let failed = false;
  for (const { id, slug, memorySetting } of workspaces) {
    console.log(`\n== ${slug} (${id}), reading ${memorySetting?.reader ?? "legacy"}`);
    try {
      const run = {
        plan: () => planMigration(id),
        apply: () => applyMigration(id),
        compare: () => compareWorkspace(id),
        switch: () => switchToMemory(id, "scripts/memory-migrate.ts"),
        rollback: () => switchToLegacy(id, "scripts/memory-migrate.ts", { acceptLoss: values["accept-loss"] }),
      }[command];
      const result = await run();
      console.log(JSON.stringify(result, null, 2));
      if ("differences" in result && result.differences.length > 0) failed = true;
      if ("problems" in result && result.problems.some((item) => item.blocking)) failed = true;
    } catch (error) {
      if (!(error instanceof MigrationBlocked)) throw error;
      // Nothing to do is not a failure when every workspace is walked.
      const nothingToDo = error.code === "ALREADY_ON_MEMORY" || error.code === "NOT_ON_MEMORY";
      console.log(`${nothingToDo ? "Nothing to do" : "NOT DONE"}: ${error.code}`);
      if (error.detail) console.log(JSON.stringify(error.detail, null, 2));
      if (!nothingToDo) failed = true;
    }
  }
  // Rows from before workspaces: no reader shows them, so none is copied.
  const orphans = await prisma.messageTemplate.count({ where: { workspaceId: null } });
  if (orphans > 0) console.log(`\n${orphans} old templates belong to no workspace and are read by nobody; left alone.`);
  if (failed) process.exitCode = 1;
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
