import { OrderSource, OrderStatus, Prisma, type Vehicle } from "@prisma/client";
import { parse } from "date-fns";

import { syncOrderOwnerLedger } from "@/lib/owner-ledger";
import { cancellationFields } from "@/lib/order-timeline";
import { updateOrderAndCar } from "@/lib/order-vehicle-change";
import { prisma } from "@/lib/prisma";
import {
  foldLatinLookalikes,
  getNetEarningFromFinancials,
  normalizeText,
  parseNumberValue,
  roundCurrencyAmount,
  safeString,
} from "@/lib/utils";

export type CsvFieldMapping = {
  vehicleLabel?: string;
  vehicleName?: string;
  externalVehicleId?: string;
  vin?: string;
  renterName?: string;
  renterPhone?: string;
  pickupDatetime?: string;
  returnDatetime?: string;
  pickupLocation?: string;
  returnLocation?: string;
  tripPrice?: string;
  totalEarnings?: string;
  totalPrice?: string;
  externalOrderId?: string;
  status?: string;
};

type CsvImportRow = Record<string, string>;
export type ProjectedImportVehicleOption = {
  key: string;
  label: string;
  secondaryLabel: string;
  rowCount: number;
};
const csvFieldKeys = new Set<string>([
  "vehicleLabel",
  "vehicleName",
  "externalVehicleId",
  "vin",
  "renterName",
  "renterPhone",
  "pickupDatetime",
  "returnDatetime",
  "pickupLocation",
  "returnLocation",
  "tripPrice",
  "totalEarnings",
  "totalPrice",
  "externalOrderId",
  "status",
]);

export function orderRangesOverlap(
  startA: Date,
  endA: Date,
  startB: Date,
  endB: Date,
) {
  return startA < endB && endA > startB;
}

/**
 * The trips already on this car that a proposed booking would collide
 * with.
 *
 * Used to *say* what is in the way, not to stop anything: overlapping
 * bookings are allowed here (a fleet really does double-book and sort
 * it out afterwards, and the grid paints both red). What was missing
 * was the name. "Conflict" on its own sends the operator hunting
 * through the calendar for a trip the server had already found.
 */
export async function findConflictingOrders({
  vehicleId,
  pickupDatetime,
  returnDatetime,
  excludeOrderId,
}: {
  vehicleId: string;
  pickupDatetime: Date;
  returnDatetime: Date;
  excludeOrderId?: string;
}) {
  const candidates = await prisma.order.findMany({
    where: {
      vehicleId,
      isArchived: false,
      status: { not: OrderStatus.cancelled },
      ...(excludeOrderId ? { id: { not: excludeOrderId } } : {}),
      // Cheap pre-filter; the exact test is below, on the same rule
      // `reconcileVehicleConflicts` uses, so the two can never disagree
      // about what counts as an overlap.
      pickupDatetime: { lt: returnDatetime },
      returnDatetime: { gt: pickupDatetime },
    },
    select: {
      id: true,
      renterName: true,
      pickupDatetime: true,
      returnDatetime: true,
      source: true,
    },
    orderBy: { pickupDatetime: "asc" },
    take: 5,
  });

  return candidates.filter((candidate) =>
    orderRangesOverlap(
      pickupDatetime,
      returnDatetime,
      candidate.pickupDatetime,
      candidate.returnDatetime,
    ),
  );
}

export async function reconcileVehicleConflicts(vehicleId: string) {
  const orders = await prisma.order.findMany({
    where: {
      vehicleId,
      isArchived: false,
      status: {
        not: OrderStatus.cancelled,
      },
    },
    orderBy: {
      pickupDatetime: "asc",
    },
  });

  const conflictedIds = new Set<string>();

  for (let index = 0; index < orders.length; index += 1) {
    const current = orders[index];
    for (let nextIndex = index + 1; nextIndex < orders.length; nextIndex += 1) {
      const candidate = orders[nextIndex];
      if (
        orderRangesOverlap(
          current.pickupDatetime,
          current.returnDatetime,
          candidate.pickupDatetime,
          candidate.returnDatetime,
        )
      ) {
        conflictedIds.add(current.id);
        conflictedIds.add(candidate.id);
      }
    }
  }

  await prisma.$transaction(
    orders.map((order) =>
      prisma.order.update({
        where: { id: order.id },
        data: { hasConflict: conflictedIds.has(order.id) },
      }),
    ),
  );
}

export async function logActivity(input: {
  workspaceId?: string | null;
  actor: string;
  action: string;
  entityType: string;
  entityId: string;
  metadata?: unknown;
}) {
  await prisma.activityLog.create({
    data: {
      workspaceId: input.workspaceId ?? undefined,
      actor: input.actor,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId,
      metadata: input.metadata ? JSON.stringify(input.metadata) : undefined,
    },
  });
}

function tokenizeVehicleReference(value?: string | null) {
  return (value ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .map((token) => token.trim())
    .filter((token) => token.length >= 4);
}

function vehicleMatchesCsvRecord(
  vehicle: Vehicle,
  refs: {
    vehicleLabel?: string;
    vehicleName?: string;
    externalVehicleId?: string;
    vin?: string;
  },
) {
  const normalizedTargets = new Set(
    [
      refs.vehicleLabel,
      refs.vehicleName,
      refs.externalVehicleId,
      refs.vin,
      ...tokenizeVehicleReference(refs.vehicleLabel),
    ]
      .filter(Boolean)
      .map((value) => normalizeText(value)),
  );

  if (normalizedTargets.size === 0) return false;

  const vehicleCandidates = [
    vehicle.nickname,
    vehicle.plateNumber,
    vehicle.turoListingName,
    vehicle.turoVehicleCode,
    vehicle.vin,
    `${vehicle.brand} ${vehicle.model}`,
    `${vehicle.brand} ${vehicle.model} ${vehicle.year}`,
  ]
    .filter(Boolean)
    .map((value) => normalizeText(value));

  return vehicleCandidates.some((candidate) => normalizedTargets.has(candidate));
}

function resolveVehicleFromCsv(
  vehicles: Vehicle[],
  refs: {
  vehicleLabel?: string;
  vehicleName?: string;
  externalVehicleId?: string;
  vin?: string;
},
) {
  // The plate goes first, and the order matters more than it looks.
  //
  // VIN and Turo's vehicle id used to win, on the reasoning that they
  // are stronger identifiers than a string parsed out of a label. They
  // are — but not the copies we hold, because `syncVehicleFromCsvRow`
  // writes a row's VIN and vehicle id onto whichever vehicle the row
  // matched. So one wrong match is permanent and self-reinforcing: the
  // mis-matched car now carries the other car's identifiers, they
  // outrank the plate on every later import, and the plate never gets
  // to correct anything.
  //
  // That is not hypothetical. A603JM ended up holding A661GL's VIN and
  // vehicle id, so all 25 of A661GL's trips filed onto A603JM, and
  // re-importing only re-confirmed it.
  //
  // The plate is stated per row by Turo and is the identifier the
  // operator can actually check. VIN and vehicle id stay as fallbacks
  // for rows whose label carries no readable plate.
  const extractedPlate = extractPlateNumber(
    refs.vehicleLabel,
    refs.externalVehicleId,
    refs.vin,
  );
  if (extractedPlate) {
    const byPlate = vehicles.find(
      (vehicle) => normalizeText(vehicle.plateNumber) === normalizeText(extractedPlate),
    );
    if (byPlate) return byPlate;
  }

  const normalizedVin = normalizeText(refs.vin);
  if (normalizedVin) {
    const byVin = vehicles.find((vehicle) => normalizeText(vehicle.vin) === normalizedVin);
    if (byVin) return byVin;
  }

  const normalizedExternalVehicleId = normalizeText(refs.externalVehicleId);
  if (normalizedExternalVehicleId) {
    const byTuroVehicleCode = vehicles.find(
      (vehicle) => normalizeText(vehicle.turoVehicleCode) === normalizedExternalVehicleId,
    );
    if (byTuroVehicleCode) return byTuroVehicleCode;
  }

  if (normalizedVin || normalizedExternalVehicleId || extractedPlate) {
    return undefined;
  }

  return vehicles.find((vehicle) => vehicleMatchesCsvRecord(vehicle, refs));
}

async function findExistingImportedOrder(input: {
  workspaceId: string;
  externalOrderId: string;
}) {
  // Turo CSV rows are deduped strictly by Reservation ID. Do not fall
  // back to vehicle/renter/time matching; trip dates and amounts can
  // change between exports, and those changes should update the same
  // order while preserving its attachments.
  return prisma.order.findFirst({
    where: {
      workspaceId: input.workspaceId,
      source: OrderSource.turo,
      externalOrderId: input.externalOrderId,
    },
  });
}

/**
 * What a CSV row marking a known trip cancelled records. The export
 * carries no cancellation time, so none is invented (mail fills it in);
 * and an earning already recorded stays, since an older export may have
 * briefly put the trip back on with an older figure.
 */
function csvCancellation(existing: Parameters<typeof cancellationFields>[0] & { earningBeforeCancel: number | null }) {
  const fields = cancellationFields(existing, OrderStatus.cancelled);
  if (!("cancelledAt" in fields)) return fields;
  return {
    cancelledAt: existing.cancelledAt ?? null,
    earningBeforeCancel: existing.earningBeforeCancel ?? fields.earningBeforeCancel,
  };
}

/**
 * Create a row's order -- or, when another writer (the mail sync, the
 * reader) created the same reservation since this row looked it up,
 * update theirs. On Postgres a unique index on the reservation turns
 * that race into P2002; without this, the row would fail and the import
 * report a trip that is in fact on the calendar. Fields the payload only
 * carried over from a missing `existing` (notes; phone and places the
 * CSV left blank) are taken from the order found instead. SQLite has no
 * such index, so there this never catches anything.
 */
async function createImportedOrder(payload: Prisma.OrderUncheckedCreateInput, touchedVehicleIds: Set<string>) {
  try {
    return await prisma.order.create({ data: payload });
  } catch (error) {
    if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002")) throw error;
    const winner = await prisma.order.findFirst({
      where: { workspaceId: payload.workspaceId, source: OrderSource.turo, externalOrderId: payload.externalOrderId },
    });
    if (!winner) throw error;
    // The row may move the trip to another car: recheck the one it leaves.
    touchedVehicleIds.add(winner.vehicleId);
    return updateOrderAndCar({
      orderId: winner.id,
      actor: payload.createdBy,
      data: {
        ...payload,
        notes: winner.notes,
        // The payload fell back to a missing order's price; the winner's
        // stands when this row has none.
        totalPrice: payload.totalPrice ?? winner.totalPrice,
        renterPhone: payload.renterPhone || winner.renterPhone,
        pickupLocation: payload.pickupLocation || winner.pickupLocation,
        returnLocation: payload.returnLocation || winner.returnLocation,
        ...(payload.status === OrderStatus.cancelled ? csvCancellation(winner) : {}),
      },
    });
  }
}

function parseCsvOrderStatus(value?: string) {
  const normalized = normalizeText(value);
  if (normalized === "ongoing" || normalized === "in progress" || normalized === "in-progress") {
    return OrderStatus.ongoing;
  }
  if (normalized === "completed") return OrderStatus.completed;
  if (
    normalized === "cancelled" ||
    normalized === "canceled" ||
    normalized.includes("cancellation")
  ) {
    return OrderStatus.cancelled;
  }
  return OrderStatus.booked;
}

// Order matters. date-fns's `yyyy` token matches 1-4 digits greedily,
// so `M/d/yyyy` happily consumes "3/8/26" and yields the year 26 AD —
// which passes the isNaN check and imports as a real order that then
// vanishes from every date-filtered view. The two-digit `yy` formats
// have to be tried *first* so they claim those strings. Verified that
// this ordering still resolves four-digit years correctly, because
// date-fns rejects trailing content: "3/8/2026 9:00 AM" fails `M/d/yy`
// (leftover "26 9:00 AM") and falls through to the `yyyy` entries.
//
// The real Turo earnings export uses `yyyy-MM-dd hh:mm a`
// ("2025-12-20 09:00 PM") — confirmed against a 2,183-row export. The
// AM/PM marker is honoured, not silently dropped, for the same
// trailing-content reason: `yyyy-MM-dd HH:mm` does not match a string
// ending in " PM".
const CSV_DATE_FORMATS = [
  // ISO-ish formats — what Turo actually emits today
  "yyyy-MM-dd HH:mm:ss",
  "yyyy-MM-dd HH:mm",
  "yyyy-MM-dd hh:mm a",
  "yyyy-MM-dd h:mm a",
  "yyyy-MM-dd'T'HH:mm:ss",
  "yyyy-MM-dd'T'HH:mm",
  // Two-digit years first — see note above
  "M/d/yy h:mm a",
  "M/d/yy hh:mm a",
  "M/d/yy H:mm",
  "MM/dd/yy hh:mm a",
  "MM/dd/yy HH:mm",
  // US-style four-digit-year formats
  "MM/dd/yyyy hh:mm a",
  "MM/dd/yyyy h:mm a",
  "MM/dd/yyyy HH:mm",
  "M/d/yyyy h:mm a",
  "M/d/yyyy hh:mm a",
  "M/d/yyyy HH:mm",
  "M/d/yyyy H:mm",
  // Month-name formats, e.g. "Apr 22, 2026 9:00 AM"
  "MMM d, yyyy h:mm a",
  "MMM d, yyyy hh:mm a",
  "MMM dd, yyyy h:mm a",
  "MMMM d, yyyy h:mm a",
  "MMMM d, yyyy hh:mm a",
  // Date-only fallbacks
  "yyyy-MM-dd",
  "M/d/yy",
  "MM/dd/yyyy",
  "M/d/yyyy",
];

// A trip date outside this range is a parse artifact, not real data.
// Guards against a format matching the wrong way round (year 26 AD)
// and against V8's fuzzy `new Date()` inventing a plausible-looking
// date from garbage.
const MIN_PLAUSIBLE_YEAR = 2000;
const MAX_PLAUSIBLE_YEAR = 2100;

function getCsvImportTimeZone() {
  return process.env.CSV_IMPORT_TIMEZONE?.trim() || "America/Vancouver";
}

function zonedWallClockToUtc(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
  timeZone: string,
) {
  const utcGuess = Date.UTC(year, month - 1, day, hour, minute, second);
  const dtf = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour12: false,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  const parts = dtf.formatToParts(new Date(utcGuess));
  const map: Record<string, string> = {};
  for (const part of parts) {
    if (part.type !== "literal") map[part.type] = part.value;
  }
  const tzYear = Number(map.year);
  const tzMonth = Number(map.month);
  const tzDay = Number(map.day);
  const tzHour = Number(map.hour === "24" ? "00" : map.hour);
  const tzMinute = Number(map.minute);
  const tzSecond = Number(map.second);
  const tzAsUtc = Date.UTC(tzYear, tzMonth - 1, tzDay, tzHour, tzMinute, tzSecond);
  const offset = tzAsUtc - utcGuess;
  return new Date(utcGuess - offset);
}

function parseCsvDate(value: string) {
  const timeZone = getCsvImportTimeZone();
  const trimmed = value.trim();

  for (const format of CSV_DATE_FORMATS) {
    const parsed = parse(trimmed, format, new Date());
    if (Number.isNaN(parsed.getTime())) continue;

    const year = parsed.getFullYear();
    if (year < MIN_PLAUSIBLE_YEAR || year > MAX_PLAUSIBLE_YEAR) continue;

    return zonedWallClockToUtc(
      year,
      parsed.getMonth() + 1,
      parsed.getDate(),
      parsed.getHours(),
      parsed.getMinutes(),
      parsed.getSeconds(),
      timeZone,
    );
  }

  // No `new Date(trimmed)` fallback. V8's legacy parser does not return
  // Invalid Date for junk — "4/22/2026 9:00 AM PDT" yields 2022-06-04,
  // roughly four years off, which then passes the caller's isNaN check
  // and imports as a real order. It also bypasses `zonedWallClockToUtc`
  // entirely, so such rows would be stored in the server's timezone
  // while every other row in the same file uses CSV_IMPORT_TIMEZONE.
  //
  // Returning an Invalid Date makes the caller fail the row and surface
  // it in ImportBatch.failures, where the operator can see the
  // unrecognized format and we can add it here.
  return new Date(NaN);
}

function extractFinancialsFromRow(row: CsvImportRow) {
  return Object.fromEntries(
    Object.entries(row).filter(([key]) =>
      [
        "Trip price",
        "Boost price",
        "3-day discount",
        "1-week discount",
        "2-week discount",
        "3-week discount",
        "1-month discount",
        "2-month discount",
        "3-month discount",
        "Non-refundable discount",
        "Early bird discount",
        "Host promotional credit",
        "Delivery",
        "Excess distance",
        "Extras",
        "Cancellation fee",
        "Additional usage",
        "Late fee",
        "Improper return fee",
        "Airport operations fee",
        "Airport parking credit",
        "Tolls & tickets",
        "On-trip EV charging",
        "Post-trip EV charging",
        "Smoking",
        "Cleaning",
        "Fines (paid to host)",
        "Gas reimbursement",
        "Gas fee",
        "Other fees",
        "Sales tax",
        "Total earnings",
      ].includes(key),
    ),
  );
}

function buildSourceMetadata(row: CsvImportRow) {
  const financials = extractFinancialsFromRow(row);

  return JSON.stringify({
    vehicle: {
      label: row["Vehicle"] ?? null,
      name: row["Vehicle name"] ?? null,
      vehicleId: row["Vehicle id"] ?? null,
      vin: row["VIN"] ?? null,
    },
    financials,
    rawRow: row,
  });
}

function extractPlateNumber(vehicleLabel?: string, externalVehicleId?: string, vin?: string) {
  // Fold look-alike letters to Latin before anything reads this
  // string. Every rule below is written in `[A-Za-z0-9]`, and rule 3
  // strips whatever is not, so a Cyrillic A -- which Turo's export
  // really does use on at least one plate -- was not preserved and
  // not converted: it was deleted, and A661GL was recorded as 661GL.
  // A plate that no longer contains its own first letter cannot be
  // found by typing it, which is how a car ends up invisible in a
  // fleet it was correctly imported into.
  const label = foldLatinLookalikes(vehicleLabel ?? "");

  // 1. Explicit BC-style plate marker, e.g. "Tesla Model Y #A603JM".
  const bcPlateMatch = label.match(/#([A-Za-z0-9]+)/);
  if (bcPlateMatch?.[1]) return bcPlateMatch[1].toUpperCase();

  // 2. Parenthesised plate, e.g. "2022 Tesla Model Y (A603JM)".
  const parenPlateMatch = label.match(/\(([A-Za-z0-9]{5,10})\)/);
  if (parenPlateMatch?.[1] && !/^\d+$/.test(parenPlateMatch[1])) {
    return parenPlateMatch[1].toUpperCase();
  }

  // 3. A plate-shaped token (letters+digits) inside the label. Skip pure-digit
  // tokens because a leading year (e.g. "2022 Tesla Model Y") must NOT be
  // treated as the plate — that collapses every 2022-year car into one row.
  const plateLikeToken = label
    .split(/[\s,()\[\]]+/)
    .map((token) => token.replace(/[^A-Za-z0-9]/g, "").trim())
    .find(
      (token) =>
        token.length >= 5 &&
        token.length <= 10 &&
        /[A-Za-z]/.test(token) &&
        /[0-9]/.test(token),
    );
  if (plateLikeToken) return plateLikeToken.toUpperCase();

  // 4. Deterministic fallbacks — these guarantee each Turo vehicle gets its
  // own plate bucket even when the label has no plate.
  if (externalVehicleId) return `TURO-${externalVehicleId}`;
  if (vin) return `VIN-${vin.slice(-8).toUpperCase()}`;
  return null;
}

function buildPlateNumberCandidates(
  vehicleLabel?: string,
  externalVehicleId?: string,
  vin?: string,
) {
  return Array.from(
    new Set(
      [
        extractPlateNumber(vehicleLabel, externalVehicleId, vin),
        // What this label used to produce, before look-alike letters
        // were folded instead of dropped. Kept as a lookup candidate
        // so a car already imported under the mangled plate is FOUND
        // and repaired rather than duplicated -- a second copy would
        // be worse than the original bug, because two cars of one
        // model make every booking email for it ambiguous, and
        // ambiguous mail files nothing at all.
        legacyStrippedPlate(vehicleLabel),
        externalVehicleId ? `TURO-${externalVehicleId}` : null,
        vin ? `VIN-${vin.slice(-8).toUpperCase()}` : null,
      ].filter(Boolean) as string[],
    ),
  );
}

/** The plate this label produced when non-ASCII letters were deleted. */
function legacyStrippedPlate(vehicleLabel?: string): string | null {
  if (!vehicleLabel) return null;
  const folded = foldLatinLookalikes(vehicleLabel);
  if (folded === vehicleLabel) return null;
  return extractPlateNumberFrom(vehicleLabel);
}

/** `extractPlateNumber`'s rule 3, applied to a label as-is. */
function extractPlateNumberFrom(vehicleLabel: string): string | null {
  const token = vehicleLabel
    .split(/[\s,()\[\]]+/)
    .map((part) => part.replace(/[^A-Za-z0-9]/g, "").trim())
    .find(
      (part) =>
        part.length >= 5 && part.length <= 10 && /[A-Za-z]/.test(part) && /[0-9]/.test(part),
    );
  return token ? token.toUpperCase() : null;
}

async function findAvailablePlateNumber(candidates: string[], workspaceId: string) {
  for (const candidate of candidates) {
    const existing = await prisma.vehicle.findFirst({
      where: { plateNumber: candidate },
      select: { workspaceId: true },
    });
    if (!existing || existing.workspaceId === workspaceId) {
      return candidate;
    }
  }

  const base = candidates[0];
  if (!base) return null;
  const suffix = workspaceId.replace(/[^a-zA-Z0-9]/g, "").slice(-6).toUpperCase() || "LOCAL";
  const fallback = `${base}-${suffix}`;
  const existingFallback = await prisma.vehicle.findFirst({
    where: { plateNumber: fallback },
    select: { id: true },
  });
  return existingFallback ? null : fallback;
}

function buildProjectedVehicleKey(input: {
  vehicleLabel?: string;
  vehicleName?: string;
  externalVehicleId?: string;
  vin?: string;
}) {
  if (input.vin) return `vin:${normalizeText(input.vin)}`;
  if (input.externalVehicleId) return `vehicle:${normalizeText(input.externalVehicleId)}`;
  const plateNumber = extractPlateNumber(
    input.vehicleLabel,
    input.externalVehicleId,
    input.vin,
  );
  if (plateNumber) return `plate:${plateNumber}`;
  if (input.vehicleName) return `name:${normalizeText(input.vehicleName)}`;
  if (input.vehicleLabel) return `label:${normalizeText(input.vehicleLabel)}`;
  return null;
}

function buildProjectedVehicleLabels(input: {
  vehicleLabel?: string;
  vehicleName?: string;
  externalVehicleId?: string;
  vin?: string;
}) {
  const label =
    input.vehicleName?.trim() ||
    input.vehicleLabel?.trim() ||
    input.externalVehicleId?.trim() ||
    input.vin?.trim() ||
    "Imported vehicle";

  const secondaryLabel = [
    input.vehicleLabel?.trim(),
    input.externalVehicleId?.trim(),
    input.vin?.trim(),
  ]
    .filter(Boolean)
    .join(" · ");

  return {
    label,
    secondaryLabel,
  };
}

/**
 * Brand, model and year from Turo's "Vehicle name" column, which reads
 * "Ford Explorer 2014" -- or null when the string is not in that shape.
 *
 * The year at the end is what makes the parse trustworthy. Without the
 * "Vehicle name" column the importer falls back to the "Vehicle" column,
 * which is the host's listing label ("SPEEDX's Ford (BC #TV951F)"), and
 * splitting that on spaces gives brand "SPEEDX's", model "Ford (BC
 * #TV951F)". Callers treat null as "this row says nothing about the
 * car's make" instead of writing that over a correct record.
 */
function parseVehicleBasics(vehicleName?: string) {
  if (!vehicleName) return null;

  const twoWordBrands = [
    "Land Rover",
    "Mercedes-Benz",
    "Alfa Romeo",
    "Aston Martin",
    "Rolls Royce",
  ];

  const yearMatch = vehicleName.trim().match(/(?:^|\s)((?:19|20)\d{2})$/);
  if (!yearMatch) return null;
  const year = Number(yearMatch[1]);
  const nameWithoutYear = vehicleName.trim().slice(0, yearMatch.index).trim();

  const matchedBrand = twoWordBrands.find((brand) => nameWithoutYear.startsWith(brand));
  if (matchedBrand) {
    const model = nameWithoutYear.slice(matchedBrand.length).trim();
    return model ? { brand: matchedBrand, model, year } : null;
  }

  const [brand, ...rest] = nameWithoutYear.split(/\s+/);
  const model = rest.join(" ").trim();
  return brand && model ? { brand, model, year } : null;
}

/** What a vehicle created from a row with no parseable name gets. */
function unparsedVehicleBasics(label?: string) {
  return {
    brand: "Unknown",
    model: label || "Imported Vehicle",
    year: new Date().getFullYear(),
  };
}

function summarizeImportError(error: unknown): string {
  if (!error) return "Unknown import error";
  const message = error instanceof Error ? error.message : String(error);
  // Prisma unique-constraint shape: "Unique constraint failed on the fields: (`plateNumber`)"
  const uniqueMatch = message.match(/Unique constraint failed on the fields?:\s*\(`?([^`)]+)`?\)/i);
  if (uniqueMatch) {
    return `Duplicate ${uniqueMatch[1]} value (unique constraint)`;
  }
  // Foreign-key shape: "Foreign key constraint failed on the field: `vehicleId`"
  const fkMatch = message.match(/Foreign key constraint failed on the field:\s*`?([^`]+)`?/i);
  if (fkMatch) {
    return `Foreign key violation on ${fkMatch[1]}`;
  }
  // Truncate verbose Prisma error envelopes so the breakdown panel stays readable.
  const firstLine = message.split("\n").find((line) => line.trim().length > 0) ?? message;
  return firstLine.length > 160 ? `${firstLine.slice(0, 157)}…` : firstLine;
}

async function createVehicleFromCsvRow(input: {
  workspaceId: string;
  row: CsvImportRow;
  mapping: CsvFieldMapping;
  actor: string;
  /** The host account whose export this row came from. Set on
   *  creation and never overwritten afterwards: a car does not change
   *  accounts, and if it somehow did, a CSV is the wrong place to
   *  learn it. */
  turoAccount?: string | null;
}) {
  const vehicleLabel = safeString(input.row[input.mapping.vehicleLabel ?? ""]);
  const vehicleName = safeString(input.row[input.mapping.vehicleName ?? ""]);
  const externalVehicleId = safeString(input.row[input.mapping.externalVehicleId ?? ""]);
  const vin = safeString(input.row[input.mapping.vin ?? ""]);
  const plateNumberCandidates = buildPlateNumberCandidates(vehicleLabel, externalVehicleId, vin);

  if (plateNumberCandidates.length === 0) return null;

  const basics =
    parseVehicleBasics(vehicleName) ??
    parseVehicleBasics(vehicleLabel) ??
    unparsedVehicleBasics(vehicleName || vehicleLabel);

  const existingVehicle = await prisma.vehicle.findFirst({
    where: {
      workspaceId: input.workspaceId,
      OR: plateNumberCandidates.map((plateNumber) => ({ plateNumber })),
    },
  });

  const plateNumber = existingVehicle
    ? existingVehicle.plateNumber
    : await findAvailablePlateNumber(plateNumberCandidates, input.workspaceId);

  if (!plateNumber) return null;

  const sharedUpdateData = {
    nickname: vehicleName || vehicleLabel || plateNumber,
    brand: basics.brand,
    model: basics.model,
    year: basics.year,
    vin: vin || undefined,
    turoListingName: vehicleName || vehicleLabel || undefined,
    turoVehicleCode: externalVehicleId || undefined,
    notes: "Auto-created from Turo CSV import.",
  };

  const vehicle = existingVehicle
    ? await prisma.vehicle.update({
        where: { id: existingVehicle.id },
        data: sharedUpdateData,
      })
    : await prisma.vehicle.create({
        data: {
          workspaceId: input.workspaceId,
          plateNumber,
          turoAccount: input.turoAccount ?? null,
          ...sharedUpdateData,
        },
      });

  await logActivity({
    workspaceId: input.workspaceId,
    actor: input.actor,
    action: "vehicle_auto_created_from_csv",
    entityType: "Vehicle",
    entityId: vehicle.id,
    metadata: {
      plateNumber: vehicle.plateNumber,
      vehicleLabel,
      vehicleName,
      externalVehicleId,
    },
  });

  return vehicle;
}

async function syncVehicleFromCsvRow(input: {
  vehicle: Vehicle;
  vehicles: Vehicle[];
  row: CsvImportRow;
  mapping: CsvFieldMapping;
}) {
  const vehicleLabel = safeString(input.row[input.mapping.vehicleLabel ?? ""]);
  const vehicleName = safeString(input.row[input.mapping.vehicleName ?? ""]);
  const externalVehicleId = safeString(input.row[input.mapping.externalVehicleId ?? ""]);
  const vin = safeString(input.row[input.mapping.vin ?? ""]);
  // Null when the row's name is not "Brand Model Year": the car's
  // make stays as it is rather than being rewritten from a label.
  const basics = parseVehicleBasics(vehicleName) ?? parseVehicleBasics(vehicleLabel);

  // Plates are otherwise left alone here, and for good reason: they are
  // stable identifiers, rewriting them per-row can collide with the
  // global unique constraint, and a collision takes down the whole
  // batch. The one exception is a plate this importer itself mangled.
  //
  // A label carrying a look-alike letter used to lose it entirely, so
  // A661GL was stored as 661GL -- a plate that cannot be found by
  // typing the real one. Now that the letter survives, the same row
  // resolves to the same car through the legacy candidate, and this
  // repairs the stored value in passing. Guarded three ways: it only
  // fires when the label actually contained a look-alike, only when
  // the stored plate is exactly the mangled form, and only if no other
  // vehicle already holds the corrected plate.
  const canonicalPlate = extractPlateNumber(vehicleLabel, externalVehicleId, vin);
  const mangledPlate = legacyStrippedPlate(vehicleLabel);
  const shouldRepairPlate =
    Boolean(canonicalPlate) &&
    Boolean(mangledPlate) &&
    canonicalPlate !== mangledPlate &&
    input.vehicle.plateNumber === mangledPlate &&
    !(await prisma.vehicle.findFirst({
      where: { plateNumber: canonicalPlate as string },
      select: { id: true },
    }));

  const nextData = {
    nickname: vehicleName || vehicleLabel || input.vehicle.nickname,
    brand: basics?.brand ?? input.vehicle.brand,
    model: basics?.model ?? input.vehicle.model,
    year: basics?.year ?? input.vehicle.year,
    vin: vin || input.vehicle.vin || null,
    turoListingName: vehicleName || vehicleLabel || input.vehicle.turoListingName || null,
    turoVehicleCode: externalVehicleId || input.vehicle.turoVehicleCode || null,
    ...(shouldRepairPlate ? { plateNumber: canonicalPlate as string } : {}),
  };

  const hasChanges =
    shouldRepairPlate ||
    input.vehicle.nickname !== nextData.nickname ||
    input.vehicle.brand !== nextData.brand ||
    input.vehicle.model !== nextData.model ||
    input.vehicle.year !== nextData.year ||
    (input.vehicle.vin ?? null) !== nextData.vin ||
    (input.vehicle.turoListingName ?? null) !== nextData.turoListingName ||
    (input.vehicle.turoVehicleCode ?? null) !== nextData.turoVehicleCode;

  if (!hasChanges) {
    return input.vehicle;
  }

  const updatedVehicle = await prisma.vehicle.update({
    where: { id: input.vehicle.id },
    data: nextData,
  });

  const vehicleIndex = input.vehicles.findIndex((candidate) => candidate.id === updatedVehicle.id);
  if (vehicleIndex >= 0) {
    input.vehicles[vehicleIndex] = updatedVehicle;
  }

  return updatedVehicle;
}

export function normalizeCsvFieldMapping(input: Record<string, string>): CsvFieldMapping {
  const entries = Object.entries(input).filter(([, value]) => value);
  const looksLikeFieldToHeader = entries.some(([key]) => csvFieldKeys.has(key));

  if (looksLikeFieldToHeader) {
    return input as CsvFieldMapping;
  }

  const normalized: CsvFieldMapping = {};
  for (const [header, field] of entries) {
    if (!csvFieldKeys.has(field)) continue;
    normalized[field as keyof CsvFieldMapping] = header;
  }

  return normalized;
}

export async function estimateImportVehicleImpact(input: {
  workspaceId: string;
  mapping: CsvFieldMapping;
  rows: CsvImportRow[];
  createMissingVehicles?: boolean;
}) {
  const mapping = normalizeCsvFieldMapping(input.mapping as Record<string, string>);
  const vehicles = await prisma.vehicle.findMany({
    where: { workspaceId: input.workspaceId },
  });
  const projectedVehicleMap = new Map<string, ProjectedImportVehicleOption>();

  for (const row of input.rows) {
    const vehicleLabel = safeString(row[mapping.vehicleLabel ?? ""]);
    const vehicleName = safeString(row[mapping.vehicleName ?? ""]);
    const externalVehicleId = safeString(row[mapping.externalVehicleId ?? ""]);
    const vin = safeString(row[mapping.vin ?? ""]);

    if (!vehicleLabel && !vehicleName && !externalVehicleId && !vin) {
      continue;
    }

    const existingVehicle = resolveVehicleFromCsv(vehicles, {
      vehicleLabel,
      vehicleName,
      externalVehicleId,
      vin,
    });

    if (existingVehicle || !input.createMissingVehicles) {
      continue;
    }

    // Only cars the import could actually create: without a plate
    // candidate `createVehicleFromCsvRow` returns null, and a car listed
    // for confirmation that then fails to appear is worse than one the
    // failed rows name.
    if (buildPlateNumberCandidates(vehicleLabel, externalVehicleId, vin).length === 0) {
      continue;
    }

    const projectedKey = buildProjectedVehicleKey({
      vehicleLabel,
      vehicleName,
      externalVehicleId,
      vin,
    });

    if (projectedKey) {
      const existingProjectedVehicle = projectedVehicleMap.get(projectedKey);
      const labels = buildProjectedVehicleLabels({
        vehicleLabel,
        vehicleName,
        externalVehicleId,
        vin,
      });

      projectedVehicleMap.set(projectedKey, {
        key: projectedKey,
        label: labels.label,
        secondaryLabel: labels.secondaryLabel,
        rowCount: (existingProjectedVehicle?.rowCount ?? 0) + 1,
      });
    }
  }

  return {
    currentVehicleCount: vehicles.length,
    projectedNewVehicleCount: projectedVehicleMap.size,
    projectedVehicleCount: vehicles.length + projectedVehicleMap.size,
    projectedVehicleOptions: Array.from(projectedVehicleMap.values()),
  };
}

/**
 * Orders a person deleted and has not restored since, by id.
 *
 * Deleting is `isArchived` plus `cancelled` -- the same two fields a
 * CSV used to set on every trip Turo cancelled -- so the row alone
 * cannot say which it was. The activity log can: deleting and
 * restoring are both logged against the order.
 */
async function findOrdersDeletedByPerson(workspaceId: string) {
  const entries = await prisma.activityLog.findMany({
    where: {
      workspaceId,
      entityType: "Order",
      action: { in: ["order_deleted", "offline_order_deleted", "order_restored"] },
    },
    orderBy: { createdAt: "asc" },
    select: { entityId: true, action: true },
  });
  const deleted = new Set<string>();
  for (const entry of entries) {
    if (entry.action === "order_restored") deleted.delete(entry.entityId);
    else deleted.add(entry.entityId);
  }
  return deleted;
}

export async function importTuroOrders(input: {
  workspaceId: string;
  fileName: string;
  actor: string;
  mapping: CsvFieldMapping;
  rows: CsvImportRow[];
  createMissingVehicles?: boolean;
  selectedVehicleKeys?: string[];
  /** Which Turo host account exported this file. Null is the main
   *  account. An export only ever contains one account's listings, so
   *  this applies to the whole batch. */
  turoAccount?: string | null;
}) {
  const mapping = normalizeCsvFieldMapping(input.mapping as Record<string, string>);
  const failures: Array<{ rowNumber: number; reason: string; row: CsvImportRow }> = [];
  const selectedVehicleKeys = new Set((input.selectedVehicleKeys ?? []).filter(Boolean));

  const batch = await prisma.importBatch.create({
    data: {
      workspaceId: input.workspaceId,
      fileName: input.fileName,
      importedBy: input.actor,
      totalRows: input.rows.length,
      successRows: 0,
      failedRows: 0,
      turoAccount: input.turoAccount ?? null,
      mapping: JSON.stringify(mapping),
    },
  });

  let successRows = 0;
  const touchedVehicleIds = new Set<string>();
  const vehicles = await prisma.vehicle.findMany({
    where: { workspaceId: input.workspaceId },
  });
  const syncedVehicleIds = new Set<string>();
  let createdVehicles = 0;
  let updatedVehicles = 0;
  /** VIN / vehicle-id pairs taken back from a car that was not theirs. */
  const reclaimedIdentifiers: Array<{ plateNumber: string; takenFrom: string }> = [];
  let deletedCancelledRows = 0;
  const deletedByPerson = await findOrdersDeletedByPerson(input.workspaceId);
  const deletedStaleOrders = 0;
  let skippedRows = 0;

  for (const [index, row] of input.rows.entries()) {
    const vehicleLabel = safeString(row[mapping.vehicleLabel ?? ""]);
    const vehicleName = safeString(row[mapping.vehicleName ?? ""]);
    const externalVehicleId = safeString(row[mapping.externalVehicleId ?? ""]);
    const vin = safeString(row[mapping.vin ?? ""]);
    const renterName = safeString(row[mapping.renterName ?? ""]);
    const pickupValue = safeString(row[mapping.pickupDatetime ?? ""]);
    const returnValue = safeString(row[mapping.returnDatetime ?? ""]);
    const projectedVehicleKey = buildProjectedVehicleKey({
      vehicleLabel,
      vehicleName,
      externalVehicleId,
      vin,
    });

    try {
      if ((!vehicleLabel && !vehicleName && !externalVehicleId && !vin) || !renterName || !pickupValue || !returnValue) {
        failures.push({
          rowNumber: index + 1,
          reason: "Missing required mapped fields",
          row,
        });
        continue;
      }

      let vehicle = resolveVehicleFromCsv(vehicles, {
        vehicleLabel,
        vehicleName,
        externalVehicleId,
        vin,
      });

      if (!vehicle && input.createMissingVehicles) {
        if (
          selectedVehicleKeys.size > 0 &&
          projectedVehicleKey &&
          !selectedVehicleKeys.has(projectedVehicleKey)
        ) {
          skippedRows += 1;
          continue;
        }

        const createdVehicle = await createVehicleFromCsvRow({
          workspaceId: input.workspaceId,
          row,
          mapping,
          actor: input.actor,
          turoAccount: input.turoAccount ?? null,
        });

        if (createdVehicle) {
          vehicles.push(createdVehicle);
          vehicle = createdVehicle;
          createdVehicles += 1;
        }
      }

      if (!vehicle) {
        failures.push({
          rowNumber: index + 1,
          reason: `Vehicle not found for "${vehicleLabel || vehicleName || externalVehicleId || vin}"`,
          row,
        });
        continue;
      }

      // An archived car (归档, which 停用 was folded into) takes no new
      // trips, but keeps its history -- and a CSV row names the car by
      // its plate, so the trip really ran on it. The row is imported
      // like any other. What is skipped is writing the export back onto
      // the car itself: its listing fields and the identifier reclaim
      // below. A retired car's listing may since have been handed to
      // another vehicle, and its record should stay as it was archived.
      if (!vehicle.isArchived && !syncedVehicleIds.has(vehicle.id)) {
        // Take back identifiers another car is holding.
        //
        // The row named this plate, and Turo states one VIN and one
        // vehicle id per car -- so if a different vehicle in this
        // fleet carries them, that is a leftover from a match that was
        // wrong, and it will keep being wrong until it is cleared.
        // Reordering the lookup above stops the damage; this undoes it.
        //
        // Scoped to the identifiers actually present on this row, and
        // only ever clears them on OTHER vehicles -- never on the one
        // the row belongs to.
        const rowVin = safeString(row[mapping.vin ?? ""]);
        const rowVehicleCode = safeString(row[mapping.externalVehicleId ?? ""]);
        if (rowVin || rowVehicleCode) {
          // Captured, because the narrowing on `vehicle` does not
          // survive into the callback below.
          const owner = vehicle;
          const impostors = vehicles.filter(
            (other) =>
              other.id !== owner.id &&
              ((rowVin && normalizeText(other.vin) === normalizeText(rowVin)) ||
                (rowVehicleCode &&
                  normalizeText(other.turoVehicleCode) === normalizeText(rowVehicleCode))),
          );

          for (const impostor of impostors) {
            await prisma.vehicle.update({
              where: { id: impostor.id },
              data: {
                vin:
                  rowVin && normalizeText(impostor.vin) === normalizeText(rowVin)
                    ? null
                    : impostor.vin,
                turoVehicleCode:
                  rowVehicleCode &&
                  normalizeText(impostor.turoVehicleCode) === normalizeText(rowVehicleCode)
                    ? null
                    : impostor.turoVehicleCode,
              },
            });
            reclaimedIdentifiers.push({
              plateNumber: owner.plateNumber,
              takenFrom: impostor.plateNumber,
            });
          }
        }

        const syncedVehicle = await syncVehicleFromCsvRow({
          vehicle,
          vehicles,
          row,
          mapping,
        });

        if (syncedVehicle !== vehicle) {
          vehicle = syncedVehicle;
          updatedVehicles += 1;
        }

        syncedVehicleIds.add(vehicle.id);
      }

      const pickupDatetime = parseCsvDate(pickupValue);
      const returnDatetime = parseCsvDate(returnValue);

      if (Number.isNaN(pickupDatetime.getTime()) || Number.isNaN(returnDatetime.getTime())) {
        failures.push({
          rowNumber: index + 1,
          reason: "Invalid pickup or return date",
          row,
        });
        continue;
      }

      const externalOrderId = safeString(row[mapping.externalOrderId ?? ""]);
      if (!externalOrderId) {
        failures.push({
          rowNumber: index + 1,
          reason: "Missing Reservation ID",
          row,
        });
        continue;
      }

      const existing = await findExistingImportedOrder({
        workspaceId: input.workspaceId,
        externalOrderId,
      });
      if (existing && existing.vehicleId !== vehicle.id) {
        touchedVehicleIds.add(existing.vehicleId);
      }
      const status = parseCsvOrderStatus(row[mapping.status ?? ""]);
      const importedRenterPhone = safeString(row[mapping.renterPhone ?? ""]);
      const importedPickupLocation = safeString(row[mapping.pickupLocation ?? ""]);
      const importedReturnLocation = safeString(row[mapping.returnLocation ?? ""]);
      const importedTotalPrice = getNetEarningFromFinancials(
        extractFinancialsFromRow(row),
        parseNumberValue(row[mapping.totalEarnings ?? ""]) ??
          parseNumberValue(row[mapping.tripPrice ?? ""]) ??
          parseNumberValue(row[mapping.totalPrice ?? ""]),
      );

      const payload = {
        vehicleId: vehicle.id,
        workspaceId: input.workspaceId,
        importBatchId: batch.id,
        source: OrderSource.turo,
        externalOrderId,
        renterName,
        renterPhone: importedRenterPhone || existing?.renterPhone || null,
        pickupDatetime,
        returnDatetime,
        totalPrice: roundCurrencyAmount(importedTotalPrice ?? existing?.totalPrice ?? null),
        status,
        createdBy: input.actor,
        pickupLocation: importedPickupLocation || existing?.pickupLocation || null,
        returnLocation: importedReturnLocation || existing?.returnLocation || null,
        notes: existing?.notes ?? null,
        sourceMetadata: buildSourceMetadata(row),
        // A trip Turo cancelled is a cancelled order, not a deleted one:
        // it stays on the calendar as the thin struck-through strip,
        // exactly as mail and the agent record a cancellation. Archiving
        // it filled the trash with hundreds of Turo cancellations, and
        // made one trip look different depending on which source saw
        // the cancellation first. A trip a person deleted stays deleted.
        //
        // A live row still brings a deleted trip back, as it always has:
        // Turo says the trip is happening.
        isArchived:
          status === OrderStatus.cancelled &&
          Boolean(existing?.isArchived && deletedByPerson.has(existing.id)),
        // Timeline: a known trip turning cancelled records when and what
        // it was expected to earn. Only that direction: Turo does not
        // un-cancel a trip, so a live row on a cancelled one is an older
        // export, and letting it clear the record would lose the
        // earning it stood to make. A trip first seen already cancelled
        // has no cancel time to give (the export carries none), so it is
        // left blank rather than stamped with the import's clock.
        ...(existing && status === OrderStatus.cancelled ? csvCancellation(existing) : {}),
      };

      // This reservation now has a real car, named by its plate, so it
      // leaves the unassigned basket -- cancelled or not. The CSV is the
      // authority the basket was waiting for, and a cancelled trip left
      // in it would sit there asking to be placed.
      await prisma.pendingOrder.deleteMany({
        where: { workspaceId: input.workspaceId, externalOrderId },
      });

      if (status === OrderStatus.cancelled) {
        const savedCancelledOrder = existing
          ? await updateOrderAndCar({ orderId: existing.id, actor: input.actor, data: payload })
          : await createImportedOrder(payload, touchedVehicleIds);

        await syncOrderOwnerLedger(savedCancelledOrder.id);
        touchedVehicleIds.add(vehicle.id);
        deletedCancelledRows += 1;
        successRows += 1;
        continue;
      }

      const savedOrder = existing
        ? await updateOrderAndCar({ orderId: existing.id, actor: input.actor, data: payload })
        : await createImportedOrder(payload, touchedVehicleIds);

      await syncOrderOwnerLedger(savedOrder.id);

      touchedVehicleIds.add(vehicle.id);
      successRows += 1;
    } catch (error) {
      // Any unexpected DB/Prisma error (unique constraint, FK violation, etc.)
      // gets reported as a per-row failure instead of taking down the whole
      // batch. The surfaced reason feeds into the aggregated breakdown panel.
      failures.push({
        rowNumber: index + 1,
        reason: summarizeImportError(error),
        row,
      });
    }
  }

  for (const vehicleId of touchedVehicleIds) {
    await reconcileVehicleConflicts(vehicleId);
  }

  await prisma.importBatch.update({
    where: { id: batch.id },
    data: {
      successRows,
      failedRows: failures.length,
      failures: JSON.stringify(failures),
      notes:
        failures.length > 0
          ? `${failures.length} row(s) need manual review${createdVehicles > 0 ? ` · ${createdVehicles} vehicle(s) auto-created` : ""}${updatedVehicles > 0 ? ` · ${updatedVehicles} vehicle(s) refreshed` : ""}${skippedRows > 0 ? ` · ${skippedRows} row(s) skipped by vehicle selection` : ""}${deletedCancelledRows > 0 ? ` · ${deletedCancelledRows} cancelled row(s) recorded` : ""} · previous Turo orders are kept`
          : `Import completed without row-level issues${createdVehicles > 0 ? ` · ${createdVehicles} vehicle(s) auto-created` : ""}${updatedVehicles > 0 ? ` · ${updatedVehicles} vehicle(s) refreshed` : ""}${skippedRows > 0 ? ` · ${skippedRows} row(s) skipped by vehicle selection` : ""}${deletedCancelledRows > 0 ? ` · ${deletedCancelledRows} cancelled row(s) recorded` : ""} · previous Turo orders are kept`,
    },
  });

  await logActivity({
    workspaceId: input.workspaceId,
    actor: input.actor,
    action: "import_csv",
    entityType: "ImportBatch",
    entityId: batch.id,
    metadata: {
      fileName: input.fileName,
      successRows,
      failedRows: failures.length,
      createdVehicles,
      updatedVehicles,
      skippedRows,
      deletedCancelledRows,
      deletedStaleOrders,
      // A silent write to a vehicle other than the one being imported,
      // so it belongs in the log even though nobody asked for it.
      reclaimedIdentifiers,
    },
  });

  return {
    batchId: batch.id,
    successRows,
    failedRows: failures.length,
    createdVehicles,
    updatedVehicles,
    skippedRows,
    deletedCancelledRows,
    deletedStaleOrders,
    reclaimedIdentifiers,
    failures,
  };
}
