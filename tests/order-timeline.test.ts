import assert from "node:assert/strict";
import test from "node:test";

import { buildOrderTimeline, cancellationFields } from "../lib/order-timeline";

const base = {
  source: "turo",
  status: "booked",
  createdAt: new Date("2026-11-01T10:00:00Z"),
  bookedAt: null,
  confirmedAt: null,
  cancelledAt: null,
  earningBeforeCancel: null,
  totalPrice: 300,
  sourceMetadata: null,
};

test("a Turo trip shows no booked time until one is recorded; createdAt never stands in", () => {
  assert.equal(buildOrderTimeline(base).bookedAt, null);
  const email = new Date("2026-10-30T08:00:00Z");
  assert.equal(buildOrderTimeline(base, { bookingEmailAt: email }).bookedAt, email.toISOString());
  const own = new Date("2026-10-29T08:00:00Z");
  assert.equal(buildOrderTimeline({ ...base, bookedAt: own }, { bookingEmailAt: email }).bookedAt, own.toISOString());
});

test("an offline order was booked when it was created", () => {
  assert.equal(buildOrderTimeline({ ...base, source: "offline" }).bookedAt, base.createdAt.toISOString());
});

test("a cancelled trip shows what it kept and what it lost, once settled", () => {
  // Cancelled, nothing settled yet (Turo's email left the old quote): no claim.
  assert.equal(buildOrderTimeline({ ...base, status: "cancelled", earningBeforeCancel: 300 }).kept, null);
  // Turo: a changed amount after cancelling is still the planned payout, not a settlement.
  assert.equal(buildOrderTimeline({ ...base, status: "cancelled", totalPrice: 546, earningBeforeCancel: 600 }).kept, null);
  const timeline = buildOrderTimeline({ ...base, source: "offline", status: "cancelled", totalPrice: 80, earningBeforeCancel: 300 });
  assert.equal(timeline.cancelled, true);
  assert.equal(timeline.kept, 80);
  assert.equal(timeline.notReceived, 220);
  // Not captured: no difference is invented.
  assert.equal(buildOrderTimeline({ ...base, status: "cancelled" }).notReceived, null);
  // Instalments: what was paid counts, not the contract total.
  const partly = buildOrderTimeline(
    { ...base, source: "offline", status: "cancelled", totalPrice: 900, earningBeforeCancel: 900,
      sourceMetadata: JSON.stringify({ cancelRefund: { amount: 100 } }) },
    { paidTotal: 300 },
  );
  assert.equal(partly.kept, 200);
  // Paid instalments alone are not a settlement: the refund may be pending.
  assert.equal(
    buildOrderTimeline({ ...base, source: "offline", status: "cancelled", totalPrice: 900, earningBeforeCancel: 900 }, { paidTotal: 300 }).kept,
    null,
  );
  // A live trip says nothing about cancelling.
  assert.equal(buildOrderTimeline({ ...base, cancelledAt: new Date() }).cancelledAt, null);
});

test("cancelling stamps once, reinstating clears, other saves leave it alone", () => {
  const now = new Date("2026-12-08T00:00:00Z");
  assert.deepEqual(cancellationFields(base, "cancelled", now), { cancelledAt: now, earningBeforeCancel: 300 });
  const cancelled = { ...base, status: "cancelled", cancelledAt: now };
  assert.deepEqual(cancellationFields(cancelled, "cancelled"), {});
  assert.deepEqual(cancellationFields(cancelled, "booked"), { cancelledAt: null, earningBeforeCancel: null });
  assert.deepEqual(cancellationFields(base, "completed"), {});
});

test("a refund recorded on cancelling comes off what was kept", () => {
  const timeline = buildOrderTimeline({
    ...base,
    source: "offline",
    status: "cancelled",
    totalPrice: 500,
    earningBeforeCancel: 500,
    sourceMetadata: JSON.stringify({ cancelRefund: { amount: 500, stripeRefundId: "re_1", at: "2026-12-08" } }),
  });
  assert.equal(timeline.kept, 0);
  assert.equal(timeline.notReceived, 500);
});

test("a refund's deposit part does not come off rent-only totals", () => {
  const order = {
    ...base,
    source: "offline",
    status: "cancelled",
    totalPrice: 400,
    earningBeforeCancel: 400,
    sourceMetadata: JSON.stringify({ totalExcludesDeposit: true, chargedDeposit: 300, cancelRefund: { amount: 600, depositPart: 300 } }),
  };
  assert.equal(buildOrderTimeline(order).kept, 100);
  // Paid instalments include the deposit: the whole refund comes off them.
  assert.equal(buildOrderTimeline(order, { paidTotal: 700 }).kept, 100);
  // A deposit only partly returned: what is still held is not kept.
  const partly = {
    ...order,
    depositAmount: 300,
    sourceMetadata: JSON.stringify({ totalExcludesDeposit: true, chargedDeposit: 300, cancelRefund: { amount: 100, depositPart: 100 } }),
  };
  assert.equal(buildOrderTimeline(partly).kept, 400);
  assert.equal(buildOrderTimeline(partly, { paidTotal: 700 }).kept, 400);
});
