/**
 * The marketing read API's arithmetic, kept apart from the database.
 *
 * Pure on purpose: everything here works on rows the loader in
 * `lib/agent-marketing.ts` has already reduced to numbers, so a test can
 * feed it anything and check that nothing identifying comes out the
 * other side. The rows it receives carry no guest, owner, plate, VIN or
 * location fields at all -- there is nowhere for one to leak from.
 *
 * Definitions (agreed in the 2026-12-03 plan):
 *   - Gross earnings are Turo's `Total earnings`, via getOrderNetEarning.
 *   - A trip counts by its start date, in Vancouver time; trips that
 *     have not started yet are left out everywhere.
 *   - Deleted trips (archived and cancelled) are gone; cancelled trips
 *     count as cancellations and add no rental days, but keep whatever a
 *     cancellation fee earned.
 *   - A car is "listed" from its first trip; it stays on the books until
 *     today, or until its last return if it has been archived.
 *   - Utilisation is rented days over listed days, capped at 1.
 *   - The owner's share comes from the owner ledger where one has been
 *     written for the trip; otherwise it is estimated from the commission
 *     terms and reported separately as estimated. A car with neither a
 *     commission rate nor an owner rule is not estimated at all: those
 *     trips are left out of owner figures and the cars counted.
 *   - The earnings plan is inferred per trip from its own figures
 *     (inferTripPlanPercent) and always marked estimated.
 */
import type { Segment } from "@/lib/rental-estimate";
import { estimateVehicleValue } from "@/lib/rental-estimate";
import {
  DEFAULT_FIXED_COSTS,
  KM_PER_RENTED_DAY,
  MAINTENANCE_PER_KM,
  REPAIR_BASE,
  brandRepairIndex,
  maintenanceAgeFactor,
  repairAgeFactor,
} from "@/lib/rental-estimate/costs";
import type { CatalogEntry } from "@/lib/rental-estimate";

export const ADDON_KEYS = [
  "delivery",
  "gas",
  "excess_distance",
  "tolls_tickets",
  "cleaning",
  "late_fee",
  "smoking",
  "airport",
  "extras",
  "other",
] as const;
export type AddonKey = (typeof ADDON_KEYS)[number];
export type Addons = Record<AddonKey, number>;

/** Which Turo column feeds which add-on bucket. Rent, boost, discounts
 *  and sales tax are not add-ons and are left out. */
export const ADDON_COLUMNS: Record<string, AddonKey> = {
  Delivery: "delivery",
  "Gas reimbursement": "gas",
  "Gas fee": "gas",
  "On-trip EV charging": "gas",
  "Post-trip EV charging": "gas",
  "Excess distance": "excess_distance",
  "Additional usage": "excess_distance",
  "Tolls & tickets": "tolls_tickets",
  "Fines (paid to host)": "tolls_tickets",
  Cleaning: "cleaning",
  "Late fee": "late_fee",
  Smoking: "smoking",
  "Airport operations fee": "airport",
  "Airport parking credit": "airport",
  Extras: "extras",
  "Improper return fee": "other",
  "Cancellation fee": "other",
  "Other fees": "other",
};

/** Fee groups that make up the rent: trip price, boost and discounts. */
export const RENT_GROUPS = new Set(["rent", "discount"]);

export type ReportVehicle = {
  id: string;
  brand: string;
  model: string;
  year: number;
  isArchived: boolean;
  managed: boolean;
  /** Valuation-model catalogue entry, for estimated owner costs. */
  catalog: CatalogEntry | null;
};

export type ReportOrder = {
  vehicleId: string;
  /** Trip start, YYYY-MM-DD in Vancouver time. */
  startKey: string;
  /** Trip end, YYYY-MM-DD in Vancouver time. */
  endKey: string;
  cancelled: boolean;
  gross: number;
  rent: number;
  rentalDays: number;
  addons: Addons;
  /** The owner's share and cleaning charge from the ledger, or estimated. */
  ownerNet: number | null;
  ownerCleaning: number;
  ownerEstimated: boolean;
  /** A managed car's trip with no ledger rows and no commission terms to
   *  estimate from: its owner share is left out (ownerNet null). */
  ownerUnestimated: boolean;
  /** The Turo earnings plan this trip ran on, inferred from its own
   *  figures, or null when they do not say. */
  planPercent: number | null;
};

/** A ledger row not tied to a trip: recurring expenses, adjustments. */
export type ReportLedgerItem = {
  vehicleId: string | null;
  dateKey: string;
  amount: number;
};

export type ReportPeriod = { from: string | null; to: string | null };

export type ReportInput = {
  vehicles: ReportVehicle[];
  orders: ReportOrder[];
  ledger: ReportLedgerItem[];
  period: ReportPeriod;
  todayKey: string;
};

export function emptyAddons(): Addons {
  return Object.fromEntries(ADDON_KEYS.map((key) => [key, 0])) as Addons;
}

function addAddons(into: Addons, from: Addons) {
  for (const key of ADDON_KEYS) into[key] += from[key];
}

export function round2(value: number) {
  return Math.round(value * 100) / 100;
}

function roundAddons(addons: Addons): Addons {
  return Object.fromEntries(ADDON_KEYS.map((key) => [key, round2(addons[key])])) as Addons;
}

function inPeriod(key: string, period: ReportPeriod) {
  if (period.from && key < period.from) return false;
  if (period.to && key > period.to) return false;
  return true;
}

function keyToUtc(key: string) {
  const [y, m, d] = key.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

/** Days from `a` to `b` inclusive; 0 when the range is empty. */
export function daysBetween(a: string, b: string) {
  if (b < a) return 0;
  return Math.round((keyToUtc(b) - keyToUtc(a)) / 86_400_000) + 1;
}

function lastDayOfMonth(month: string) {
  const [y, m] = month.split("-").map(Number);
  const day = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${month}-${String(day).padStart(2, "0")}`;
}

function maxKey(a: string, b: string | null) {
  return b && b > a ? b : a;
}
function minKey(a: string, b: string | null) {
  return b && b < a ? b : a;
}

function utilization(rented: number, listed: number) {
  if (listed <= 0) return null;
  return Math.round(Math.min(1, rented / listed) * 1000) / 1000;
}

/** First and last day each car was on the books. */
export function listingWindows(input: Pick<ReportInput, "vehicles" | "orders" | "todayKey">) {
  const firstTrip = new Map<string, string>();
  const lastReturn = new Map<string, string>();
  for (const order of input.orders) {
    const id = order.vehicleId;
    // A trip that has not started does not put a car on the books.
    if (!order.cancelled && order.startKey <= input.todayKey) {
      if (!firstTrip.has(id) || order.startKey < firstTrip.get(id)!) firstTrip.set(id, order.startKey);
      if (!lastReturn.has(id) || order.endKey > lastReturn.get(id)!) lastReturn.set(id, order.endKey);
    }
  }
  const windows = new Map<string, { listedOn: string; until: string }>();
  for (const vehicle of input.vehicles) {
    const listedOn = firstTrip.get(vehicle.id) ?? null;
    if (!listedOn) continue;
    const until = vehicle.isArchived
      ? minKey(lastReturn.get(vehicle.id) ?? input.todayKey, input.todayKey)
      : input.todayKey;
    windows.set(vehicle.id, { listedOn, until: until < listedOn ? listedOn : until });
  }
  return windows;
}

/** Listed days for one car inside [from, to]. */
function listedDaysIn(
  window: { listedOn: string; until: string } | undefined,
  from: string | null,
  to: string | null,
) {
  if (!window) return 0;
  return daysBetween(maxKey(window.listedOn, from), minKey(window.until, to));
}

type Tally = {
  trips: number;
  cancelled: number;
  rentalDays: number;
  rent: number;
  gross: number;
  addons: Addons;
  ownerNet: number;
  ownerEstimated: number;
  ownerCleaning: number;
  ownerCleaningEstimated: boolean;
  unestimatedVehicles: Set<string>;
  unestimatedTrips: number;
};

function emptyTally(): Tally {
  return {
    trips: 0,
    cancelled: 0,
    rentalDays: 0,
    rent: 0,
    gross: 0,
    addons: emptyAddons(),
    ownerNet: 0,
    ownerEstimated: 0,
    ownerCleaning: 0,
    ownerCleaningEstimated: false,
    unestimatedVehicles: new Set(),
    unestimatedTrips: 0,
  };
}

function addOrder(tally: Tally, order: ReportOrder, managed: boolean) {
  if (order.cancelled) tally.cancelled += 1;
  else {
    tally.trips += 1;
    tally.rentalDays += order.rentalDays;
    tally.rent += order.rent;
  }
  tally.gross += order.gross;
  addAddons(tally.addons, order.addons);
  if (managed && order.ownerNet != null) {
    tally.ownerNet += order.ownerNet;
    if (order.ownerEstimated) tally.ownerEstimated += order.ownerNet;
    tally.ownerCleaning += order.ownerCleaning;
    if (order.ownerEstimated && order.ownerCleaning) tally.ownerCleaningEstimated = true;
  }
  if (managed && order.ownerUnestimated) {
    tally.unestimatedVehicles.add(order.vehicleId);
    tally.unestimatedTrips += 1;
  }
}

function fleetVehicles(input: ReportInput, fleet: "managed" | "all") {
  return input.vehicles.filter((vehicle) => fleet === "all" || vehicle.managed);
}

function vehicleIndex(vehicles: ReportVehicle[]) {
  return new Map(vehicles.map((vehicle) => [vehicle.id, vehicle]));
}

// ---------------------------------------------------------------- summary

export function buildSummary(input: ReportInput, fleet: "managed" | "all") {
  const vehicles = fleetVehicles(input, fleet);
  const byId = vehicleIndex(vehicles);
  const tally = emptyTally();
  const withTrips = new Set<string>();
  const active = new Set<string>();

  for (const order of input.orders) {
    const vehicle = byId.get(order.vehicleId);
    if (!vehicle) continue;
    if (!order.cancelled) withTrips.add(vehicle.id);
    if (!inPeriod(order.startKey, input.period)) continue;
    if (!order.cancelled) active.add(vehicle.id);
    addOrder(tally, order, vehicle.managed);
  }

  // Ledger rows outside any trip (recurring expenses, adjustments) are
  // part of what owners actually ended up with.
  let ledgerExtra = 0;
  for (const item of input.ledger) {
    if (!inPeriod(item.dateKey, input.period)) continue;
    if (item.vehicleId && !byId.has(item.vehicleId)) continue;
    ledgerExtra += item.amount;
  }

  return {
    vehicles_total: withTrips.size,
    vehicles_active: active.size,
    rental_days_total: tally.rentalDays,
    trips_total: tally.trips,
    trips_cancelled: tally.cancelled,
    gross_earnings_total: round2(tally.gross),
    owner_earnings_total: round2(tally.ownerNet + ledgerExtra),
    owner_earnings_estimated: round2(tally.ownerEstimated),
    // Managed cars with trips whose owner share could not be estimated
    // (no commission rate, no rule); those trips are in neither figure above.
    owner_earnings_unestimated_vehicles: tally.unestimatedVehicles.size,
  };
}

// ---------------------------------------------------------- earnings plan

export type PlanChange = { effective_from: string; plan_percent: number; trips: number; estimated: true };

/**
 * A car's earnings plan over time, inferred trip by trip. One odd trip
 * between two runs of the same plan is a misreading, not a change, so it
 * is folded into its neighbours.
 */
export function inferPlanHistory(orders: ReportOrder[]): PlanChange[] {
  // Stable sort: trips on the same day keep the loader's order, which is
  // by start time.
  const read = orders
    .filter((order) => order.planPercent != null)
    .sort((a, b) => a.startKey.localeCompare(b.startKey));
  const runs: PlanChange[] = [];
  for (const order of read) {
    const last = runs[runs.length - 1];
    if (last && last.plan_percent === order.planPercent) last.trips += 1;
    else runs.push({ effective_from: order.startKey, plan_percent: order.planPercent!, trips: 1, estimated: true });
  }
  for (let index = 1; index < runs.length - 1; ) {
    const [before, run, after] = [runs[index - 1], runs[index], runs[index + 1]];
    if (run.trips === 1 && before.plan_percent === after.plan_percent) {
      before.trips += run.trips + after.trips;
      runs.splice(index, 2);
    } else index += 1;
  }
  return runs;
}

/** The plan in force at the end of the history, marked as inferred. */
export function currentPlan(history: PlanChange[]) {
  const last = history[history.length - 1];
  return last ? { plan_percent: last.plan_percent, estimated: true as const } : null;
}

// --------------------------------------------------------------- vehicles

export type VehicleRow = ReturnType<typeof vehicleRow>;

function vehicleRow(
  vehicle: ReportVehicle,
  tally: Tally,
  window: { listedOn: string; until: string } | undefined,
  period: ReportPeriod,
  plan: ReturnType<typeof currentPlan>,
) {
  const listed = listedDaysIn(window, period.from, period.to);
  return {
    vehicle_id: vehicle.id,
    brand: vehicle.brand,
    model: vehicle.model,
    year: vehicle.year,
    listed_on: window?.listedOn ?? null,
    earnings_plan: plan,
    trips: tally.trips,
    cancelled: tally.cancelled,
    rental_days: tally.rentalDays,
    listed_days: listed,
    utilization: utilization(tally.rentalDays, listed),
    avg_trip_days: tally.trips ? Math.round((tally.rentalDays / tally.trips) * 10) / 10 : null,
    avg_daily_rate: tally.rentalDays ? round2(tally.rent / tally.rentalDays) : null,
    gross_earnings: round2(tally.gross),
    addons: roundAddons(tally.addons),
  };
}

/** Trips up to the period's end: what the plan "as of then" is read from. */
function planTrips(orders: ReportOrder[], period: ReportPeriod) {
  return period.to ? orders.filter((order) => order.startKey <= period.to!) : orders;
}

export const VEHICLE_SORTS = ["earnings", "utilization", "trips"] as const;
export type VehicleSort = (typeof VEHICLE_SORTS)[number];

export function buildVehicleRows(input: ReportInput, fleet: "managed" | "all", sort: VehicleSort) {
  const vehicles = fleetVehicles(input, fleet);
  const windows = listingWindows(input);
  const tallies = new Map<string, Tally>();
  const tripsByVehicle = new Map<string, ReportOrder[]>();
  for (const order of input.orders) {
    tripsByVehicle.set(order.vehicleId, [...(tripsByVehicle.get(order.vehicleId) ?? []), order]);
    if (!inPeriod(order.startKey, input.period)) continue;
    let tally = tallies.get(order.vehicleId);
    if (!tally) tallies.set(order.vehicleId, (tally = emptyTally()));
    addOrder(tally, order, false);
  }

  const rows = vehicles
    // A car with no trips at all is not listed anywhere yet.
    .filter((vehicle) => windows.has(vehicle.id))
    .map((vehicle) =>
      vehicleRow(
        vehicle,
        tallies.get(vehicle.id) ?? emptyTally(),
        windows.get(vehicle.id),
        input.period,
        // The plan as of the period's end, so a past period shows the plan
        // it ran on rather than today's.
        currentPlan(inferPlanHistory(planTrips(tripsByVehicle.get(vehicle.id) ?? [], input.period))),
      ),
    );

  const key = (row: VehicleRow) =>
    sort === "utilization" ? (row.utilization ?? -1) : sort === "trips" ? row.trips : row.gross_earnings;
  rows.sort((a, b) => key(b) - key(a) || a.vehicle_id.localeCompare(b.vehicle_id));
  return rows;
}

// ---------------------------------------------------------------- monthly

/** Every month touched by the period, or by the data when it is open. */
function monthsFor(input: ReportInput, vehicleIds: Set<string>, scope: "fleet" | "vehicle") {
  let first: string | null = input.period.from;
  if (!first) {
    for (const order of input.orders) {
      if (!vehicleIds.has(order.vehicleId)) continue;
      if (!first || order.startKey < first) first = order.startKey;
    }
    // A charge before a car's first trip (insurance, say) is a month too.
    for (const item of input.ledger) {
      if (item.vehicleId && !vehicleIds.has(item.vehicleId)) continue;
      // Charges tied to no car belong to the fleet, not to one car.
      if (!item.vehicleId && scope === "vehicle") continue;
      if (!first || item.dateKey < first) first = item.dateKey;
    }
  }
  if (!first) return [];
  const last = input.period.to && input.period.to < input.todayKey ? input.period.to : input.todayKey;
  const months: string[] = [];
  let [y, m] = first.slice(0, 7).split("-").map(Number);
  const end = last.slice(0, 7);
  for (let guard = 0; guard < 600; guard += 1) {
    const month = `${y}-${String(m).padStart(2, "0")}`;
    if (month > end) break;
    months.push(month);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return months;
}

function monthBounds(month: string, period: ReportPeriod) {
  return {
    from: maxKey(`${month}-01`, period.from),
    to: minKey(lastDayOfMonth(month), period.to),
  };
}

type OwnerCostItem = { amount: number; estimated: boolean } | null;

const OWNER_COST_KEYS = [
  "insurance",
  "depreciation_or_loan",
  "cleaning",
  "maintenance",
  "repair",
  "tires",
  "tickets",
  "damage_deductible",
] as const;

/**
 * Industry estimates for what an owner pays out of pocket, from the
 * valuation model's own cost assumptions. Only called, never changed:
 * those numbers belong to the valuation model.
 */
export function estimateOwnerCosts(vehicle: ReportVehicle, month: string, rentalDays: number, listedDays: number) {
  const entry = vehicle.catalog;
  const nulls = { insurance: null, depreciation_or_loan: null, maintenance: null, repair: null } as Record<
    "insurance" | "depreciation_or_loan" | "maintenance" | "repair",
    OwnerCostItem
  >;
  if (!entry || listedDays <= 0) return nulls;
  const year = Number(month.slice(0, 4));
  const age = Math.max(0, year - vehicle.year);
  const share = listedDays / 365;
  const seg = entry.seg as Segment;
  const maintenance =
    rentalDays * (KM_PER_RENTED_DAY[seg] ?? 115) * (MAINTENANCE_PER_KM[seg] ?? 0.05) * maintenanceAgeFactor(age);
  const repair = (REPAIR_BASE[seg] ?? 800) * brandRepairIndex(entry.make) * repairAgeFactor(age) * share;
  const valueNow = estimateVehicleValue(entry, vehicle.year, year);
  const valueNext = estimateVehicleValue(entry, vehicle.year, year + 1);
  const depreciation = valueNow > 0 ? Math.max(0, valueNow - valueNext) * share : null;
  return {
    insurance: { amount: round2(DEFAULT_FIXED_COSTS.insurance * share), estimated: true },
    depreciation_or_loan: depreciation == null ? null : { amount: round2(depreciation), estimated: true },
    maintenance: { amount: round2(maintenance), estimated: true },
    repair: { amount: round2(repair), estimated: true },
  };
}

export function buildFleetMonthly(input: ReportInput, fleet: "managed" | "all") {
  const vehicles = fleetVehicles(input, fleet);
  const byId = vehicleIndex(vehicles);
  const ids = new Set(byId.keys());
  const windows = listingWindows(input);
  const months = monthsFor(input, ids, "fleet");
  const tallies = new Map(months.map((month) => [month, emptyTally()]));
  for (const order of input.orders) {
    const vehicle = byId.get(order.vehicleId);
    if (!vehicle || !inPeriod(order.startKey, input.period)) continue;
    const tally = tallies.get(order.startKey.slice(0, 7));
    if (tally) addOrder(tally, order, vehicle.managed);
  }
  const ledgerByMonth = new Map<string, number>();
  for (const item of input.ledger) {
    if (!inPeriod(item.dateKey, input.period)) continue;
    if (item.vehicleId && !ids.has(item.vehicleId)) continue;
    const month = item.dateKey.slice(0, 7);
    ledgerByMonth.set(month, (ledgerByMonth.get(month) ?? 0) + item.amount);
  }

  const rows = months.map((month) => {
    const tally = tallies.get(month)!;
    const bounds = monthBounds(month, input.period);
    let listed = 0;
    let onBooks = 0;
    for (const id of ids) {
      const days = listedDaysIn(windows.get(id), bounds.from, bounds.to);
      listed += days;
      if (days > 0) onBooks += 1;
    }
    return {
      month,
      vehicles: onBooks,
      trips: tally.trips,
      cancelled: tally.cancelled,
      rental_days: tally.rentalDays,
      utilization: utilization(tally.rentalDays, listed),
      avg_daily_rate: tally.rentalDays ? round2(tally.rent / tally.rentalDays) : null,
      gross_earnings: round2(tally.gross),
      addons: roundAddons(tally.addons),
      owner_net: round2(tally.ownerNet + (ledgerByMonth.get(month) ?? 0)),
      owner_net_estimated: round2(tally.ownerEstimated),
      owner_unestimated_vehicles: tally.unestimatedVehicles.size,
      _listed: listed,
      _rent: tally.rent,
      _unestimated: tally.unestimatedVehicles,
    };
  });

  const years = new Map<number, (typeof rows)[number][]>();
  for (const row of rows) {
    const year = Number(row.month.slice(0, 4));
    years.set(year, [...(years.get(year) ?? []), row]);
  }
  const yearly = [...years.entries()].map(([year, list]) => {
    const sum = (pick: (row: (typeof rows)[number]) => number) => list.reduce((total, row) => total + pick(row), 0);
    const rentalDays = sum((row) => row.rental_days);
    const addons = emptyAddons();
    for (const row of list) addAddons(addons, row.addons);
    return {
      year,
      trips: sum((row) => row.trips),
      cancelled: sum((row) => row.cancelled),
      rental_days: rentalDays,
      utilization: utilization(rentalDays, sum((row) => row._listed)),
      avg_daily_rate: rentalDays ? round2(sum((row) => row._rent) / rentalDays) : null,
      gross_earnings: round2(sum((row) => row.gross_earnings)),
      addons: roundAddons(addons),
      owner_net: round2(sum((row) => row.owner_net)),
      owner_net_estimated: round2(sum((row) => row.owner_net_estimated)),
      owner_unestimated_vehicles: new Set(list.flatMap((row) => [...row._unestimated])).size,
    };
  });

  return {
    monthly: rows.map(({ _listed, _rent, _unestimated, ...row }) => {
      void _listed;
      void _rent;
      void _unestimated;
      return row;
    }),
    yearly,
  };
}

// --------------------------------------------------------- vehicle detail

export function buildVehicleDetail(input: ReportInput, vehicleId: string) {
  const vehicle = input.vehicles.find((candidate) => candidate.id === vehicleId);
  if (!vehicle) return null;
  const windows = listingWindows(input);
  const window = windows.get(vehicle.id);
  const own = input.orders.filter((order) => order.vehicleId === vehicle.id);

  const total = emptyTally();
  for (const order of own) if (inPeriod(order.startKey, input.period)) addOrder(total, order, false);
  const history = inferPlanHistory(own);
  const row = vehicleRow(vehicle, total, window, input.period, currentPlan(inferPlanHistory(planTrips(own, input.period))));

  const months = monthsFor(input, new Set([vehicle.id]), "vehicle");
  const tallies = new Map(months.map((month) => [month, emptyTally()]));
  for (const order of own) {
    if (!inPeriod(order.startKey, input.period)) continue;
    const tally = tallies.get(order.startKey.slice(0, 7));
    if (tally) addOrder(tally, order, vehicle.managed);
  }
  const ledgerByMonth = new Map<string, number>();
  for (const item of input.ledger) {
    if (item.vehicleId !== vehicle.id || !inPeriod(item.dateKey, input.period)) continue;
    const month = item.dateKey.slice(0, 7);
    ledgerByMonth.set(month, (ledgerByMonth.get(month) ?? 0) + item.amount);
  }

  const monthly = months
    .map((month) => {
      const tally = tallies.get(month)!;
      const bounds = monthBounds(month, input.period);
      const listed = listedDaysIn(window, bounds.from, bounds.to);
      const charged = ledgerByMonth.get(month) ?? 0;
      const estimated = vehicle.managed ? estimateOwnerCosts(vehicle, month, tally.rentalDays, listed) : null;
      const ownerCosts: Record<(typeof OWNER_COST_KEYS)[number] | "other_charged", OwnerCostItem> = {
        insurance: estimated?.insurance ?? null,
        depreciation_or_loan: estimated?.depreciation_or_loan ?? null,
        cleaning: vehicle.managed
          ? { amount: round2(tally.ownerCleaning), estimated: tally.ownerCleaningEstimated }
          : null,
        maintenance: estimated?.maintenance ?? null,
        repair: estimated?.repair ?? null,
        // Folded into the maintenance estimate by the valuation model.
        tires: null,
        // What owners were actually fined is not recorded anywhere yet.
        tickets: null,
        damage_deductible: null,
        // Charges the operator put on the owner's statement outside any
        // trip (recurring expenses, adjustments), as a positive cost.
        other_charged: vehicle.managed ? { amount: round2(-charged), estimated: false } : null,
      };
      return {
        month,
        listed_days: listed,
        trips: tally.trips,
        cancelled: tally.cancelled,
        rental_days: tally.rentalDays,
        utilization: utilization(tally.rentalDays, listed),
        gross_earnings: round2(tally.gross),
        owner_costs: ownerCosts,
        owner_net: vehicle.managed ? round2(tally.ownerNet + charged) : null,
        owner_net_estimated: vehicle.managed ? round2(tally.ownerEstimated) : null,
        // Trips whose owner share is left out of owner_net: no ledger rows
        // and no commission terms to estimate from.
        owner_unestimated_trips: vehicle.managed ? tally.unestimatedTrips : null,
      };
    })
    // Months before the car was listed say nothing.
    .filter(
      (month) =>
        month.listed_days > 0 ||
        month.trips > 0 ||
        month.cancelled > 0 ||
        // A charge posted after the car was archived still counts.
        (month.owner_costs.other_charged?.amount ?? 0) !== 0,
    );

  const years = new Map<number, { gross: number; owner: number; estimated: number; unestimated: number }>();
  for (const month of monthly) {
    const year = Number(month.month.slice(0, 4));
    const entry = years.get(year) ?? { gross: 0, owner: 0, estimated: 0, unestimated: 0 };
    entry.gross += month.gross_earnings;
    entry.owner += month.owner_net ?? 0;
    entry.estimated += month.owner_net_estimated ?? 0;
    entry.unestimated += month.owner_unestimated_trips ?? 0;
    years.set(year, entry);
  }

  return {
    ...row,
    managed: vehicle.managed,
    monthly,
    yearly: [...years.entries()].map(([year, entry]) => ({
      year,
      gross_earnings: round2(entry.gross),
      owner_net: vehicle.managed ? round2(entry.owner) : null,
      owner_net_estimated: vehicle.managed ? round2(entry.estimated) : null,
      owner_unestimated_trips: vehicle.managed ? entry.unestimated : null,
    })),
    // The whole history, not just the period: when the plan changed is
    // context for any period.
    plan_history: history,
  };
}

// --------------------------------------------------------- owner earnings

/** Linear-interpolated quantile of a sorted list. */
export function quantile(sorted: number[], q: number) {
  if (sorted.length === 0) return null;
  const position = (sorted.length - 1) * q;
  const low = Math.floor(position);
  const high = Math.ceil(position);
  return round2(sorted[low] + (sorted[high] - sorted[low]) * (position - low));
}

export const MIN_GROUP_SIZE = 3;
const DAYS_PER_MONTH = 365.25 / 12;

/**
 * Owners' monthly take, by model, as medians and quartiles.
 *
 * A model with fewer than three cars would describe one or two real
 * owners closely enough to identify them, so those cars are pooled
 * into "other"; if the pool itself is under three, it is withheld.
 */
export function buildOwnerEarnings(input: ReportInput) {
  const vehicles = input.vehicles.filter((vehicle) => vehicle.managed);
  const windows = listingWindows(input);
  const net = new Map<string, { net: number; estimated: number }>();
  // A car with any trip whose owner share is unknown would show a
  // monthly figure that is too low; leave the car out and count it.
  const unestimated = new Set<string>();
  for (const order of input.orders) {
    if (!inPeriod(order.startKey, input.period)) continue;
    if (order.ownerUnestimated) unestimated.add(order.vehicleId);
    if (order.ownerNet == null) continue;
    const entry = net.get(order.vehicleId) ?? { net: 0, estimated: 0 };
    entry.net += order.ownerNet;
    if (order.ownerEstimated) entry.estimated += order.ownerNet;
    net.set(order.vehicleId, entry);
  }
  for (const item of input.ledger) {
    if (!item.vehicleId || !inPeriod(item.dateKey, input.period)) continue;
    const entry = net.get(item.vehicleId) ?? { net: 0, estimated: 0 };
    entry.net += item.amount;
    net.set(item.vehicleId, entry);
  }

  type Sample = { brand: string; model: string; monthly: number; estimatedShare: number };
  const samples: Sample[] = [];
  let excludedUnestimated = 0;
  for (const vehicle of vehicles) {
    if (unestimated.has(vehicle.id)) {
      excludedUnestimated += 1;
      continue;
    }
    const listed = listedDaysIn(windows.get(vehicle.id), input.period.from, input.period.to);
    // Under a month on the books is too short to call a monthly figure.
    if (listed < DAYS_PER_MONTH) continue;
    const entry = net.get(vehicle.id) ?? { net: 0, estimated: 0 };
    samples.push({
      brand: vehicle.brand,
      model: vehicle.model,
      monthly: entry.net / (listed / DAYS_PER_MONTH),
      estimatedShare: entry.net ? Math.min(1, Math.max(0, entry.estimated / entry.net)) : 0,
    });
  }

  const groups = new Map<string, Sample[]>();
  for (const sample of samples) {
    const key = `${sample.brand}\u0000${sample.model}`;
    groups.set(key, [...(groups.get(key) ?? []), sample]);
  }

  const describe = (list: Sample[]) => {
    const sorted = list.map((sample) => sample.monthly).sort((a, b) => a - b);
    return {
      vehicles: list.length,
      monthly_owner_net: {
        p25: quantile(sorted, 0.25),
        median: quantile(sorted, 0.5),
        p75: quantile(sorted, 0.75),
      },
      estimated_share:
        Math.round((list.reduce((total, sample) => total + sample.estimatedShare, 0) / list.length) * 100) / 100,
    };
  };

  const shown: Array<{ brand: string; model: string } & ReturnType<typeof describe>> = [];
  const pooled: Sample[] = [];
  for (const list of groups.values()) {
    if (list.length >= MIN_GROUP_SIZE) shown.push({ brand: list[0].brand, model: list[0].model, ...describe(list) });
    else pooled.push(...list);
  }
  shown.sort((a, b) => b.vehicles - a.vehicles || a.brand.localeCompare(b.brand) || a.model.localeCompare(b.model));

  return {
    min_group_size: MIN_GROUP_SIZE,
    excluded_unestimated_vehicles: excludedUnestimated,
    groups: shown,
    other:
      pooled.length >= MIN_GROUP_SIZE
        ? { label: "other", ...describe(pooled) }
        : { label: "other", vehicles: pooled.length, withheld: pooled.length > 0, monthly_owner_net: null },
  };
}
