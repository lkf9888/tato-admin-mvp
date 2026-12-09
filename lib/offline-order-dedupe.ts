import type { Prisma } from "@prisma/client";
import { OrderSource } from "@prisma/client";

/**
 * A double click (or a retried request) on "create offline order" used to
 * make two identical trips: the button's disabled state only lands on the
 * next render, so a second click in the same frame still submitted. Both
 * create paths now return the trip the first request made when the same
 * workspace sends the very same trip -- every field equal -- within this
 * window. Anything typed differently (a phone, a price, a contract number)
 * is a new trip, saved as usual: overlapping trips are allowed.
 */
export const OFFLINE_ORDER_DEDUPE_MS = 30_000;

type Candidate = {
  vehicleId: string;
  renterName: string;
  pickupDatetime: Date;
  returnDatetime: Date;
  /** Every other field the create form sends, compared as given (null and "" alike). */
  [field: string]: unknown;
};

/**
 * Every other field either create path can set. A field a path does not
 * send counts as empty, so a trip made on the orders page with a contract
 * number is never mistaken for a bare one made from the calendar.
 */
const COMPARED_FIELDS = [
  "renterPhone",
  "totalPrice",
  "depositAmount",
  "status",
  "pickupLocation",
  "returnLocation",
  "paymentMethod",
  "contractNumber",
  "notes",
] as const;

function sameName(a: string, b: string) {
  return a.trim().replace(/\s+/g, " ").toLowerCase() === b.trim().replace(/\s+/g, " ").toLowerCase();
}

function sameValue(a: unknown, b: unknown) {
  const norm = (value: unknown) =>
    value instanceof Date ? value.getTime() : value === "" || value === undefined ? null : value;
  return norm(a) === norm(b);
}

/**
 * Whether `existing` (made at `createdAt`) is the same trip as `incoming`,
 * made moments ago: same car, renter and times, and every other field the
 * create paths set equal, a missing one counting as empty. Pure.
 */
export function isRepeatOfflineOrder(
  existing: Record<string, unknown> & { createdAt: Date; vehicleId: string; renterName: string; pickupDatetime: Date; returnDatetime: Date },
  incoming: Candidate,
  now: Date,
): boolean {
  if (now.getTime() - existing.createdAt.getTime() > OFFLINE_ORDER_DEDUPE_MS) return false;
  if (existing.vehicleId !== incoming.vehicleId) return false;
  if (!sameName(existing.renterName, incoming.renterName)) return false;
  if (existing.pickupDatetime.getTime() !== incoming.pickupDatetime.getTime()) return false;
  if (existing.returnDatetime.getTime() !== incoming.returnDatetime.getTime()) return false;
  return COMPARED_FIELDS.every((field) => sameValue(existing[field], incoming[field]));
}

/** The `where` for the offline trips a workspace made on this car in the window. */
export function recentOfflineOrdersWhere(workspaceId: string, vehicleId: string, now: Date): Prisma.OrderWhereInput {
  return {
    workspaceId,
    vehicleId,
    source: OrderSource.offline,
    isArchived: false,
    createdAt: { gte: new Date(now.getTime() - OFFLINE_ORDER_DEDUPE_MS) },
  };
}

const queues = new Map<string, Promise<unknown>>();

/**
 * Run one workspace's offline-order creates one at a time, so two requests
 * sent together cannot both pass the repeat check. The app runs as a single
 * container on SQLite, so an in-process queue covers every request.
 */
export async function serializeOfflineOrderCreate<T>(workspaceId: string, run: () => Promise<T>): Promise<T> {
  const previous = queues.get(workspaceId) ?? Promise.resolve();
  const next = previous.catch(() => undefined).then(run);
  queues.set(workspaceId, next);
  try {
    return await next;
  } finally {
    if (queues.get(workspaceId) === next) queues.delete(workspaceId);
  }
}
