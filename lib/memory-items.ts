import "server-only";

import { groupVehicleIds, MEMORY_LIMITS, type MemoryFields, type MemoryItem, type VehicleFacts } from "@/lib/memory";
import {
  deleteMemory,
  fieldsOf,
  forbiddenHere,
  memoryInclude,
  proposeMemory,
  type MemoryActor,
  type StoredMemory,
  type Tx,
} from "@/lib/memory-server";
import { prisma } from "@/lib/prisma";

/** Memories and groups as the page and the agent API show them. */

export function toItem(memory: StoredMemory, vehicles: VehicleFacts[]): MemoryItem {
  return {
    ...fieldsOf(memory),
    id: memory.id,
    version: memory.version,
    status: memory.status as MemoryItem["status"],
    source: memory.source,
    writer: memory.writer,
    proposal: memory.proposal as MemoryItem["proposal"],
    targetId: memory.targetId,
    targetVersion: memory.targetVersion,
    groupName: memory.group?.name ?? null,
    covers:
      memory.scope === "fleet"
        ? null
        : memory.scope === "group"
          ? memory.group
            ? groupVehicleIds(memory.group, vehicles)
            : []
          : memory.vehicles.map((item) => item.vehicleId),
    createdAt: memory.createdAt.toISOString(),
    updatedAt: memory.updatedAt.toISOString(),
    deletedAt: memory.deletedAt?.toISOString() ?? null,
    deletedBy: memory.deletedBy,
  };
}

export const loadVehicleFacts = (workspaceId: string, db: Tx = prisma) =>
  db.vehicle.findMany({ where: { workspaceId }, select: { id: true, brand: true, model: true, year: true } });

export type MemoryListing = "active" | "pending" | "trash";
const TRASH_SHOWN = 200;

export async function listMemoryItems(workspaceId: string, listing: MemoryListing) {
  const [rows, vehicles] = await Promise.all([
    prisma.memory.findMany({
      where:
        listing === "trash"
          ? // A proposal that was decided is not something deleted.
            { workspaceId, deletedAt: { not: null }, proposal: null }
          : { workspaceId, status: listing, deletedAt: null },
      orderBy: listing === "trash" ? { deletedAt: "desc" } : [{ updatedAt: "desc" }, { id: "asc" }],
      include: memoryInclude,
      ...(listing === "trash" ? { take: TRASH_SHOWN } : {}),
    }),
    loadVehicleFacts(workspaceId),
  ]);
  return rows.map((row) => toItem(row, vehicles));
}

export async function memoryHistory(workspaceId: string, id: string) {
  const rows = await prisma.memoryRevision.findMany({
    where: { workspaceId, memoryId: id },
    orderBy: { version: "desc" },
  });
  return rows.map((row) => ({
    version: row.version,
    action: row.action,
    actor: row.actor,
    ownerSaid: row.ownerSaid,
    at: row.createdAt.toISOString(),
    fields: row.snapshot as unknown as MemoryFields,
  }));
}

export type GroupItem = {
  id: string;
  name: string;
  brand: string | null;
  model: string | null;
  yearFrom: number | null;
  yearTo: number | null;
  /** Picked by hand, on top of what the rule matches. */
  vehicleIds: string[];
  /** Every car in it now. */
  covers: string[];
  /** Ids of what is written for it. */
  memories: string[];
  /** When it was last changed: sent back with a change, to say which group
   *  the person was looking at. */
  seen: string;
};

export async function listGroups(workspaceId: string) {
  const [groups, vehicles] = await Promise.all([
    prisma.vehicleGroup.findMany({
      where: { workspaceId, archivedAt: null },
      orderBy: { name: "asc" },
      include: {
        members: { select: { vehicleId: true } },
        memories: { where: { deletedAt: null }, select: { id: true } },
      },
    }),
    prisma.vehicle.findMany({
      where: { workspaceId },
      select: { id: true, brand: true, model: true, year: true, isArchived: true },
    }),
  ]);
  const items: GroupItem[] = groups.map((group) => ({
    id: group.id,
    name: group.name,
    brand: group.brand,
    model: group.model,
    yearFrom: group.yearFrom,
    yearTo: group.yearTo,
    vehicleIds: group.members.map((member) => member.vehicleId),
    covers: groupVehicleIds(group, vehicles),
    memories: group.memories.map((memory) => memory.id),
    seen: group.updatedAt.toISOString(),
  }));
  return { groups: items, suggestions: suggestGroups(vehicles.filter((vehicle) => !vehicle.isArchived), items) };
}

/** Models with two cars or more on the road that no group covers yet. The
 *  owner says yes to each; nothing is grouped by itself. */
export function suggestGroups(vehicles: VehicleFacts[], groups: Array<Pick<GroupItem, "brand" | "model">>) {
  const key = (brand: string, model: string) => `${brand.trim().toLowerCase()}\n${model.trim().toLowerCase()}`;
  const taken = new Set(groups.filter((group) => group.brand && group.model).map((group) => key(group.brand!, group.model!)));
  const models = new Map<string, VehicleFacts[]>();
  for (const vehicle of vehicles) {
    if (!vehicle.brand.trim() || !vehicle.model.trim()) continue;
    const id = key(vehicle.brand, vehicle.model);
    if (!taken.has(id)) models.set(id, [...(models.get(id) ?? []), vehicle]);
  }
  return [...models.values()]
    .filter((cars) => cars.length >= 2)
    .sort((a, b) => b.length - a.length)
    .map((cars) => ({
      name: `${cars[0].brand.trim()} ${cars[0].model.trim()}`,
      brand: cars[0].brand.trim(),
      model: cars[0].model.trim(),
      count: cars.length,
      years: [Math.min(...cars.map((car) => car.year)), Math.max(...cars.map((car) => car.year))] as [number, number],
    }));
}

export type GroupInput = {
  id?: string | null;
  /** GroupItem.seen; needed to change a group. */
  seen?: string | null;
  name: string;
  brand?: string | null;
  model?: string | null;
  yearFrom?: number | null;
  yearTo?: number | null;
  vehicleIds: string[];
};

export async function saveGroup(tx: Tx, workspaceId: string, input: GroupInput, actor: MemoryActor) {
  const vehicleIds = [...new Set(input.vehicleIds)];
  // Its name is read by the AI and by agents, like any other entry.
  const forbidden = await forbiddenHere(tx, workspaceId, input.name);
  if (forbidden) return { ok: false as const, error: forbidden };
  if (vehicleIds.length > 0) {
    const owned = await tx.vehicle.count({ where: { workspaceId, id: { in: vehicleIds } } });
    if (owned !== vehicleIds.length) return { ok: false as const, error: "VEHICLE_NOT_FOUND" };
  }
  const namesake = await tx.vehicleGroup.findFirst({
    where: { workspaceId, archivedAt: null, name: input.name, ...(input.id ? { id: { not: input.id } } : {}) },
    select: { id: true },
  });
  if (namesake) return { ok: false as const, error: "NAME_TAKEN" };
  const data = {
    name: input.name,
    brand: input.brand ?? null,
    model: input.model ?? null,
    yearFrom: input.yearFrom ?? null,
    yearTo: input.yearTo ?? null,
  };
  if (input.id) {
    const group = await tx.vehicleGroup.findFirst({ where: { id: input.id, workspaceId, archivedAt: null }, select: { id: true, updatedAt: true } });
    if (!group) return { ok: false as const, error: "NOT_FOUND" };
    if (group.updatedAt.toISOString() !== input.seen) return { ok: false as const, error: "VERSION_CONFLICT" };
    await tx.vehicleGroupMember.deleteMany({ where: { groupId: group.id } });
    await tx.vehicleGroup.update({
      where: { id: group.id },
      data: { ...data, members: { create: vehicleIds.map((vehicleId) => ({ vehicleId })) } },
    });
    // What was suggested for the cars it had may not suit the ones it has.
    const waiting = await tx.memory.findMany({
      where: { workspaceId, groupId: group.id, status: "pending", source: "system", proposal: "update", deletedAt: null },
      select: { id: true },
    });
    for (const item of waiting) await deleteMemory(tx, workspaceId, item.id, WITHDRAWN);
    await suggestGroupFor(tx, workspaceId, group.id, actor);
    return { ok: true as const, id: group.id };
  }
  const group = await tx.vehicleGroup.create({
    data: { workspaceId, ...data, createdBy: actor.name.slice(0, 120), members: { create: vehicleIds.map((vehicleId) => ({ vehicleId })) } },
    select: { id: true },
  });
  await suggestGroupFor(tx, workspaceId, group.id, actor);
  return { ok: true as const, id: group.id };
}

/** Who puts away a suggestion that no longer fits: not the owner. */
const WITHDRAWN: MemoryActor = { name: "TATO", source: "system" };

/** Entries written for exactly the cars of a group: suggest they be
 *  the group's, so that a car added to it later has them too. */
async function suggestGroupFor(tx: Tx, workspaceId: string, groupId: string, actor: MemoryActor) {
  const group = await tx.vehicleGroup.findUniqueOrThrow({ where: { id: groupId }, include: { members: { select: { vehicleId: true } } } });
  const vehicles = await tx.vehicle.findMany({ where: { workspaceId }, select: { id: true, brand: true, model: true, year: true, isArchived: true } });
  // An archived car is no longer listed anywhere, so an entry that leaves
  // it out still means the whole group.
  const current = new Set(vehicles.filter((vehicle) => !vehicle.isArchived).map((vehicle) => vehicle.id));
  const covers = groupVehicleIds(group, vehicles);
  const cars = covers.filter((id) => current.has(id));
  if (cars.length < 2) return;
  const entries = await tx.memory.findMany({ where: { workspaceId, scope: "vehicles", status: "active", deletedAt: null }, include: memoryInclude });
  // Turned down for this group once is enough.
  const refused = await tx.memory.findMany({
    where: { workspaceId, groupId, source: "system", proposal: "update", deletedAt: { not: null }, deletedBy: { not: WITHDRAWN.name } },
    select: { targetId: true },
  });
  for (const entry of entries) {
    if (refused.some((item) => item.targetId === entry.id)) continue;
    const listed = entry.vehicles.map((item) => item.vehicleId);
    if (!cars.every((id) => listed.includes(id)) || !listed.every((id) => covers.includes(id))) continue;
    await proposeMemory(
      tx,
      workspaceId,
      {
        action: "update",
        targetId: entry.id,
        fields: { ...fieldsOf(entry), scope: "group", groupId, vehicleIds: [], basis: [entry.basis, `这条的车和车组「${group.name}」一样，改用车组后，以后加进来的同款车也适用。`].filter(Boolean).join(" ").slice(0, MEMORY_LIMITS.basis) },
      },
      { name: actor.name, source: "system" },
    );
  }
}

/** Retire a group. What was written for it goes to the trash with it: it
 *  has no cars any more, and must not find others. `memories` are the ones
 *  the person was shown. */
export async function retireGroup(
  tx: Tx,
  workspaceId: string,
  { id, seen, memories: told }: { id: string; seen: string; memories: string[] },
  actor: MemoryActor,
) {
  const group = await tx.vehicleGroup.findFirst({ where: { id, workspaceId, archivedAt: null }, select: { id: true, updatedAt: true } });
  if (!group) return { ok: false as const, error: "NOT_FOUND" };
  const memories = await tx.memory.findMany({ where: { workspaceId, groupId: id, deletedAt: null }, select: { id: true } });
  const same = memories.map((memory) => memory.id).sort().join() === [...told].sort().join();
  if (group.updatedAt.toISOString() !== seen || !same) return { ok: false as const, error: "VERSION_CONFLICT" };
  for (const memory of memories) await deleteMemory(tx, workspaceId, memory.id, actor);
  await tx.vehicleGroup.update({ where: { id }, data: { archivedAt: new Date() } });
  return { ok: true as const, trashed: memories.length };
}

/** Scheduled messages and trips' pickup information that use an entry, so
 *  whoever deletes it knows what stops. */
export async function usesOf(workspaceId: string, id: string) {
  const [rules, trips] = await Promise.all([
    prisma.messageRule.findMany({ where: { workspaceId, templateId: id, enabled: true }, select: { name: true } }),
    prisma.orderPickupInfo.count({ where: { workspaceId, templateId: id, sentAt: null, order: { isArchived: false, returnDatetime: { gte: new Date() } } } }),
  ]);
  return { rules: rules.map((rule) => rule.name), trips };
}
