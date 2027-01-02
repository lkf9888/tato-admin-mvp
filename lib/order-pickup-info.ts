import "server-only";

import { createHash } from "crypto";

import { OrderStatus } from "@prisma/client";
import { z } from "zod";

import { fitsTrip } from "@/lib/message-knowledge";
import { findKnowledge, loadLibrary, maySend } from "@/lib/message-knowledge-server";
import { renderTemplate } from "@/lib/message-placeholders";
import { CAR_CHANGED, lockOrder } from "@/lib/order-vehicle-change";
import { logActivity } from "@/lib/orders";
import { prisma } from "@/lib/prisma";

/**
 * A trip's pickup information: the message that lets a guest collect the
 * car with nobody there -- where it is parked, where the lockbox is, the
 * code. Staff prepare it on the trip; the phone assistant sends it from
 * Turo once the guest has uploaded their licence, which is how a 5 a.m.
 * pickup goes ahead without someone awake to send it.
 *
 * The text is one of the message templates, filled from the trip. The
 * spot and the way in are the order's handover fields (`{{pickup_spot}}`,
 * `{{handover_note}}`), the code is this trip's own (`{{pickup_code}}`):
 * codes change every trip, so the car's standing code is not used here.
 *
 * Ready is a person's decision about one exact text. Marking ready stores
 * the hash of what they saw; whenever the text it would now produce is
 * different -- a moved pickup time, a new spot, another template, another
 * code -- the info reads as a draft again, so nothing sends that nobody
 * looked at. Another car does the same even when the text names none
 * (lib/order-vehicle-change.ts).
 *
 * The code goes to the phone assistant and on to the guest, and nowhere
 * else: not into the activity log, not into a notification.
 */

/** Turo's message box takes more, but a pickup note this long is a mistake. */
export const PICKUP_MESSAGE_MAX = 2000;

const hashText = (text: string) => createHash("sha256").update(text, "utf8").digest("hex");

const pickupOrderSelect = {
  id: true,
  workspaceId: true,
  vehicleId: true,
  externalOrderId: true,
  isArchived: true,
  renterName: true,
  pickupDatetime: true,
  returnDatetime: true,
  pickupLocation: true,
  returnLocation: true,
  pickupSpot: true,
  returnSpot: true,
  handoverNote: true,
  vehicle: { select: { brand: true, model: true, year: true, plateNumber: true } },
  pickupInfo: true,
} as const;

type PickupOrder = NonNullable<Awaited<ReturnType<typeof findPickupOrder>>>;

function findPickupOrder(workspaceId: string, orderId: string, vehicleIds?: string[] | null) {
  return prisma.order.findFirst({
    where: { id: orderId, workspaceId, ...(vehicleIds ? { vehicleId: { in: vehicleIds } } : {}) },
    select: pickupOrderSelect,
  });
}

/** The chosen template, while it is still one this trip may use: a car
 *  swapped or an address moved since can make it another car's directions. */
async function loadTemplate(order: PickupOrder, templateId: string | null | undefined) {
  if (!templateId) return null;
  const { reader, entries: [entry] } = await findKnowledge(order.workspaceId!, [templateId]);
  return entry?.kind === "reply" && maySend(reader, entry, order) ? entry : null;
}

/** Fill the template from the trip, with this trip's code. */
function renderFor(order: PickupOrder, content: string, lockboxCode: string | null) {
  return renderTemplate(content, {
    guest: order.renterName,
    car: order.vehicle ? `${order.vehicle.brand} ${order.vehicle.model} ${order.vehicle.year}` : null,
    plate: order.vehicle?.plateNumber ?? null,
    pickup: order.pickupDatetime,
    return: order.returnDatetime,
    pickupLocation: order.pickupLocation,
    returnLocation: order.returnLocation,
    pickupSpot: order.pickupSpot,
    returnSpot: order.returnSpot,
    handoverNote: order.handoverNote,
    reservation: order.externalOrderId,
    pickupCode: lockboxCode,
  });
}

export type PickupInfoState = {
  /** The car this text is for; comes back with "ready". */
  vehicleId: string;
  templateId: string | null;
  templateLabel: string | null;
  lockboxCode: string | null;
  /** The filled text, placeholders it could not fill left as written. */
  message: string | null;
  missing: string[];
  tooLong: boolean;
  status: "none" | "draft" | "ready";
  /** Marked ready once, but the text has changed since. */
  changedSinceReady: boolean;
  /** The trip moved to another car since: spots emptied, the code to check. */
  carChanged: boolean;
  readyAt: Date | null;
  readyBy: string | null;
  /** sha256 of `message`: what staff confirm they saw when marking ready. */
  messageHash: string | null;
  sentAt: Date | null;
  sentLicense: string | null;
  sentChannel: string | null;
  /** What was sent is not what the text says now: edited after sending,
   *  or sent from a version read before an edit. */
  sentDiffers: boolean;
};

/** Anything still in double braces after filling: a placeholder the
 *  renderer does not know ({{PickupSpot}}), or braces typed into a filled
 *  field. Either way the guest would read raw braces. */
const LEFTOVER = /\{\{[^{}]*\}\}/g;

async function stateFor(order: PickupOrder): Promise<PickupInfoState> {
  const info = order.pickupInfo;
  const template = await loadTemplate(order, info?.templateId);
  const rendered = template ? renderFor(order, template.content, info?.lockboxCode ?? null) : null;
  const message = rendered?.text ?? null;
  const missing = rendered?.missing ?? [];
  if (info && !info.lockboxCode && !missing.includes("pickup_code")) missing.push("pickup_code");
  for (const token of message?.match(LEFTOVER) ?? []) {
    const name = token.slice(2, -2).trim();
    if (!missing.includes(name)) missing.push(name);
  }
  const tooLong = Boolean(message && message.length > PICKUP_MESSAGE_MAX);
  const messageHash = message ? hashText(message) : null;
  const carChanged = info?.readyHash === CAR_CHANGED;
  const matchesReady = Boolean(info?.readyHash && messageHash === info.readyHash);
  const ready = matchesReady && missing.length === 0 && !tooLong;
  return {
    vehicleId: order.vehicleId,
    templateId: template?.id ?? null,
    templateLabel: template?.label ?? null,
    lockboxCode: info?.lockboxCode ?? null,
    message,
    missing,
    tooLong,
    status: !info ? "none" : ready ? "ready" : "draft",
    changedSinceReady: Boolean(info?.readyHash) && !ready && !carChanged,
    carChanged,
    readyAt: ready ? (info?.readyAt ?? null) : null,
    readyBy: ready ? (info?.readyBy ?? null) : null,
    messageHash,
    sentAt: info?.sentAt ?? null,
    sentLicense: info?.sentLicense ?? null,
    sentChannel: info?.sentChannel ?? null,
    sentDiffers: Boolean(info?.sentAt && (carChanged || (info.sentHash && info.sentHash !== messageHash))),
  };
}

/** The templates a pickup message can be made from: whole replies that
 *  apply to this trip's car and addresses. */
export async function listPickupTemplates(
  workspaceId: string,
  trip: { vehicleId: string | null; pickupLocation: string | null; returnLocation: string | null },
) {
  const { reader, entries } = await loadLibrary(workspaceId);
  // The old library goes by the car alone, as it did.
  const suits = (entry: (typeof entries)[number]) =>
    reader === "memory" ? fitsTrip(entry, trip) : !entry.vehicleIds || (trip.vehicleId !== null && entry.vehicleIds.includes(trip.vehicleId));
  return entries
    .filter((entry) => entry.kind === "reply" && suits(entry))
    .sort((a, b) => a.label.localeCompare(b.label))
    .map((row) => ({
      id: row.id,
      label: row.label,
      /** Shown first in the list: it asks for the code. */
      usesCode: /\{\{\s*pickup_code\s*\}\}/.test(row.content),
    }));
}

export async function getOrderPickupInfo(workspaceId: string, orderId: string, vehicleIds?: string[] | null) {
  const order = await findPickupOrder(workspaceId, orderId, vehicleIds);
  if (!order) return null;
  return { order, state: await stateFor(order) };
}

export const pickupInfoInputSchema = z.object({
  templateId: z.string().trim().max(64).nullable().optional(),
  lockboxCode: z
    .string()
    .trim()
    .max(64)
    .nullable()
    .optional()
    .transform((value) => (value === undefined ? undefined : value || null)),
  /** true: mark this exact text ready; false: back to draft. */
  ready: z.boolean().optional(),
  /** With ready: the messageHash of the preview the person looked at.
   *  Ready is refused unless the text it would now be is that text --
   *  another template, a code typed but not yet previewed, or someone
   *  else's edit in between all make a different text. */
  previewHash: z.string().trim().max(128).optional(),
  /** The car the page showed: what was typed or approved is for that one. */
  vehicleId: z.string().trim().max(64).optional(),
});

export type PickupInfoInput = z.infer<typeof pickupInfoInputSchema>;

export type SavePickupResult =
  | { ok: true; state: PickupInfoState }
  | {
      ok: false;
      error: "NOT_FOUND" | "TEMPLATE_NOT_FOUND" | "NOT_READY" | "PREVIEW_CHANGED";
      state?: PickupInfoState;
    };

/**
 * Save the template and code, and mark ready or draft. Ready is refused
 * unless the text is complete: no placeholder left, a code, within the
 * length -- the same test the assistant's read applies.
 */
export async function saveOrderPickupInfo(input: {
  workspaceId: string;
  orderId: string;
  vehicleIds?: string[] | null;
  actor: string;
  data: PickupInfoInput;
}): Promise<SavePickupResult> {
  const order = await findPickupOrder(input.workspaceId, input.orderId, input.vehicleIds);
  if (!order) return { ok: false, error: "NOT_FOUND" };
  if (input.data.ready === undefined && input.data.templateId && !(await loadTemplate(order, input.data.templateId))) {
    return { ok: false, error: "TEMPLATE_NOT_FOUND" };
  }

  // The text is only as true as the car it was made for, so the trip is
  // held while it is written and its car compared once more.
  const { ready } = input.data;
  const fields = { templateId: input.data.templateId, lockboxCode: input.data.lockboxCode };
  if (ready === true) {
    const state = await stateFor(order);
    const incomplete = !state.message || state.missing.length > 0 || state.tooLong;
    // The preview must be of this text and this car: a text that names no
    // car reads the same for the next one. A page from before the trip
    // moved says the old car, or (older still) says none.
    const sameCar = input.data.vehicleId ? input.data.vehicleId === order.vehicleId : !state.carChanged;
    if (incomplete || !sameCar || !input.data.previewHash || input.data.previewHash !== state.messageHash) {
      return { ok: false, error: incomplete ? "NOT_READY" : "PREVIEW_CHANGED", state };
    }
    const marked = await prisma.$transaction(async (tx) => {
      await lockOrder(tx, order.id);
      const now = await tx.order.findUniqueOrThrow({ where: { id: order.id }, select: { vehicleId: true } });
      if (now.vehicleId !== order.vehicleId) return false;
      // Only the decision: the template and code stay what is stored, so a
      // colleague's edit in between makes another text and another draft.
      await tx.orderPickupInfo.updateMany({
        where: { orderId: order.id },
        data: { readyHash: state.messageHash, readyAt: new Date(), readyBy: input.actor },
      });
      return true;
    });
    if (!marked) {
      const moved = await findPickupOrder(input.workspaceId, input.orderId, input.vehicleIds);
      return moved ? { ok: false, error: "PREVIEW_CHANGED", state: await stateFor(moved) } : { ok: false, error: "NOT_FOUND" };
    }
  } else if (ready === false) {
    await prisma.orderPickupInfo.updateMany({
      where: { orderId: order.id, readyHash: { not: CAR_CHANGED } },
      data: { readyHash: null, readyAt: null, readyBy: null },
    });
  } else {
    // What was marked ready is left alone: it holds only for its own text,
    // and writing it back here could undo a car change made meanwhile.
    // A code typed for the car the trip had before is refused.
    const kept = await prisma.$transaction(async (tx) => {
      await lockOrder(tx, order.id);
      const now = await tx.order.findUniqueOrThrow({ where: { id: order.id }, select: { vehicleId: true } });
      if (input.data.vehicleId && now.vehicleId !== input.data.vehicleId) return false;
      await tx.orderPickupInfo.upsert({
        where: { orderId: order.id },
        create: { workspaceId: input.workspaceId, orderId: order.id, ...fields },
        update: fields,
      });
      return true;
    });
    if (!kept) {
      const moved = await findPickupOrder(input.workspaceId, input.orderId, input.vehicleIds);
      return moved ? { ok: false, error: "PREVIEW_CHANGED", state: await stateFor(moved) } : { ok: false, error: "NOT_FOUND" };
    }
  }

  if (input.data.ready !== undefined) {
    // What happened, never what it says: the text carries the code.
    await logActivity({
      workspaceId: input.workspaceId,
      actor: input.actor,
      action: input.data.ready ? "pickup_info_ready" : "pickup_info_unready",
      entityType: "Order",
      entityId: order.id,
      metadata: { reservationId: order.externalOrderId },
    });
  }

  const saved = await findPickupOrder(input.workspaceId, input.orderId, input.vehicleIds);
  return saved ? { ok: true, state: await stateFor(saved) } : { ok: false, error: "NOT_FOUND" };
}

/**
 * The live trip for each reservation. A deleted (archived) or cancelled
 * trip never answers, even when it is the only one with pickup info: a
 * code must not go out for a trip that is not happening.
 */
async function ordersForReservations(workspaceId: string, reservationIds: string[]) {
  const orders = await prisma.order.findMany({
    where: {
      workspaceId,
      externalOrderId: { in: reservationIds },
      isArchived: false,
      status: { not: OrderStatus.cancelled },
    },
    select: pickupOrderSelect,
    orderBy: { createdAt: "asc" },
  });
  const byReservation = new Map<string, PickupOrder>();
  for (const order of orders) {
    if (order.externalOrderId && !byReservation.has(order.externalOrderId)) byReservation.set(order.externalOrderId, order);
  }
  return byReservation;
}

/**
 * For the phone assistant: each asked-for reservation that has pickup
 * info, with the full text only when it is ready -- a draft's text may
 * still hold a `{{placeholder}}` and must not reach a guest.
 */
export async function readPickupInfoForAgent(workspaceId: string, reservationIds: string[]) {
  const byReservation = await ordersForReservations(workspaceId, reservationIds);
  const rows = [];
  for (const reservationId of reservationIds) {
    const order = byReservation.get(reservationId);
    if (!order?.pickupInfo) continue;
    const state = await stateFor(order);
    rows.push({
      reservationId,
      status: state.status === "ready" ? ("ready" as const) : ("draft" as const),
      message: state.status === "ready" ? state.message : null,
      /** Send it back with /sent, so TATO knows which text went out. */
      hash: state.status === "ready" ? state.messageHash : null,
      updatedAt: order.pickupInfo.updatedAt,
      sentAt: order.pickupInfo.sentAt,
    });
  }
  return rows;
}

export const pickupSentSchema = z.object({
  reservationId: z.string().trim().min(1).max(40),
  sentAt: z
    .string()
    .trim()
    .refine((value) => !Number.isNaN(Date.parse(value)), "not a date")
    .transform((value) => new Date(value)),
  license: z.enum(["confirmed", "uploaded"]),
  channel: z.string().trim().min(1).max(20).default("turo"),
  /** The `hash` the GET gave with the text that was sent. Optional for
   *  callers written before it existed. */
  messageHash: z.string().trim().max(128).optional(),
});

/**
 * Record that the assistant sent it. Idempotent per reservation: the
 * first report stands, so a retry after a timeout changes nothing.
 */
export async function recordPickupInfoSent(
  workspaceId: string,
  input: z.infer<typeof pickupSentSchema>,
  actor: string,
) {
  const order = (await ordersForReservations(workspaceId, [input.reservationId])).get(input.reservationId);
  if (!order?.pickupInfo) return { ok: false as const, error: "NOT_FOUND" as const };
  // Conditional on sentAt still empty, so two reports racing each other
  // cannot both win: the second updates nothing and reads the first.
  const { count } = await prisma.orderPickupInfo.updateMany({
    where: { orderId: order.id, sentAt: null },
    data: {
      sentAt: input.sentAt,
      sentLicense: input.license,
      sentChannel: input.channel,
      // Which text went out, when the caller says. Without its hash TATO
      // cannot know -- the text may have changed between its read and its
      // report -- so it records nothing rather than guess.
      sentHash: input.messageHash ?? null,
    },
  });
  const saved = await prisma.orderPickupInfo.findUniqueOrThrow({ where: { orderId: order.id } });
  if (count === 0) return { ok: true as const, alreadySent: true, sentAt: saved.sentAt };
  await logActivity({
    workspaceId,
    actor,
    action: "pickup_info_sent",
    entityType: "Order",
    entityId: order.id,
    metadata: { reservationId: input.reservationId, license: input.license, channel: input.channel },
  });
  return { ok: true as const, alreadySent: false, sentAt: saved.sentAt };
}
