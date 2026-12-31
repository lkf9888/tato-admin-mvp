import "server-only";

import {
  appliesTo,
  buildKnowledgeBlock,
  LOCATION_ROLES,
  TRIP_STAGES,
  type KnowledgeEntry,
  type TripStage,
} from "@/lib/message-knowledge";
import { loadLegacyKnowledge } from "@/lib/message-knowledge-server";
import {
  forbiddenInMemory,
  hasBlank,
  MEMORY_LIMITS,
  phoneNumbersIn,
  sameFields,
  withoutSecrets,
  type MemoryFields,
} from "@/lib/memory";
import {
  codesOnFile,
  fieldsOf,
  guestPhones,
  loadMemoryEntries,
  memoryInclude,
  settle,
  withLibraryLock,
  type MemoryActor,
  type Tx,
} from "@/lib/memory-server";

/**
 * Moving a workspace's library from the three old tables to Memory, and
 * back. Run by scripts/memory-migrate.ts, one workspace at a time.
 *
 * - Copying keeps every id, so a scheduled message or a trip's pickup
 *   information that names a template names the same entry afterwards.
 * - Copying is repeatable: the old tables are the truth until the switch,
 *   so a second run brings over what changed since the first.
 * - The switch copies, compares the two readers entry by entry and over
 *   every car, stage and recent address, and flips only when nothing at
 *   all differs -- in one transaction, under the lock every edit takes.
 * - Going back flips the same switch. Edits made meanwhile are in the old
 *   table already (lib/memory-server.ts keeps a copy there).
 */

const ACTOR: MemoryActor = { name: "migration", source: "migrated" };

type LegacyTable = "MessageTemplate" | "AssistantMemory" | "VehicleReplyKnowledge";

type Incoming = {
  id: string;
  table: LegacyTable;
  fields: MemoryFields;
  writer: string | null;
  createdAt: Date;
  updatedAt: Date;
};

export type Problem = { id: string; label: string; problem: string; blocking: boolean };

function readList(value: string | null): string[] | "unreadable" | null {
  if (value == null) return null;
  try {
    const parsed = JSON.parse(value) as unknown;
    if (Array.isArray(parsed) && parsed.every((item) => typeof item === "string")) return parsed;
  } catch {
    // Reported by the caller.
  }
  return "unreadable";
}

/** The old rows as memories, and everything about them worth a look. A
 *  blocking problem stops the copy: it needs a person, not a guess. */
async function readLegacy(tx: Tx, workspaceId: string) {
  const [templates, notes, carNotes, vehicles] = await Promise.all([
    tx.messageTemplate.findMany({ where: { workspaceId } }),
    tx.assistantMemory.findMany({ where: { workspaceId } }),
    tx.vehicleReplyKnowledge.findMany({ where: { workspaceId } }),
    tx.vehicle.findMany({ where: { workspaceId }, select: { id: true, plateNumber: true } }),
  ]);
  const plates = new Map(vehicles.map((vehicle) => [vehicle.id, vehicle.plateNumber]));
  const problems: Problem[] = [];
  const incoming: Incoming[] = [];
  const base = {
    groupId: null,
    validFrom: null,
    audience: "all" as const,
    locked: false,
    overridesId: null,
    basis: null,
  };

  for (const row of templates) {
    const report = (problem: string, blocking = false) => problems.push({ id: row.id, label: withoutSecrets(row.label), problem, blocking });
    const listed = readList(row.vehicleIds);
    const stages = readList(row.stages);
    const locations = readList(row.locations);
    if (listed === "unreadable") report("vehicleIds cannot be read", true);
    if (stages === "unreadable" || (Array.isArray(stages) && stages.some((stage) => !TRIP_STAGES.includes(stage as TripStage)))) {
      report("stages cannot be read", true);
    }
    if (locations === "unreadable") report("locations cannot be read", true);
    if ([listed, stages, locations].some((list) => Array.isArray(list) && list.length === 0)) {
      report("a limit is set but lists nothing", true);
    }
    if (row.locationRole && !LOCATION_ROLES.includes(row.locationRole as never)) report("locationRole is unknown", true);
    if (!["reply", "fact", "rule"].includes(row.kind)) report(`kind "${row.kind}" is unknown`, true);

    const named = Array.isArray(listed) ? listed : row.vehicleId ? [row.vehicleId] : null;
    const missing = named?.filter((id) => !plates.has(id)) ?? [];
    if (missing.length > 0) report(`${missing.length} of its cars no longer exist; they are left off`);
    incoming.push({
      id: row.id,
      table: "MessageTemplate",
      writer: null,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      fields: {
        ...base,
        scope: named ? "vehicles" : "fleet",
        vehicleIds: [...new Set(named?.filter((id) => plates.has(id)) ?? [])],
        kind: row.kind as MemoryFields["kind"],
        title: row.label,
        content: row.content,
        triggers: (row.triggers ?? "").split(/\r?\n/).map((line) => line.trim()).filter(Boolean),
        stages: (Array.isArray(stages) ? stages : []) as TripStage[],
        locations: Array.isArray(locations) ? locations.filter((word) => word.trim()) : [],
        locationRole: row.locationRole as MemoryFields["locationRole"],
        validUntil: row.validUntil?.toISOString() ?? null,
        aiEnabled: row.aiEnabled,
      },
    });
  }

  const plain = { ...base, triggers: [], stages: [], locations: [], locationRole: null, validUntil: null, aiEnabled: true };
  for (const row of notes) {
    incoming.push({
      id: row.id,
      table: "AssistantMemory",
      writer: row.createdBy,
      createdAt: row.createdAt,
      updatedAt: row.createdAt,
      fields: { ...plain, scope: "fleet", vehicleIds: [], kind: "rule", title: row.content.slice(0, 40), content: row.content },
    });
  }
  for (const row of carNotes) {
    const plate = plates.get(row.vehicleId);
    if (!plate) problems.push({ id: row.id, label: row.vehicleId, problem: "its car no longer exists", blocking: false });
    incoming.push({
      id: row.id,
      table: "VehicleReplyKnowledge",
      writer: null,
      createdAt: row.updatedAt,
      updatedAt: row.updatedAt,
      fields: {
        ...plain,
        scope: "vehicles",
        vehicleIds: plate ? [row.vehicleId] : [],
        kind: "fact",
        title: `${plate ?? "?"} 车辆说明`,
        content: row.content,
      },
    });
  }

  const text = ({ title, content, triggers, locations }: MemoryFields) => [title, content, ...triggers, ...locations].join("\n");
  const numbers = [...new Set(incoming.flatMap((item) => phoneNumbersIn(text(item.fields))))];
  const guests = numbers.length > 0 ? await guestPhones(tx, workspaceId, numbers) : new Set<string>();
  const codes = await codesOnFile(tx, workspaceId);
  for (const { id, fields } of incoming) {
    if (hasBlank(fields)) problems.push({ id, label: withoutSecrets(fields.title), problem: "has a blank [待填：…] in it; fill it in first", blocking: true });
    const forbidden = forbiddenInMemory(text(fields), (digits) => guests.has(digits), codes);
    if (!forbidden) continue;
    const problem = forbidden === "SECRET_IN_CONTENT" ? "contains an access code" : "contains a guest's phone number";
    problems.push({ id, label: withoutSecrets(fields.title), problem: `${problem}; memory holds none`, blocking: true });
  }
  return { incoming, problems };
}

export type CopyReport = { created: number; updated: number; deleted: number; unchanged: number; problems: Problem[] };

/** Bring Memory in line with the old tables. Only while those are read. */
async function copy(tx: Tx, workspaceId: string, write: boolean): Promise<CopyReport> {
  // A template from before the library names its one car only in a column
  // the database empties when the car is deleted, which would then read as
  // "every car". Said in the list as well, it survives that. Same meaning,
  // so its date is left alone.
  if (write) {
    await tx.$executeRaw`
      UPDATE "MessageTemplate" SET "vehicleIds" = json_build_array("vehicleId")::text
      WHERE "workspaceId" = ${workspaceId} AND "vehicleIds" IS NULL AND "vehicleId" IS NOT NULL`;
  }
  const { incoming, problems } = await readLegacy(tx, workspaceId);
  const report: CopyReport = { created: 0, updated: 0, deleted: 0, unchanged: 0, problems };
  const existing = new Map(
    (await tx.memory.findMany({ where: { workspaceId }, include: memoryInclude })).map((row) => [row.id, row]),
  );
  const ids = new Set(incoming.map((item) => item.id));
  const total = incoming.length + [...existing.values()].filter((row) => !ids.has(row.id) && !row.legacyTable && !row.deletedAt && row.status === "active").length;
  if (total > MEMORY_LIMITS.entries) {
    problems.push({ id: "", label: "library", problem: `${total} entries, more than the ${MEMORY_LIMITS.entries} that are read`, blocking: true });
  }
  if (write && problems.some((item) => item.blocking)) throw new MigrationBlocked("BLOCKING_PROBLEMS", report);

  for (const item of incoming) {
    const before = existing.get(item.id);
    const { vehicleIds, validFrom, validUntil, ...fields } = item.fields;
    const data = {
      ...fields,
      validFrom: validFrom ? new Date(validFrom) : null,
      validUntil: validUntil ? new Date(validUntil) : null,
    };
    if (!before) {
      report.created += 1;
      if (!write) continue;
      await tx.memory.create({
        data: {
          id: item.id,
          workspaceId,
          ...data,
          source: "migrated",
          writer: item.writer,
          legacyTable: item.table,
          createdAt: item.createdAt,
          updatedAt: item.updatedAt,
          vehicles: { create: vehicleIds.map((vehicleId) => ({ vehicleId })) },
        },
      });
      await settle(tx, item.id, "migrated", ACTOR, { mirror: false });
      continue;
    }
    // What only Memory can say stays as it was: the old reader never
    // showed it, so an edit made there cannot have meant to remove it.
    const now = fieldsOf(before);
    const merged: MemoryFields = {
      ...item.fields,
      kind:
        (now.kind === "message" && item.fields.kind === "reply") || (now.kind === "lesson" && item.fields.kind === "rule")
          ? now.kind
          : item.fields.kind,
      validFrom: now.validFrom,
      locked: now.locked,
      overridesId: now.overridesId,
      basis: now.basis,
    };
    if (sameFields(merged, now) && !before.deletedAt && before.status === "active") {
      report.unchanged += 1;
      // Saved again without a change: not a version, but the date orders
      // the library, so it moves.
      if (write && (before.updatedAt.getTime() !== item.updatedAt.getTime() || before.legacyTable !== item.table)) {
        await tx.memory.update({ where: { id: item.id }, data: { updatedAt: item.updatedAt, legacyTable: item.table } });
      }
      continue;
    }
    report.updated += 1;
    if (!write) continue;
    await tx.memoryVehicle.deleteMany({ where: { memoryId: item.id } });
    await tx.memory.update({
      where: { id: item.id },
      data: {
        ...data,
        kind: merged.kind,
        validFrom: before.validFrom,
        locked: before.locked,
        overridesId: before.overridesId,
        basis: before.basis,
        status: "active",
        deletedAt: null,
        deletedBy: null,
        legacyTable: item.table,
        version: { increment: 1 },
        updatedAt: item.updatedAt,
        vehicles: { create: vehicleIds.map((vehicleId) => ({ vehicleId })) },
      },
    });
    await settle(tx, item.id, "updated", { ...ACTOR, name: "migration: edited in the old library" }, { mirror: false });
  }

  // Copied before and gone from the old table since: deleted there.
  const present = new Set(incoming.map((item) => item.id));
  for (const row of existing.values()) {
    if (!row.legacyTable || row.deletedAt || present.has(row.id)) continue;
    report.deleted += 1;
    if (!write) continue;
    await tx.memory.update({
      where: { id: row.id },
      data: { deletedAt: new Date(), deletedBy: "migration", legacyTable: null, version: { increment: 1 }, updatedAt: row.updatedAt },
    });
    await settle(tx, row.id, "deleted", { ...ACTOR, name: "migration: deleted in the old library" }, { mirror: false });
  }
  return report;
}

export class MigrationBlocked extends Error {
  constructor(
    readonly code: "BLOCKING_PROBLEMS" | "READERS_DIFFER" | "ALREADY_ON_MEMORY" | "NOT_ON_MEMORY" | "NO_COPY_KEPT" | "WOULD_CHANGE",
    readonly detail: unknown,
  ) {
    super(code);
  }
}

export type CompareReport = {
  /** Entries each reader has. `extra` are the notes that only now join the
   *  library: the assistant's, and the cars'. */
  entries: { legacy: number; memory: number; extra: number };
  /** Address pairs recent trips had; combinations of car, stage and
   *  address tried; different selections of entries those came to. */
  addresses: number;
  scenarios: number;
  selections: number;
  differences: string[];
  /** In Memory, not in the old library, because it cannot express them. */
  onlyInMemory: string[];
  /** Entries that take a wider one's place in Memory. The old library has
   *  both and would give both. */
  overrides: string[];
  /** Scheduled messages that go out differently from the two: on Memory
   *  only to the trips their entry is true of, from the old library to
   *  every trip the rule covers. */
  timed: string[];
};

const RECENT_DAYS = 90;
/** Comparing walks every car, stage and address inside the lock. */
const LONG = 180_000;

/**
 * Do both stores say the same thing? Every field of every entry; then,
 * for every car (and none), at every stage, for every pair of addresses a
 * recent trip has had, which entries each reader picks; and for every
 * selection that comes up, the prompt itself, character for character.
 */
export async function compareReaders(tx: Tx, workspaceId: string, now = new Date()): Promise<CompareReport> {
  const [legacy, memory, rows, vehicles, trips, notes, carNotes, rules] = await Promise.all([
    loadLegacyKnowledge(workspaceId, tx),
    loadMemoryEntries(workspaceId, tx),
    tx.memory.findMany({
      where: { workspaceId, status: "active", deletedAt: null },
      select: { id: true, title: true, content: true, legacyTable: true, overridesId: true, vehicles: { select: { vehicleId: true } } },
    }),
    tx.vehicle.findMany({ where: { workspaceId }, select: { id: true, plateNumber: true } }),
    tx.order.findMany({
      where: { workspaceId, returnDatetime: { gte: new Date(now.getTime() - RECENT_DAYS * 86_400_000) } },
      select: { pickupLocation: true, returnLocation: true },
      distinct: ["pickupLocation", "returnLocation"],
    }),
    tx.assistantMemory.findMany({ where: { workspaceId }, select: { id: true, content: true } }),
    tx.vehicleReplyKnowledge.findMany({ where: { workspaceId }, select: { id: true, content: true, vehicleId: true } }),
    tx.messageRule.findMany({ where: { workspaceId, enabled: true }, select: { name: true, templateId: true, vehicleIds: true } }),
  ]);
  const tableOf = new Map(rows.map((row) => [row.id, row.legacyTable]));
  const shared = memory.filter((entry) => tableOf.get(entry.id) === "MessageTemplate");
  const differences: string[] = [];

  // What the old library can say, by field. A car that no longer exists is
  // still in the old list and is nobody's either way.
  const cars = new Set(vehicles.map((vehicle) => vehicle.id));
  const says = (entry: KnowledgeEntry) =>
    JSON.stringify([
      entry.label,
      entry.content,
      entry.kind,
      entry.triggers,
      entry.vehicleIds ? entry.vehicleIds.filter((id) => cars.has(id)).sort() : null,
      entry.stages ? TRIP_STAGES.filter((stage) => entry.stages!.includes(stage)) : null,
      entry.locations,
      entry.locationRole ?? null,
      entry.validUntil,
      entry.aiEnabled,
      entry.updatedAt,
      entry.createdAt,
    ]);
  const byId = new Map(shared.map((entry) => [entry.id, entry]));
  for (const entry of legacy) {
    const twin = byId.get(entry.id);
    if (!twin) differences.push(`missing from Memory: ${withoutSecrets(entry.label)} (${entry.id})`);
    else if (says(entry) !== says(twin)) differences.push(`says something else in Memory: ${withoutSecrets(entry.label)} (${entry.id})`);
    byId.delete(entry.id);
  }
  for (const entry of byId.values()) differences.push(`missing from the old library: ${withoutSecrets(entry.label)} (${entry.id})`);

  // The notes, from both sides: one gone from the old tables is as much a
  // difference as one gone from here. A car's note is still that car's.
  const told = new Map<string, { content: string; vehicleId: string | null }>(
    [...notes.map((note) => ({ ...note, vehicleId: null })), ...carNotes].map((note) => [note.id, note]),
  );
  for (const row of rows) {
    if (row.legacyTable !== "AssistantMemory" && row.legacyTable !== "VehicleReplyKnowledge") continue;
    const note = told.get(row.id);
    if (!note) differences.push(`note missing from the old tables: ${row.id}`);
    else if (note.content !== row.content || row.vehicles.map((item) => item.vehicleId).join() !== (note.vehicleId && cars.has(note.vehicleId) ? note.vehicleId : "")) {
      differences.push(`note says something else, or of another car: ${row.id}`);
    }
    told.delete(row.id);
  }
  for (const id of told.keys()) differences.push(`note missing from Memory: ${id}`);

  // Overrides are the one thing Memory adds to entries both have.
  const plain = shared.map((entry) => ({ ...entry, overridesId: null }));
  const labels = Object.fromEntries(vehicles.map((vehicle) => [vehicle.id, vehicle.plateNumber]));
  // Two trips whose addresses contain the same of the library's words are
  // the same question to both readers, so each such answer is tried once.
  // That keeps the lock short with hundreds of addresses.
  const words = [...new Set([...legacy, ...plain].flatMap((entry) => entry.locations ?? []))].map((word) => word.trim().toLowerCase());
  const contains = (address: string | null) => {
    const text = address?.toLowerCase() ?? "";
    return words.map((word) => (text.includes(word) ? 1 : 0)).join("");
  };
  const places = [
    ...new Map(
      [{ pickupLocation: null, returnLocation: null }, ...trips].map((trip) => [
        `${contains(trip.pickupLocation)} ${contains(trip.returnLocation)}`,
        trip,
      ]),
    ).values(),
  ];
  const readings = new Set<string>();
  let scenarios = 0;
  for (const vehicleId of [null, ...vehicles.map((vehicle) => vehicle.id)]) {
    for (const stage of [null, ...TRIP_STAGES]) {
      for (const place of places) {
        scenarios += 1;
        const scope = { vehicleId, stage, ...place, now };
        const picks = (entries: KnowledgeEntry[]) =>
          entries.filter((entry) => appliesTo(entry, scope)).map((entry) => entry.id).join(",");
        const picked = picks(legacy);
        // The library's words the addresses hold, not the addresses: some
        // are guests' homes, and this is printed.
        const near = (address: string | null) => withoutSecrets(words.filter((word) => address?.toLowerCase().includes(word)).join("/")) || "-";
        const where = `car ${vehicleId ?? "unknown"}, ${stage ?? "no trip"}, pickup ${near(place.pickupLocation)}, return ${near(place.returnLocation)}`;
        if (picked !== picks(plain)) {
          if (differences.length < 50) differences.push(`picks differ: ${where}`);
          continue;
        }
        if (readings.has(picked)) continue;
        readings.add(picked);
        const block = (entries: KnowledgeEntry[]) =>
          buildKnowledgeBlock({
            entries,
            scope,
            question: "where do I pick up and return the car, how do I charge it",
            context: { pickupLocation: place.pickupLocation, returnLocation: place.returnLocation },
            vehicleLabels: labels,
            // Past the real budget, so nothing is left unread.
            budget: Number.POSITIVE_INFINITY,
          }).text;
        if (block(legacy) !== block(plain) && differences.length < 50) {
          differences.push(`prompt differs: ${where}`);
        }
      }
    }
  }

  const entryOf = new Map(memory.map((entry) => [entry.id, entry]));
  const timed = rules.flatMap((rule) => {
    const entry = entryOf.get(rule.templateId);
    if (!entry) return [];
    const only = ruleVehicles(rule.vehicleIds);
    const limits = [
      entry.kind !== "reply" || entry.audience === "internal" ? "never: not a message for guests" : null,
      entry.vehicleIds && !(only && only.every((id) => entry.vehicleIds!.includes(id))) ? "some cars only" : null,
      entry.locations ? "some addresses only" : null,
      entry.validFrom || entry.validUntil ? "some dates only" : null,
    ].filter(Boolean);
    return limits.length > 0 ? [`${withoutSecrets(rule.name)}: ${limits.join(", ")}`] : [];
  });

  return {
    entries: {
      legacy: legacy.length,
      memory: memory.length,
      extra: memory.filter((entry) => ["AssistantMemory", "VehicleReplyKnowledge"].includes(tableOf.get(entry.id) ?? "")).length,
    },
    addresses: trips.length,
    scenarios,
    selections: readings.size,
    differences,
    onlyInMemory: rows.filter((row) => !row.legacyTable).map((row) => withoutSecrets(row.title)),
    overrides: rows.filter((row) => row.legacyTable && row.overridesId && tableOf.get(row.overridesId)).map((row) => withoutSecrets(row.title)),
    timed,
  };
}

/** The cars a scheduled message is for; null is all. */
function ruleVehicles(stored: string | null) {
  try {
    const list = stored ? (JSON.parse(stored) as unknown) : null;
    return Array.isArray(list) ? list.filter((id): id is string => typeof id === "string") : null;
  } catch {
    return null;
  }
}

/** What copying would do; changes nothing. */
export async function planMigration(workspaceId: string) {
  return withLibraryLock(workspaceId, async (tx, reader) => ({ reader, ...(await copy(tx, workspaceId, false)) }));
}

/** Copy, and stay on the old library. */
export async function applyMigration(workspaceId: string) {
  return withLibraryLock(workspaceId, async (tx, reader) => {
    if (reader === "memory") throw new MigrationBlocked("ALREADY_ON_MEMORY", null);
    return copy(tx, workspaceId, true);
  });
}

export async function compareWorkspace(workspaceId: string) {
  return withLibraryLock(workspaceId, (tx) => compareReaders(tx, workspaceId), LONG);
}

/** Copy, compare, and read Memory from now on; or change nothing. */
export async function switchToMemory(workspaceId: string, by: string) {
  return withLibraryLock(workspaceId, async (tx, reader) => {
    if (reader === "memory") throw new MigrationBlocked("ALREADY_ON_MEMORY", null);
    const copied = await copy(tx, workspaceId, true);
    const compared = await compareReaders(tx, workspaceId);
    if (compared.differences.length > 0) throw new MigrationBlocked("READERS_DIFFER", compared);
    const data = { reader: "memory", mirrorLegacy: true, switchedAt: new Date(), switchedBy: by };
    await tx.memorySetting.upsert({ where: { workspaceId }, create: { workspaceId, ...data }, update: data });
    return { copied, compared };
  }, LONG);
}

/**
 * Read the old library again. Refused when its copy is not complete --
 * mirroring was turned off -- because then going back would bring old
 * wording back to life. Refused too when guests would be told something
 * else afterwards: the old library cannot say all that Memory now does, or
 * its copy has been changed by a version of TATO that did not know better.
 * `acceptLoss` is a person having read that list and going back anyway --
 * there must be a way back when Memory itself is the trouble.
 */
export async function switchToLegacy(workspaceId: string, by: string, options: { acceptLoss?: boolean } = {}) {
  return withLibraryLock(workspaceId, async (tx, reader) => {
    if (reader === "legacy") throw new MigrationBlocked("NOT_ON_MEMORY", null);
    const setting = await tx.memorySetting.findUniqueOrThrow({ where: { workspaceId } });
    if (!setting.mirrorLegacy) throw new MigrationBlocked("NO_COPY_KEPT", null);
    const compared = await compareReaders(tx, workspaceId);
    if (!options.acceptLoss && compared.differences.length > 0) throw new MigrationBlocked("READERS_DIFFER", compared);
    if (!options.acceptLoss && compared.onlyInMemory.length + compared.overrides.length + compared.timed.length > 0) {
      throw new MigrationBlocked("WOULD_CHANGE", compared);
    }
    await tx.memorySetting.update({
      where: { workspaceId },
      data: { reader: "legacy", switchedAt: new Date(), switchedBy: by },
    });
    return compared;
  }, LONG);
}
