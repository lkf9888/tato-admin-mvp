import { OrderSource, OrderStatus } from "@prisma/client";

import { depositOutsideTotal } from "@/lib/direct-booking-deposit";
import { getOrderNetEarning } from "@/lib/utils";

/**
 * The dated milestones of one order, for the order panel: when it was
 * booked, when it was confirmed, and for a cancelled trip when it was
 * cancelled and what of the money was kept.
 *
 * ONE place decides what each date means, because sources differ: an
 * order made in TATO (offline, which includes direct bookings) was booked when it was
 * created, but a Turo trip's `createdAt` is only when TATO first saw it
 * -- for those only the sync's own `bookedAt` (or the booking email's
 * arrival) is the answer, and without one the line is left out rather
 * than showing a wrong date. Ported from HostHub d41c1d89.
 */

export type TimelineOrder = {
  source: OrderSource | string;
  status: OrderStatus | string;
  createdAt: Date;
  bookedAt: Date | null;
  confirmedAt: Date | null;
  cancelledAt: Date | null;
  earningBeforeCancel: number | null;
  totalPrice: number | null;
  /** Only for a direct booking whose deposit is kept out of totalPrice. */
  depositAmount?: number | null;
  sourceMetadata: string | null;
};

/** Recorded elsewhere, used only where the order's own field is empty. */
export type TimelineFallbacks = {
  /** When the booking email arrived. */
  bookingEmailAt?: Date | null;
  /** When the cancellation email arrived, or the cancel was logged. */
  cancelRecordedAt?: Date | null;
  /** Sum of the order's instalments marked paid, when it has any: what was
   *  actually collected, rather than a contract total still partly owed. */
  paidTotal?: number | null;
};

export type OrderTimeline = {
  bookedAt: string | null;
  confirmedAt: string | null;
  cancelledAt: string | null;
  cancelled: boolean;
  /** Expected earning before the cancel; null when not captured. */
  earningBeforeCancel: number | null;
  /** What the cancelled trip still earns, once a settlement is on record
   *  (a refund recorded, or the amount changed after cancelling); null =
   *  nothing settled yet, so nothing is claimed. */
  kept: number | null;
  /** earningBeforeCancel − kept, never below zero; null unless both are known. */
  notReceived: number | null;
};

/** Offline orders, direct bookings included: made in TATO, so created = booked. */
const MADE_IN_TATO = new Set<string>([OrderSource.offline]);

/**
 * A refund recorded when a direct booking was cancelled (lib/direct-booking-cancel.ts
 * writes `cancelRefund` into sourceMetadata). `totalPrice` is left as it
 * was -- it feeds revenue and owner shares -- so the refund comes off here.
 */
function hasCancelRefund(sourceMetadata: string | null): boolean {
  if (!sourceMetadata) return false;
  try {
    return Boolean((JSON.parse(sourceMetadata) as { cancelRefund?: unknown })?.cancelRefund);
  } catch {
    return false;
  }
}

function cancelRefundField(sourceMetadata: string | null, field: "amount" | "depositPart"): number {
  if (!sourceMetadata) return 0;
  try {
    const refund = (JSON.parse(sourceMetadata) as { cancelRefund?: Record<string, unknown> })?.cancelRefund;
    const value = refund?.[field];
    return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : 0;
  } catch {
    return 0;
  }
}

function keptAfterCancel(order: TimelineOrder, paidTotal: number | null | undefined): number | null {
  // Everything is worked in rent terms. Paid instalments include the
  // deposit taken with the first one; since v1.97.2 a direct booking's
  // totalPrice does not (depositOutsideTotal, 0 on older orders, whose
  // deposit is in totalPrice and whose refunds have no depositPart). The
  // part of a refund that returned the deposit is not rent given back, and
  // a deposit not yet returned is not kept.
  const deposit = depositOutsideTotal({
    totalPrice: order.totalPrice,
    depositAmount: order.depositAmount ?? null,
    sourceMetadata: order.sourceMetadata,
  });
  const earned =
    paidTotal != null ? paidTotal - deposit : getOrderNetEarning(order.sourceMetadata, order.totalPrice);
  if (earned == null) return null;
  const refund =
    cancelRefundField(order.sourceMetadata, "amount") - cancelRefundField(order.sourceMetadata, "depositPart");
  // Only a settlement says what was kept: a refund recorded on cancelling,
  // or an amount that moved after the cancel (Turo's CSV replacing the
  // quote with what it pays). A cancel that changed nothing else -- Turo's
  // email flips the status and leaves the old quote -- has no answer yet.
  // Turo is never a settlement here: on a cancelled row its CSV "Total
  // earnings" is still the planned payout (Trip price x the owner plan),
  // not the cancellation fee -- what Turo kept is only in its payouts.
  if (order.source === OrderSource.turo) return null;
  // Instalments paid say what came in before the cancel, not what is kept
  // after it: a refund may still be pending. They are the base, not proof.
  const settled =
    hasCancelRefund(order.sourceMetadata) ||
    (order.earningBeforeCancel != null &&
      Math.abs((getOrderNetEarning(order.sourceMetadata, order.totalPrice) ?? 0) - order.earningBeforeCancel) >= 0.005);
  if (!settled) return null;
  return Math.max(0, Math.round((earned - refund) * 100) / 100);
}

export function buildOrderTimeline(order: TimelineOrder, fallbacks: TimelineFallbacks = {}): OrderTimeline {
  const cancelled = order.status === OrderStatus.cancelled;
  const madeHere = MADE_IN_TATO.has(order.source);
  const booked = order.bookedAt ?? fallbacks.bookingEmailAt ?? (madeHere ? order.createdAt : null);
  const cancelledAt = cancelled ? (order.cancelledAt ?? fallbacks.cancelRecordedAt ?? null) : null;
  const kept = cancelled ? keptAfterCancel(order, fallbacks.paidTotal) : null;
  const before = cancelled ? order.earningBeforeCancel : null;
  return {
    bookedAt: booked?.toISOString() ?? null,
    confirmedAt: order.confirmedAt?.toISOString() ?? null,
    cancelledAt: cancelledAt?.toISOString() ?? null,
    cancelled,
    earningBeforeCancel: before,
    kept,
    notReceived:
      before != null && kept != null ? Math.max(0, Math.round((before - kept) * 100) / 100) : null,
  };
}

/**
 * The fields to write alongside a status change: stamped when an order
 * becomes cancelled (once -- a second save keeps the first time), cleared
 * when it is reinstated, nothing otherwise. Every place that changes an
 * order's status should spread this into its update.
 */
export function cancellationFields(
  previous: Pick<TimelineOrder, "status" | "cancelledAt" | "totalPrice" | "sourceMetadata">,
  nextStatus: OrderStatus | string,
  now = new Date(),
): { cancelledAt?: Date | null; earningBeforeCancel?: number | null } {
  const wasCancelled = previous.status === OrderStatus.cancelled;
  const willBeCancelled = nextStatus === OrderStatus.cancelled;
  if (willBeCancelled && !wasCancelled) {
    return {
      cancelledAt: previous.cancelledAt ?? now,
      earningBeforeCancel: getOrderNetEarning(previous.sourceMetadata, previous.totalPrice),
    };
  }
  if (!willBeCancelled && wasCancelled) return { cancelledAt: null, earningBeforeCancel: null };
  return {};
}
