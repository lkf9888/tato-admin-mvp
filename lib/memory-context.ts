import "server-only";

import { maskTripText } from "@/lib/memory";
import { buildKnowledgeBlock, rankForConversation, tripStageAt, type TripStage } from "@/lib/message-knowledge";
import { libraryBudget, loadLibrary, loadVehicleLabels } from "@/lib/message-knowledge-server";
import { renderTemplate } from "@/lib/message-placeholders";
import { prisma } from "@/lib/prisma";

export type ContextQuery = {
  reservationId: string | null;
  vehicleId: string | null;
  stage: TripStage | null;
  pickupLocation: string | null;
  returnLocation: string | null;
  question: string;
};

/**
 * What applies to one conversation, for an outside agent: exactly the
 * entries TATO's own AI would be given, in its order, placeholders filled
 * from the trip. The pickup code is withheld, as it is from our own AI.
 * Null when there is no such reservation.
 */
export async function knowledgeForAgent(workspaceId: string, query: ContextQuery) {
  const found = query.reservationId
    ? await prisma.order.findMany({
        where: { workspaceId, externalOrderId: query.reservationId, isArchived: false },
        include: {
          vehicle: { select: { plateNumber: true, brand: true, model: true, year: true, pickupPassword: true } },
          pickupInfo: { select: { lockboxCode: true } },
        },
        take: 5,
      })
    : [];
  // A reservation number is Turo's; a booking of our own that carries the
  // same one is asked for only when Turo has none.
  const order = found.find((item) => item.source === "turo") ?? found[0] ?? null;
  if (query.reservationId && !order) return null;

  const [{ reader, entries }, vehicles] = await Promise.all([loadLibrary(workspaceId), loadVehicleLabels(workspaceId)]);
  const labels = Object.fromEntries(vehicles.map((vehicle) => [vehicle.id, vehicle.label]));
  const vehicleId = order?.vehicleId ?? query.vehicleId;
  const scope = {
    vehicleId,
    stage: order ? tripStageAt({ pickup: order.pickupDatetime, return: order.returnDatetime }) : query.stage,
    pickupLocation: order ? order.pickupLocation : query.pickupLocation,
    returnLocation: order ? order.returnLocation : query.returnLocation,
  };
  const codes = [order?.vehicle?.pickupPassword, order?.pickupInfo?.lockboxCode];
  const context = order
    ? {
        guest: order.renterName,
        car: order.vehicle ? `${order.vehicle.brand} ${order.vehicle.model} ${order.vehicle.year}` : null,
        plate: order.vehicle?.plateNumber ?? null,
        pickup: order.pickupDatetime,
        return: order.returnDatetime,
        pickupLocation: order.pickupLocation,
        returnLocation: order.returnLocation,
        pickupSpot: maskTripText(order.pickupSpot, codes),
        returnSpot: maskTripText(order.returnSpot, codes),
        handoverNote: maskTripText(order.handoverNote, codes),
        reservation: order.externalOrderId,
      }
    : null;
  return {
    conversation: {
      reservationId: query.reservationId,
      vehicle: vehicleId ? { id: vehicleId, label: labels[vehicleId] ?? null } : null,
      stage: scope.stage,
      pickupLocation: scope.pickupLocation,
      returnLocation: scope.returnLocation,
    },
    entries: rankForConversation(entries, scope, query.question).map(({ entry }) => ({
      entry,
      /** Placeholders filled from the trip; rules as written. */
      rendered: entry.kind === "rule" ? entry.content : renderTemplate(entry.content, context).text,
    })),
    /** The library section exactly as TATO's AI receives it. */
    promptBlock: buildKnowledgeBlock({ entries, scope, question: query.question, context, vehicleLabels: labels, budget: libraryBudget(reader) }).text,
    labels,
  };
}

/** The query both the old and the new endpoint take. */
export function contextQuery(url: URL): ContextQuery {
  const text = (name: string, max = 300) => url.searchParams.get(name)?.trim().slice(0, max) || null;
  return {
    reservationId: text("reservationId"),
    vehicleId: text("vehicleId"),
    stage: text("stage") as TripStage | null,
    pickupLocation: text("pickupLocation"),
    returnLocation: text("returnLocation"),
    question: text("q", 600) ?? "",
  };
}
