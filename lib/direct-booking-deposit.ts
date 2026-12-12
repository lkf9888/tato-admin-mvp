/**
 * A direct booking's refundable deposit and the order's `totalPrice`
 * (v1.97.2).
 *
 * The card is charged rent and deposit in one go, but the deposit is the
 * renter's money held, not revenue: `totalPrice` feeds the dashboard,
 * vehicle earnings and the owner ledger, so it must be rent only. Orders
 * made before v1.97.2 recorded the whole charge, deposit included. They
 * carry no `totalExcludesDeposit` flag, and until they are backfilled
 * every reader here treats their `totalPrice` as the whole charge, so
 * nothing counts the deposit twice. The backfill subtracts the deposit and
 * sets the flag in the same write, so it can run more than once.
 */

export const TOTAL_EXCLUDES_DEPOSIT_KEY = "totalExcludesDeposit";
/**
 * The deposit as the checkout charged it, frozen on the order. The order's
 * `depositAmount` column can be edited afterwards; what the card took
 * cannot, and refunds are capped by what it took.
 */
export const CHARGED_DEPOSIT_KEY = "chargedDeposit";

type MoneyOrder = {
  totalPrice: number | null;
  depositAmount: number | null;
  sourceMetadata: string | null;
};

function readMetadata(sourceMetadata: string | null): Record<string, unknown> | null {
  if (!sourceMetadata) return null;
  try {
    const parsed: unknown = JSON.parse(sourceMetadata);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

const round = (value: number) => Math.round(value * 100) / 100;

/** True when the order's `totalPrice` is rent only and the deposit sits beside it. */
export function totalExcludesDeposit(sourceMetadata: string | null) {
  return readMetadata(sourceMetadata)?.[TOTAL_EXCLUDES_DEPOSIT_KEY] === true;
}

/**
 * The deposit that was charged with the booking but is not in
 * `totalPrice`: the order's deposit on a flagged order, 0 on an older one
 * (its deposit is already inside `totalPrice`) and on any other order.
 */
export function depositOutsideTotal(order: MoneyOrder) {
  const metadata = readMetadata(order.sourceMetadata);
  if (metadata?.[TOTAL_EXCLUDES_DEPOSIT_KEY] !== true) return 0;
  const charged = metadata[CHARGED_DEPOSIT_KEY];
  // The frozen charge when there is one; the column only as a fallback.
  const deposit = typeof charged === "number" && Number.isFinite(charged) ? charged : order.depositAmount ?? 0;
  return Math.max(0, deposit);
}

/** What the card was charged for the booking itself: rent plus the deposit taken with it. */
export function bookingChargeTotal(order: MoneyOrder) {
  if (order.totalPrice == null) return null;
  return round(order.totalPrice + depositOutsideTotal(order));
}

/**
 * Rent only, from what a checkout charged: the deposit line comes off.
 * Never below zero, and unchanged when there was no deposit.
 */
export function rentFromCharge(charged: number | null, deposit: number | null) {
  if (charged == null) return null;
  const held = deposit != null && Number.isFinite(deposit) && deposit > 0 ? deposit : 0;
  return round(Math.max(0, charged - held));
}

/**
 * How much of a cancellation refund was the deposit: the deposit goes back
 * first, since it was never the operator's to keep, and the rest is rent.
 * 0 on an order whose `totalPrice` still holds the deposit, so the
 * timeline keeps subtracting the whole refund from it.
 */
export function depositPartOfRefund(order: MoneyOrder, refundAmount: number) {
  return round(Math.min(depositOutsideTotal(order), Math.max(0, refundAmount)));
}
