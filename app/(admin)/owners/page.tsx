import Link from "next/link";

import { textContains } from "@/lib/db-text";
import { OwnersSearchInput } from "@/components/owners-search-input";
import { QuickVehicleReimbursementButton } from "@/components/quick-vehicle-reimbursement-button";
import { MobileIconButton, MobilePageHeader } from "@/components/mobile-chrome";
import { ChevronRight, Plus } from "lucide-react";
import { requireCurrentWorkspace } from "@/lib/auth";
import { getI18n } from "@/lib/i18n-server";
import { materializeRecurringExpenses } from "@/lib/owner-ledger-recurring";
import { prisma } from "@/lib/prisma";
import { cn, formatCurrency } from "@/lib/utils";

type SearchParams = Promise<{ q?: string; error?: string }>;

function vehicleLabel(vehicle: {
  plateNumber: string;
  nickname: string;
  brand: string;
  model: string;
  year: number;
}) {
  return `${vehicle.plateNumber} · ${vehicle.nickname || `${vehicle.brand} ${vehicle.model} ${vehicle.year}`}`;
}

function copy(locale: string) {
  return locale === "zh" || locale === "zh-Hant"
    ? {
        title: "车主分成",
        searchPlaceholder: "搜索车主、联系方式、备注、车辆...",
        addButton: "+ 新建车主",
        noSearchResults: "没有找到匹配的车主。",
        emptyTitle: "还没有车主。",
        emptyCta: "新建车主",
        vehicleCount: (count: number) => `${count} 台车`,
        balance: "余额",
        shareEnabled: "已开启共享链接",
        deleteError: "该车主名下还有车辆，请先重新分配车辆后再删除。",
      }
    : {
        title: "Owner revenue share",
        searchPlaceholder: "Search owner, contact, notes, vehicle...",
        addButton: "+ New owner",
        noSearchResults: "No owners match this search.",
        emptyTitle: "No owners yet.",
        emptyCta: "New owner",
        vehicleCount: (count: number) => `${count} vehicle${count === 1 ? "" : "s"}`,
        balance: "Balance",
        shareEnabled: "Share link enabled",
        deleteError: "Owners with assigned vehicles need those vehicles reassigned first.",
      };
}

export default async function OwnersPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const workspace = await requireCurrentWorkspace();
  // Balances below include recurring charges that came due today.
  await materializeRecurringExpenses({ workspaceId: workspace.id });
  const [{ locale }, params] = await Promise.all([getI18n(), searchParams]);
  const labels = copy(locale);
  const q = params.q?.trim() ?? "";
  const searchWhere = q
    ? {
        OR: [
          { name: textContains(q) },
          { phone: textContains(q) },
          { email: textContains(q) },
          { companyName: textContains(q) },
          { notes: textContains(q) },
          {
            vehicles: {
              some: {
                OR: [
                  { plateNumber: textContains(q) },
                  { nickname: textContains(q) },
                  { brand: textContains(q) },
                  { model: textContains(q) },
                  { vin: textContains(q) },
                  { turoListingName: textContains(q) },
                  { turoVehicleCode: textContains(q) },
                ],
              },
            },
          },
        ],
      }
    : {};

  const [owners, reimbursableVehicles, ownerBalances] = await Promise.all([
    prisma.owner.findMany({
      where: { workspaceId: workspace.id, ...searchWhere },
      orderBy: { createdAt: "asc" },
      include: {
        _count: { select: { vehicles: true } },
        shareLinks: {
          where: { isActive: true },
          select: { id: true },
          take: 1,
        },
        vehicles: {
          orderBy: [{ plateNumber: "asc" }, { nickname: "asc" }],
          select: {
            id: true,
            plateNumber: true,
            nickname: true,
            brand: true,
            model: true,
            year: true,
          },
        },
      },
    }),
    prisma.vehicle.findMany({
      where: {
        workspaceId: workspace.id,
        ownerId: { not: null },
      },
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
        owner: { select: { id: true, name: true } },
      },
    }),
    prisma.ownerLedgerItem.groupBy({
      by: ["ownerId"],
      where: { workspaceId: workspace.id },
      _sum: { amount: true },
    }),
  ]);
  const balanceByOwnerId = new Map(
    ownerBalances.map((row) => [row.ownerId, row._sum.amount ?? 0]),
  );
  const ownersWithBalance = owners.map((owner) => ({
    owner,
    balance: balanceByOwnerId.get(owner.id) ?? 0,
  }));

  return (
    <div className="max-w-5xl p-3 sm:p-6">
      {/* Phone: a new owner is the top bar's ＋ (mobile design, batch 2). */}
      <MobilePageHeader
        actions={
          <MobileIconButton label={labels.emptyCta} href="/owners/new">
            <Plus className="h-5 w-5" aria-hidden />
          </MobileIconButton>
        }
      />
      <div className="mb-4 flex flex-col gap-2 sm:mb-6 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
        <h1 className="sr-only">{labels.title}</h1>
        <div className="grid grid-cols-1 gap-1.5 sm:flex sm:w-auto sm:flex-wrap sm:justify-end sm:gap-2">
          <QuickVehicleReimbursementButton
            locale={locale}
            vehicles={reimbursableVehicles
              .filter((vehicle) => vehicle.ownerId && vehicle.owner)
              .map((vehicle) => ({
                id: vehicle.id,
                ownerId: vehicle.ownerId!,
                ownerName: vehicle.owner!.name,
                label: `${vehicleLabel(vehicle)} · ${vehicle.owner!.name}`,
                searchText: [
                  vehicle.plateNumber,
                  vehicle.nickname,
                  vehicle.brand,
                  vehicle.model,
                  vehicle.year,
                  vehicle.vin,
                  vehicle.turoListingName,
                  vehicle.turoVehicleCode,
                  vehicle.owner!.name,
                ]
                  .filter(Boolean)
                  .join(" "),
              }))}
          />
          <Link href="/owners/new" className="btn-primary max-sm:hidden">
            {labels.addButton}
          </Link>
        </div>
      </div>

      {params.error === "owner-has-vehicles" ? (
        <div className="mb-3 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-700">
          {labels.deleteError}
        </div>
      ) : null}

      <div className="mb-3 max-w-md sm:mb-4">
        <OwnersSearchInput initialValue={q} placeholder={labels.searchPlaceholder} />
      </div>

      {owners.length === 0 && q ? (
        <div className="card p-10 text-center text-[var(--ink-soft)]">{labels.noSearchResults}</div>
      ) : owners.length === 0 ? (
        <div className="card p-10 text-center">
          <p className="mb-3 text-[var(--ink-mid)]">{labels.emptyTitle}</p>
          <Link href="/owners/new" className="btn-primary">
            {labels.emptyCta}
          </Link>
        </div>
      ) : (
        <>
        {/* Phone: one line per owner -- name, cars, balance (mobile design,
            batch 2). The plates stay on the wide list and the owner page. */}
        <ul className="overflow-hidden rounded-[12px] border border-[var(--line)] bg-[var(--surface)] sm:hidden">
          {ownersWithBalance.map(({ owner, balance }) => (
            <li key={owner.id} className="border-t border-[var(--line)] first:border-t-0">
              <Link
                href={`/owners/${owner.id}`}
                className="tap-press flex min-h-[56px] items-center gap-3 px-3.5 py-2 active:bg-[var(--surface-muted)]"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-semibold text-[var(--ink)]">{owner.name}</span>
                  <span className="mt-0.5 block truncate text-[13px] text-[var(--ink-soft)]">
                    {labels.vehicleCount(owner._count.vehicles)}
                    {owner.shareLinks.length > 0 ? ` · ${labels.shareEnabled}` : ""}
                  </span>
                </span>
                <span
                  className={cn(
                    "shrink-0 text-[15px] font-semibold tabular-nums",
                    balance > 0 ? "text-[var(--ok-fg)]" : balance < 0 ? "text-[var(--warn-fg)]" : "text-[var(--ink-soft)]",
                  )}
                >
                  {formatCurrency(balance, locale)}
                </span>
                <ChevronRight className="size-4 shrink-0 text-[var(--ink-soft)]/70" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
        <div className="space-y-2 max-sm:hidden">
          {ownersWithBalance.map(({ owner, balance }) => (
            <Link
              key={owner.id}
              href={`/owners/${owner.id}`}
              className="card block px-3 py-2.5 transition-shadow hover:"
            >
              <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">{owner.name}</div>
                  <div className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-[var(--ink-soft)]">
                    {owner.email ? <span>{owner.email}</span> : null}
                    {owner.phone ? <span>{owner.phone}</span> : null}
                    {owner.companyName ? <span>{owner.companyName}</span> : null}
                  </div>
                  {/* The plates, not just the count. "3 vehicles" tells
                      you how many to reassign; the plates tell you
                      which owner you are looking at, which is the
                      question this list is usually scanned for. */}
                  {owner.vehicles.length > 0 ? (
                    <div className="mt-1 flex flex-wrap gap-1">
                      {owner.vehicles.map((vehicle) => (
                        <span
                          key={vehicle.id}
                          className="rounded border border-[var(--line)] bg-[var(--surface-muted)] px-1.5 py-0.5 text-[11px] font-medium tabular-nums text-[var(--ink-mid)]"
                          title={`${vehicle.year} ${vehicle.brand} ${vehicle.model}`}
                        >
                          {vehicle.plateNumber}
                        </span>
                      ))}
                    </div>
                  ) : null}
                </div>
                <div className="shrink-0 text-left text-xs text-[var(--ink-soft)] sm:text-right">
                  <div className="font-medium text-[var(--ink-mid)]">
                    {labels.vehicleCount(owner._count.vehicles)}
                  </div>
                  <div
                    className={cn(
                      "mt-0.5 font-semibold",
                      balance > 0
                        ? "text-emerald-700"
                        : balance < 0
                          ? "text-amber-700"
                          : "text-[var(--ink-soft)]",
                    )}
                  >
                    {labels.balance}: {formatCurrency(balance, locale)}
                  </div>
                  {owner.shareLinks.length > 0 ? (
                    <div className="mt-0.5 text-emerald-600">{labels.shareEnabled}</div>
                  ) : null}
                </div>
              </div>
            </Link>
          ))}
        </div>
        </>
      )}
    </div>
  );
}
