import "server-only";

import { kimiExtractJson } from "@/lib/kimi";
import { forbiddenInMemory, groupVehicleIds, MEMORY_LIMITS, TO_FILL, type MemoryFields } from "@/lib/memory";
import { BASE_DAYS, findPassages, keptAlready, passageBasis, withoutWayIn, type Passage, type SentMessage } from "@/lib/memory-base";
import { libraryReader, proposeMemory, withLibraryLock, type MemoryActor, type Tx } from "@/lib/memory-server";
import { prisma } from "@/lib/prisma";

/**
 * Suggest a first library from what was sent in the last two months. Every
 * entry waits for the owner; nothing here changes what the AI reads.
 */

const MESSAGES_READ = 20_000;
/** Passages named in one call: one model call, inside a request's time. */
const BATCH = 8;

export type Description = { title: string; triggers: string[]; skip: boolean };

const DESCRIBE_SYSTEM = [
  "You help a car-rental host (Turo) file the messages they send again and again.",
  "For each numbered message return:",
  '- "title": what it is about, in Simplified Chinese, at most 12 characters, e.g. YVR 取车说明, 还车步骤, 驾照提醒. Go by what it says and by when it is sent; do not guess at what is left out.',
  '- "triggers": 3-4 short questions a guest would ask that this answers, all in English but the last, which is in Chinese. No names, numbers, places or dates.',
  '- "skip": true only when no other guest could use it: small talk, thanks, a request for a review, an address or a link with nothing said about it, or one guest\'s own case.',
  "[about getting in] stands for a sentence about keys, locks or codes.",
  "{{...}} and [待填：...] are blanks. Do not guess what goes in them.",
  'Return ONLY JSON: {"items":[{"i":<number>,"title":"...","triggers":["..."],"skip":false}]} with one item per message.',
].join("\n");

const WHEN = { before_pickup: "before the pickup", during: "during the trip", after_return: "after the return" } as const;

/** What the model is shown: the host's passages, already without anything of
 *  one trip's. Sentences about getting in stay here, and so do guests' words. */
export function describePrompt(passages: Passage[]) {
  const when = (passage: Passage) => (passage.stages.length === 0 ? "at any time" : passage.stages.map((stage) => WHEN[stage]).join(" or "));
  return passages.map((passage, index) => `[${index + 1}] (sent ${when(passage)})\n${withoutWayIn(passage.content)}`).join("\n\n");
}

/** The model's answer, checked: one description per passage, or null for
 *  one it left out. */
export function readDescriptions(data: unknown, count: number): Array<Description | null> {
  const items = (data as { items?: unknown })?.items;
  const found = new Map<number, Description>();
  for (const item of Array.isArray(items) ? items : []) {
    const value = (item ?? {}) as Record<string, unknown>;
    const title = typeof value.title === "string" ? value.title.trim().slice(0, 40) : "";
    if (typeof value.i !== "number" || !title || forbiddenInMemory(title)) continue;
    const triggers = (Array.isArray(value.triggers) ? value.triggers : [])
      .filter((line): line is string => typeof line === "string")
      .map((line) => line.trim())
      .filter((line) => line && line.length <= 120 && !line.includes(TO_FILL) && !/\d{3}/.test(line) && !forbiddenInMemory(line))
      .slice(0, 4);
    found.set(value.i, { title, triggers, skip: value.skip === true });
  }
  return Array.from({ length: count }, (_, index) => found.get(index + 1) ?? null);
}

async function describeWithModel(passages: Passage[]) {
  const result = await kimiExtractJson<unknown>({
    system: DESCRIBE_SYSTEM,
    user: describePrompt(passages),
    maxTokens: 2500,
    timeoutMs: 90_000,
  });
  return result.ok ? readDescriptions(result.data, passages.length) : null;
}

/** What was sent in the window, each with the trip it was sent on and what
 *  the guest had said just before. */
export async function loadSent(workspaceId: string, until: Date): Promise<SentMessage[]> {
  const rows = await prisma.turoConversationMessage.findMany({
    where: { workspaceId, sentAt: { gte: new Date(until.getTime() - BASE_DAYS * 86_400_000), lte: until }, createdAt: { lte: until } },
    // The newest, should there be more than are read; with a tie-breaker,
    // since times are to the minute.
    orderBy: [{ sentAt: "desc" }, { createdAt: "desc" }, { id: "desc" }],
    take: MESSAGES_READ,
    select: { reservationId: true, direction: true, body: true, sentAt: true },
  });
  const orders = await prisma.order.findMany({
    where: { workspaceId, isArchived: false, externalOrderId: { in: [...new Set(rows.map((row) => row.reservationId))] } },
    select: {
      externalOrderId: true,
      renterName: true,
      pickupDatetime: true,
      returnDatetime: true,
      pickupLocation: true,
      returnLocation: true,
      vehicle: { select: { id: true, plateNumber: true, brand: true, model: true, pickupPassword: true } },
      pickupInfo: { select: { lockboxCode: true } },
    },
  });
  const trips = new Map(
    orders.map((order) => [
      order.externalOrderId!,
      {
        pickup: order.pickupDatetime,
        return: order.returnDatetime,
        guest: order.renterName,
        codes: [order.vehicle?.pickupPassword, order.pickupInfo?.lockboxCode],
        vehicle: order.vehicle,
        pickupLocation: order.pickupLocation,
        returnLocation: order.returnLocation,
      },
    ]),
  );
  const asked = new Set<string>();
  const sent: SentMessage[] = [];
  for (const row of rows.reverse()) {
    if (row.direction === "inbound") {
      asked.add(row.reservationId);
      continue;
    }
    sent.push({
      reservationId: row.reservationId,
      body: row.body,
      sentAt: row.sentAt,
      asked: asked.has(row.reservationId),
      trip: trips.get(row.reservationId) ?? null,
    });
    asked.delete(row.reservationId);
  }
  return sent;
}

/** What the library holds, and every passage suggested before, as it was
 *  then: turned down, or confirmed in other words, it does not come back. */
async function loadKept(workspaceId: string, db: Tx = prisma) {
  const [entries, suggested] = await Promise.all([
    db.memory.findMany({ where: { workspaceId, proposal: null, deletedAt: null }, select: { content: true, source: true, status: true } }),
    db.memoryRevision.findMany({ where: { workspaceId, version: 1, memory: { source: "history" } }, select: { snapshot: true } }),
  ]);
  return keptAlready([
    ...entries.map((entry) => ({ content: entry.content, suggested: entry.source === "history" })),
    ...suggested.map((revision) => ({ content: String((revision.snapshot as { content?: unknown }).content ?? ""), suggested: true })),
  ]);
}

/** The start of the text, for one the model gave no title. */
const ownTitle = (content: string) => content.replace(/\{\{[^{}]*\}\}|\[待填[^\]]*\]/g, " ").replace(/\s+/g, " ").trim().slice(0, 30);

const vancouverDay = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Vancouver", year: "numeric", month: "2-digit", day: "2-digit" });

/**
 * One helping of it: the next few passages from `cursor` on that are not in
 * the library, put before the owner. `until` fixes what history is read, so
 * the list is the same from one call to the next; `next` is null at the end.
 */
export async function suggestBase(input: {
  workspaceId: string;
  until: Date;
  cursor: number;
  actor: MemoryActor;
  describe?: (passages: Passage[]) => Promise<Array<Description | null> | null>;
}) {
  const { workspaceId, until, actor } = input;
  // Asked before anything goes to the model, and again before it is kept.
  if ((await libraryReader(workspaceId)) !== "memory") return { ok: false as const, error: "NOT_ENABLED" as const };
  const [sent, vehicles, kept] = await Promise.all([
    loadSent(workspaceId, until),
    prisma.vehicle.findMany({ where: { workspaceId }, select: { id: true, brand: true, model: true, year: true, isArchived: true } }),
    loadKept(workspaceId),
  ]);
  const passages = findPassages(sent, vehicles.filter((vehicle) => !vehicle.isArchived));

  const batch: Passage[] = [];
  let next = input.cursor;
  for (; next < passages.length && batch.length < BATCH; next += 1) {
    if (!kept(passages[next].content)) batch.push(passages[next]);
  }
  const described = batch.length > 0 ? await (input.describe ?? describeWithModel)(batch) : [];
  if (!described) return { ok: false as const, error: "SUGGEST_FAILED" };

  const sameCars = (a: string[], b: string[]) => a.length === b.length && a.every((id) => b.includes(id));
  let added = 0;
  const saved = await withLibraryLock(workspaceId, async (tx, reader) => {
    if (reader !== "memory") return "NOT_ENABLED" as const;
    // Asked again under the lock: someone else may have pressed too.
    const taken = await loadKept(workspaceId, tx);
    const groups = await tx.vehicleGroup.findMany({ where: { workspaceId, archivedAt: null }, include: { members: { select: { vehicleId: true } } } });
    for (const [index, passage] of batch.entries()) {
      // One the model left out of its answer is still shown to the owner.
      const about = described[index] ?? { title: ownTitle(passage.content), triggers: [], skip: false };
      if (about.skip || passage.content.length > MEMORY_LIMITS.content || taken(passage.content)) continue;
      const group = passage.vehicleIds && groups.find((item) => sameCars(groupVehicleIds(item, vehicles.filter((vehicle) => !vehicle.isArchived)), passage.vehicleIds!));
      const fields: MemoryFields = {
        scope: group ? "group" : passage.vehicleIds ? "vehicles" : "fleet",
        groupId: group ? group.id : null,
        vehicleIds: group ? [] : (passage.vehicleIds ?? []),
        kind: passage.kind,
        title: about.title,
        content: passage.content,
        triggers: about.triggers,
        stages: passage.stages,
        locations: passage.locations,
        locationRole: passage.locationRole,
        validFrom: null,
        validUntil: null,
        audience: "all",
        aiEnabled: true,
        locked: false,
        overridesId: null,
        basis: passageBasis(passage, (date) => vancouverDay.format(date)),
      };
      // Refused, for a number that is some guest's or a code: left out, not
      // worth stopping the rest for.
      const made = await proposeMemory(tx, workspaceId, { action: "create", fields }, actor);
      if (made.ok) added += 1;
      else if (made.error === "LIBRARY_FULL") return made.error;
    }
    return null;
  });
  if (saved) return { ok: false as const, error: saved };
  return { ok: true as const, total: passages.length, next: next < passages.length ? next : null, added };
}
