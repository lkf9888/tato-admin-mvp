import "server-only";

import { OrderSource, OrderStatus } from "@prisma/client";

import { utcToZonedDate } from "@/lib/booking-time";
import { correctedNetEarning } from "@/lib/ledger-policy";
import { loadOrderAdjustments, planOrderOwnerShare } from "@/lib/owner-ledger";
import { buildOrderTimeline } from "@/lib/order-timeline";
import { prisma } from "@/lib/prisma";
import {
  computeVehicleMargins,
  monthKeyOf,
  monthRange,
  payableDueDates,
  type MarginOwnerRow,
  type PayableRule,
} from "@/lib/vehicle-margin";

/**
 * Occurrences due more than this long before a bill was entered are taken
 * as paid before TATO knew of it: still in past months' margin, never
 * shown as owed or reminded. Inside it, a bill entered late still asks.
 */
export const BACKFILL_GRACE_DAYS = 30;

export function owedFrom(createdAt: Date) {
  const day = new Date(`${utcToZonedDate(createdAt)}T12:00:00.000Z`);
  day.setUTCDate(day.getUTCDate() - BACKFILL_GRACE_DAYS);
  return day.toISOString().slice(0, 10);
}

export function payableRule(payable: {
  id: string;
  vehicleId: string | null;
  amount: number;
  interval: string;
  firstDueOn: string;
  stoppedAt: Date | null;
}): PayableRule {
  return {
    id: payable.id,
    vehicleId: payable.vehicleId,
    amount: payable.amount,
    interval: payable.interval,
    firstDueOn: payable.firstDueOn,
    stoppedOn: payable.stoppedAt ? utcToZonedDate(payable.stoppedAt) : null,
  };
}

/**
 * Everything the margin page shows, for the whole fleet or only the cars a
 * member is limited to (`vehicleIds`). Fleet-wide bills are left out for
 * a limited member: they are not about their cars.
 */
export async function loadVehicleMargins(workspaceId: string, monthCount: number, vehicleIds: string[] | null) {
  const months = monthRange(monthKeyOf(new Date()), monthCount);
  // A day either side of the range, so a trip on the edge on the fleet's
  // clock is loaded; computeVehicleMargins places it by month.
  const from = new Date(`${months[0]}-01T00:00:00Z`);
  from.setUTCDate(from.getUTCDate() - 1);
  const to = new Date(`${months[months.length - 1]}-01T00:00:00Z`);
  to.setUTCMonth(to.getUTCMonth() + 1);
  to.setUTCDate(to.getUTCDate() + 1);
  const vehicleFilter = vehicleIds ? { id: { in: vehicleIds } } : {};

  const [vehicles, orders, ownerRows, payables] = await Promise.all([
    prisma.vehicle.findMany({
      where: { workspaceId, ...vehicleFilter },
      select: { id: true, plateNumber: true, nickname: true, isArchived: true },
      orderBy: { plateNumber: "asc" },
    }),
    prisma.order.findMany({
      where: {
        workspaceId,
        isArchived: false,
        pickupDatetime: { gte: from, lt: to },
        ...(vehicleIds ? { vehicleId: { in: vehicleIds } } : {}),
      },
      select: {
        id: true,
        vehicleId: true,
        source: true,
        status: true,
        createdAt: true,
        bookedAt: true,
        confirmedAt: true,
        cancelledAt: true,
        earningBeforeCancel: true,
        pickupDatetime: true,
        totalPrice: true,
        depositAmount: true,
        sourceMetadata: true,
        ownerLedgerSyncedAt: true,
        vehicle: { select: { ownerId: true } },
        orderPayments: { select: { amount: true, paidAt: true, note: true } },
      },
    }),
    // Grouped by the trip's car, not the row's: a statement edit can move a
    // row to another car or none while it still belongs to this trip.
    prisma.ownerLedgerItem.findMany({
      where: {
        workspaceId,
        orderId: { not: null },
        order: {
          workspaceId,
          isArchived: false,
          status: { not: OrderStatus.cancelled },
          pickupDatetime: { gte: from, lt: to },
          ...(vehicleIds ? { vehicleId: { in: vehicleIds } } : {}),
        },
      },
      select: { kind: true, amount: true, order: { select: { vehicleId: true, pickupDatetime: true } } },
    }),
    prisma.vehiclePayable.findMany({
      where: {
        workspaceId,
        ...(vehicleIds ? { vehicleId: { in: vehicleIds } } : {}),
      },
      include: { payments: true },
      orderBy: [{ stoppedAt: "asc" }, { createdAt: "asc" }],
    }),
  ]);

  // Revenue as the statements show it. A cancelled trip only counts what
  // it kept, and only when a settlement says so -- the same rule as the
  // order's timeline (a Turo cancellation never does, yet).
  const live = orders.filter((order) => order.status !== OrderStatus.cancelled);
  const adjustments = await loadOrderAdjustments(live.map((order) => order.id));
  const marginOrders = orders.flatMap((order) => {
    if (order.status !== OrderStatus.cancelled) {
      const revenue = correctedNetEarning(order.sourceMetadata, order.totalPrice, adjustments.get(order.id) ?? []) ?? 0;
      return [{ vehicleId: order.vehicleId, pickupDatetime: order.pickupDatetime, revenue }];
    }
    if (order.source === OrderSource.turo) return [];
    const paid = order.orderPayments;
    // Only an instalment plan's rows are everything paid (see the timeline route).
    const paidTotal = paid.some((p) => p.note?.startsWith("Period "))
      ? paid.reduce((sum, p) => (p.paidAt ? sum + p.amount : sum), 0)
      : null;
    const kept = buildOrderTimeline(order, { paidTotal }).kept;
    return kept ? [{ vehicleId: order.vehicleId, pickupDatetime: order.pickupDatetime, revenue: kept }] : [];
  });

  // A trip not yet synced to its owner has no rows: preview what syncing
  // would write, rather than count the owner's share as nothing.
  const unsynced = live.filter((order) => order.vehicle.ownerId && !order.ownerLedgerSyncedAt);
  const previewRows: MarginOwnerRow[] = [];
  for (const order of unsynced) {
    const plan = await planOrderOwnerShare(order.id);
    for (const row of plan?.rows ?? []) {
      previewRows.push({ vehicleId: order.vehicleId, kind: row.kind, amount: row.amount, orderPickup: order.pickupDatetime });
    }
  }

  const margins = computeVehicleMargins({
    months,
    orders: marginOrders,
    ownerRows: [
      ...ownerRows.map((row) => ({
        vehicleId: row.order!.vehicleId,
        kind: row.kind,
        amount: row.amount,
        orderPickup: row.order!.pickupDatetime,
      })),
      ...previewRows,
    ],
    payables: payables.map((payable) => ({
      ...payableRule(payable),
      paidAmounts: new Map(
        payable.payments.filter((p) => p.paidAt && p.amount != null).map((p) => [p.dueOn, p.amount as number]),
      ),
    })),
  });

  const todayOn = utcToZonedDate(new Date());
  const bills = payables.map((payable) => {
    const rule = payableRule(payable);
    const paid = new Map(payable.payments.filter((p) => p.paidAt).map((p) => [p.dueOn, p.paidAt as Date]));
    // The earliest unpaid occurrence, looking two years ahead so a yearly
    // bill just paid still shows next year's: overdue if it is past.
    const horizon = `${Number(todayOn.slice(0, 4)) + 2}${todayOn.slice(4)}`;
    const from = owedFrom(payable.createdAt);
    const nextDue = payableDueDates(rule, horizon).find((due) => due >= from && !paid.has(due)) ?? null;
    const lastPaid = [...paid.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1))[0] ?? null;
    return {
      id: payable.id,
      name: payable.name,
      vehicleId: payable.vehicleId,
      amount: payable.amount,
      interval: payable.interval,
      firstDueOn: payable.firstDueOn,
      remindDaysBefore: payable.remindDaysBefore,
      note: payable.note,
      stopped: Boolean(payable.stoppedAt),
      nextDue: payable.stoppedAt ? null : nextDue,
      overdue: !payable.stoppedAt && nextDue != null && nextDue < todayOn,
      lastPaidOn: lastPaid ? lastPaid[0] : null,
    };
  });

  return { months, vehicles, margins, bills, todayOn, estimatedTrips: unsynced.length };
}
