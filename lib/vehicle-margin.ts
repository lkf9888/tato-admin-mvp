import { OwnerLedgerKind } from "@prisma/client";

import { utcToZonedDate } from "@/lib/booking-time";
import { occurrenceOn } from "@/lib/recurring-dates";

/**
 * What each car leaves the operator, month by month -- the one place this
 * is worked out (the margin page and anything later that shows it read
 * it from here).
 *
 *   revenue   what its trips earned as their statements show it
 *             (correctedNetEarning, with amounts typed over the CSV's), by
 *             pickup month; a cancelled trip counts only what it kept, and
 *             only once a settlement says so (buildOrderTimeline)
 * − owner     what those trips owe the car's owner: the order-linked rows
 *             syncOrderOwnerLedger wrote (their revenue net of commission,
 *             cleaning and charges), read rather than recomputed -- or, for
 *             a trip not yet synced to its owner, the rows
 *             planOrderOwnerShare would write
 * − payables  the operator's own bills for the car, spread over the
 *             months they pay for
 * = margin
 *
 * The owner's "collected directly" line is left out: it cancels revenue
 * the operator never held, and the commission the owner then owes is
 * already on the commission line -- leaving it in would count it twice.
 * Owner rows not tied to a trip (recurring charges, manual adjustments,
 * settlements) are pass-throughs between operator and owner, not margin.
 * A car with no owner has no owner rows: its margin is revenue less bills.
 */

export const PAYABLE_INTERVALS = ["MONTHLY", "QUARTERLY", "YEARLY", "ONCE"] as const;
export type PayableInterval = (typeof PAYABLE_INTERVALS)[number];

export function isPayableInterval(value: unknown): value is PayableInterval {
  return typeof value === "string" && (PAYABLE_INTERVALS as readonly string[]).includes(value);
}

/** Months one occurrence pays for -- a yearly premium is a twelfth a month. */
const MONTHS_COVERED: Record<PayableInterval, number> = { MONTHLY: 1, QUARTERLY: 3, YEARLY: 12, ONCE: 1 };
const MONTH_STEP: Record<PayableInterval, number> = { MONTHLY: 1, QUARTERLY: 3, YEARLY: 12, ONCE: 0 };

/** `YYYY-MM` on the fleet's clock. */
export function monthKeyOf(value: Date) {
  return utcToZonedDate(value).slice(0, 7);
}

export function addMonthsToKey(month: string, n: number) {
  const [year, m] = month.split("-").map(Number);
  const index = year * 12 + (m - 1) + n;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;
}

/** The last `count` months ending with `endMonth`, oldest first. */
export function monthRange(endMonth: string, count: number) {
  return Array.from({ length: count }, (_, i) => addMonthsToKey(endMonth, i - (count - 1)));
}

export type PayableRule = {
  id: string;
  vehicleId: string | null;
  amount: number;
  interval: string;
  firstDueOn: string;
  /** `YYYY-MM-DD` it stopped on, if it did. */
  stoppedOn: string | null;
};

/** The nth due date (0 is the first). ONCE has only n = 0. */
export function payableDueOn(rule: Pick<PayableRule, "firstDueOn" | "interval">, n: number) {
  const interval = isPayableInterval(rule.interval) ? rule.interval : "MONTHLY";
  if (interval === "ONCE") return n === 0 ? rule.firstDueOn : null;
  return occurrenceOn(rule.firstDueOn, "MONTHLY", n * MONTH_STEP[interval]);
}

/** Due dates from the first up to `throughOn` (inclusive), skipping any after the stop. */
export function payableDueDates(rule: Pick<PayableRule, "firstDueOn" | "interval" | "stoppedOn">, throughOn: string) {
  const dates: string[] = [];
  for (let n = 0; n < 2000; n += 1) {
    const due = payableDueOn(rule, n);
    if (!due || due > throughOn) break;
    if (rule.stoppedOn && due > rule.stoppedOn) break;
    dates.push(due);
  }
  return dates;
}

/**
 * Each month's share of a bill: every occurrence's amount (the one paid,
 * when it was recorded) divided evenly over the months it covers,
 * starting with the month it falls due. A one-off counts in its month.
 */
export function amortizePayable(
  rule: PayableRule,
  months: readonly string[],
  paidAmounts: ReadonlyMap<string, number> = new Map(),
): Map<string, number> {
  const out = new Map<string, number>(months.map((month) => [month, 0]));
  if (months.length === 0) return out;
  const interval = isPayableInterval(rule.interval) ? rule.interval : "MONTHLY";
  const covered = MONTHS_COVERED[interval];
  const last = months[months.length - 1];
  for (const due of payableDueDates(rule, `${last}-31`)) {
    const amount = paidAmounts.get(due) ?? rule.amount;
    const share = amount / covered;
    const start = due.slice(0, 7);
    for (let i = 0; i < covered; i += 1) {
      const month = addMonthsToKey(start, i);
      if (out.has(month)) out.set(month, (out.get(month) ?? 0) + share);
    }
  }
  return out;
}

export type MarginOrder = {
  vehicleId: string;
  pickupDatetime: Date;
  /** Worked out by the caller with the shared functions named above. */
  revenue: number;
};

export type MarginOwnerRow = {
  vehicleId: string | null;
  kind: OwnerLedgerKind | string;
  amount: number;
  /** The trip's pickup, so the owner's share lands in the same month as its revenue. */
  orderPickup: Date;
};

export type MarginCell = { revenue: number; owner: number; payables: number; margin: number };

/** Key for bills not tied to one car. */
export const FLEET_KEY = "__fleet__";

const round = (value: number) => Math.round(value * 100) / 100;

export function computeVehicleMargins(input: {
  months: readonly string[];
  orders: readonly MarginOrder[];
  ownerRows: readonly MarginOwnerRow[];
  payables: readonly (PayableRule & { paidAmounts?: ReadonlyMap<string, number> })[];
}): Map<string, Map<string, MarginCell>> {
  const monthSet = new Set(input.months);
  const result = new Map<string, Map<string, MarginCell>>();
  const cell = (key: string, month: string) => {
    let row = result.get(key);
    if (!row) {
      row = new Map(input.months.map((m) => [m, { revenue: 0, owner: 0, payables: 0, margin: 0 }]));
      result.set(key, row);
    }
    return row.get(month)!;
  };

  for (const order of input.orders) {
    const month = monthKeyOf(order.pickupDatetime);
    if (!monthSet.has(month)) continue;
    cell(order.vehicleId, month).revenue += order.revenue;
  }
  for (const row of input.ownerRows) {
    if (!row.vehicleId || row.kind === OwnerLedgerKind.DIRECT_TO_OWNER || row.kind === OwnerLedgerKind.SETTLEMENT_PAYMENT) {
      continue;
    }
    const month = monthKeyOf(row.orderPickup);
    if (!monthSet.has(month)) continue;
    cell(row.vehicleId, month).owner += row.amount;
  }
  for (const payable of input.payables) {
    const key = payable.vehicleId ?? FLEET_KEY;
    for (const [month, amount] of amortizePayable(payable, input.months, payable.paidAmounts)) {
      if (amount) cell(key, month).payables += amount;
    }
  }
  for (const row of result.values()) {
    for (const c of row.values()) {
      c.revenue = round(c.revenue);
      c.owner = round(c.owner);
      c.payables = round(c.payables);
      c.margin = round(c.revenue - c.owner - c.payables);
    }
  }
  return result;
}

/**
 * Occurrences a reminder is owed for on `todayOn`: due within the bill's
 * lead time, or overdue by no more than `overdueDays` (so a bill entered
 * with a first due date years back does not page about every past one),
 * and neither paid nor already reminded.
 */
export function payableRemindersDue(
  rule: PayableRule & { remindDaysBefore: number },
  todayOn: string,
  handled: ReadonlySet<string>,
  overdueDays = 30,
) {
  const shift = (key: string, days: number) => {
    const date = new Date(`${key}T12:00:00.000Z`);
    date.setUTCDate(date.getUTCDate() + days);
    return date.toISOString().slice(0, 10);
  };
  const horizon = shift(todayOn, Math.max(0, rule.remindDaysBefore));
  const earliest = shift(todayOn, -overdueDays);
  return payableDueDates(rule, horizon).filter((due) => due >= earliest && !handled.has(due));
}
