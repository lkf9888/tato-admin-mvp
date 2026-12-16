/**
 * Copies the whole database between SQLite and Postgres, then proves the
 * copy (docs/postgres-迁移方案.md, 2.2).
 *
 *   npx tsx scripts/migrate-db.ts copy   --from file:/app/data/tato-prod-final.db --to "$DATABASE_URL" [--orphans=drop]
 *   npx tsx scripts/migrate-db.ts verify --from file:/app/data/tato-prod-final.db --to "$DATABASE_URL" --mark
 *   npx tsx scripts/migrate-db.ts copy   --from "$DATABASE_URL" --to file:/app/data/tato-rollback.db   # the rollback
 *
 * Either side may be SQLite (`file:`) or Postgres (`postgresql://`); both are
 * read and written through Prisma (scripts/derive-sqlite-schema.ts makes the
 * SQLite client), so DateTime, Boolean and Json map as Prisma maps them. The
 * target must already have its tables (`migrate deploy` on Postgres, `db push
 * --schema prisma/sqlite/schema.prisma` on SQLite) and be empty. The source
 * must not be written to meanwhile: a snapshot, or Postgres in maintenance.
 *
 * The whole copy is one transaction on the target: a failure anywhere leaves
 * it empty, so the same command can simply run again.
 *
 * Foreign keys stay on. Tables are written parents first; a nullable foreign
 * key inside a cycle (a self-reference, or two tables pointing at each other)
 * is written empty and filled in once every table is in. A row whose parent
 * is missing -- SQLite did not always enforce foreign keys -- stops the copy
 * and is listed; `--orphans=drop` instead drops it (required key) or empties
 * the key (optional). Every such change is written to the log, which names
 * this source and target, and `verify` expects exactly those changes.
 *
 * Json is read twice: through Prisma for the value, and as raw text to tell
 * a JSON `null` from SQL NULL (Prisma returns `null` for both) and to refuse
 * integers past 2^53, which JavaScript would round.
 *
 * `verify` compares every table row by row against what the source plus the
 * log says the target must hold: primary keys, a digest of every column, and
 * every Float column summed per workspace. `--mark` then records the verified
 * copy in DataMigration, which the entrypoint requires before it serves.
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";

import { Prisma as PgPrisma, PrismaClient as PgClient } from "@prisma/client";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const sqliteModule = require("../node_modules/.prisma/sqlite-client") as {
  PrismaClient: new (options: { datasourceUrl: string }) => AnyClient;
  Prisma: { DbNull: unknown; JsonNull: unknown };
};

type Row = Record<string, unknown>;
type Delegate = {
  findMany(args: Row): Promise<Row[]>;
  createMany(args: { data: Row[] }): Promise<{ count: number }>;
  update(args: { where: Row; data: Row }): Promise<Row>;
  count(): Promise<number>;
};
type AnyClient = {
  [model: string]: unknown;
  $disconnect(): Promise<void>;
  $queryRawUnsafe<T>(sql: string): Promise<T>;
  $transaction<T>(fn: (tx: AnyClient) => Promise<T>, options: { timeout: number; maxWait: number }): Promise<T>;
};
type Side = { url: string; client: AnyClient; dbNull: unknown; jsonNull: unknown; kind: "sqlite" | "postgres" };

type Field = PgPrisma.DMMF.Field;
type Model = PgPrisma.DMMF.Model;

const PAGE = 1000;
/** Bookkeeping of the move itself: not data, and absent from the old SQLite. */
const SKIP = new Set(["DataMigration"]);
const MODELS: readonly Model[] = PgPrisma.dmmf.datamodel.models.filter((model) => !SKIP.has(model.name));
const MARKER_ID = "sqlite-to-postgres";

type LogEntry = { model: string; key: string; action: "dropped" | "emptied"; fields: string[] };
type Log = { from: string; to: string; entries: LogEntry[] };

function args() {
  const [command, ...rest] = process.argv.slice(2);
  const flag = (name: string) => {
    const index = rest.indexOf(`--${name}`);
    const inline = rest.find((value) => value.startsWith(`--${name}=`));
    return inline ? inline.split("=").slice(1).join("=") : index >= 0 ? rest[index + 1] : undefined;
  };
  const from = flag("from");
  const to = flag("to");
  if ((command !== "copy" && command !== "verify") || !from || !to) {
    throw new Error("Usage: migrate-db.ts copy|verify --from <url> --to <url> [--orphans=fail|drop] [--log <file>] [--mark]");
  }
  const orphans = flag("orphans") ?? "fail";
  if (orphans !== "fail" && orphans !== "drop") throw new Error("--orphans must be fail or drop");
  return { command, from, to, orphans, log: flag("log") ?? "migrate-db-orphans.json", mark: rest.includes("--mark") };
}

function open(url: string): Side {
  if (url.startsWith("file:")) {
    const { PrismaClient, Prisma } = sqliteModule;
    return { url, client: new PrismaClient({ datasourceUrl: url }), dbNull: Prisma.DbNull, jsonNull: Prisma.JsonNull, kind: "sqlite" };
  }
  if (/^postgres(ql)?:\/\//.test(url)) {
    return {
      url,
      client: new PgClient({ datasourceUrl: url }) as unknown as AnyClient,
      dbNull: PgPrisma.DbNull,
      jsonNull: PgPrisma.JsonNull,
      kind: "postgres",
    };
  }
  throw new Error(`Not a SQLite or Postgres URL: ${url.slice(0, 12)}…`);
}

/** Where a URL points, without credentials, for logs and the marker. */
function label(url: string) {
  if (url.startsWith("file:")) return url;
  const parsed = new URL(url);
  return `${parsed.protocol}//${parsed.host}${parsed.pathname}`;
}

const delegate = (client: AnyClient, model: Model) =>
  client[model.name.charAt(0).toLowerCase() + model.name.slice(1)] as Delegate;

const scalars = (model: Model) => model.fields.filter((field) => field.kind === "scalar" || field.kind === "enum");

function primaryKey(model: Model): string[] {
  if (model.primaryKey?.fields?.length) return [...model.primaryKey.fields];
  const id = model.fields.find((field) => field.isId);
  if (!id) throw new Error(`${model.name} has no primary key`);
  return [id.name];
}

const keyOf = (model: Model, row: Row) => JSON.stringify(primaryKey(model).map((name) => row[name]));

function whereOf(model: Model, row: Row): Row {
  const pk = primaryKey(model);
  if (pk.length === 1) return { [pk[0]]: row[pk[0]] };
  return { [pk.join("_")]: Object.fromEntries(pk.map((name) => [name, row[name]])) };
}

/** A foreign key: the fields on `model` that point at `target`'s fields. */
type ForeignKey = { model: Model; target: Model; from: string[]; to: string[]; nullable: boolean };

function foreignKeys(): ForeignKey[] {
  const byName = new Map(MODELS.map((model) => [model.name, model]));
  const keys: ForeignKey[] = [];
  for (const model of MODELS) {
    for (const field of model.fields) {
      if (field.kind !== "object" || !field.relationFromFields?.length) continue;
      const target = byName.get(field.type);
      if (!target) throw new Error(`${model.name}.${field.name} points at unknown ${field.type}`);
      const from = [...field.relationFromFields];
      const nullable = from.every((name) => !model.fields.find((f) => f.name === name)?.isRequired);
      keys.push({ model, target, from, to: [...(field.relationToFields ?? [])], nullable });
    }
  }
  return keys;
}

/**
 * Parents before children. Foreign keys inside a cycle are deferred: they
 * must be nullable, are written empty and filled in at the end.
 */
function plan(keys: ForeignKey[]) {
  const reaches = (from: string, to: string) => {
    const seen = new Set<string>();
    const stack = [from];
    while (stack.length) {
      const current = stack.pop() as string;
      for (const key of keys) {
        if (key.model.name !== current || seen.has(key.target.name)) continue;
        if (key.target.name === to) return true;
        seen.add(key.target.name);
        stack.push(key.target.name);
      }
    }
    return false;
  };
  const deferred = keys.filter((key) => key.model.name === key.target.name || reaches(key.target.name, key.model.name));
  const blocking = deferred.filter((key) => !key.nullable);
  if (blocking.length) {
    throw new Error(`Required foreign keys in a cycle: ${blocking.map((key) => `${key.model.name}.${key.from}`).join(", ")}`);
  }
  const hard = keys.filter((key) => !deferred.includes(key));
  const order: Model[] = [];
  const remaining = new Set(MODELS.map((model) => model.name));
  while (remaining.size) {
    const ready = [...remaining].filter((name) =>
      hard.every((key) => key.model.name !== name || !remaining.has(key.target.name) || key.target.name === name),
    );
    if (!ready.length) throw new Error(`No order for: ${[...remaining].join(", ")}`);
    for (const name of ready.sort()) {
      order.push(MODELS.find((model) => model.name === name) as Model);
      remaining.delete(name);
    }
  }
  return { order, deferred };
}

async function* pages(client: AnyClient, model: Model) {
  const select = Object.fromEntries(scalars(model).map((field) => [field.name, true]));
  const orderBy = primaryKey(model).map((name) => ({ [name]: "asc" }));
  for (let skip = 0; ; skip += PAGE) {
    const rows = await delegate(client, model).findMany({ select, orderBy, skip, take: PAGE });
    if (!rows.length) return;
    yield rows;
    if (rows.length < PAGE) return;
  }
}

const jsonFields = (model: Model) => scalars(model).filter((field: Field) => field.type === "Json");

/**
 * Per Json field, the keys of rows holding a JSON `null` (as opposed to SQL
 * NULL). Fails on an integer JavaScript cannot hold exactly.
 */
async function jsonNulls(side: Side, model: Model) {
  const result = new Map<string, Set<string>>();
  const pk = primaryKey(model);
  for (const field of jsonFields(model)) {
    const value = `CAST("${field.name}" AS TEXT)`;
    const rows = await side.client.$queryRawUnsafe<Row[]>(
      `SELECT ${pk.map((name) => `"${name}"`).join(", ")}, ${value} AS "__json" FROM "${model.name}"`,
    );
    const nulls = new Set<string>();
    for (const row of rows) {
      const text = row.__json;
      if (text === null) continue;
      if (typeof text !== "string") throw new Error(`${model.name}.${field.name}: unexpected ${typeof text}`);
      if (text.trim() === "null") nulls.add(keyOf(model, row));
      JSON.parse(text, (_key, parsed, context?: { source?: string }) => {
        const source = context?.source;
        if (typeof parsed === "number" && source && /^-?\d+$/.test(source) && !Number.isSafeInteger(parsed)) {
          throw new Error(`${model.name}.${field.name} ${keyOf(model, row)}: integer ${source} would be rounded`);
        }
        return parsed;
      });
    }
    result.set(field.name, nulls);
  }
  return result;
}

const tupleOf = (row: Row, fields: string[]) =>
  fields.some((name) => row[name] == null) ? null : JSON.stringify(fields.map((name) => row[name]));

async function copy(from: string, to: string, orphans: string, logPath: string) {
  const source = open(from);
  const target = open(to);
  const keys = foreignKeys();
  const { order, deferred } = plan(keys);
  const entries: LogEntry[] = [];
  // What is in the target so far, per model and per referenced field set.
  const written = new Map<string, Set<string>>();
  const remember = (model: Model, row: Row) => {
    for (const key of keys.filter((k) => k.target.name === model.name)) {
      const id = `${model.name}:${key.to.join(",")}`;
      let set = written.get(id);
      if (!set) written.set(id, (set = new Set()));
      const tuple = tupleOf(row, key.to);
      if (tuple) set.add(tuple);
    }
  };
  const has = (key: ForeignKey, tuple: string) => written.get(`${key.target.name}:${key.to.join(",")}`)?.has(tuple) ?? false;
  const patches: Array<{ model: Model; key: ForeignKey; where: Row; data: Row; tuple: string; rowKey: string }> = [];

  try {
    await target.client.$transaction(
      async (tx) => {
        for (const model of order) {
          if ((await delegate(tx, model).count()) !== 0) throw new Error(`Target ${model.name} is not empty`);
        }
        for (const model of order) {
          const json = jsonFields(model);
          const nulls = await jsonNulls(source, model);
          const updatedAt = scalars(model)
            .filter((field) => field.isUpdatedAt)
            .map((field) => field.name);
          const own = keys.filter((key) => key.model.name === model.name);
          let count = 0;
          for await (const rows of pages(source.client, model)) {
            const data: Row[] = [];
            for (const original of rows) {
              const row: Row = { ...original };
              const rowKey = keyOf(model, row);
              let drop = false;
              for (const key of own) {
                const tuple = tupleOf(row, key.from);
                if (!tuple) continue;
                if (deferred.includes(key)) {
                  // Filled in at the end; @updatedAt would otherwise turn
                  // into the time of the copy, so the original goes along.
                  const values = Object.fromEntries([...key.from, ...updatedAt].map((name) => [name, row[name]]));
                  patches.push({ model, key, where: whereOf(model, row), data: values, tuple, rowKey });
                  for (const name of key.from) row[name] = null;
                  continue;
                }
                if (has(key, tuple)) continue;
                const where = `${model.name}.${key.from.join(",")}=${tuple} (${rowKey}) -> ${key.target.name}`;
                if (orphans === "fail") throw new Error(`Orphan: ${where}. Rerun with --orphans=drop to drop or empty such rows.`);
                if (key.nullable) {
                  for (const name of key.from) row[name] = null;
                  entries.push({ model: model.name, key: rowKey, action: "emptied", fields: key.from });
                } else {
                  entries.push({ model: model.name, key: rowKey, action: "dropped", fields: key.from });
                  drop = true;
                  break;
                }
              }
              if (drop) continue;
              for (const field of json) {
                if (nulls.get(field.name)?.has(rowKey)) row[field.name] = target.jsonNull;
                else if (row[field.name] === null) row[field.name] = target.dbNull;
              }
              data.push(row);
            }
            if (data.length) await delegate(tx, model).createMany({ data });
            for (const row of data) remember(model, row);
            count += data.length;
          }
          console.log(`[copy] ${model.name}\t${count}`);
        }

        const droppedKeys = new Set(entries.filter((e) => e.action === "dropped").map((e) => `${e.model}:${e.key}`));
        for (const patch of patches) {
          if (droppedKeys.has(`${patch.model.name}:${patch.rowKey}`)) continue;
          if (!has(patch.key, patch.tuple)) {
            if (orphans === "fail") throw new Error(`Orphan: ${patch.model.name} ${patch.rowKey} -> ${patch.key.target.name}`);
            entries.push({ model: patch.model.name, key: patch.rowKey, action: "emptied", fields: patch.key.from });
            continue;
          }
          await delegate(tx, patch.model).update({ where: patch.where, data: patch.data });
        }
        console.log(`[copy] filled in ${patches.length} deferred keys`);
        // Inside the transaction: if the log cannot be written, nothing is
        // committed, and verify never meets a copy it has no log for.
        const log: Log = { from: label(from), to: label(to), entries };
        writeFileSync(logPath, JSON.stringify(log, null, 2));
      },
      { timeout: 60 * 60 * 1000, maxWait: 60 * 1000 },
    );
  } finally {
    await source.client.$disconnect();
    await target.client.$disconnect();
  }
  console.log(`[copy] committed; ${entries.length} orphan rows dropped or emptied, listed in ${logPath}`);
}

function stable(value: unknown): unknown {
  if (value instanceof Date) return value.getTime();
  if (typeof value === "bigint") return value.toString();
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.keys(value as Row)
        .sort()
        .map((key) => [key, stable((value as Row)[key])]),
    );
  }
  return value;
}

/** Each row as `expect` says it should look, hashed; Float columns summed. */
async function digest(side: Side, model: Model, expect: (key: string, row: Row) => Row | null) {
  const rows = new Map<string, string>();
  const money = new Map<string, number>();
  const floats = scalars(model).filter((field) => field.type === "Float");
  const workspace = model.fields.some((field) => field.name === "workspaceId");
  const nulls = await jsonNulls(side, model);
  for await (const page of pages(side.client, model)) {
    for (const original of page) {
      const key = keyOf(model, original);
      const row = expect(key, original);
      if (!row) continue;
      for (const [field, set] of nulls) if (set.has(key)) row[field] = { $json: "null" };
      rows.set(key, createHash("sha256").update(JSON.stringify(stable(row))).digest("hex"));
      for (const field of floats) {
        const value = row[field.name];
        if (typeof value !== "number") continue;
        const bucket = `${workspace ? String(row.workspaceId) : "-"}:${field.name}`;
        money.set(bucket, (money.get(bucket) ?? 0) + value);
      }
    }
  }
  return { rows, money };
}

function readLog(logPath: string, from: string, to: string): LogEntry[] {
  if (!existsSync(logPath)) return [];
  const log = JSON.parse(readFileSync(logPath, "utf8")) as Log;
  if (log.from !== label(from) || log.to !== label(to)) {
    throw new Error(`${logPath} is for ${log.from} -> ${log.to}, not this copy. Pass the copy's --log.`);
  }
  return log.entries;
}

async function verify(from: string, to: string, logPath: string, mark: boolean) {
  const source = open(from);
  const target = open(to);
  const problems: string[] = [];
  let total = 0;
  try {
    const entries = readLog(logPath, from, to);
    for (const model of MODELS) {
      const mine = entries.filter((entry) => entry.model === model.name);
      const dropped = new Set(mine.filter((entry) => entry.action === "dropped").map((entry) => entry.key));
      const emptied = new Map<string, string[]>();
      for (const entry of mine.filter((e) => e.action === "emptied")) {
        emptied.set(entry.key, [...(emptied.get(entry.key) ?? []), ...entry.fields]);
      }
      // The source as the target must hold it: logged drops gone, logged
      // keys empty, every other column untouched.
      const expected = await digest(source, model, (key, row) => {
        if (dropped.has(key)) return null;
        const copy = { ...row };
        for (const name of emptied.get(key) ?? []) copy[name] = null;
        return copy;
      });
      const actual = await digest(target, model, (_key, row) => ({ ...row }));
      const missing = [...expected.rows.keys()].filter((key) => !actual.rows.has(key));
      const extra = [...actual.rows.keys()].filter((key) => !expected.rows.has(key));
      const changed = [...expected.rows.keys()].filter(
        (key) => actual.rows.has(key) && expected.rows.get(key) !== actual.rows.get(key),
      );
      if (missing.length || extra.length || changed.length) {
        problems.push(
          `${model.name}: ${missing.length} missing, ${extra.length} extra, ${changed.length} different` +
            ` (e.g. ${[...missing, ...extra, ...changed].slice(0, 3).join(" | ")})`,
        );
      }
      for (const bucket of new Set([...expected.money.keys(), ...actual.money.keys()])) {
        const a = expected.money.get(bucket) ?? 0;
        const b = actual.money.get(bucket) ?? 0;
        if (Math.abs(a - b) >= 0.005) problems.push(`${model.name} ${bucket}: ${a.toFixed(2)} vs ${b.toFixed(2)}`);
      }
      total += actual.rows.size;
      console.log(`[verify] ${model.name}\t${expected.rows.size} -> ${actual.rows.size}`);
    }
    if (problems.length) {
      for (const problem of problems) console.error(`[verify] FAILED ${problem}`);
      process.exitCode = 1;
      return;
    }
    console.log(`[verify] every table matches row for row (${entries.length} logged orphan changes)`);
    if (mark) {
      if (target.kind !== "postgres") throw new Error("--mark records a copy into Postgres only");
      await (target.client as unknown as PgClient).dataMigration.create({
        data: { id: MARKER_ID, source: label(from), rowCount: total },
      });
      console.log(`[verify] marked: ${total} rows from ${label(from)}`);
    }
  } finally {
    await source.client.$disconnect();
    await target.client.$disconnect();
  }
}

async function main() {
  const { command, from, to, orphans, log, mark } = args();
  if (command === "copy") await copy(from, to, orphans, log);
  else await verify(from, to, log, mark);
}

main().catch((error) => {
  console.error(`[migrate-db] ${error instanceof Error ? error.message : error}`);
  process.exit(1);
});
