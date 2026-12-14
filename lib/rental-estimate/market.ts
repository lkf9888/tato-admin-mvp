/**
 * The rent estimate by city: TATO's own history where we have it, Turo's
 * Carculator figures everywhere else.
 *
 * Kevin's rule (2026-12-14): a car we have actually run in Vancouver is
 * priced from our own trips; a car we have not run, and every car in any
 * other city, is priced from what Turo publishes for that city. This
 * file applies it. It sits beside `estimateVehicle` rather than inside
 * it on purpose — the rental site's quoted prices (`daily-rate.ts`) go
 * through `estimateVehicle`, and nothing here may move them.
 *
 * Turo's data (`turo-market.json`, built by scripts/build-turo-market.ts)
 * is earnings per booked day by city and model year. An annual figure is
 * that × the days a car of the same body type was actually booked per
 * month in that city × 12. Turo has no seasonality, so months are laid
 * out on our own Vancouver curve for the car's body family.
 */
import turoData from "./turo-market.json";
import {
  ESTIMATE_BAND,
  estimateVehicle,
  estimateVehicleValue,
  getCatalogEntry,
  listMakes,
  listModels,
  eligibleYears,
  oldestEligibleYear,
  seasonCurve,
  segmentFamily,
  type CatalogEntry,
  type MonthEstimate,
  type Segment,
} from "./index";

type TuroData = {
  source: {
    url: string;
    fetched: string;
    earningsWindow: string;
    daysBookedWindow: string;
  };
  markets: { id: string; name: string }[];
  bodyTypes: string[];
  days: Record<string, Record<string, number>>;
  models: Record<string, { years: number[]; bodies: Record<string, number> }>;
  cars: Record<string, Record<string, [number, number]>>;
  category: Record<string, Record<string, number>>;
};

const TURO = turoData as unknown as TuroData;

export const TURO_SOURCE = TURO.source;
export const DEFAULT_MARKET = "vancouver";
/** Vancouver first — it is where we operate — then Turo's order. */
export const MARKETS = [
  ...TURO.markets.filter((m) => m.id === DEFAULT_MARKET),
  ...TURO.markets.filter((m) => m.id !== DEFAULT_MARKET),
];

/**
 * Below this many vehicle-months of our own, a "direct" estimate is
 * still mostly the generic value curve: the per-model adjustment is
 * shrunk toward neutral with a prior of 10 months, so at 10 our history
 * carries half the weight and below it less. Those models take Turo's
 * Vancouver figure when Turo has one.
 */
export const MIN_OWN_MONTHS = 10;

/**
 * Turo's figures are the city-wide average host. On the models we have
 * run for at least MIN_OWN_MONTHS, our own earnings sit a median 17%
 * above Turo's for the same car (416 Vancouver model-years, IQR +1% to
 * +36%; docs/rental-estimate-turo-2026-12-14.csv). Every Turo-sourced
 * estimate is raised by that much so it reads as a TATO-managed car
 * (Kevin, 2026-12-14). Our own history is never multiplied.
 */
export const TATO_UPLIFT = 1.17;

/** How far a model year may sit from Turo's nearest row and still use it. */
const NEAR_YEAR_SPAN = 2;

/** Our segments as Turo's body types, for the category fallback. */
const SEGMENT_BODY: Record<Segment, string> = {
  econ: "Hatchback",
  compact: "Sedan",
  midsize: "Sedan",
  fullsize: "Sedan",
  lux_car: "Sedan (Deluxe)",
  sport: "Coupe",
  cuv_s: "Compact SUV",
  cuv_m: "Midsize SUV",
  suv_l: "Large SUV",
  van: "Minivan",
  truck: "Pickup truck",
  lux_suv: "Midsize SUV",
  ev: "Sedan",
};

/** Turo's body types onto our season families. */
function bodyFamily(body: string) {
  if (/SUV/.test(body)) return body === "Large SUV" ? "big" : "suv";
  if (/van|truck/i.test(body)) return "big";
  return "small";
}

export type EstimateSource =
  /** Our own trips, Vancouver, a model we have run long enough. */
  | { kind: "tato"; ownMonths: number; extrapolated: boolean }
  /** Our value/body-style model: Vancouver, and Turo has nothing to offer. */
  | { kind: "tato-segment"; ownMonths: number; extrapolated: boolean }
  /** Turo's figure for this model in this city: the median of its model
   *  years `fromYear`..`toYear` (within two of the asked year). */
  | {
      kind: "turo-model";
      fromYear: number;
      toYear: number;
      perDay: number;
      daysPerMonth: number;
      body: string;
      ownMonths: number;
    }
  /** Turo's average for the body type and year in this city. */
  | {
      kind: "turo-category";
      turoYear: number;
      perDay: number;
      daysPerMonth: number;
      body: string;
      ownMonths: number;
    };

export type MarketEstimate = {
  market: string;
  make: string;
  model: string;
  year: number;
  /** Estimated current value, CAD; null for a model not in our catalogue. */
  value: number | null;
  months: MonthEstimate[];
  annualGross: number;
  annualLow: number;
  annualHigh: number;
  averageMonthlyGross: number;
  peak: MonthEstimate;
  trough: MonthEstimate;
  source: EstimateSource;
};


/** Every model a user can pick: the catalogue plus Turo's list. */
export function listAllMakes(now: number): string[] {
  const makes = new Set(listMakes(now));
  const oldest = oldestEligibleYear(now);
  for (const [key, entry] of Object.entries(TURO.models)) {
    if (entry.years.some((y) => y >= oldest)) makes.add(key.split("|")[0]);
  }
  return [...makes].sort((a, b) => a.localeCompare(b, "en"));
}

export function listAllModels(make: string, now: number): string[] {
  const models = new Set(listModels(make, now));
  const oldest = oldestEligibleYear(now);
  for (const [key, entry] of Object.entries(TURO.models)) {
    const [m, model] = key.split("|");
    if (m === make && entry.years.some((y) => y >= oldest)) models.add(model);
  }
  return [...models].sort((a, b) => a.localeCompare(b, "en"));
}

/**
 * Selectable years, newest first: the catalogue's window for a model it
 * knows, otherwise the years Turo has seen, clipped to what Turo Canada
 * will still list.
 */
export function listAllYears(make: string, model: string, now: number): number[] {
  if (getCatalogEntry(make, model)) return eligibleYears(make, model, now);
  const turo = TURO.models[`${make}|${model}`];
  if (!turo) return eligibleYears("", "", now);
  const oldest = oldestEligibleYear(now);
  return turo.years.filter((y) => y >= oldest && y <= now + 1);
}

export function isCatalogued(make: string, model: string) {
  return getCatalogEntry(make, model) !== null;
}

function nearestYear(years: number[], year: number) {
  let best: number | null = null;
  for (const y of years) {
    const gap = Math.abs(y - year);
    if (gap > NEAR_YEAR_SPAN) continue;
    // Closest first; between two equally close, the newer one.
    if (best === null || gap < Math.abs(best - year) || (gap === Math.abs(best - year) && y > best)) {
      best = y;
    }
  }
  return best;
}

function median(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** Days a car of this body type is booked a month in the city; null
 *  when Turo did not measure it — no figure is better than a borrowed one. */
function daysFor(market: string, body: string) {
  return TURO.days[market]?.[body] || null;
}

/** Turo's body type for a model year: that year's, else the closest. */
function turoBody(make: string, model: string, year: number) {
  const bodies = TURO.models[`${make}|${model}`]?.bodies;
  if (!bodies) return null;
  if (bodies[year] !== undefined) return TURO.bodyTypes[bodies[year]];
  let best: number | null = null;
  for (const y of Object.keys(bodies).map(Number)) {
    const gap = Math.abs(y - year);
    if (best === null || gap < Math.abs(best - year) || (gap === Math.abs(best - year) && y > best)) best = y;
  }
  return best === null ? null : TURO.bodyTypes[bodies[best]];
}

/** Turo's per-booked-day figure for a car in a city, or null. */
function turoFigure(
  market: string,
  make: string,
  model: string,
  year: number,
  entry: CatalogEntry | null,
) {
  const cars = TURO.cars[market] ?? {};
  const prefix = `${make}|${model}|`;
  const years = Object.keys(cars)
    .filter((k) => k.startsWith(prefix))
    .map((k) => Number(k.slice(prefix.length)));
  // One model year's cell can rest on as few as five cars, and some are
  // plainly noise (a 2024 Highlander at $18 a booked day beside a 2022
  // at $61). The median of the model's cells within two years either
  // side keeps Turo's own figures but stops one odd cell from deciding.
  const near = years.filter((y) => Math.abs(y - year) <= NEAR_YEAR_SPAN).sort((a, b) => a - b);
  const turoYear = nearestYear(years, year);
  if (turoYear !== null && near.length > 0) {
    const perDay = median(near.map((y) => cars[`${prefix}${y}`][0]));
    const body = turoBody(make, model, year) ?? TURO.bodyTypes[cars[`${prefix}${turoYear}`][1]];
    const daysPerMonth = daysFor(market, body);
    if (daysPerMonth) {
      return {
        kind: "turo-model" as const,
        fromYear: near[0],
        toYear: near[near.length - 1],
        perDay,
        daysPerMonth,
        body,
      };
    }
  }

  const body = turoBody(make, model, year) ?? (entry ? SEGMENT_BODY[entry.seg] : null);
  if (!body) return null;
  const category = TURO.category[market] ?? {};
  const categoryYears = Object.keys(category)
    .filter((k) => k.startsWith(`${body}|`))
    .map((k) => Number(k.slice(body.length + 1)));
  const categoryYear = nearestYear(categoryYears, year);
  if (categoryYear === null) return null;
  const daysPerMonth = daysFor(market, body);
  if (!daysPerMonth) return null;
  return {
    kind: "turo-category" as const,
    turoYear: categoryYear,
    perDay: category[`${body}|${categoryYear}`],
    daysPerMonth,
    body,
  };
}

/**
 * Turo's annual figure for a car in a city (per booked day × days booked
 * a month × 12), with what it was built from; null when Turo has none.
 * The comparison script reads it so its numbers are the page's.
 */
export function turoAnnual(market: string, make: string, model: string, year: number) {
  const figure = turoFigure(market, make, model, year, getCatalogEntry(make, model));
  return figure ? { ...figure, annual: figure.perDay * figure.daysPerMonth * 12 } : null;
}

function lay(
  annual: number,
  family: string,
  startYear: number,
  startMonth: number,
): Pick<MarketEstimate, "months" | "annualGross" | "annualLow" | "annualHigh" | "averageMonthlyGross" | "peak" | "trough"> {
  const season = seasonCurve(family);
  const total = Object.values(season).reduce((s, v) => s + v, 0) || 12;
  const months: MonthEstimate[] = [];
  for (let i = 0; i < 12; i += 1) {
    const absolute = startMonth - 1 + i;
    const month = (absolute % 12) + 1;
    const year = startYear + Math.floor(absolute / 12);
    const gross = (annual * (season[String(month)] ?? 1)) / total;
    months.push({
      month,
      year,
      gross,
      low: gross * ESTIMATE_BAND.p25,
      high: gross * ESTIMATE_BAND.p75,
    });
  }
  const annualGross = months.reduce((s, m) => s + m.gross, 0);
  const sorted = [...months].sort((a, b) => a.gross - b.gross);
  return {
    months,
    annualGross,
    // Same annual band as estimateVehicle.
    annualLow: annualGross * (1 - (1 - ESTIMATE_BAND.p25) * 0.6),
    annualHigh: annualGross * (1 + (ESTIMATE_BAND.p75 - 1) * 0.6),
    averageMonthlyGross: annualGross / 12,
    peak: sorted[sorted.length - 1],
    trough: sorted[0],
  };
}

/**
 * Twelve months of expected host earnings for a car in a city, from
 * `startMonth` of `startYear`, or null when neither source has anything
 * to say about it.
 */
export function estimateForMarket(options: {
  market: string;
  make: string;
  model: string;
  year: number;
  startYear: number;
  /** 1-12 */
  startMonth: number;
  now?: number;
}): MarketEstimate | null {
  const { market, make, model, year, startYear, startMonth } = options;
  const now = options.now ?? startYear;
  const entry = getCatalogEntry(make, model);
  const ours = entry ? estimateVehicle({ make, model, year, startYear, startMonth, now }) : null;
  const ownMonths = ours?.evidence.vehicleMonths ?? 0;

  if (market === DEFAULT_MARKET && ours && ours.evidence.kind === "direct" && ownMonths >= MIN_OWN_MONTHS) {
    return {
      market,
      make,
      model,
      year,
      value: ours.value,
      months: ours.months,
      annualGross: ours.annualGross,
      annualLow: ours.annualLow,
      annualHigh: ours.annualHigh,
      averageMonthlyGross: ours.averageMonthlyGross,
      peak: ours.peak,
      trough: ours.trough,
      source: { kind: "tato", ownMonths, extrapolated: ours.evidence.extrapolated },
    };
  }

  const turo = turoFigure(market, make, model, year, entry);
  if (turo) {
    const annual = turo.perDay * turo.daysPerMonth * 12 * TATO_UPLIFT;
    const family = entry ? segmentFamily(entry.seg) : bodyFamily(turo.body);
    return {
      market,
      make,
      model,
      year,
      value: entry ? estimateVehicleValue(entry, year, now) : null,
      ...lay(annual, family, startYear, startMonth),
      source: { ...turo, ownMonths },
    };
  }

  // Vancouver, and Turo has nothing: our own model is the best there is.
  if (market === DEFAULT_MARKET && ours) {
    return {
      market,
      make,
      model,
      year,
      value: ours.value,
      months: ours.months,
      annualGross: ours.annualGross,
      annualLow: ours.annualLow,
      annualHigh: ours.annualHigh,
      averageMonthlyGross: ours.averageMonthlyGross,
      peak: ours.peak,
      trough: ours.trough,
      source: {
        kind: ours.evidence.kind === "direct" ? "tato" : "tato-segment",
        ownMonths,
        extrapolated: ours.evidence.extrapolated,
      },
    };
  }

  return null;
}
