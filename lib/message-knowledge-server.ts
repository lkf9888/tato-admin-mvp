import "server-only";

import {
  buildKnowledgeBlock,
  fitsTrip,
  KNOWLEDGE_CHAR_BUDGET,
  KNOWLEDGE_KINDS,
  OLD_LIBRARY_CHAR_BUDGET,
  toKnowledgeEntry,
  TRIP_STAGES,
  tripStageAt,
  type KnowledgeEntry,
  type KnowledgeKind,
  type LocationRole,
  type TripStage,
} from "@/lib/message-knowledge";
import { MEMORY_LIMITS, type MemoryFields } from "@/lib/memory";
import {
  fieldsOf,
  libraryReader,
  loadMemoryEntries,
  memoryInclude,
  proposeMemory,
  withLibraryLock,
  type LibraryReader,
  type MemoryActor,
  type Tx,
} from "@/lib/memory-server";
import { prisma } from "@/lib/prisma";

/**
 * The AI message library on the server: storage, and the library
 * section of a prompt for one conversation. The rules about what the AI
 * may see are in lib/message-knowledge.ts, shared with the page.
 *
 * Every reader of the library goes through here, because which table it
 * is kept in is a per-workspace switch (lib/memory-migrate.ts): the old
 * MessageTemplate, or Memory.
 */

export const KNOWLEDGE_LIMITS = {
  label: 80,
  content: 4000,
  triggers: 20,
  triggerLength: 200,
  locations: 10,
  locationLength: 60,
  entries: MEMORY_LIMITS.entries,
} as const;

const SELECT = {
  id: true,
  label: true,
  content: true,
  kind: true,
  triggers: true,
  vehicleId: true,
  vehicleIds: true,
  stages: true,
  locations: true,
  locationRole: true,
  validUntil: true,
  aiEnabled: true,
  updatedAt: true,
  createdAt: true,
} as const;

export async function loadLegacyKnowledge(workspaceId: string, db: Tx = prisma) {
  const rows = await db.messageTemplate.findMany({
    where: { workspaceId },
    orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
    select: SELECT,
    take: KNOWLEDGE_LIMITS.entries,
  });
  return rows.map(toKnowledgeEntry);
}

export async function loadKnowledge(workspaceId: string) {
  return (await loadLibrary(workspaceId)).entries;
}

/** The entries, and which library they came from: asked once, so the two
 *  agree when the switch falls in between. */
export async function loadLibrary(workspaceId: string) {
  const reader = await libraryReader(workspaceId);
  return { reader, entries: await (reader === "memory" ? loadMemoryEntries(workspaceId) : loadLegacyKnowledge(workspaceId)) };
}

/** The entries with these ids that are in the library now, for what
 *  refers to one: a scheduled message, a trip's pickup information. Whether
 *  one may go to a given trip is for the caller to ask (maySend). */
export async function findKnowledge(workspaceId: string, ids: string[]): Promise<{ reader: LibraryReader; entries: KnowledgeEntry[] }> {
  const reader = await libraryReader(workspaceId);
  if (ids.length === 0) return { reader, entries: [] };
  if (reader === "memory") return { reader, entries: await loadMemoryEntries(workspaceId, prisma, ids) };
  const rows = await prisma.messageTemplate.findMany({ where: { workspaceId, id: { in: ids } }, select: SELECT });
  return { reader, entries: rows.map(toKnowledgeEntry) };
}

/** Whether a chosen entry may be sent to this trip's guest: whole wording,
 *  not a rule for staff or the AI, and true of this trip. The old library
 *  never asked, and until a workspace leaves it its messages stay as they
 *  are; moving over lists the ones this will stop (lib/memory-migrate.ts). */
export const maySend = (reader: LibraryReader, entry: KnowledgeEntry, trip: Parameters<typeof fitsTrip>[1]) =>
  reader === "legacy" || (entry.kind === "reply" && fitsTrip(entry, trip));

/** How much of the library a prompt may hold. */
export const libraryBudget = (reader: LibraryReader) => (reader === "legacy" ? OLD_LIBRARY_CHAR_BUDGET : KNOWLEDGE_CHAR_BUDGET);

/** "SD101B · Toyota Sienna 2022", the name a car goes by everywhere a
 *  plate has to settle which one. */
export async function loadVehicleLabels(workspaceId: string) {
  const vehicles = await prisma.vehicle.findMany({
    where: { workspaceId, isArchived: false },
    select: { id: true, plateNumber: true, brand: true, model: true, year: true, nickname: true },
    orderBy: { plateNumber: "asc" },
  });
  return vehicles.map((vehicle) => ({
    id: vehicle.id,
    label: `${vehicle.plateNumber} · ${vehicle.brand} ${vehicle.model} ${vehicle.year}`,
    nickname: vehicle.nickname,
  }));
}

export type KnowledgeInput = {
  id?: string | null;
  label: string;
  content: string;
  kind: KnowledgeKind;
  triggers: string[];
  vehicleIds: string[] | null;
  stages: TripStage[] | null;
  locations: string[] | null;
  locationRole?: LocationRole | null;
  validUntil: string | null;
  aiEnabled: boolean;
};

/** What the old entry form can say, as a memory. What it cannot say is
 *  kept from the entry being edited: an old form must not take a group
 *  scope or an "internal" mark off by leaving it out. */
function toMemoryFields(input: KnowledgeInput, before: MemoryFields | null): MemoryFields {
  const vehicleIds = input.vehicleIds ?? [];
  const sameCars = before?.scope === "group";
  const sameKind =
    before != null &&
    ((before.kind === "message" && input.kind === "reply") || (before.kind === "lesson" && input.kind === "rule"));
  return {
    scope: sameCars ? "group" : vehicleIds.length > 0 ? "vehicles" : "fleet",
    groupId: sameCars ? before.groupId : null,
    vehicleIds: sameCars ? [] : vehicleIds,
    kind: sameKind ? before.kind : input.kind,
    title: input.label.trim().slice(0, KNOWLEDGE_LIMITS.label),
    content: input.content.trim().slice(0, KNOWLEDGE_LIMITS.content),
    triggers: input.triggers
      .map((line) => line.trim().slice(0, KNOWLEDGE_LIMITS.triggerLength))
      .filter(Boolean)
      .slice(0, KNOWLEDGE_LIMITS.triggers),
    stages: input.stages ?? [],
    locations: (input.locations ?? [])
      .map((word) => word.trim().slice(0, KNOWLEDGE_LIMITS.locationLength))
      .filter(Boolean)
      .slice(0, KNOWLEDGE_LIMITS.locations),
    locationRole: input.locationRole ?? null,
    validFrom: before?.validFrom ?? null,
    validUntil: input.validUntil,
    audience: before?.audience ?? "all",
    aiEnabled: input.aiEnabled,
    locked: before?.locked ?? false,
    overridesId: before?.overridesId ?? null,
    basis: before?.basis ?? null,
  };
}

/**
 * An entry with a limit that matches nothing -- its only car is gone, the
 * stored list is damaged -- looks unlimited in the old form, which sends
 * "no limit" back. Taking that at its word would open it to every car.
 */
function limitLost(entry: KnowledgeEntry, input: KnowledgeInput) {
  return (["vehicleIds", "stages", "locations"] as const).some(
    (limit) => entry[limit]?.length === 0 && !input[limit]?.length,
  );
}

/** What the old form says about a memory, or why it cannot be taken. */
async function readForm(tx: Tx, workspaceId: string, input: KnowledgeInput) {
  // No cars is not "every car": null says that.
  if (input.vehicleIds?.length === 0) return { ok: false as const, error: "VEHICLE_REQUIRED" };

  let vehicleIds: string[] | null = null;
  if (input.vehicleIds) {
    const owned = await tx.vehicle.findMany({
      where: { workspaceId, id: { in: input.vehicleIds } },
      select: { id: true },
    });
    vehicleIds = owned.map((vehicle) => vehicle.id);
    if (vehicleIds.length === 0) return { ok: false as const, error: "VEHICLE_NOT_FOUND" };
  }
  const before = input.id
    ? await tx.memory.findFirst({ where: { id: input.id, workspaceId, status: "active", deletedAt: null }, include: memoryInclude })
    : null;
  if (input.id && !before) return { ok: false as const, error: "NOT_FOUND" };
  const shown = before ? (await loadMemoryEntries(workspaceId, tx, [before.id]))[0] : null;
  if (shown && limitLost(shown, input)) return { ok: false as const, error: "SCOPE_UNCLEAR" };
  // A group's cars change by themselves, so a list that is not the
  // group's now is an old reading of it, not a wish to pin these cars.
  if (before?.scope === "group") {
    const sent = [...new Set(input.vehicleIds ?? [])];
    const same = shown?.vehicleIds?.length === sent.length && sent.every((id) => shown.vehicleIds!.includes(id));
    if (!same) return { ok: false as const, error: "VERSION_CONFLICT" };
  }
  const fields = toMemoryFields({ ...input, vehicleIds }, before ? fieldsOf(before) : null);
  return { ok: true as const, before, fields };
}

/** Change the old library. Refused once the workspace is on Memory, and
 *  asked under the lock: the switch can come while a form is being sent. */
export async function saveKnowledge(workspaceId: string, input: KnowledgeInput) {
  return withLibraryLock(workspaceId, async (tx, reader) =>
    reader === "legacy" ? saveLegacyKnowledge(tx, workspaceId, input) : { ok: false as const, error: "MOVED" as const },
  );
}

/**
 * The same form or a delete, as a suggestion for the owner. Null while the
 * workspace is on the old library, which has no such thing. The proposal
 * says what saving would have made of it.
 */
export async function proposeKnowledge(
  workspaceId: string,
  change: { action: "save"; input: KnowledgeInput } | { action: "delete"; id: string },
  actor: MemoryActor,
) {
  return withLibraryLock(workspaceId, async (tx, reader) => {
    if (reader === "legacy") return null;
    if (change.action === "delete") return proposeMemory(tx, workspaceId, { action: "delete", targetId: change.id, reason: null }, actor);
    const read = await readForm(tx, workspaceId, change.input);
    if (!read.ok) return read;
    const { before, fields } = read;
    return proposeMemory(tx, workspaceId, before ? { action: "update", targetId: before.id, fields } : { action: "create", fields }, actor);
  });
}

async function saveLegacyKnowledge(tx: Tx, workspaceId: string, input: KnowledgeInput) {
  const label = input.label.trim().slice(0, KNOWLEDGE_LIMITS.label);
  const content = input.content.trim().slice(0, KNOWLEDGE_LIMITS.content);
  if (!label) return { ok: false as const, error: "LABEL_REQUIRED" };
  if (!content) return { ok: false as const, error: "CONTENT_REQUIRED" };
  if (!(KNOWLEDGE_KINDS as readonly string[]).includes(input.kind)) return { ok: false as const, error: "BAD_KIND" };

  const triggers = [...new Set(input.triggers.map((line) => line.trim().slice(0, KNOWLEDGE_LIMITS.triggerLength)).filter(Boolean))]
    .slice(0, KNOWLEDGE_LIMITS.triggers);
  const stages = (input.stages ?? []).filter((stage) => (TRIP_STAGES as readonly string[]).includes(stage));
  const locations = [
    ...new Set((input.locations ?? []).map((word) => word.trim().slice(0, KNOWLEDGE_LIMITS.locationLength)).filter(Boolean)),
  ].slice(0, KNOWLEDGE_LIMITS.locations);

  // Only this workspace's cars: an id from elsewhere would scope an
  // entry to a car nobody here can see, which reads as "no car".
  let vehicleIds: string[] = [];
  if (input.vehicleIds && input.vehicleIds.length > 0) {
    const owned = await tx.vehicle.findMany({
      where: { workspaceId, id: { in: input.vehicleIds } },
      select: { id: true },
    });
    vehicleIds = owned.map((vehicle) => vehicle.id);
    if (vehicleIds.length === 0) return { ok: false as const, error: "VEHICLE_NOT_FOUND" };
  }

  const validUntil = input.validUntil ? new Date(input.validUntil) : null;
  if (validUntil && Number.isNaN(validUntil.getTime())) return { ok: false as const, error: "BAD_DATE" };

  const data = {
    label,
    content,
    kind: input.kind,
    triggers: triggers.length > 0 ? triggers.join("\n") : null,
    vehicleIds: vehicleIds.length > 0 ? JSON.stringify(vehicleIds) : null,
    // Kept in step for anything still reading the single-car column:
    // the old template picker and the outside agent's filter.
    vehicleId: vehicleIds.length === 1 ? vehicleIds[0] : null,
    stages: stages.length > 0 && stages.length < TRIP_STAGES.length ? JSON.stringify(stages) : null,
    locations: locations.length > 0 ? JSON.stringify(locations) : null,
    locationRole: input.locationRole ?? null,
    validUntil,
    aiEnabled: input.aiEnabled,
  };

  if (input.id) {
    const existing = await tx.messageTemplate.findFirst({
      where: { id: input.id, workspaceId },
      select: SELECT,
    });
    if (!existing) return { ok: false as const, error: "NOT_FOUND" };
    const stored = toKnowledgeEntry(existing);
    // A car the list still names may be gone, which leaves it naming nobody.
    if (stored.vehicleIds?.length && !input.vehicleIds?.length) {
      const left = await tx.vehicle.count({ where: { workspaceId, id: { in: stored.vehicleIds } } });
      if (left === 0) stored.vehicleIds = [];
    }
    if (limitLost(stored, input)) return { ok: false as const, error: "SCOPE_UNCLEAR" };
    const row = await tx.messageTemplate.update({ where: { id: existing.id }, data, select: SELECT });
    return { ok: true as const, entry: toKnowledgeEntry(row) };
  }

  const count = await tx.messageTemplate.count({ where: { workspaceId } });
  if (count >= KNOWLEDGE_LIMITS.entries) return { ok: false as const, error: "LIBRARY_FULL" };
  const row = await tx.messageTemplate.create({ data: { workspaceId, ...data }, select: SELECT });
  return { ok: true as const, entry: toKnowledgeEntry(row) };
}

/** Null when it is gone; the reason when it is not. */
export async function deleteKnowledge(workspaceId: string, id: string): Promise<"NOT_FOUND" | "MOVED" | null> {
  // Scheduled-message rules point at entries; a rule whose entry is gone
  // simply stops producing messages (see listDueMessages).
  return withLibraryLock(workspaceId, async (tx, reader) => {
    if (reader === "memory") return "MOVED";
    const { count } = await tx.messageTemplate.deleteMany({ where: { workspaceId, id } });
    return count > 0 ? null : "NOT_FOUND";
  });
}

type TripForKnowledge = {
  renterName: string;
  pickupDatetime: Date;
  returnDatetime: Date;
  pickupLocation: string | null;
  returnLocation: string | null;
  pickupSpot?: string | null;
  returnSpot?: string | null;
  handoverNote?: string | null;
  externalOrderId: string | null;
  vehicle?: { plateNumber: string; brand: string; model: string; year: number } | null;
} | null;

/**
 * The library section of a prompt for one conversation.
 *
 * The pickup code is not put in the placeholder context: see
 * buildKnowledgeBlock. Everything else the trip knows is.
 */
export async function knowledgeForConversation(input: {
  workspaceId: string;
  vehicleId: string | null;
  trip: TripForKnowledge;
  guestName: string | null;
  question: string;
  now?: Date;
}) {
  const [{ reader, entries }, vehicles] = await Promise.all([
    loadLibrary(input.workspaceId),
    loadVehicleLabels(input.workspaceId),
  ]);
  const trip = input.trip;
  return buildKnowledgeBlock({
    entries,
    budget: libraryBudget(reader),
    scope: {
      vehicleId: input.vehicleId,
      stage: tripStageAt(trip ? { pickup: trip.pickupDatetime, return: trip.returnDatetime } : null, input.now),
      pickupLocation: trip?.pickupLocation ?? null,
      returnLocation: trip?.returnLocation ?? null,
      now: input.now,
    },
    question: input.question,
    context: {
      guest: input.guestName ?? trip?.renterName ?? null,
      car: trip?.vehicle ? `${trip.vehicle.brand} ${trip.vehicle.model} ${trip.vehicle.year}` : null,
      plate: trip?.vehicle?.plateNumber ?? null,
      pickup: trip?.pickupDatetime ?? null,
      return: trip?.returnDatetime ?? null,
      pickupLocation: trip?.pickupLocation ?? null,
      returnLocation: trip?.returnLocation ?? null,
      pickupSpot: trip?.pickupSpot ?? null,
      returnSpot: trip?.returnSpot ?? null,
      handoverNote: trip?.handoverNote ?? null,
      reservation: trip?.externalOrderId ?? null,
    },
    vehicleLabels: Object.fromEntries(vehicles.map((vehicle) => [vehicle.id, vehicle.label])),
  });
}
