import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import {
  buildFleetMonthly,
  buildModelDailyRates,
  buildOwnerEarnings,
  buildSummary,
  buildVehicleDetail,
  buildVehicleRows,
  emptyAddons,
  quantile,
  type ReportInput,
  type ReportOrder,
} from "../lib/agent-marketing-report";

/**
 * The marketing API must never hand out anything that identifies a
 * guest, an owner or a car. Two layers are checked: no response key
 * names such a field, and the loader's queries never select one.
 */
const FORBIDDEN = /name|phone|email|plate|vin|address|location|renter|guest|owner_id|spot|note/i;

function keysOf(value: unknown, out: string[] = []): string[] {
  if (Array.isArray(value)) value.forEach((item) => keysOf(item, out));
  else if (value && typeof value === "object") {
    for (const [key, child] of Object.entries(value)) {
      out.push(key);
      keysOf(child, out);
    }
  }
  return out;
}

function order(partial: Partial<ReportOrder> & Pick<ReportOrder, "vehicleId" | "startKey">): ReportOrder {
  return {
    endKey: partial.startKey,
    cancelled: false,
    gross: 100,
    rent: 90,
    rentalDays: 2,
    addons: { ...emptyAddons(), delivery: 10 },
    ownerNet: 60,
    ownerCleaning: 0,
    ownerEstimated: false,
    ownerUnestimated: false,
    ...partial,
  };
}

const vehicles = ["a", "b", "c", "d", "e"].map((id, index) => ({
  id: `veh_${id}`,
  brand: index < 3 ? "Tesla" : "Toyota",
  model: index < 3 ? "Model Y" : index === 3 ? "Corolla" : "RAV4",
  year: 2022,
  isArchived: id === "e",
  managed: id !== "d",
  catalog: null,
}));

const input: ReportInput = {
  vehicles,
  orders: [
    order({ vehicleId: "veh_a", startKey: "2026-01-05" }),
    order({ vehicleId: "veh_a", startKey: "2026-02-10", cancelled: true, rentalDays: 0, gross: 25, ownerNet: 0 }),
    order({ vehicleId: "veh_b", startKey: "2026-01-02", ownerEstimated: true, ownerNet: 70 }),
    order({ vehicleId: "veh_c", startKey: "2025-12-20" }),
    order({ vehicleId: "veh_d", startKey: "2026-01-15", ownerNet: null }),
    order({ vehicleId: "veh_e", startKey: "2025-11-01", endKey: "2025-11-03" }),
  ],
  ledger: [{ vehicleId: "veh_a", dateKey: "2026-01-31", amount: -20 }],
  period: { from: null, to: null },
  todayKey: "2026-03-01",
};

test("no marketing response carries an identifying key", () => {
  const responses = [
    buildSummary(input, "managed"),
    buildSummary(input, "all"),
    buildVehicleRows(input, "all", "earnings"),
    buildVehicleDetail(input, "veh_a"),
    buildFleetMonthly(input, "all"),
    buildOwnerEarnings(input),
    buildModelDailyRates(input, "all"),
  ];
  for (const response of responses) {
    const leaked = keysOf(response).filter((key) => FORBIDDEN.test(key));
    assert.deepEqual(leaked, [], `identifying keys in response: ${leaked.join(", ")}`);
  }
});

test("the loader selects no identifying column and never the raw CSV row", () => {
  const source = readFileSync(new URL("../lib/agent-marketing.ts", import.meta.url), "utf8");
  // Every column named in a Prisma select.
  const selected = [...source.matchAll(/select:\s*\{([^}]*)\}/g)].flatMap((match) =>
    [...match[1].matchAll(/(\w+):\s*true/g)].map((column) => column[1]),
  );
  assert.ok(selected.length > 10, "expected to find the select clauses");
  const banned = /renter|phone|email|address|plate|vin|location|spot|handover|nickname|notes?$|^name$|turoListingName|pickupPassword|sourceMetadata/i;
  assert.deepEqual(selected.filter((column) => banned.test(column)), []);
  // No findMany without a select (which would load every column).
  for (const call of source.matchAll(/\.findMany\(\{([\s\S]*?)\n {4}\}\)/g)) {
    assert.match(call[1], /select:/, "findMany without select");
  }
  // sourceMetadata only through json_extract of financials / Trip days.
  const extracts = [...source.matchAll(/json_extract\("sourceMetadata", '([^']+)'\)/g)].map((m) => m[1]);
  assert.deepEqual(extracts.sort(), ['$.financials', '$.rawRow."Trip days"'].sort());
});

test("summary counts follow the agreed definitions", () => {
  const summary = buildSummary(input, "managed");
  // d is not managed; e is archived but its history counts.
  assert.equal(summary.vehicles_total, 4);
  assert.equal(summary.trips_total, 4);
  assert.equal(summary.trips_cancelled, 1);
  assert.equal(summary.rental_days_total, 8);
  assert.equal(summary.gross_earnings_total, 425);
  // 60 + 0 + 70 + 60 + 60 ledger rows, plus the -20 standalone charge.
  assert.equal(summary.owner_earnings_total, 230);
  assert.equal(summary.owner_earnings_estimated, 70);
});

test("period filters by trip start date", () => {
  const january = buildSummary({ ...input, period: { from: "2026-01-01", to: "2026-01-31" } }, "all");
  assert.equal(january.trips_total, 3);
  assert.equal(january.vehicles_active, 3);
});

test("owner earnings pool small models and withhold a small pool", () => {
  const result = buildOwnerEarnings(input);
  assert.equal(result.groups.length, 1);
  assert.equal(result.groups[0].model, "Model Y");
  assert.equal(result.groups[0].vehicles, 3);
  // Only e (RAV4) is left among managed cars: under 3, withheld.
  assert.equal(result.other.monthly_owner_net, null);
  assert.ok(!keysOf(result).includes("rate"), "no commission rate");
});

test("utilisation is capped and archived cars stop at their last return", () => {
  const rows = buildVehicleRows(input, "all", "utilization");
  const e = rows.find((row) => row.vehicle_id === "veh_e")!;
  assert.equal(e.listed_days, 3);
  assert.ok(rows.every((row) => row.utilization == null || row.utilization <= 1));
});

test("quantile interpolates", () => {
  assert.equal(quantile([1, 2, 3, 4], 0.5), 2.5);
  assert.equal(quantile([], 0.5), null);
});

test("no response carries the earnings plan, which gives the commission away", () => {
  const responses = [
    buildSummary(input, "all"),
    buildVehicleRows(input, "all", "earnings"),
    buildVehicleDetail(input, "veh_a"),
    buildFleetMonthly(input, "all"),
    buildOwnerEarnings(input),
  ];
  const banned = new Set(["plan_percent", "earnings_plan", "plan_history"]);
  for (const response of responses) {
    const leaked = keysOf(response).filter((key) => banned.has(key) || /plan|commission/i.test(key));
    assert.deepEqual(leaked, [], `plan keys in response: ${leaked.join(", ")}`);
  }
  const index = readFileSync("app/api/agent/marketing/route.ts", "utf8");
  for (const key of banned) assert.ok(!index.includes(key), `${key} still documented in the index`);
  const loader = readFileSync("lib/agent-marketing.ts", "utf8");
  assert.ok(!loader.includes("inferTripPlanPercent"), "the loader still reads the plan");
});

test("a car whose first trip has not started is not on the books", () => {
  const rows = buildVehicleRows(
    { ...input, orders: [...input.orders, order({ vehicleId: "veh_d", startKey: "2026-04-01" })].filter((o) => o.vehicleId !== "veh_d" || o.startKey > "2026-03-01") },
    "all",
    "earnings",
  );
  assert.equal(rows.find((row) => row.vehicle_id === "veh_d"), undefined);
});

test("a charge before the first trip opens the month and reaches the yearly total", () => {
  const withEarlyCharge = { ...input, ledger: [...input.ledger, { vehicleId: "veh_c", dateKey: "2025-10-15", amount: -100 }] };
  const detail = buildVehicleDetail(withEarlyCharge, "veh_c")!;
  assert.equal(detail.monthly[0].month, "2025-10");
  assert.equal(detail.monthly[0].owner_costs.other_charged!.amount, 100);
  const fleet = buildFleetMonthly(withEarlyCharge, "managed");
  assert.equal(fleet.monthly[0].month, "2025-10");
});

test("a fleet of one still counts an early charge tied to no car", () => {
  const one = {
    ...input,
    vehicles: input.vehicles.filter((v) => v.id === "veh_a"),
    orders: input.orders.filter((o) => o.vehicleId === "veh_a"),
    ledger: [{ vehicleId: null, dateKey: "2025-12-01", amount: -100 }],
  };
  assert.equal(buildFleetMonthly(one, "managed").monthly[0].month, "2025-12");
});

test("trips with no terms to estimate from are left out and their cars counted", () => {
  const unknown = {
    ...input,
    orders: [
      ...input.orders,
      order({ vehicleId: "veh_c", startKey: "2026-02-01", ownerNet: null, ownerUnestimated: true }),
    ],
  };
  const summary = buildSummary(unknown, "managed");
  assert.equal(summary.owner_earnings_total, 230);
  assert.equal(summary.owner_earnings_estimated, 70);
  assert.equal(summary.owner_earnings_unestimated_vehicles, 1);
  const owners = buildOwnerEarnings(unknown);
  assert.equal(owners.excluded_unestimated_vehicles, 1);
  assert.equal(owners.groups.length, 0);
  assert.equal(buildFleetMonthly(unknown, "managed").monthly.find((m) => m.month === "2026-02")!.owner_unestimated_vehicles, 1);
});

// ------------------------------------------------ figures that combine

/** Every number anywhere in a response, as cents. */
function numbersOf(value: unknown, out: number[] = []): number[] {
  if (typeof value === "number") out.push(Math.round(value * 100));
  else if (Array.isArray(value)) value.forEach((item) => numbersOf(item, out));
  else if (value && typeof value === "object") Object.values(value).forEach((child) => numbersOf(child, out));
  return out;
}

test("no per-car response holds that car's daily rate, rent or owner take", () => {
  // One car, one trip: rent 200 over 2 days on a 75% plan, owner on 30%.
  const car = { ...vehicles[0], id: "veh_solo", model: "Solo" };
  const solo: ReportInput = {
    ...input,
    vehicles: [...input.vehicles, car],
    orders: [
      ...input.orders,
      order({ vehicleId: "veh_solo", startKey: "2026-02-01", rent: 200, rentalDays: 2, gross: 150, ownerNet: 105, addons: emptyAddons() }),
    ],
  };
  const perCar = [buildVehicleRows(solo, "all", "earnings").find((row) => row.vehicle_id === "veh_solo"), buildVehicleDetail(solo, "veh_solo")];
  const banned = /avg_daily_rate|owner_net|rent\b/;
  for (const response of perCar) {
    assert.deepEqual(keysOf(response).filter((key) => banned.test(key)), []);
    const numbers = numbersOf(response);
    // Neither the daily rate (rent ÷ plan gives the plan) nor the owner's
    // take (÷ gross gives the commission) is anywhere in it.
    assert.ok(!numbers.includes(10000), "daily rate of one car is in a per-car response");
    assert.ok(!numbers.includes(20000), "rent of one car is in a per-car response");
    assert.ok(!numbers.includes(10500), "owner take of one car is in a per-car response");
  }
  // A period narrowed to that one trip makes the fleet a single trip, so
  // the fleet months carry no daily rate either.
  const narrow = { ...solo, period: { from: "2026-02-01", to: "2026-02-01" } };
  assert.deepEqual(keysOf(buildFleetMonthly(narrow, "all")).filter((key) => key === "avg_daily_rate"), []);
  // And by model, a lone car is pooled and the small pool withheld.
  const rates = buildModelDailyRates(narrow, "all");
  assert.deepEqual(rates.groups, []);
  assert.equal(rates.other.avg_daily_rate, null);
});

test("daily rates by model need three rented cars and pool the rest", () => {
  const rates = buildModelDailyRates(input, "all");
  // a, b and c (Model Y) were rented; d and e are one car each.
  assert.deepEqual(rates.groups, [{ brand: "Tesla", model: "Model Y", vehicles: 3, avg_daily_rate: 45 }]);
  assert.deepEqual(rates.other, { label: "other", vehicles: 2, withheld: true, avg_daily_rate: null });
});

test("no marketing route names a per-car rate, owner take or plan field itself", () => {
  // The routes only pass builder output through; a field typed straight
  // into one would dodge the tests above.
  const routes = ["summary", "vehicles", "vehicles/[id]", "monthly", "owner-earnings", "ratings"].map((path) =>
    readFileSync(`app/api/agent/marketing/${path}/route.ts`, "utf8"),
  );
  for (const source of routes) {
    assert.doesNotMatch(source, /avg_daily_rate|owner_net|plan_percent|earnings_plan|plan_history|commission_rate/);
  }
});
