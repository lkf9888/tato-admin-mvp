/**
 * Turn a Turo Carculator snapshot into the city data the rent estimate
 * reads, and write the TATO-vs-Turo comparison.
 *
 *   npx tsx scripts/build-turo-market.ts lib/rental-estimate/turo/carculator-ca-YYYY-MM-DD.json
 *
 * The snapshot is Turo's own data file behind
 * https://turo.com/ca/en/car-rental/canada/carculator — the page embeds
 * an iframe (resources.turo.com/web-iframes-components/carculator/) that
 * loads one static JSON with every Canadian market in it. Save that file
 * under `lib/rental-estimate/turo/` with the date it was fetched in the
 * name; the date is read from the file name.
 *
 * Writes:
 *   lib/rental-estimate/turo-market.json        compact copy the page imports
 *   docs/rental-estimate-turo-<date>.csv        every Vancouver car both sides price
 *   docs/rental-estimate-turo-<date>.md         summary of the above
 *
 * What is in the snapshot, and what is not:
 * - `market[city]["Make|Model|Year"]` is earnings per BOOKED day, not per
 *   month. Turo's page multiplies it by a slider that starts at a
 *   hard-coded 21 days; `utilizationMarket[city][body]` holds the days a
 *   car of that body type was actually booked per month in 2025, and that
 *   is what is used here. 21 days overstates most cars by 30-50%.
 * - `categoryMarket[city]["Body|Year"]` is the same figure for a body
 *   type, the fallback when Turo has no row for the exact model.
 * - Nothing seasonal. The month-by-month shape stays Vancouver's own.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { basename, resolve } from "node:path";

import catalogData from "../lib/rental-estimate/catalog.json";

type Raw = {
  country: string;
  currency: string;
  markets: { id: string; name: string; raw: string }[];
  years: Record<string, number[]>;
  bodyTypes: string[];
  body: Record<string, number>;
  market: Record<string, Record<string, number>>;
  categoryMarket: Record<string, Record<string, number>>;
  utilizationMarket: Record<string, Record<string, number>>;
};

const SOURCE_URL = "https://turo.com/ca/en/car-rental/canada/carculator";
/** Not cars anyone would ask us to estimate. */
const SKIP_MAKES = new Set(["Ice Cream"]);

const input = process.argv[2];
if (!input) {
  console.error("usage: npx tsx scripts/build-turo-market.ts <carculator-ca-YYYY-MM-DD.json>");
  process.exit(1);
}
const fetched = basename(input).match(/(\d{4}-\d{2}-\d{2})/)?.[1];
if (!fetched) {
  console.error("the snapshot's file name must carry the date it was fetched (YYYY-MM-DD)");
  process.exit(1);
}

const raw = JSON.parse(readFileSync(resolve(input), "utf8")) as Raw;
const root = resolve(__dirname, "..");

// Turo and the catalogue spell some names differently ("FIAT|500" vs
// "Fiat|500", "Jaguar|F-Pace" vs "Jaguar|F-PACE"). Where the two differ
// only in case, spaces or hyphens, the catalogue's spelling wins so the
// page treats them as one car.
const squash = (key: string) => key.toLowerCase().replace(/[\s-]/g, "");
const catalogBySquash = new Map(
  Object.keys(catalogData.models).map((key) => [squash(key), key] as const),
);
const catalogMakes = new Map(
  Object.values(catalogData.models).map((entry) => [entry.make.toLowerCase(), entry.make] as const),
);
// Names that differ by more than spelling but are the same car. Trims
// and powertrains Turo lists apart (Civic Si, RAV4 Plug-In Hybrid) stay
// apart; these are renames. Where both names have a row for the same
// city and year, the catalogue-named row wins.
const ALIASES: Record<string, string> = {
  "Hyundai|Kona EV": "Hyundai|Kona Electric",
  "Mercedes-Benz|CLA-Class": "Mercedes-Benz|CLA",
  "MINI|Clubman": "MINI|Cooper Clubman",
  "MINI|Countryman": "MINI|Cooper Countryman",
  "Ford|Super Duty F-250": "Ford|F-250",
  "Toyota|86": "Toyota|GR86",
  "Toyota|bZ": "Toyota|bZ4X",
  "Honda|Accord Sedan": "Honda|Accord",
  "Honda|Civic Sedan": "Honda|Civic",
};
for (const target of Object.values(ALIASES)) {
  if (!(target in catalogData.models)) throw new Error(`alias target ${target} is not in catalog.json`);
}

const canonical = (makeModel: string) => {
  if (ALIASES[makeModel]) return ALIASES[makeModel];
  const exact = catalogBySquash.get(squash(makeModel));
  if (exact) return exact;
  // A model the catalogue lacks still takes the catalogue's spelling of
  // its make, so "FIAT" and "Fiat" are not two makes in the picker.
  const [make, model] = makeModel.split("|");
  return `${catalogMakes.get(make.toLowerCase()) ?? make}|${model}`;
};

const round = (n: number) => Math.round(n * 100) / 100;

// Aliased names go last, so a catalogue-named row is never overwritten.
const aliasedLast = <T,>(entries: [string, T][], nameOf: (key: string) => string) =>
  [...entries].sort((a, b) => Number(nameOf(a[0]) in ALIASES) - Number(nameOf(b[0]) in ALIASES));

// Body type per model year: Turo reclassifies some cars between years
// (a 2025 Defender is a compact SUV, a 2026 one midsize).
const models: Record<string, { years: number[]; bodies: Record<string, number> }> = {};
for (const [makeModel, years] of aliasedLast(Object.entries(raw.years), (k) => k)) {
  if (SKIP_MAKES.has(makeModel.split("|")[0])) continue;
  const key = canonical(makeModel);
  const bodies = { ...(models[key]?.bodies ?? {}) };
  for (const y of years) {
    const body = raw.body[`${makeModel}|${y}`];
    if (body !== undefined && bodies[y] === undefined) bodies[y] = body;
  }
  if (Object.keys(bodies).length === 0) continue;
  const merged = new Set([...(models[key]?.years ?? []), ...years]);
  models[key] = { years: [...merged].sort((a, b) => b - a), bodies };
}

const cars: Record<string, Record<string, [number, number]>> = {};
const category: Record<string, Record<string, number>> = {};
const days: Record<string, Record<string, number>> = {};
for (const { id } of raw.markets) {
  cars[id] = {};
  const rows = aliasedLast(Object.entries(raw.market[id] ?? {}), (k) => k.split("|").slice(0, 2).join("|"));
  for (const [key, perDay] of rows) {
    const [make, model, year] = key.split("|");
    if (SKIP_MAKES.has(make)) continue;
    const body = raw.body[key];
    if (body === undefined || !(perDay > 0)) continue;
    const target = `${canonical(`${make}|${model}`)}|${year}`;
    if (cars[id][target]) continue;
    cars[id][target] = [round(perDay), body];
  }
  category[id] = Object.fromEntries(
    Object.entries(raw.categoryMarket[id] ?? {}).map(([k, v]) => [k, round(v)]),
  );
  days[id] = raw.utilizationMarket[id] ?? {};
}

const out = {
  source: {
    url: SOURCE_URL,
    fetched,
    earningsWindow: "2025-08-01..2026-08-31",
    daysBookedWindow: "2025-01-01..2025-12-31",
    note: "Per-booked-day host earnings (CAD) by city and model year, from Turo's Carculator data file; days booked per month by city and body type.",
  },
  markets: raw.markets.map(({ id, name }) => ({ id, name })),
  bodyTypes: raw.bodyTypes,
  days,
  models,
  cars,
  category,
};
writeFileSync(resolve(root, "lib/rental-estimate/turo-market.json"), JSON.stringify(out) + "\n");
console.log(
  `turo-market.json: ${raw.markets.length} markets, ${Object.keys(models).length} models, ` +
    `${Object.values(cars).reduce((n, c) => n + Object.keys(c).length, 0)} city model-years`,
);

// ---- comparison ------------------------------------------------------
// Imported only now: market.ts reads the file just written.
async function compare() {
  const { estimateVehicle } = await import("../lib/rental-estimate/index");
  const { estimateForMarket, turoAnnual, listAllYears, MIN_OWN_MONTHS, TATO_UPLIFT } = await import(
    "../lib/rental-estimate/market"
  );

  const now = Number(fetched!.slice(0, 4));
  const rows: string[][] = [
    [
      "make",
      "model",
      "year",
      "city",
      "tato_annual",
      "tato_basis",
      "tato_vehicle_months",
      "turo_basis",
      "turo_cell_per_booked_day",
      "turo_per_booked_day_used",
      "turo_years_used",
      "turo_days_per_month",
      "turo_annual",
      "turo_annual_uplifted",
      "page_annual",
      "difference_pct",
      "adopted",
      "reason",
    ],
  ];
  const summary = { tato: 0, turo: 0, over20: 0, total: 0 };
  const big: { key: string; tato: number; turo: number; diff: number; adopted: string; page: number }[] = [];

  // Every catalogue model-year the page lets you pick, so each row can be
  // reproduced on the page.
  const picks = Object.values(catalogData.models).flatMap((entry) =>
    listAllYears(entry.make, entry.model, now).map((year) => ({ make: entry.make, model: entry.model, year })),
  );
  for (const { make, model, year } of picks) {
    const key = `${make}|${model}|${year}`;
    const cellPerDay = out.cars.vancouver?.[key]?.[0];
    const ours = estimateVehicle({ make, model, year, startYear: now + 1, startMonth: 1, now });
    if (!ours) continue;
    const used = estimateForMarket({
      market: "vancouver",
      make,
      model,
      year,
      startYear: now + 1,
      startMonth: 1,
      now,
    });
    if (!used) continue;
    const turo = turoAnnual("vancouver", make, model, year);
    if (!turo) continue;
    const diff = (ours.annualGross - turo.annual) / turo.annual;
    const adopted = used.source.kind === "tato" ? "TATO" : "Turo";
    const reason =
      adopted === "TATO"
        ? `we have run this model for ${ours.evidence.vehicleMonths} vehicle-months`
        : ours.evidence.kind === "direct"
          ? `only ${ours.evidence.vehicleMonths} vehicle-months of our own (under ${MIN_OWN_MONTHS})`
          : "we have not run this model";
    summary.total += 1;
    summary[adopted === "TATO" ? "tato" : "turo"] += 1;
    if (Math.abs(diff) > 0.2) summary.over20 += 1;
    if (Math.abs(diff) > 0.2) {
      big.push({ key, tato: ours.annualGross, turo: turo.annual, diff, adopted, page: used.annualGross });
    }
    rows.push([
      make,
      model,
      String(year),
      "Vancouver",
      String(Math.round(ours.annualGross)),
      ours.evidence.kind,
      String(ours.evidence.vehicleMonths),
      turo.kind === "turo-model" ? "model" : `${turo.body} average`,
      cellPerDay === undefined ? "" : String(cellPerDay),
      turo.perDay.toFixed(2),
      turo.kind === "turo-model"
        ? turo.fromYear === turo.toYear
          ? String(turo.fromYear)
          : `${turo.fromYear}-${turo.toYear}`
        : String(turo.turoYear),
      String(turo.daysPerMonth),
      String(Math.round(turo.annual)),
      String(Math.round(turo.annual * TATO_UPLIFT)),
      String(Math.round(used.annualGross)),
      (diff * 100).toFixed(1),
      adopted,
      reason,
    ]);
  }

  const csv = rows
    .map((r) => r.map((c) => (/[",]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(","))
    .join("\n");
  writeFileSync(resolve(root, `docs/rental-estimate-turo-${fetched}.csv`), csv + "\n");

  big.sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff));
  const money = (n: number) => `$${Math.round(n).toLocaleString("en-CA")}`;
  const md = [
    `# Rent estimate: TATO history vs Turo Carculator (${fetched})`,
    "",
    `Source: ${SOURCE_URL} (data file fetched ${fetched}; earnings ${out.source.earningsWindow}, days booked ${out.source.daysBookedWindow}).`,
    "",
    "Rows are every catalogue model-year the page offers in Vancouver that both sides can price; where Turo has no row for the model, its average for the body type and year is used (`turo_basis`). Turo's annual figure is its per-booked-day earnings × the days a car of that body type was actually booked per month in Vancouver × 12 — not the 21 days Turo's page starts its slider at. Per-booked-day is the median of the model's Turo rows within two model years either side, so one thin row cannot decide a car.",
    "",
    `\`difference_pct\` compares our model with Turo's raw figure. The page multiplies every Turo figure by ${TATO_UPLIFT} (TATO management uplift: the median TATO/Turo ratio on models we have run for ${MIN_OWN_MONTHS}+ vehicle-months); \`page_annual\` is what the page shows.`,
    "",
    `Rule: in Vancouver, a model we have run for at least ${MIN_OWN_MONTHS} vehicle-months keeps our own estimate; everything else, and every other city, uses Turo's figure; where Turo has nothing for the car, Vancouver falls back on our own model. Full list: \`rental-estimate-turo-${fetched}.csv\`.`,
    "",
    `- Vancouver model-years both sides price: ${summary.total}`,
    `- Kept on TATO history: ${summary.tato}`,
    `- Now on Turo's figure: ${summary.turo}`,
    `- Differ by more than 20%: ${summary.over20}`,
    "",
    "## Largest differences",
    "",
    `| Car | TATO model | Turo raw | TATO vs Turo | Used | Page (Turo ×${TATO_UPLIFT}) |`,
    "| --- | ---: | ---: | ---: | --- | ---: |",
    ...big
      .slice(0, 40)
      .map(
        (b) =>
          `| ${b.key.split("|").join(" ")} | ${money(b.tato)} | ${money(b.turo)} | ${b.diff > 0 ? "+" : ""}${(b.diff * 100).toFixed(0)}% | ${b.adopted} | ${money(b.page)} |`,
      ),
    "",
  ].join("\n");
  writeFileSync(resolve(root, `docs/rental-estimate-turo-${fetched}.md`), md);
  console.log(
    `comparison: ${summary.total} Vancouver model-years, ${summary.tato} kept on TATO, ` +
      `${summary.turo} on Turo, ${summary.over20} differ by >20%`,
  );
}

compare().catch((error) => {
  console.error(error);
  process.exit(1);
});
