import assert from "node:assert/strict";
import test from "node:test";

import { getAmountsPaid, type BookingForRenter } from "../lib/booking-access";
import { getCancellationQuote } from "../lib/booking-changes";
import { getDirectBookingInstalmentPlan, getDirectBookingQuote } from "../lib/direct-booking";
import {
  bookingChargeTotal,
  depositOutsideTotal,
  depositPartOfRefund,
  rentFromCharge,
  totalExcludesDeposit,
} from "../lib/direct-booking-deposit";
import { getOrderNetEarning } from "../lib/utils";

// v1.97.2: a direct booking's refundable deposit was charged on the card
// and saved inside `totalPrice`, so revenue and owner shares counted it.
// From now on `totalPrice` is rent only and the deposit sits beside it;
// orders made earlier keep their whole charge until backfilled.

const flagged = JSON.stringify({ channel: "direct-booking", totalExcludesDeposit: true });
const legacy = JSON.stringify({ channel: "direct-booking" });

function booking(order: { totalPrice: number | null; depositAmount: number | null; sourceMetadata: string | null; payments?: Array<{ amount: number; paid: boolean; note: string }> }) {
  return {
    ...order,
    orderPayments: (order.payments ?? []).map((row) => ({
      amount: row.amount,
      paidAt: row.paid ? new Date("2026-12-01T12:00:00Z") : null,
      note: row.note,
    })),
  } as unknown as BookingForRenter;
}

test("a single checkout's deposit line comes off totalPrice", () => {
  const quote = getDirectBookingQuote({
    pickupDate: "2026-12-20",
    returnDate: "2026-12-23",
    bookingDailyRate: 100,
    bookingDepositAmount: 300,
  });
  assert.equal(quote.depositAmount, 300);
  // What Stripe charged is the quote, deposit included.
  assert.equal(rentFromCharge(quote.totalAmount, quote.depositAmount), quote.totalAmount - 300);
  assert.equal(rentFromCharge(450, null), 450);
  assert.equal(rentFromCharge(450, 0), 450);
  assert.equal(rentFromCharge(null, 300), null);
  // A charge smaller than the deposit (it cannot be, but) never goes negative.
  assert.equal(rentFromCharge(200, 300), 0);
});

test("an instalment plan's contract total loses the deposit once, not per period", () => {
  const plan = getDirectBookingInstalmentPlan({
    pickupDate: "2027-01-01",
    returnDate: "2027-03-15",
    bookingDailyRate: 50,
    bookingDepositAmount: 500,
  });
  assert.equal(plan.isInstalmentPlan, true);
  const depositRows = plan.instalments.filter((row) => row.depositAmount > 0);
  assert.equal(depositRows.length, 1);
  const rentTotal = rentFromCharge(plan.totalAmount, 500);
  const periodsWithoutDeposit = plan.instalments.reduce((sum, row) => sum + row.total - row.depositAmount, 0);
  assert.ok(Math.abs((rentTotal ?? 0) - periodsWithoutDeposit) < 0.011);
});

test("only a flagged order holds its deposit outside totalPrice", () => {
  assert.equal(totalExcludesDeposit(flagged), true);
  assert.equal(totalExcludesDeposit(legacy), false);
  assert.equal(totalExcludesDeposit("not json"), false);
  assert.equal(totalExcludesDeposit(null), false);
  assert.equal(depositOutsideTotal({ totalPrice: 400, depositAmount: 300, sourceMetadata: flagged }), 300);
  // Older orders: the deposit is already inside totalPrice, so nothing is added.
  assert.equal(depositOutsideTotal({ totalPrice: 700, depositAmount: 300, sourceMetadata: legacy }), 0);
  assert.equal(bookingChargeTotal({ totalPrice: 400, depositAmount: 300, sourceMetadata: flagged }), 700);
  assert.equal(bookingChargeTotal({ totalPrice: 700, depositAmount: 300, sourceMetadata: legacy }), 700);
  assert.equal(bookingChargeTotal({ totalPrice: null, depositAmount: 300, sourceMetadata: flagged }), null);
});

test("revenue reads rent only; the renter's paid amount still includes the deposit", () => {
  const order = booking({ totalPrice: 400, depositAmount: 300, sourceMetadata: flagged });
  assert.equal(getOrderNetEarning(order.sourceMetadata, order.totalPrice), 400);
  assert.deepEqual(getAmountsPaid(order), { paidAmount: 700, outstanding: 0, depositAmount: 300 });
  // The same booking saved before v1.97.2 paid the same and is read the same way.
  assert.equal(getAmountsPaid(booking({ totalPrice: 700, depositAmount: 300, sourceMetadata: legacy })).paidAmount, 700);
});

test("an instalment booking's paid amount is its paid rows, deposit in the first", () => {
  const order = booking({
    totalPrice: 2000,
    depositAmount: 500,
    sourceMetadata: flagged,
    payments: [
      { amount: 1500, paid: true, note: "Period 1 of 3" },
      { amount: 500, paid: false, note: "Period 2 of 3" },
      { amount: 500, paid: false, note: "Period 3 of 3" },
    ],
  });
  assert.deepEqual(getAmountsPaid(order), { paidAmount: 1500, outstanding: 1000, depositAmount: 500 });
});

test("cancelling early refunds rent and deposit; cancelling late keeps rent, never the deposit", () => {
  const { paidAmount, depositAmount } = getAmountsPaid(booking({ totalPrice: 400, depositAmount: 300, sourceMetadata: flagged }));
  const pickup = new Date("2026-12-20T17:00:00Z");
  const early = getCancellationQuote({
    paidAmount,
    depositAmount,
    dailyRate: 100,
    pickupDatetime: pickup,
    now: new Date("2026-12-10T17:00:00Z"),
    policy: "flexible",
  });
  assert.equal(early.outcome, "free");
  assert.equal(early.refundAmount, 700);
  const late = getCancellationQuote({
    paidAmount,
    depositAmount,
    dailyRate: 100,
    pickupDatetime: pickup,
    now: new Date("2026-12-20T10:00:00Z"),
    policy: "flexible",
  });
  assert.equal(late.outcome, "late");
  assert.ok(late.refundAmount >= 300, "the deposit always goes back");
  assert.equal(late.refundAmount + late.penaltyAmount, 700);
});

test("what the card took is read from the frozen charge, not the editable deposit column", () => {
  const frozen = JSON.stringify({ channel: "direct-booking", totalExcludesDeposit: true, chargedDeposit: 300 });
  // Someone edits the order's deposit afterwards: the charge stays 700.
  assert.equal(bookingChargeTotal({ totalPrice: 400, depositAmount: 100, sourceMetadata: frozen }), 700);
  assert.equal(depositPartOfRefund({ totalPrice: 400, depositAmount: 100, sourceMetadata: frozen }, 700), 300);
});

test("a cancellation refund names its deposit part, which goes back first", () => {
  const order = { totalPrice: 400, depositAmount: 300, sourceMetadata: flagged };
  assert.equal(depositPartOfRefund(order, 700), 300);
  assert.equal(depositPartOfRefund(order, 500), 300);
  assert.equal(depositPartOfRefund(order, 120), 120);
  assert.equal(depositPartOfRefund(order, 0), 0);
  // Older orders: the deposit is inside totalPrice, so the whole refund comes off it.
  assert.equal(depositPartOfRefund({ totalPrice: 700, depositAmount: 300, sourceMetadata: legacy }, 700), 0);
});

test("settling the deposit after the trip leaves revenue alone", () => {
  // Deposit settlement writes depositSettledAt/depositRefundedAmount only;
  // totalPrice, and so revenue, is rent whatever goes back.
  const order = { totalPrice: 400, depositAmount: 300, sourceMetadata: flagged };
  for (const refunded of [0, 150, 300]) {
    const settled = { ...order, depositRefundedAmount: refunded };
    assert.equal(getOrderNetEarning(settled.sourceMetadata, settled.totalPrice), 400);
    assert.equal(bookingChargeTotal(settled), 700);
  }
});
