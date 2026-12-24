import { notFound } from "next/navigation";

import { OwnerEditor } from "@/app/(admin)/owners/[ownerId]/owner-editor";
import { OwnerLedgerDefaults } from "@/components/owner-ledger-defaults";
import { canManageTeam } from "@/lib/access";
import { requireCurrentAdminContext } from "@/lib/auth";
import { getI18n } from "@/lib/i18n-server";
import { prisma } from "@/lib/prisma";
import { getOwnerCommissionRules, pickCommissionRule } from "@/lib/owner-commission";
import {
  applyLineAmounts,
  correctedNetEarning,
  FEE_CATALOGUE,
  parseFeeShareOverrides,
  resolveFeeTarget,
  resolveWorkspaceLedgerPolicy,
  sumFeeColumns,
  sumFeeColumnsAtGuestPrice,
  sumTripShareOverrides,
} from "@/lib/ledger-policy";
import { loadOrderAdjustments } from "@/lib/owner-ledger";

type Params = Promise<{ ownerId: string }>;
type SearchParams = Promise<{ saved?: string }>;

function vehicleLabel(vehicle: {
  plateNumber: string;
  nickname: string;
  brand: string;
  model: string;
  year: number;
}) {
  return `${vehicle.plateNumber} · ${vehicle.nickname || `${vehicle.brand} ${vehicle.model} ${vehicle.year}`}`;
}

export default async function OwnerEditPage({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  const { user, workspace } = await requireCurrentAdminContext();
  const [{ ownerId }, { locale, messages }, query] = await Promise.all([params, getI18n(), searchParams]);

  const owner = await prisma.owner.findFirst({
    where: { id: ownerId, workspaceId: workspace.id },
    include: {
      vehicles: {
        orderBy: [{ plateNumber: "asc" }, { nickname: "asc" }],
        select: { id: true },
      },
      shareLinks: {
        where: { isActive: true },
        orderBy: { createdAt: "desc" },
        take: 1,
        select: { token: true },
      },
    },
  });
  if (!owner) notFound();

  // Newest start date first, which is also the order the panel shows
  // them in -- most recent terms at the top, history beneath.
  const commissionRules = await getOwnerCommissionRules(owner.id);
  const currentRule = pickCommissionRule(commissionRules, new Date());

  // Resolved here rather than in the panel, so the page shows what
  // actually applies -- the owner's exception where there is one, the
  // workspace policy where there is not.
  const policy = resolveWorkspaceLedgerPolicy(workspace);
  const overrides = parseFeeShareOverrides(owner.feeShareOverrides);
  const feeRows = FEE_CATALOGUE.filter((fee) => fee.column !== "Trip price").map((fee) => ({
    column: fee.column,
    group: fee.group,
    sign: fee.sign,
    target: resolveFeeTarget(fee.column, policy, overrides),
    isOverride: Boolean(overrides?.[fee.column]),
  }));

  // This owner's own numbers, so the calculator on the page works out
  // a real figure rather than a worked example. Imported orders only:
  // an offline booking has a price typed straight in and no component
  // columns to divide, so including them would inflate the payout side
  // of an arithmetic the fee rows cannot balance.
  const importedOrders = await prisma.order.findMany({
    where: {
      workspaceId: workspace.id,
      vehicle: { ownerId: owner.id },
      sourceMetadata: { not: null },
    },
    select: { id: true, sourceMetadata: true, totalPrice: true, vehicle: { select: { turoPlanPercent: true } } },
  });
  // Each trip as its statement reads, with the amounts typed over its
  // CSV lines and the lines ticked in or out of the owner's share on
  // that trip -- the same corrections its ledger rows were written with.
  const adjustmentsByOrder = await loadOrderAdjustments(importedOrders.map((order) => order.id));
  const ownerOrders = importedOrders.map((order) => {
    const adjustments = adjustmentsByOrder.get(order.id) ?? [];
    return {
      sourceMetadata: applyLineAmounts(order.sourceMetadata, adjustments).sourceMetadata,
      planPercent: order.vehicle.turoPlanPercent,
      netEarning: correctedNetEarning(order.sourceMetadata, order.totalPrice, adjustments),
      adjustments,
    };
  });
  const feeTotals = sumFeeColumns(ownerOrders);
  const feeGuestTotals = sumFeeColumnsAtGuestPrice(ownerOrders);
  const payoutTotal =
    Math.round(ownerOrders.reduce((sum, order) => sum + (order.netEarning ?? 0), 0) * 100) / 100;
  const payoutShares = sumTripShareOverrides(ownerOrders, false);
  const guestShares = sumTripShareOverrides(ownerOrders, true);
  const tripCorrections = {
    payout: { owner: payoutShares.owner, manager: payoutShares.manager },
    guest: { owner: guestShares.owner, manager: guestShares.manager },
    tickedOrders: payoutShares.orderCount,
    amendedOrders: ownerOrders.filter((order) => order.adjustments.some((adjustment) => adjustment.amount != null))
      .length,
  };

  // The phone's 流水 view: the balance owed and the latest lines. The
  // balance is the same sum the owners list shows.
  const [balanceSum, recentLedger] = await Promise.all([
    prisma.ownerLedgerItem.aggregate({
      where: { workspaceId: workspace.id, ownerId: owner.id },
      _sum: { amount: true },
    }),
    prisma.ownerLedgerItem.findMany({
      where: { workspaceId: workspace.id, ownerId: owner.id },
      orderBy: [{ occurredAt: "desc" }, { createdAt: "desc" }],
      take: 8,
      select: {
        id: true,
        kind: true,
        amount: true,
        occurredAt: true,
        note: true,
        vehicle: { select: { plateNumber: true } },
        order: { select: { renterName: true } },
      },
    }),
  ]);

  const allVehicles = await prisma.vehicle.findMany({
    where: { workspaceId: workspace.id },
    orderBy: [{ plateNumber: "asc" }, { nickname: "asc" }],
    select: {
      id: true,
      ownerId: true,
      plateNumber: true,
      nickname: true,
      brand: true,
      model: true,
      year: true,
      vin: true,
      turoListingName: true,
      turoVehicleCode: true,
      owner: { select: { name: true } },
    },
  });

  return (
    <OwnerEditor
      locale={locale}
      balance={balanceSum._sum.amount ?? 0}
      operatorName={workspace.name?.trim() || "TATO"}
      recentLedger={recentLedger.map((item) => ({
        id: item.id,
        kind: item.kind,
        amount: item.amount,
        occurredAt: item.occurredAt.toISOString(),
        note: item.note,
        plate: item.vehicle?.plateNumber ?? null,
        renterName: item.order?.renterName ?? null,
      }))}
      owner={{
        id: owner.id,
        name: owner.name,
        email: owner.email,
        phone: owner.phone,
        companyName: owner.companyName,
        notes: owner.notes,
        shareToken: owner.shareLinks[0]?.token ?? null,
      }}
      commissionRules={commissionRules.map((rule) => ({
        id: rule.id,
        // Stored as a fraction, read as a percentage. Rounded to one
        // decimal so 0.175 does not surface as 17.499999999999998.
        ratePercent: Math.round(rule.rate * 1000) / 10,
        settlement: rule.settlement,
        effectiveFrom: rule.effectiveFrom.toISOString(),
        note: rule.note,
        isCurrent: rule.id === currentRule?.id,
      }))}
      feeRows={feeRows}
      feeTotals={feeTotals}
      feeGuestTotals={feeGuestTotals}
      retentionBasis={owner.retentionBasis === "guest" ? "guest" : "payout"}
      payoutTotal={payoutTotal}
      feeOrderCount={ownerOrders.length}
      feeTripCorrections={tripCorrections}
      ledgerDefaults={
        // Workspace-wide, so only the account's owner changes it.
        canManageTeam(user) ? (
          <OwnerLedgerDefaults
            ownerId={owner.id}
            values={{
              reimbursementShare: workspace.reimbursementShare,
              serviceShare: workspace.serviceShare,
              penaltyShare: workspace.penaltyShare,
            }}
            saved={query.saved === "ledger_policy"}
            t={messages.accountSettingsPage}
          />
        ) : null
      }
      assignedVehicleIds={owner.vehicles.map((vehicle) => vehicle.id)}
      allVehicles={allVehicles.map((vehicle) => ({
        id: vehicle.id,
        label: vehicleLabel(vehicle),
        subLabel: [
          `${vehicle.brand} ${vehicle.model} ${vehicle.year}`,
          vehicle.vin,
          vehicle.turoListingName,
          vehicle.turoVehicleCode,
        ]
          .filter(Boolean)
          .join(" · "),
        ownerId: vehicle.ownerId,
        ownerName: vehicle.owner?.name ?? null,
      }))}
    />
  );
}
