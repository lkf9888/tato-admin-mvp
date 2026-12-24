import { notFound } from "next/navigation";

import { OwnerLedgerManager } from "@/components/owner-ledger-manager";
import { requireCurrentWorkspace } from "@/lib/auth";
import { getI18n } from "@/lib/i18n-server";
import {
  isRecurringInterval,
  materializeRecurringExpenses,
  nextOccurrence,
} from "@/lib/owner-ledger-recurring";
import { prisma } from "@/lib/prisma";
import {
  applyLineAmounts,
  getCustomLines,
  getManagerRetentionByFee,
  retentionBasisFor,
  withTripShareOverrides,
  parseFeeShareOverrides,
  resolveWorkspaceLedgerPolicy,
} from "@/lib/ledger-policy";
import { getNetEarningFromFinancials, parseImportedOrderMetadata } from "@/lib/utils";

type Params = Promise<{ ownerId: string }>;
type SearchParams = Promise<{ add?: string }>;

export default async function OwnerLedgerPage({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  const workspace = await requireCurrentWorkspace();
  const [{ ownerId }, { locale }, { add }] = await Promise.all([params, getI18n(), searchParams]);

  const [owner, owners] = await Promise.all([
    prisma.owner.findFirst({
      where: { id: ownerId, workspaceId: workspace.id },
      include: {
        vehicles: {
          orderBy: [{ plateNumber: "asc" }, { nickname: "asc" }],
          select: {
            id: true,
            plateNumber: true,
            nickname: true,
          },
        },
        shareLinks: {
          where: { isActive: true },
          orderBy: { createdAt: "desc" },
          take: 1,
          select: { token: true },
        },
      },
    }),
    prisma.owner.findMany({
      where: { workspaceId: workspace.id },
      orderBy: { createdAt: "asc" },
      select: { id: true, name: true },
    }),
  ]);
  if (!owner) notFound();

  await materializeRecurringExpenses({ ownerId: owner.id });
  const recurringRules = await prisma.ownerLedgerRecurringExpense.findMany({
    where: { workspaceId: workspace.id, ownerId: owner.id },
    orderBy: [{ stoppedAt: "asc" }, { createdAt: "desc" }],
  });

  const ledgerItems = await prisma.ownerLedgerItem.findMany({
    where: {
      workspaceId: workspace.id,
      ownerId: owner.id,
    },
    orderBy: [{ occurredAt: "desc" }, { createdAt: "desc" }],
    include: {
      receipts: { orderBy: { uploadedAt: "asc" } },
      vehicle: {
        select: {
          id: true,
          plateNumber: true,
          nickname: true,
          brand: true,
          model: true,
          year: true,
        },
      },
      order: {
        select: {
          id: true,
          renterName: true,
          pickupDatetime: true,
          returnDatetime: true,
          // Only for the internal breakdown below. It is deliberately
          // not forwarded to the owner-facing share view.
          sourceMetadata: true,
          totalPrice: true,
          vehicle: { select: { turoPlanPercent: true } },
        },
      },
    },
  });

  // How each net-earning line was arrived at, for reconciling against
  // Turo's own payout. Computed here rather than stored, and passed
  // only to the admin component -- `owner-public-share-view` never
  // receives it, which is what "internal" has to mean if it is going
  // to mean anything.
  const policy = resolveWorkspaceLedgerPolicy(workspace);
  const overrides = parseFeeShareOverrides(owner.feeShareOverrides);
  const breakdownByItemId: Record<
    string,
    { gross: number; withheld: Array<{ column: string; amount: number }>; net: number }
  > = {};

  // Each trip's own corrections (amounts typed over the CSV's, lines
  // ticked in or out of the owner's share), the same ones the ledger
  // rows were written with, so the breakdown adds up to the row.
  const adjustmentRows = await prisma.orderLedgerAdjustment.findMany({
    where: {
      orderId: {
        in: ledgerItems.flatMap((item) => (item.kind === "OWNER_NET_EARNING" && item.orderId ? [item.orderId] : [])),
      },
    },
    select: { orderId: true, line: true, amount: true, ownerShare: true, label: true },
  });

  for (const item of ledgerItems) {
    if (item.kind !== "OWNER_NET_EARNING" || !item.order) continue;
    const adjustments = adjustmentRows.filter((row) => row.orderId === item.orderId);
    const corrected = applyLineAmounts(item.order.sourceMetadata, adjustments);
    const reported = getNetEarningFromFinancials(
      parseImportedOrderMetadata(item.order.sourceMetadata)?.financials,
      item.order.totalPrice,
    );
    if (reported == null) continue;
    const gross = Math.round((reported + corrected.delta) * 100) / 100;
    const retention = getManagerRetentionByFee(
      corrected.sourceMetadata,
      policy,
      withTripShareOverrides(overrides, adjustments),
      retentionBasisFor(owner.retentionBasis, item.order.vehicle?.turoPlanPercent, item.order.sourceMetadata),
    );
    // Income or deductions added by hand on the trip and left out of
    // the owner's share are kept like a column, under their own name.
    const withheld = [
      ...retention.lines,
      ...getCustomLines(adjustments)
        .filter((line) => line.section !== "other" && !line.ownerShare)
        .map((line) => ({ column: line.label, amount: line.amount })),
    ];
    if (withheld.length === 0) continue;
    breakdownByItemId[item.id] = {
      gross,
      withheld,
      net: item.amount,
    };
  }

  return (
    <OwnerLedgerManager
      netEarningBreakdown={breakdownByItemId}
      operatorName={workspace.name?.trim() || "TATO"}
      locale={locale}
      owners={owners}
      selectedOwner={{ id: owner.id, name: owner.name }}
      vehicles={owner.vehicles.map((vehicle) => ({
        id: vehicle.id,
        label: `${vehicle.plateNumber} · ${vehicle.nickname}`,
      }))}
      shareToken={owner.shareLinks[0]?.token ?? null}
      ownerSelectRoute="ledger"
      initialCreate={add === "expense" || add === "payment" ? add : null}
      ownerEmail={owner.email?.trim() || null}
      recurringRules={recurringRules.map((rule) => ({
        id: rule.id,
        amount: rule.amount,
        note: rule.note,
        interval: rule.interval,
        startOn: rule.startOn,
        nextOn: !rule.stoppedAt && isRecurringInterval(rule.interval) ? nextOccurrence({ ...rule, interval: rule.interval }) : null,
        vehicleLabel:
          owner.vehicles.find((vehicle) => vehicle.id === rule.vehicleId)?.plateNumber ?? null,
        stopped: Boolean(rule.stoppedAt),
        stoppedReason: rule.stoppedReason,
      }))}
      items={ledgerItems.map((item) => ({
        id: item.id,
        ownerId: item.ownerId,
        vehicleId: item.vehicleId,
        orderId: item.orderId,
        kind: item.kind,
        amount: item.amount,
        occurredAt: item.occurredAt.toISOString(),
        note: item.note,
        isAuto: item.isAuto,
        recurringExpenseId: item.recurringExpenseId,
        createdAt: item.createdAt.toISOString(),
        receipts: item.receipts.map((receipt) => ({
          id: receipt.id,
          url: `/api/owners/${owner.id}/ledger/${item.id}/receipts/file?receiptId=${receipt.id}`,
          filename: receipt.filename,
          contentType: receipt.contentType,
          size: receipt.size,
          uploadedAt: receipt.uploadedAt.toISOString(),
        })),
        vehicle: item.vehicle,
        order: item.order
          ? {
              id: item.order.id,
              renterName: item.order.renterName,
              pickupDatetime: item.order.pickupDatetime.toISOString(),
              returnDatetime: item.order.returnDatetime.toISOString(),
            }
          : null,
      }))}
    />
  );
}
