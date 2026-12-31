import "server-only";

import type { Prisma } from "@prisma/client";

import {
  basisChecked,
  forbiddenInMemory,
  hasBlank,
  linesOf,
  MEMORY_AUDIENCES,
  MEMORY_KINDS,
  MEMORY_LIMITS,
  MEMORY_SCOPES,
  memoryToEntry,
  phoneNumbersIn,
  sameFields,
  toTemplateRow,
  withoutSecrets,
  type MemoryFields,
} from "@/lib/memory";
import { LOCATION_ROLES, TRIP_STAGES, type TripStage } from "@/lib/message-knowledge";
import { prisma } from "@/lib/prisma";

/**
 * Memory on the server: which store a workspace reads, and every write.
 *
 * Every write takes the workspace's library lock, as do writes to the old
 * tables while they are still the ones read. The switch between the two
 * (lib/memory-migrate.ts) takes it too, so no edit can land in the store
 * that has just stopped being read.
 *
 * A write is a new version: the row, its cars, its revision and its copy
 * in the old table change in one transaction or not at all.
 */

export type Tx = Prisma.TransactionClient;
export type LibraryReader = "legacy" | "memory";

export const memoryInclude = {
  vehicles: { select: { vehicleId: true } },
  group: { include: { members: { select: { vehicleId: true } } } },
} as const;

export type StoredMemory = Prisma.MemoryGetPayload<{ include: typeof memoryInclude }>;

export async function libraryReader(workspaceId: string, db: Tx = prisma): Promise<LibraryReader> {
  const setting = await db.memorySetting.findUnique({ where: { workspaceId }, select: { reader: true } });
  return setting?.reader === "memory" ? "memory" : "legacy";
}

/** Run a change to the library alone in its workspace. */
export async function withLibraryLock<T>(
  workspaceId: string,
  run: (tx: Tx, reader: LibraryReader) => Promise<T>,
  timeout = 30_000,
) {
  return prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`memory:${workspaceId}`}, 0))`;
      return run(tx, await libraryReader(workspaceId, tx));
    },
    { maxWait: 10_000, timeout },
  );
}

const vehicleFacts = (workspaceId: string, db: Tx) =>
  db.vehicle.findMany({ where: { workspaceId }, select: { id: true, brand: true, model: true, year: true } });

/** The active entries, in the shape every prompt and page reads. */
export async function loadMemoryEntries(workspaceId: string, db: Tx = prisma, ids?: string[]) {
  const rows = await db.memory.findMany({
    where: { workspaceId, status: "active", deletedAt: null, ...(ids ? { id: { in: ids } } : {}) },
    orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
    include: memoryInclude,
    take: MEMORY_LIMITS.entries,
  });
  const vehicles = rows.some((row) => row.scope === "group") ? await vehicleFacts(workspaceId, db) : [];
  return rows.map((row) => memoryToEntry(row, vehicles));
}

export type MemoryActor = {
  name: string;
  source: "owner" | "system" | "history" | "agent" | "migrated";
  /** The owner's words, when the change needed them. */
  ownerSaid?: string | null;
};

export type MemoryError =
  | "NOT_FOUND"
  | "TITLE_REQUIRED"
  | "CONTENT_REQUIRED"
  | "BAD_KIND"
  | "BAD_SCOPE"
  | "BAD_STAGE"
  | "BAD_LOCATION"
  | "BAD_AUDIENCE"
  | "BAD_DATE"
  | "TOO_LONG"
  | "VEHICLE_REQUIRED"
  | "VEHICLE_NOT_FOUND"
  | "GROUP_NOT_FOUND"
  | "OVERRIDE_NOT_FOUND"
  | "SECRET_IN_CONTENT"
  | "GUEST_PHONE_IN_CONTENT"
  | "NEEDS_FILLING"
  | "VERSION_CONFLICT"
  | "LIBRARY_FULL";

export type MemoryResult = { ok: true; memory: StoredMemory } | { ok: false; error: MemoryError };

const fail = (error: MemoryError) => ({ ok: false as const, error });

/** forbiddenInMemory, knowing this workspace's guests and codes. */
export async function forbiddenHere(tx: Tx, workspaceId: string, text: string) {
  const numbers = phoneNumbersIn(text);
  const [guests, codes] = await Promise.all([
    numbers.length > 0 ? guestPhones(tx, workspaceId, numbers) : new Set<string>(),
    codesOnFile(tx, workspaceId),
  ]);
  return forbiddenInMemory(text, (digits) => guests.has(digits), codes);
}

/** The codes cars have, and those of trips not long over. */
export async function codesOnFile(tx: Tx, workspaceId: string) {
  const [cars, trips] = await Promise.all([
    tx.vehicle.findMany({ where: { workspaceId, pickupPassword: { not: null } }, select: { pickupPassword: true }, distinct: ["pickupPassword"] }),
    tx.orderPickupInfo.findMany({
      where: { workspaceId, lockboxCode: { not: null }, order: { returnDatetime: { gte: new Date(Date.now() - 30 * 86_400_000) } } },
      select: { lockboxCode: true },
      distinct: ["lockboxCode"],
    }),
  ]);
  return [...cars.map((car) => car.pickupPassword), ...trips.map((trip) => trip.lockboxCode)].filter((code): code is string => Boolean(code?.trim()));
}

/**
 * Check a whole entry. Anything wrong is refused, never trimmed to fit: a
 * limit silently dropped is an entry that covers more than was asked.
 */
async function check(tx: Tx, workspaceId: string, input: MemoryFields, selfId: string | null, active: boolean) {
  const title = input.title.trim();
  const content = input.content.trim();
  const basis = input.basis?.trim() || null;
  const triggers = linesOf(input.triggers);
  const locations = linesOf(input.locations);
  const vehicleIds = [...new Set(input.vehicleIds)];
  if (!title) return fail("TITLE_REQUIRED");
  if (!content) return fail("CONTENT_REQUIRED");
  if (active && hasBlank({ title, content, triggers: input.triggers })) return fail("NEEDS_FILLING");
  if (
    title.length > MEMORY_LIMITS.title ||
    content.length > MEMORY_LIMITS.content ||
    (basis?.length ?? 0) > MEMORY_LIMITS.basis ||
    triggers.length > MEMORY_LIMITS.triggers ||
    triggers.some((item) => item.length > MEMORY_LIMITS.triggerLength) ||
    locations.length > MEMORY_LIMITS.locations ||
    locations.some((item) => item.length > MEMORY_LIMITS.locationLength) ||
    vehicleIds.length > MEMORY_LIMITS.vehicles
  ) {
    return fail("TOO_LONG");
  }
  if (!MEMORY_KINDS.includes(input.kind)) return fail("BAD_KIND");
  if (!MEMORY_SCOPES.includes(input.scope)) return fail("BAD_SCOPE");
  if (!MEMORY_AUDIENCES.includes(input.audience)) return fail("BAD_AUDIENCE");
  if (input.stages.some((stage) => !TRIP_STAGES.includes(stage))) return fail("BAD_STAGE");
  if (input.locationRole && !LOCATION_ROLES.includes(input.locationRole)) return fail("BAD_LOCATION");

  // The scope and what it names must agree: cars listed on a fleet entry
  // mean the writer thought it was limited to them.
  if (input.scope === "vehicles" ? vehicleIds.length === 0 : vehicleIds.length > 0) {
    return fail(input.scope === "vehicles" ? "VEHICLE_REQUIRED" : "BAD_SCOPE");
  }
  if ((input.scope === "group") !== Boolean(input.groupId)) return fail("BAD_SCOPE");
  if (vehicleIds.length > 0) {
    const owned = await tx.vehicle.count({ where: { workspaceId, id: { in: vehicleIds } } });
    if (owned !== vehicleIds.length) return fail("VEHICLE_NOT_FOUND");
  }
  if (input.groupId) {
    const group = await tx.vehicleGroup.findFirst({
      where: { id: input.groupId, workspaceId, archivedAt: null },
      select: { id: true },
    });
    if (!group) return fail("GROUP_NOT_FOUND");
  }
  if (input.overridesId) {
    const target =
      input.overridesId !== selfId &&
      (await tx.memory.findFirst({
        where: { id: input.overridesId, workspaceId, status: "active", deletedAt: null },
        select: { id: true },
      }));
    if (!target) return fail("OVERRIDE_NOT_FOUND");
  }

  const validFrom = input.validFrom ? new Date(input.validFrom) : null;
  const validUntil = input.validUntil ? new Date(input.validUntil) : null;
  if ([validFrom, validUntil].some((date) => date && Number.isNaN(date.getTime()))) return fail("BAD_DATE");
  if (validFrom && validUntil && validUntil < validFrom) return fail("BAD_DATE");

  const forbidden = await forbiddenHere(tx, workspaceId, [title, content, basis ?? "", ...triggers, ...locations].join("\n"));
  if (forbidden) return fail(forbidden);

  // Every stage is the same as no limit, and is stored as none.
  const stages = TRIP_STAGES.filter((stage) => input.stages.includes(stage));
  return {
    ok: true as const,
    vehicleIds,
    data: {
      scope: input.scope,
      groupId: input.groupId,
      kind: input.kind,
      title,
      content,
      triggers,
      stages: stages.length === TRIP_STAGES.length ? [] : stages,
      locations,
      locationRole: input.locationRole,
      validFrom,
      validUntil,
      audience: input.audience,
      aiEnabled: input.aiEnabled,
      locked: input.locked,
      overridesId: input.overridesId,
      basis,
    },
  };
}

/** Which of these numbers belong to someone who has booked here: the same
 *  digits at the end, since a country code may be on either and not the
 *  other. */
export async function guestPhones(tx: Tx, workspaceId: string, numbers: string[]) {
  const rows = await tx.$queryRaw<Array<{ number: string }>>`
    WITH guests AS MATERIALIZED (
      SELECT DISTINCT regexp_replace("renterPhone", '\\D', '', 'g') AS digits
      FROM "Order"
      WHERE "workspaceId" = ${workspaceId} AND "renterPhone" IS NOT NULL
    )
    SELECT DISTINCT asked.number
    FROM unnest(${numbers}::text[]) AS asked(number)
    JOIN guests ON right(guests.digits, length(asked.number)) = asked.number
      OR (length(guests.digits) BETWEEN 7 AND 9 AND right(asked.number, length(guests.digits)) = guests.digits)`;
  return new Set(rows.map((row) => row.number));
}

/** An entry as a person or agent would write it again. */
export function fieldsOf(memory: StoredMemory): MemoryFields {
  return {
    scope: memory.scope as MemoryFields["scope"],
    groupId: memory.groupId,
    vehicleIds: memory.vehicles.map((item) => item.vehicleId),
    kind: memory.kind as MemoryFields["kind"],
    title: memory.title,
    content: memory.content,
    triggers: memory.triggers,
    stages: memory.stages as TripStage[],
    locations: memory.locations,
    locationRole: memory.locationRole as MemoryFields["locationRole"],
    validFrom: memory.validFrom?.toISOString() ?? null,
    validUntil: memory.validUntil?.toISOString() ?? null,
    audience: memory.audience as MemoryFields["audience"],
    aiEnabled: memory.aiEnabled,
    locked: memory.locked,
    overridesId: memory.overridesId,
    basis: memory.basis,
  };
}

const find = (tx: Tx, workspaceId: string, id: string) =>
  tx.memory.findFirst({ where: { id, workspaceId }, include: memoryInclude });

/** Record the version an entry has just become, and bring its copy in the
 *  old table in line. The last step of every write. */
export async function settle(
  tx: Tx,
  id: string,
  action: "created" | "migrated" | "updated" | "confirmed" | "deleted" | "restored",
  actor: MemoryActor,
  options: { mirror?: boolean } = {},
): Promise<StoredMemory> {
  let memory = await tx.memory.findUniqueOrThrow({ where: { id }, include: memoryInclude });
  await tx.memoryRevision.create({
    data: {
      workspaceId: memory.workspaceId,
      memoryId: memory.id,
      version: memory.version,
      action,
      snapshot: {
        ...fieldsOf(memory),
        status: memory.status,
        deleted: Boolean(memory.deletedAt),
      } as unknown as Prisma.InputJsonValue,
      actor: actor.name.slice(0, 120),
      ownerSaid: actor.ownerSaid ? withoutSecrets(actor.ownerSaid).trim().slice(0, 1000) || null : null,
    },
  });
  if (options.mirror !== false) {
    const setting = await tx.memorySetting.findUnique({ where: { workspaceId: memory.workspaceId } });
    if (setting?.reader === "memory" && setting.mirrorLegacy) memory = await mirror(tx, memory);
  }
  return memory;
}

/**
 * Write an entry's copy into the old table, or take the copy away when the
 * old table cannot express what the entry now says. Always as a template:
 * an entry that came from one of the two smaller tables moves over on its
 * first change.
 */
async function mirror(tx: Tx, memory: StoredMemory): Promise<StoredMemory> {
  const row = toTemplateRow(memory);
  const { id, workspaceId } = memory;
  if (memory.legacyTable === "AssistantMemory") await tx.assistantMemory.deleteMany({ where: { id, workspaceId } });
  if (memory.legacyTable === "VehicleReplyKnowledge") {
    await tx.vehicleReplyKnowledge.deleteMany({ where: { id, workspaceId } });
  }
  if (row) {
    const { count } = await tx.messageTemplate.updateMany({ where: { id, workspaceId }, data: row });
    if (count === 0) await tx.messageTemplate.create({ data: { id, workspaceId, ...row } });
  } else {
    await tx.messageTemplate.deleteMany({ where: { id, workspaceId } });
  }
  const legacyTable = row ? "MessageTemplate" : null;
  if (legacyTable === memory.legacyTable) return memory;
  return tx.memory.update({
    where: { id },
    // Bookkeeping, not an edit: the entry keeps its own date.
    data: { legacyTable, updatedAt: memory.updatedAt },
    include: memoryInclude,
  });
}

export async function createMemory(
  tx: Tx,
  workspaceId: string,
  input: MemoryFields,
  actor: MemoryActor,
  options: { status?: "active" | "pending"; proposal?: { action: "update" | "delete"; targetId: string; targetVersion: number } } = {},
): Promise<MemoryResult> {
  const status = options.status ?? "active";
  const checked = await check(tx, workspaceId, input, null, status === "active");
  if (!checked.ok) return checked;
  const count = await tx.memory.count({ where: { workspaceId, status, deletedAt: null } });
  if (count >= MEMORY_LIMITS.entries) return fail("LIBRARY_FULL");
  const row = await tx.memory.create({
    data: {
      workspaceId,
      ...checked.data,
      status,
      source: actor.source,
      writer: actor.name.slice(0, 120),
      proposal: options.proposal?.action ?? null,
      targetId: options.proposal?.targetId ?? null,
      targetVersion: options.proposal?.targetVersion ?? null,
      vehicles: { create: checked.vehicleIds.map((vehicleId) => ({ vehicleId })) },
    },
    select: { id: true },
  });
  return { ok: true, memory: await settle(tx, row.id, "created", actor) };
}

/** Replace an active or pending entry's fields. `expectedVersion` refuses
 *  to write over a change the writer has not seen. */
export async function updateMemory(
  tx: Tx,
  workspaceId: string,
  id: string,
  input: MemoryFields,
  actor: MemoryActor,
  options: { expectedVersion?: number } = {},
): Promise<MemoryResult> {
  const before = await find(tx, workspaceId, id);
  if (!before || before.deletedAt) return fail("NOT_FOUND");
  if (options.expectedVersion != null && options.expectedVersion !== before.version) return fail("VERSION_CONFLICT");
  return write(tx, before, input, actor, "updated");
}

async function write(
  tx: Tx,
  before: StoredMemory,
  input: MemoryFields,
  actor: MemoryActor,
  action: "updated" | "confirmed" | "restored",
): Promise<MemoryResult> {
  const { id, workspaceId } = before;
  const status = action === "confirmed" ? "active" : before.status;
  const checked = await check(tx, workspaceId, input, id, status === "active");
  if (!checked.ok) return checked;
  if (action !== "updated") {
    const others = await tx.memory.count({ where: { workspaceId, status, deletedAt: null, id: { not: id } } });
    if (others >= MEMORY_LIMITS.entries) return fail("LIBRARY_FULL");
  }
  await tx.memoryVehicle.deleteMany({ where: { memoryId: id } });
  await tx.memory.update({
    where: { id },
    data: {
      ...checked.data,
      status,
      deletedAt: null,
      deletedBy: null,
      version: { increment: 1 },
      vehicles: { create: checked.vehicleIds.map((vehicleId) => ({ vehicleId })) },
    },
  });
  return { ok: true, memory: await settle(tx, id, action, actor) };
}

export type Proposal =
  | { action: "create"; fields: MemoryFields }
  | { action: "update"; targetId: string; fields: MemoryFields }
  | { action: "delete"; targetId: string; reason: string | null };

/** Put a new entry, a change or a removal before the owner. Asked again in
 *  the same words, it is the one already waiting. */
export async function proposeMemory(
  tx: Tx,
  workspaceId: string,
  proposal: Proposal,
  actor: MemoryActor,
): Promise<MemoryResult> {
  const target = proposal.action === "create" ? null : await find(tx, workspaceId, proposal.targetId);
  if (proposal.action !== "create" && (!target || target.deletedAt || target.status !== "active")) return fail("NOT_FOUND");
  const fields = proposal.action === "delete" ? { ...fieldsOf(target!), basis: proposal.reason } : proposal.fields;
  const waiting = await tx.memory.findMany({
    where: {
      workspaceId,
      status: "pending",
      deletedAt: null,
      proposal: proposal.action === "create" ? null : proposal.action,
      targetId: target?.id ?? null,
      targetVersion: target?.version ?? null,
      title: fields.title.trim(),
    },
    include: memoryInclude,
  });
  const twin = waiting.find((item) => sameFields(fieldsOf(item), fields));
  if (twin) return { ok: true, memory: twin };
  return createMemory(tx, workspaceId, fields, actor, {
    status: "pending",
    ...(target && proposal.action !== "create"
      ? { proposal: { action: proposal.action, targetId: target.id, targetVersion: target.version } }
      : {}),
  });
}

/**
 * Take a pending entry into the library, as written or as the owner
 * corrected it. One that asks to change or delete another entry does that,
 * and is itself put away -- unless that entry has changed since, when what
 * was proposed may no longer be what is wanted. `targetVersion` says the
 * owner has seen the entry as it is now.
 */
export async function confirmMemory(
  tx: Tx,
  workspaceId: string,
  id: string,
  actor: MemoryActor,
  options: { expectedVersion?: number; corrected?: MemoryFields | null; targetVersion?: number | null } = {},
): Promise<MemoryResult> {
  const pending = await find(tx, workspaceId, id);
  if (!pending || pending.deletedAt || pending.status !== "pending") return fail("NOT_FOUND");
  if (options.expectedVersion != null && options.expectedVersion !== pending.version) return fail("VERSION_CONFLICT");
  const agreed = options.corrected ?? fieldsOf(pending);
  const fields = { ...agreed, basis: basisChecked(agreed.basis) };
  if (!pending.proposal || !pending.targetId) return write(tx, pending, fields, actor, "confirmed");

  const expectedVersion = options.targetVersion ?? pending.targetVersion ?? undefined;
  const done =
    pending.proposal === "delete"
      ? await deleteMemory(tx, workspaceId, pending.targetId, actor, { expectedVersion })
      : await updateMemory(tx, workspaceId, pending.targetId, fields, actor, { expectedVersion });
  if (!done.ok) return done;
  const cleared = await deleteMemory(tx, workspaceId, id, actor);
  return cleared.ok ? done : cleared;
}

/** Back from the trash, if what it covers still exists -- or with `fields`
 *  that say what it covers now. */
export async function restoreMemory(
  tx: Tx,
  workspaceId: string,
  id: string,
  actor: MemoryActor,
  options: { fields?: MemoryFields | null; expectedVersion?: number } = {},
): Promise<MemoryResult> {
  const before = await find(tx, workspaceId, id);
  if (!before?.deletedAt || before.proposal) return fail("NOT_FOUND");
  if (options.expectedVersion != null && options.expectedVersion !== before.version) return fail("VERSION_CONFLICT");
  return write(tx, before, options.fields ?? fieldsOf(before), actor, "restored");
}

/** Make an earlier version the current one, as a new version. */
export async function revertMemory(
  tx: Tx,
  workspaceId: string,
  id: string,
  version: number,
  actor: MemoryActor,
  options: { expectedVersion?: number } = {},
): Promise<MemoryResult> {
  const [before, revision] = await Promise.all([
    find(tx, workspaceId, id),
    tx.memoryRevision.findFirst({ where: { workspaceId, memoryId: id, version } }),
  ]);
  if (!before || before.deletedAt || !revision) return fail("NOT_FOUND");
  if (options.expectedVersion != null && options.expectedVersion !== before.version) return fail("VERSION_CONFLICT");
  return write(tx, before, revision.snapshot as unknown as MemoryFields, actor, "restored");
}

/** To the trash. The entry and all its versions stay. */
export async function deleteMemory(
  tx: Tx,
  workspaceId: string,
  id: string,
  actor: MemoryActor,
  options: { expectedVersion?: number } = {},
): Promise<MemoryResult> {
  const before = await find(tx, workspaceId, id);
  if (!before || before.deletedAt) return fail("NOT_FOUND");
  if (options.expectedVersion != null && options.expectedVersion !== before.version) return fail("VERSION_CONFLICT");
  await tx.memory.update({
    where: { id },
    data: {
      deletedAt: new Date(),
      deletedBy: actor.name.slice(0, 120),
      version: { increment: 1 },
      // Kept, so a restored entry has the age it had.
      updatedAt: before.updatedAt,
    },
  });
  return { ok: true, memory: await settle(tx, id, "deleted", actor) };
}
