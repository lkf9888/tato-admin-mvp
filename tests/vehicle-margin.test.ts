import assert from "node:assert/strict";
import test from "node:test";

import {
  FLEET_KEY,
  amortizePayable,
  computeVehicleMargins,
  monthRange,
  payableDueDates,
  payableRemindersDue,
} from "../lib/vehicle-margin";

const months = monthRange("2026-06", 6); // Jan..Jun 2026

test("month range ends on the given month", () => {
  assert.deepEqual(months, ["2026-01", "2026-02", "2026-03", "2026-04", "2026-05", "2026-06"]);
  assert.deepEqual(monthRange("2026-02", 3), ["2025-12", "2026-01", "2026-02"]);
});

test("a yearly premium is a twelfth a month from the month it is due", () => {
  const rule = { id: "a", vehicleId: "v", amount: 1200, interval: "YEARLY", firstDueOn: "2025-11-15", stoppedOn: null };
  const out = amortizePayable(rule, months);
  for (const m of months) assert.equal(out.get(m), 100);
  // Before the first due date nothing is spread.
  const early = amortizePayable({ ...rule, firstDueOn: "2026-04-01" }, months);
  assert.deepEqual([...early.values()], [0, 0, 0, 100, 100, 100]);
});

test("quarterly is a third a month; monthly is its amount; once is its month", () => {
  const q = amortizePayable({ id: "q", vehicleId: null, amount: 300, interval: "QUARTERLY", firstDueOn: "2026-02-10", stoppedOn: null }, months);
  assert.deepEqual([...q.values()], [0, 100, 100, 100, 100, 100]);
  const m = amortizePayable({ id: "m", vehicleId: null, amount: 450, interval: "MONTHLY", firstDueOn: "2026-01-31", stoppedOn: null }, months);
  assert.deepEqual([...m.values()], [450, 450, 450, 450, 450, 450]);
  const o = amortizePayable({ id: "o", vehicleId: null, amount: 90, interval: "ONCE", firstDueOn: "2026-03-05", stoppedOn: null }, months);
  assert.deepEqual([...o.values()], [0, 0, 90, 0, 0, 0]);
});

test("stopping ends later occurrences; a recorded payment replaces the planned amount", () => {
  const rule = { id: "m", vehicleId: "v", amount: 450, interval: "MONTHLY", firstDueOn: "2026-01-15", stoppedOn: "2026-03-20" };
  assert.deepEqual(payableDueDates(rule, "2026-06-30"), ["2026-01-15", "2026-02-15", "2026-03-15"]);
  const out = amortizePayable(rule, months, new Map([["2026-02-15", 500]]));
  assert.deepEqual([...out.values()], [450, 500, 450, 0, 0, 0]);
});

test("margin is revenue less the owner's trip rows less spread bills", () => {
  const at = (iso: string) => new Date(iso);
  const result = computeVehicleMargins({
    months,
    orders: [
      { vehicleId: "v1", pickupDatetime: at("2026-03-10T18:00:00Z"), revenue: 1000 },
      { vehicleId: "v2", pickupDatetime: at("2026-03-12T18:00:00Z"), revenue: 400 },
    ],
    ownerRows: [
      { vehicleId: "v1", kind: "OWNER_NET_EARNING", amount: 1000, orderPickup: at("2026-03-10T18:00:00Z") },
      { vehicleId: "v1", kind: "MANAGER_COMMISSION", amount: -250, orderPickup: at("2026-03-10T18:00:00Z") },
      { vehicleId: "v1", kind: "CLEANING_FEE", amount: -40, orderPickup: at("2026-03-10T18:00:00Z") },
      // Cancels revenue the operator never held: not margin.
      { vehicleId: "v1", kind: "DIRECT_TO_OWNER", amount: -1000, orderPickup: at("2026-03-10T18:00:00Z") },
    ],
    payables: [
      { id: "ins", vehicleId: "v1", amount: 1200, interval: "YEARLY", firstDueOn: "2026-01-01", stoppedOn: null },
      { id: "lot", vehicleId: null, amount: 200, interval: "MONTHLY", firstDueOn: "2026-01-01", stoppedOn: null },
    ],
  });
  assert.deepEqual(result.get("v1")?.get("2026-03"), { revenue: 1000, owner: 710, payables: 100, margin: 190 });
  // A car with no owner keeps all its revenue.
  assert.deepEqual(result.get("v2")?.get("2026-03"), { revenue: 400, owner: 0, payables: 0, margin: 400 });
  assert.equal(result.get(FLEET_KEY)?.get("2026-03")?.margin, -200);
});

test("a pickup late on the last evening counts in that month on the fleet's clock", () => {
  // 2026-03-31 23:30 in Vancouver is 2026-04-01 06:30 UTC.
  const result = computeVehicleMargins({
    months,
    orders: [{ vehicleId: "v", pickupDatetime: new Date("2026-04-01T06:30:00Z"), revenue: 100 }],
    ownerRows: [],
    payables: [],
  });
  assert.equal(result.get("v")?.get("2026-03")?.revenue, 100);
});

test("reminders: due within the lead time or recently overdue, once each", () => {
  const rule = { id: "m", vehicleId: "v", amount: 450, interval: "MONTHLY", firstDueOn: "2024-01-15", stoppedOn: null, remindDaysBefore: 7 };
  assert.deepEqual(payableRemindersDue(rule, "2026-06-10", new Set()), ["2026-05-15", "2026-06-15"]);
  assert.deepEqual(payableRemindersDue(rule, "2026-06-10", new Set(["2026-05-15"])), ["2026-06-15"]);
  assert.deepEqual(payableRemindersDue(rule, "2026-06-01", new Set(["2026-05-15"])), []);
});
