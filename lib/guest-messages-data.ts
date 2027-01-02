import "server-only";

import { loadGuestThreads } from "@/lib/guest-thread-state";
import { CAR_CHANGED } from "@/lib/order-vehicle-change";
import { prisma } from "@/lib/prisma";
import { classifyTuroSubject } from "@/lib/turo-subjects";
import { matchVehiclesForEmail } from "@/lib/turo-message-match";
import { getNetEarningFromFinancials, turoReservationUrl } from "@/lib/utils";
import { isPlateUnconfirmed } from "@/lib/vehicle-assignment";

/**
 * Why a message could not be filed against a trip.
 *
 * A guest notification carries no reservation id, so the trip is found
 * by name plus the car named in the subject. When that fails the page
 * used to say only "no trip matched", which is true and useless: the
 * operator cannot tell a car missing from the fleet from two cars of
 * the same model, and those want opposite actions -- add the vehicle,
 * or set a plate override.
 *
 * `noVehicleText` is the third case and a different problem again: the
 * subject named no car at all, so there was nothing to match on.
 */
type UnmatchedReason =
  | { kind: "noVehicleText" }
  | { kind: "noSuchVehicle"; vehicleText: string; nearest: string[] }
  | { kind: "severalVehicles"; vehicleText: string; count: number }
  | { kind: "noTripInWindow"; vehicleText: string };

type FleetVehicle = {
  id: string;
  brand: string;
  model: string;
  year: number;
  nickname: string;
  turoListingName: string | null;
  turoAccount: string | null;
  plateNumber: string;
};

function explainUnmatched(subject: string, fleet: FleetVehicle[]): UnmatchedReason | null {
  const parsed = classifyTuroSubject(subject);
  const vehicleText = parsed?.vehicleText?.trim();
  if (!vehicleText) return { kind: "noVehicleText" };

  const { matches } = matchVehiclesForEmail(vehicleText, fleet, parsed?.coHostAccount ?? null);
  if (matches.length === 0) {
    // "No car answers to that" is true and still leaves the operator
    // guessing, because the usual cause is a car that IS in the
    // fleet under a name that does not line up -- a trim word, a
    // different model spelling. Naming the closest rows turns it
    // into a thing they can look at and fix.
    const wanted = vehicleText.toLowerCase().split(/[^a-z0-9]+/i).filter(Boolean);
    const nearest = fleet
      .map((vehicle) => {
        const label = `${vehicle.year} ${vehicle.brand} ${vehicle.model}`;
        const tokens = new Set(
          `${vehicle.brand} ${vehicle.model} ${vehicle.nickname} ${vehicle.turoListingName ?? ""}`
            .toLowerCase()
            .split(/[^a-z0-9]+/)
            .filter(Boolean),
        );
        const shared = wanted.filter((token) => tokens.has(token)).length;
        return { label, plate: vehicle.plateNumber, shared };
      })
      // One shared word is a coincidence -- every Ford shares "ford".
      .filter((row) => row.shared >= 2)
      .sort((a, b) => b.shared - a.shared)
      .slice(0, 3)
      .map((row) => (row.plate ? `${row.plate} · ${row.label}` : row.label));

    return { kind: "noSuchVehicle", vehicleText, nearest };
  }
  if (matches.length > 1) {
    return { kind: "severalVehicles", vehicleText, count: matches.length };
  }
  // The car is known and unique, so the miss is on the trip side --
  // no booking for this guest on this car within the window.
  return { kind: "noTripInWindow", vehicleText };
}

/**
 * One page of the guest-messages screen, ready to send to the browser:
 * the conversations, the trips they matched and the recorded Turo
 * messages for those trips.
 *
 * The first page renders with the page; the rest come from
 * /api/messages/threads as the operator scrolls, in the same shape, and
 * the view joins them. `nextCursor` is null on the last page.
 */
export async function loadGuestMessagesPage(
  workspaceId: string,
  options: { cursor?: string | null; take?: number } = {},
) {
  // Needed to explain a thread with no trip. The system already knows
  // why it could not file one -- the subject named a car, and either
  // no vehicle in the fleet answers to it or several do.
  const fleet = await prisma.vehicle.findMany({
    where: { workspaceId },
    select: {
      id: true,
      brand: true,
      model: true,
      year: true,
      nickname: true,
      turoListingName: true,
      turoAccount: true,
      plateNumber: true,
    },
  });

  // Threads and which are already answered, from the same function the
  // nav badge counts with, so the two numbers cannot disagree.
  const { threads, scraped, reservationIds, answeredKeys, nextCursor } = await loadGuestThreads(
    workspaceId,
    options,
  );

  // Trips for the threads that matched one, fetched in a single query
  // rather than per thread.
  const orderIds = threads.map((thread) => thread.orderId).filter((id): id is string => !!id);
  const orders = orderIds.length
    ? await prisma.order.findMany({
        where: { id: { in: orderIds }, workspaceId },
        select: {
          id: true,
          renterName: true,
          pickupDatetime: true,
          returnDatetime: true,
          pickupLocation: true,
          returnLocation: true,
          pickupSpot: true,
          returnSpot: true,
          handoverNote: true,
          renterPhone: true,
          externalOrderId: true,
          status: true,
          totalPrice: true,
          sourceMetadata: true,
          source: true,
          importBatchId: true,
          vehicle: { select: { brand: true, model: true, year: true, plateNumber: true, pickupPassword: true } },
          pickupInfo: { select: { lockboxCode: true, readyHash: true } },
        },
      })
    : [];

  return {
    // Keyed by reservation, which is how Turo threads a conversation. A
    // thread reaches it through its matched trip's externalOrderId;
    // threads with no matched trip simply have no entry and keep
    // showing the email-derived view.
    conversations: Object.fromEntries(
      reservationIds
        .map((reservationId) => [
          reservationId,
          scraped
            .filter((message) => message.reservationId === reservationId)
            .sort((a, b) => a.sentAt.getTime() - b.sentAt.getTime())
            .map((message) => ({
              id: message.id,
              direction: message.direction,
              authorName: message.authorName,
              body: message.body,
              bodyZh: message.bodyZh,
              sentAt: message.sentAt.toISOString(),
            })),
        ] as const)
        .filter(([, list]) => list.length > 0),
    ),
    threads: threads.map((thread) => ({
      ...thread,
      // Why there is no trip, when there is no trip. Recomputed rather
      // than stored: it is pure string work over the subject we already
      // have, and a vehicle added to the fleet tomorrow should change
      // the answer without a migration.
      unmatchedReason: thread.orderId ? null : explainUnmatched(thread.messages[0]?.subject ?? "", fleet),
      openCount: answeredKeys.has(thread.key) ? 0 : thread.openCount,
      latestAt: thread.latestAt.toISOString(),
      messages: thread.messages.map((message) => ({
        ...message,
        receivedAt: message.receivedAt.toISOString(),
        acknowledgedAt: message.acknowledgedAt?.toISOString() ?? null,
        readAt: message.readAt?.toISOString() ?? null,
      })),
    })),
    orders: orders.map((order) => {
      const financials = (() => {
        if (!order.sourceMetadata) return undefined;
        try {
          return JSON.parse(order.sourceMetadata) as Record<string, string>;
        } catch {
          return undefined;
        }
      })();

      return {
        id: order.id,
        renterName: order.renterName,
        pickupDatetime: order.pickupDatetime.toISOString(),
        returnDatetime: order.returnDatetime.toISOString(),
        pickupLocation: order.pickupLocation,
        returnLocation: order.returnLocation,
        pickupSpot: order.pickupSpot,
        returnSpot: order.returnSpot,
        handoverNote: order.handoverNote,
        renterPhone: order.renterPhone,
        externalOrderId: order.externalOrderId,
        plateNumber: order.vehicle?.plateNumber ?? null,
        // The plate is what an operator reads before handing over a
        // car, so it is the plate that has to say when it was
        // inferred from a model name rather than stated by Turo.
        plateUnconfirmed: isPlateUnconfirmed(order),
        status: order.status,
        netEarning: getNetEarningFromFinancials(financials, order.totalPrice),
        vehicleLabel: order.vehicle
          ? `${order.vehicle.year} ${order.vehicle.brand} ${order.vehicle.model} · ${order.vehicle.plateNumber}`
          : null,
        turoMessagesUrl: turoReservationUrl(order, "messages"),
        // For message templates' {{car}} and {{pickup_code}}. The
        // code is the operator's own, on an admin-only page; this trip's
        // pickup-info card code wins over the car's standing one.
        vehicleName: order.vehicle ? `${order.vehicle.brand} ${order.vehicle.model} ${order.vehicle.year}` : null,
        // After the trip moved to another car there is none until staff
        // mark the card ready again: the trip's code is the old car's, and
        // the new car's standing one may not be what is on the box.
        pickupCode: order.pickupInfo?.readyHash === CAR_CHANGED ? null : order.pickupInfo?.lockboxCode || order.vehicle?.pickupPassword || null,
        // Kept out of what goes to the AI, whether it may be filled in or not.
        codeToMask: order.pickupInfo?.lockboxCode || order.vehicle?.pickupPassword || null,
      };
    }),
    nextCursor,
  };
}

export type GuestMessagesPage = Awaited<ReturnType<typeof loadGuestMessagesPage>>;
