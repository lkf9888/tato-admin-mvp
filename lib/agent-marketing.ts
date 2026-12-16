import "server-only";

import { OrderStatus, OwnerLedgerKind } from "@prisma/client";

import {
  ADDON_COLUMNS,
  RENT_GROUPS,
  emptyAddons,
  round2,
  type ReportInput,
  type ReportLedgerItem,
  type ReportOrder,
  type ReportPeriod,
  type ReportVehicle,
} from "@/lib/agent-marketing-report";
import { BOOKING_TIME_ZONE } from "@/lib/booking-time";
import { getOrderFeeLines } from "@/lib/ledger-policy";
import { resolveCleaningFee, resolveCommission } from "@/lib/owner-commission";
import { isPostgres } from "@/lib/db-text";
import { prisma } from "@/lib/prisma";
import { matchCatalogVehicle } from "@/lib/rental-estimate/daily-rate";
import { getOrderNetEarning, parseNumberValue } from "@/lib/utils";

/**
 * Data for the marketing read API (`/api/agent/marketing/*`).
 *
 * Privacy is enforced here, at the query, not by filtering a response:
 * every Prisma call below names its columns, and none of them is a
 * guest's name, phone, email or address, a plate, a VIN, a pickup or
 * return location, or anything about the owner but an id. The one
 * column that holds a mix -- `Order.sourceMetadata`, Turo's whole CSV
 * row including the guest's name -- is never selected: the database extracts
 * just its `financials` object and the `Trip days` cell, so the rest of
 * the row never leaves the database.
 *
 * The arithmetic is in `lib/agent-marketing-report.ts`, which only ever
 * sees the numbers built here.
 */

const dayFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: BOOKING_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** YYYY-MM-DD in Vancouver time. */
export function vancouverDateKey(date: Date) {
  return dayFormatter.format(date);
}

/** The owner ledger kinds that are what an owner actually earned or was
 *  charged. Settlements move money already earned, and DIRECT_TO_OWNER
 *  only records who held it, so neither is earnings. */
const EARNING_KINDS = [
  OwnerLedgerKind.OWNER_NET_EARNING,
  OwnerLedgerKind.MANAGER_COMMISSION,
  OwnerLedgerKind.CLEANING_FEE,
  OwnerLedgerKind.EXPENSE_REIMBURSEMENT,
  OwnerLedgerKind.MANUAL_ADJUSTMENT,
];

type FinancialRow = { id: string; financials: string | null; tripDays: string | number | null };

async function loadFinancials(workspaceId: string) {
  // Only the `financials` object and one cell of the raw row. Malformed
  // JSON would make json_extract throw for the whole query, hence the
  // json_valid guard.
  const rows = isPostgres()
    ? // Postgres refuses to turn a JSON \u0000 escape into text -- in json
      // and jsonb alike, checked on Postgres 17 -- and one such escape
      // anywhere in a row, even a CSV cell this never reads, would fail the
      // whole query. So: drop the real escapes (not an escaped backslash
      // followed by "u0000", which is ordinary text), twice for adjacent
      // ones, and parse only a row that is then valid and escape-free;
      // any other row reads as having no financials, like malformed JSON
      // on SQLite. Backslashes are doubled here because this is a JS
      // template: the SQL gets single ones. `IS JSON` needs Postgres 16+.
      await prisma.$queryRaw<FinancialRow[]>`
        SELECT "id",
          CASE WHEN m IS JSON OBJECT AND m !~ '(^|[^\\\\])(\\\\\\\\)*\\\\u0000' THEN m::json ->> 'financials' END AS "financials",
          CASE WHEN m IS JSON OBJECT AND m !~ '(^|[^\\\\])(\\\\\\\\)*\\\\u0000' THEN m::json #>> '{rawRow,Trip days}' END AS "tripDays"
        FROM (
          SELECT "id", regexp_replace(regexp_replace("sourceMetadata", '(^|[^\\\\])((\\\\\\\\)*)\\\\u0000', '\\1\\2', 'g'), '(^|[^\\\\])((\\\\\\\\)*)\\\\u0000', '\\1\\2', 'g') AS m
          FROM "Order"
          WHERE "workspaceId" = ${workspaceId}
            AND "sourceMetadata" IS NOT NULL
        ) AS t
      `
    : await prisma.$queryRaw<FinancialRow[]>`
        SELECT "id",
          CASE WHEN json_valid("sourceMetadata") THEN json_extract("sourceMetadata", '$.financials') END AS "financials",
          CASE WHEN json_valid("sourceMetadata") THEN json_extract("sourceMetadata", '$.rawRow."Trip days"') END AS "tripDays"
        FROM "Order"
        WHERE "workspaceId" = ${workspaceId}
          AND "sourceMetadata" IS NOT NULL
      `;
  return new Map(rows.map((row) => [row.id, row]));
}

/** The stored metadata shape with only `financials` in it, or null when
 *  what came back is not an object (a hand-entered trip, a bad row). */
function financialsMetadata(raw: string | null | undefined) {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    return JSON.stringify({ financials: parsed });
  } catch {
    return null;
  }
}

export async function loadMarketingInput(
  workspaceId: string,
  period: ReportPeriod,
  now = new Date(),
): Promise<ReportInput> {
  const [vehicles, orders, financials, ledger, commissionRules, cleaningRules] = await Promise.all([
    prisma.vehicle.findMany({
      where: { workspaceId },
      select: {
        id: true,
        brand: true,
        model: true,
        year: true,
        isArchived: true,
        ownerId: true,
        ownerCommissionRate: true,
        cleaningFee: true,
      },
    }),
    prisma.order.findMany({
      // Deleted trips are archived *and* cancelled; nothing else is gone.
      where: { workspaceId, NOT: { isArchived: true, status: OrderStatus.cancelled } },
      // Oldest first, with id as a tiebreak, so every report is stable.
      orderBy: [{ pickupDatetime: "asc" }, { id: "asc" }],
      select: {
        id: true,
        vehicleId: true,
        pickupDatetime: true,
        returnDatetime: true,
        status: true,
        totalPrice: true,
        ownerLedgerSyncedAt: true,
      },
    }),
    loadFinancials(workspaceId),
    prisma.ownerLedgerItem.findMany({
      where: { workspaceId, kind: { in: EARNING_KINDS } },
      select: { vehicleId: true, orderId: true, kind: true, amount: true, occurredAt: true },
    }),
    prisma.ownerCommissionRule.findMany({
      where: { owner: { workspaceId } },
      orderBy: { effectiveFrom: "desc" },
      select: { id: true, ownerId: true, rate: true, settlement: true, effectiveFrom: true },
    }),
    prisma.vehicleCleaningFeeRule.findMany({
      where: { vehicle: { workspaceId } },
      orderBy: { effectiveFrom: "desc" },
      select: { id: true, vehicleId: true, amount: true, effectiveFrom: true },
    }),
  ]);

  const vehicleById = new Map(vehicles.map((vehicle) => [vehicle.id, vehicle]));
  const rulesByOwner = new Map<string, typeof commissionRules>();
  for (const rule of commissionRules) {
    rulesByOwner.set(rule.ownerId, [...(rulesByOwner.get(rule.ownerId) ?? []), rule]);
  }
  const cleaningByVehicle = new Map<string, typeof cleaningRules>();
  for (const rule of cleaningRules) {
    cleaningByVehicle.set(rule.vehicleId, [...(cleaningByVehicle.get(rule.vehicleId) ?? []), rule]);
  }

  // Ledger rows by trip; the rest stand on their own.
  const byOrder = new Map<string, { net: number; cleaning: number }>();
  const standalone: ReportLedgerItem[] = [];
  for (const item of ledger) {
    if (item.orderId) {
      const entry = byOrder.get(item.orderId) ?? { net: 0, cleaning: 0 };
      entry.net += item.amount;
      if (item.kind === OwnerLedgerKind.CLEANING_FEE) entry.cleaning += -item.amount;
      byOrder.set(item.orderId, entry);
    } else {
      standalone.push({ vehicleId: item.vehicleId, dateKey: vancouverDateKey(item.occurredAt), amount: item.amount });
    }
  }

  const todayKey = vancouverDateKey(now);
  const reportOrders: ReportOrder[] = [];
  for (const order of orders) {
    const vehicle = vehicleById.get(order.vehicleId);
    if (!vehicle) continue;
    // Trips that have not started yet are bookings, not history: every
    // endpoint stops at today.
    if (vancouverDateKey(order.pickupDatetime) > todayKey) continue;
    const row = financials.get(order.id);
    // getOrderFeeLines and getOrderNetEarning read the stored metadata
    // shape; hand them just the financials so the rest never exists here.
    const metadata = financialsMetadata(row?.financials);
    const gross = getOrderNetEarning(metadata, order.totalPrice) ?? 0;
    const cancelled = order.status === OrderStatus.cancelled;

    const addons = emptyAddons();
    let rent = 0;
    for (const line of getOrderFeeLines(metadata)) {
      const bucket = ADDON_COLUMNS[line.column];
      if (bucket) addons[bucket] += line.amount;
      // Discounts by their sign in the catalogue, not as written: the
      // export writes them negative, but a positive one is still a discount.
      else if (RENT_GROUPS.has(line.group)) rent += line.sign === "debit" ? -Math.abs(line.amount) : line.amount;
    }
    // A trip typed in by hand has no CSV: its whole amount is rent.
    if (!metadata && !cancelled) rent = gross;

    const startKey = vancouverDateKey(order.pickupDatetime);
    const endKey = vancouverDateKey(order.returnDatetime);
    const csvDays = parseNumberValue(row?.tripDays == null ? undefined : String(row.tripDays));
    const rentalDays = cancelled
      ? 0
      : csvDays != null && csvDays > 0
        ? csvDays
        : Math.max(1, Math.ceil((order.returnDatetime.getTime() - order.pickupDatetime.getTime()) / 86_400_000));

    // The owner's side: the ledger when it has been written for this
    // trip, otherwise the commission terms applied to the earnings.
    let ownerNet: number | null = null;
    let ownerCleaning = 0;
    let ownerEstimated = false;
    let ownerUnestimated = false;
    if (vehicle.ownerId) {
      const written = byOrder.get(order.id);
      // Synced with no rows is the ledger's own answer (the sync ran and
      // wrote nothing), and a cancelled trip never gets rows -- the
      // ledger pays owners nothing for one -- so both are known zeros, not
      // estimates, whatever the car's commission terms.
      if (written || order.ownerLedgerSyncedAt) {
        ownerNet = written?.net ?? 0;
        ownerCleaning = written?.cleaning ?? 0;
      } else if (cancelled) {
        ownerNet = 0;
      } else {
        const terms = resolveCommission(
          rulesByOwner.get(vehicle.ownerId) ?? [],
          order.pickupDatetime,
          vehicle.ownerCommissionRate,
        );
        // No commission rate on the car and no rule for the owner: there is
        // nothing to estimate from, and guessing 0% would credit the owner
        // the whole trip. Left out and counted instead (Kevin, 12-03).
        const unknownTerms = terms.ruleId == null && vehicle.ownerCommissionRate == null;
        const finished = order.status === OrderStatus.completed || order.returnDatetime.getTime() <= now.getTime();
        ownerCleaning = finished
          ? resolveCleaningFee(cleaningByVehicle.get(vehicle.id) ?? [], order.pickupDatetime, vehicle.cleaningFee)
              .amount
          : 0;
        if (unknownTerms) {
          ownerCleaning = 0;
          ownerUnestimated = true;
        } else {
          // Negative earnings (a refund) stay negative, as the ledger would.
          ownerNet = round2(gross * (1 - terms.rate) - ownerCleaning);
          ownerEstimated = true;
        }
      }
    }

    reportOrders.push({
      vehicleId: order.vehicleId,
      startKey,
      endKey,
      cancelled,
      gross,
      rent,
      rentalDays,
      addons,
      ownerNet,
      ownerCleaning,
      ownerEstimated,
      ownerUnestimated,
    });
  }

  const reportVehicles: ReportVehicle[] = vehicles.map((vehicle) => ({
    id: vehicle.id,
    brand: vehicle.brand,
    model: vehicle.model,
    year: vehicle.year,
    isArchived: vehicle.isArchived,
    managed: Boolean(vehicle.ownerId),
    catalog: matchCatalogVehicle(vehicle.brand, vehicle.model),
  }));

  return {
    vehicles: reportVehicles,
    orders: reportOrders,
    ledger: standalone,
    period,
    todayKey,
  };
}
