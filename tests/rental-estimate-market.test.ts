import assert from "node:assert/strict";
import test from "node:test";

import { estimateVehicle } from "../lib/rental-estimate/index";
import {
  estimateForMarket,
  listAllModels,
  listAllYears,
  MIN_OWN_MONTHS,
  TATO_UPLIFT,
  turoAnnual,
} from "../lib/rental-estimate/market";
import turo from "../lib/rental-estimate/turo-market.json";

const base = { startYear: 2027, startMonth: 1, now: 2026 };
const T = turo as unknown as {
  days: Record<string, Record<string, number>>;
  cars: Record<string, Record<string, [number, number]>>;
  bodyTypes: string[];
};

test("a model we have run long enough in Vancouver keeps our own estimate", () => {
  const ours = estimateVehicle({ make: "Toyota", model: "Sienna", year: 2021, ...base });
  assert.ok(ours && ours.evidence.vehicleMonths >= MIN_OWN_MONTHS);
  const used = estimateForMarket({ market: "vancouver", make: "Toyota", model: "Sienna", year: 2021, ...base });
  assert.equal(used?.source.kind, "tato");
  assert.equal(used?.annualGross, ours.annualGross);
});

test("the same model in another city takes Turo's figure for that city, raised by the TATO uplift", () => {
  const used = estimateForMarket({ market: "toronto", make: "Toyota", model: "Sienna", year: 2021, ...base });
  assert.ok(used && used.source.kind === "turo-model");
  const figure = turoAnnual("toronto", "Toyota", "Sienna", 2021);
  assert.ok(figure);
  assert.equal(TATO_UPLIFT, 1.17);
  assert.ok(Math.abs(used.annualGross - figure.annual * TATO_UPLIFT) < 1e-6);
});

test("Turo's annual is per booked day × measured days booked × 12, not 21 days", () => {
  const figure = turoAnnual("toronto", "Toyota", "RAV4", 2022);
  assert.ok(figure && figure.kind === "turo-model");
  assert.equal(figure.daysPerMonth, T.days.toronto[figure.body]);
  assert.notEqual(figure.daysPerMonth, 21);
  assert.ok(Math.abs(figure.annual - figure.perDay * figure.daysPerMonth * 12) < 1e-6);
});

test("per booked day is the median of the model's rows two years either side", () => {
  const cars = T.cars.toronto;
  const near = [2020, 2021, 2022, 2023, 2024]
    .map((y) => cars[`Toyota|RAV4|${y}`]?.[0])
    .filter((v): v is number => v !== undefined)
    .sort((a, b) => a - b);
  const mid = Math.floor(near.length / 2);
  const expected = near.length % 2 ? near[mid] : (near[mid - 1] + near[mid]) / 2;
  assert.equal(turoAnnual("toronto", "Toyota", "RAV4", 2022)?.perDay, expected);
});

test("the twelve months add up to the annual figure", () => {
  const used = estimateForMarket({ market: "calgary", make: "Honda", model: "Civic", year: 2021, ...base });
  assert.ok(used);
  const sum = used.months.reduce((s, m) => s + m.gross, 0);
  assert.ok(Math.abs(sum - used.annualGross) < 1e-6);
  assert.ok(used.peak.gross >= used.trough.gross);
});

test("a Turo-only model can be picked and is priced without a value", () => {
  assert.ok(listAllModels("Maserati", 2026).includes("Levante"));
  const year = listAllYears("Maserati", "Levante", 2026)[0];
  assert.ok(year);
  const used = estimateForMarket({ market: "toronto", make: "Maserati", model: "Levante", year, ...base });
  assert.ok(used);
  assert.equal(used.value, null);
});

test("a car nobody has data for returns null", () => {
  assert.equal(
    estimateForMarket({ market: "vancouver", make: "Nope", model: "Nothing", year: 2022, ...base }),
    null,
  );
});

test("a body type Turo did not measure days for gets no figure, not a borrowed one", () => {
  // Montréal has no days-booked figure for super-deluxe sedans.
  assert.equal(T.days["montr-al"]["Sedan (Super Deluxe)"], undefined);
  assert.equal(turoAnnual("montr-al", "BMW", "M5", 2023), null);
});

test("the body type is the model year's own, not the newest year's", () => {
  // Turo calls a 2025 Defender a compact SUV and a 2026 one midsize.
  const figure = turoAnnual("toronto", "Land Rover", "Defender", 2025);
  assert.equal(figure?.body, "Compact SUV");
  assert.equal(figure?.daysPerMonth, T.days.toronto["Compact SUV"]);
});

test("Turo's other name for a catalogue car is folded into the catalogue name", () => {
  assert.ok(!listAllModels("Hyundai", 2026).includes("Kona EV"));
  assert.equal(turoAnnual("toronto", "Hyundai", "Kona Electric", 2022)?.kind, "turo-model");
  assert.ok(!listAllModels("MINI", 2026).includes("Countryman"));
});

test("our own history is never multiplied by the uplift", () => {
  const ours = estimateVehicle({ make: "Tesla", model: "Model 3", year: 2022, ...base });
  const used = estimateForMarket({ market: "vancouver", make: "Tesla", model: "Model 3", year: 2022, ...base });
  assert.equal(used?.source.kind, "tato");
  assert.equal(used?.annualGross, ours?.annualGross);
});
