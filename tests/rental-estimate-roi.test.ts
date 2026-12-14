import assert from "node:assert/strict";
import test from "node:test";

import { DEFAULT_FIXED_COSTS } from "../lib/rental-estimate/costs";
import { estimateForMarket } from "../lib/rental-estimate/market";
import { analyseVehicle, rankVehicles } from "../lib/rental-estimate/roi";

const now = 2026;
const base = { now, commission: 0, fixed: DEFAULT_FIXED_COSTS };

// The ranking's revenue must be the estimate page's revenue, not a copy of it.
test("ranking revenue equals the estimate page's figure, city by city", () => {
  for (const [market, make, model, year] of [
    ["vancouver", "Toyota", "Corolla", 2022],
    ["vancouver", "Toyota", "Sienna", 2021],
    ["toronto", "Honda", "Civic", 2020],
    ["calgary", "Toyota", "RAV4", 2019],
  ] as const) {
    const row = analyseVehicle({ ...base, market, make, model, year });
    const page = estimateForMarket({ market, make, model, year, startYear: now, startMonth: 1, now });
    assert.ok(row && page, `${market} ${year} ${make} ${model}`);
    assert.equal(row.grossRevenue, page.annualGross);
    assert.deepEqual(row.source, page.source);
    assert.equal(row.price, page.value);
  }
});

test("Vancouver defaults; own history keeps its source, Turo rows use measured days", () => {
  const sienna = analyseVehicle({ ...base, make: "Toyota", model: "Sienna", year: 2021 })!;
  assert.equal(sienna.market, "vancouver");
  assert.equal(sienna.source.kind, "tato");

  const corolla = analyseVehicle({ ...base, make: "Toyota", model: "Corolla", year: 2022 })!;
  assert.equal(corolla.source.kind, "turo-model");
  if (corolla.source.kind !== "turo-model") return;
  // Distance = km per rented day × Turo's measured days booked × 12.
  const kmPerDay = corolla.annualKm / (corolla.source.daysPerMonth * 12);
  assert.ok(Math.abs(kmPerDay - Math.round(kmPerDay)) < 1e-9);
});

test("other cities rank on Turo only; a city changes the ranking", () => {
  const toronto = rankVehicles({ ...base, market: "toronto", sortBy: "totalRoi" });
  assert.ok(toronto.length > 1000);
  assert.ok(toronto.every((r) => r.market === "toronto"));
  assert.ok(toronto.every((r) => r.source.kind === "turo-model" || r.source.kind === "turo-category"));

  const vancouver = rankVehicles({ ...base, sortBy: "totalRoi" });
  assert.ok(vancouver.some((r) => r.source.kind === "tato"));
});

test("a model outside the catalogue is not ranked (no price, no costs)", () => {
  // Turo lists it; the catalogue does not, so there is nothing to divide by.
  assert.equal(analyseVehicle({ ...base, make: "Maserati", model: "Levante", year: 2021, market: "toronto" }), null);
});

test("a price override still drives the ratios", () => {
  const plain = analyseVehicle({ ...base, make: "Toyota", model: "Corolla", year: 2022 })!;
  const paid = analyseVehicle({ ...base, make: "Toyota", model: "Corolla", year: 2022, priceOverride: plain.price * 2 })!;
  assert.equal(paid.grossRevenue, plain.grossRevenue);
  assert.ok(paid.totalRoi < plain.totalRoi);
});
