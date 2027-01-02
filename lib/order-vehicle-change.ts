import type { Order, Prisma } from "@prisma/client";

import { prisma } from "@/lib/prisma";

/**
 * Saving a trip that may have moved to another car.
 *
 * Where the car is parked, how to get in and the lockbox code are true of
 * one car. Left on a trip that moved to another, they go out to the guest:
 * a scheduled message fills in the old car's stall with nothing missing,
 * and a pickup text that names no car is, word for word, still the one
 * staff marked ready. So the save that changes the car also empties the
 * handover fields and takes the pickup information back to a draft.
 *
 * Every write that can change an existing order's `vehicleId` goes through
 * here. A changed pickup time does not count: the car is where it was.
 */

/** In `OrderPickupInfo.readyHash` instead of a hash: marked for nobody's
 *  text, because the car changed. No text hashes to it, so the information
 *  stays a draft until staff look at it and mark it ready again. */
export const CAR_CHANGED = "car-changed";

/** Hold the trip until the transaction ends, so its car cannot change
 *  between reading which one it is and writing what depends on it. */
export async function lockOrder(tx: Prisma.TransactionClient, orderId: string) {
  await tx.$queryRaw`SELECT 1 FROM "Order" WHERE "id" = ${orderId} FOR UPDATE`;
}

export async function updateOrderAndCar(input: {
  orderId: string;
  data: Prisma.OrderUncheckedUpdateInput & { vehicleId: string };
  actor: string;
}): Promise<Order> {
  const { orderId, data, actor } = input;
  return prisma.$transaction(async (tx) => {
    await lockOrder(tx, orderId);
    const before = await tx.order.findUniqueOrThrow({
      where: { id: orderId },
      select: { workspaceId: true, vehicleId: true, pickupSpot: true, returnSpot: true, handoverNote: true },
    });
    if (before.vehicleId === data.vehicleId) return tx.order.update({ where: { id: orderId }, data });

    const order = await tx.order.update({
      where: { id: orderId },
      data: { ...data, pickupSpot: null, returnSpot: null, handoverNote: null },
    });
    // The code stays to be checked, not sent: the same box may have moved
    // with the key, and a car picked by mistake is picked back.
    const pickupInfo = await tx.orderPickupInfo.updateMany({
      where: { orderId },
      data: { readyHash: CAR_CHANGED, readyAt: null, readyBy: null },
    });
    if (before.pickupSpot || before.returnSpot || before.handoverNote || pickupInfo.count > 0) {
      await tx.activityLog.create({
        data: {
          workspaceId: before.workspaceId,
          actor,
          action: "order_handover_cleared",
          entityType: "Order",
          entityId: orderId,
          // Not the note: its words are in the log from when it was saved.
          metadata: JSON.stringify({
            fromVehicleId: before.vehicleId,
            toVehicleId: data.vehicleId,
            pickupSpot: before.pickupSpot,
            returnSpot: before.returnSpot,
          }),
        },
      });
    }
    return order;
  });
}
