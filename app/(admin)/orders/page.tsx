import Link from "next/link";

import { depositOutsideTotal } from "@/lib/direct-booking-deposit";
import { deleteOrderAction, saveOfflineOrderAction, updateOrderStatusAction } from "@/app/actions";
import { DateTimeField } from "@/components/date-time-field";
import { requireAccessContext } from "@/lib/auth";
import { OfflineOrderCreateForm } from "@/components/offline-order-create-form";
import { OrdersMobileBar } from "@/components/orders-mobile-bar";
import { OrdersRowList } from "@/components/orders-row-list";
import { SearchableSelect } from "@/components/searchable-select";
import { StatusBadge } from "@/components/status-badge";
import { getOrderStatusOptions, getStatusLabel, type Locale } from "@/lib/i18n";
import { getI18n } from "@/lib/i18n-server";
import { getOrderFeeLines } from "@/lib/ledger-policy";
import { resolveOrderCleaningFees } from "@/lib/owner-commission";
import {
  buildWhereClause,
  fetchFilteredOrders,
  isManualOfflineOrder,
  matchesOrderSearch,
  orderReceipts,
  ORDER_SOURCES,
  parseDateParam,
  sortByNearestHandover,
  summarizeOrders,
} from "@/lib/orders-list";
import { prisma } from "@/lib/prisma";
import { PendingOrdersPanel } from "@/components/pending-orders-panel";
import { matchVehiclesForEmail } from "@/lib/turo-message-match";
import {
  cn,
  formatCurrency,
  formatCurrencyInputValue,
  formatDateTime,
  formatDateTimeLocalInput,
  getDisplayOrderNote,
  getOrderNetEarning,
} from "@/lib/utils";
import { SEARCH_FIELD_PROPS } from "@/lib/search-field-props";

// Bounded pagination: 20 cards per page is comfortable on mobile
// (one column = ~20 fingers of scrolling) and on desktop's 2-up grid
// (~10 rows). Big enough to not feel like clicking through trivia,
// small enough that initial render stays snappy.
const PAGE_SIZE = 20;

type OrdersSearchParams = {
  error?: string;
  q?: string;
  page?: string;
  status?: string;
  source?: string;
  vehicleId?: string;
  from?: string;
  to?: string;
  sort?: string;
};

/**
 * Build a query string carrying every filter EXCEPT `page`. Used by the
 * pagination links so they preserve the current filter set when the
 * user navigates between pages.
 */
function buildFilterQueryString(filters: {
  q?: string;
  status?: string;
  source?: string;
  vehicleId?: string;
  from?: string;
  to?: string;
  sort?: string;
}) {
  const params = new URLSearchParams();
  if (filters.q) params.set("q", filters.q);
  if (filters.status) params.set("status", filters.status);
  if (filters.source) params.set("source", filters.source);
  if (filters.vehicleId) params.set("vehicleId", filters.vehicleId);
  if (filters.from) params.set("from", filters.from);
  if (filters.to) params.set("to", filters.to);
  if (filters.sort && filters.sort !== "recent") params.set("sort", filters.sort);
  return params.toString();
}

export default async function OrdersPage({
  searchParams,
}: {
  searchParams: Promise<OrdersSearchParams>;
}) {
  const { workspace, vehicleIds } = await requireAccessContext();
  const params = await searchParams;

  const searchQuery = params.q?.trim() ?? "";
  const statusFilter = params.status?.trim() ?? "";
  const sourceFilter = params.source?.trim() ?? "";
  const vehicleFilter = params.vehicleId?.trim() ?? "";
  const fromFilterRaw = params.from?.trim() ?? "";
  const toFilterRaw = params.to?.trim() ?? "";
  const fromDate = parseDateParam(fromFilterRaw, "start");
  const toDate = parseDateParam(toFilterRaw, "end");
  const requestedPage = Number.parseInt(params.page ?? "1", 10);
  const requestedPageSafe = Number.isFinite(requestedPage) && requestedPage >= 1 ? requestedPage : 1;

  const where = buildWhereClause(workspace.id, {
    status: statusFilter || undefined,
    source: sourceFilter || undefined,
    vehicleId: vehicleFilter || undefined,
    from: fromDate,
    to: toDate,
    vehicleIds,
  });

  const [{ locale, messages }, allMatchingOrders, vehicles] = await Promise.all([
    getI18n(),
    fetchFilteredOrders(where),
    prisma.vehicle.findMany({
      where: { workspaceId: workspace.id, ...(vehicleIds ? { id: { in: vehicleIds } } : {}) },
      include: { owner: true },
      orderBy: { nickname: "asc" },
    }),
  ]);

  // Bookings Turo told us about that could not be placed on a car.
  // They live here, at the top of the orders page, because that is
  // where someone goes to ask "what have we got" -- and the honest
  // answer includes the ones we could not file.
  // Not on any car yet, so not one of a car-limited member's.
  const pendingOrders = vehicleIds
    ? []
    : await prisma.pendingOrder.findMany({
        where: { workspaceId: workspace.id },
        orderBy: { pickupDatetime: "asc" },
        take: 50,
      });

  const orderMessages = messages.orders;
  const orderStatusOptions = getOrderStatusOptions(locale);
  const statusSelectOptions = orderStatusOptions.map((option) => ({
    value: option.value,
    label: option.label,
  }));
  const sourceSelectOptions = [
    { value: "", label: orderMessages.filters.allSources },
    ...ORDER_SOURCES.map((source) => ({
      value: source,
      label: getStatusLabel(source, locale),
    })),
  ];
  const vehicleSelectOptions = vehicles.map((vehicle) => ({
    value: vehicle.id,
    label: vehicle.plateNumber ? `${vehicle.plateNumber} · ${vehicle.nickname}` : vehicle.nickname,
    searchText: [vehicle.plateNumber, vehicle.nickname, vehicle.brand, vehicle.model, vehicle.year, vehicle.owner?.name]
      .filter(Boolean)
      .join(" "),
  }));

  // Apply free-text search after the structured DB filter. We keep this
  // in JS because (a) SQLite + Prisma doesn't ship case-insensitive
  // LIKE without a raw query and (b) the `normalizeText` helper does
  // diacritic stripping the DB can't replicate easily.
  // Nearest handover first unless asked otherwise: newest pickup first
  // put bookings a year out above everything happening this week.
  const sortMode = params.sort === "pickup" ? "pickup" : "recent";
  const matchedOrders = searchQuery
    ? allMatchingOrders.filter((order) => matchesOrderSearch(order, searchQuery, locale))
    : allMatchingOrders;
  const searchedOrders = sortMode === "pickup" ? matchedOrders : sortByNearestHandover(matchedOrders);

  // Pagination math. Total comes from the post-search list (so the
  // user sees the count of what they actually asked for, not the
  // count of orders in the workspace).
  const totalCount = searchedOrders.length;
  // With a date range set, the question is "what did this period come
  // to", and the answer has to cover every matching order, not the 20
  // on screen.
  const listSummary = fromFilterRaw || toFilterRaw ? summarizeOrders(searchedOrders) : null;
  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));
  const currentPage = Math.min(requestedPageSafe, totalPages);
  const startIndex = (currentPage - 1) * PAGE_SIZE;
  const endIndex = Math.min(startIndex + PAGE_SIZE, totalCount);
  const pageOrders = searchedOrders.slice(startIndex, endIndex);

  const activeFilterCount = [
    statusFilter,
    sourceFilter,
    vehicleFilter,
    fromFilterRaw,
    toFilterRaw,
  ].filter(Boolean).length;
  const hasAnyFilter = activeFilterCount > 0 || Boolean(searchQuery);

  const filterQs = buildFilterQueryString({
    q: searchQuery,
    status: statusFilter,
    source: sourceFilter,
    vehicleId: vehicleFilter,
    from: fromFilterRaw,
    to: toFilterRaw,
    sort: sortMode,
  });

  // The phone's filter chips show how many trips are under way and how
  // many are still to start, ignoring the status and source the chips
  // themselves set. Not under a search: the search runs after the
  // database, so a count from it would be the wrong number.
  const chipCounts = searchQuery
    ? null
    : await prisma.order
        .groupBy({
          by: ["status"],
          where: buildWhereClause(workspace.id, {
            vehicleId: vehicleFilter || undefined,
            from: fromDate,
            to: toDate,
            vehicleIds,
          }),
          _count: { _all: true },
        })
        .then((rows) => ({
          ongoing: rows.find((row) => row.status === "ongoing")?._count._all ?? 0,
          booked: rows.find((row) => row.status === "booked")?._count._all ?? 0,
        }));
  const mobileSummary = summarizeOrders(searchedOrders);
  const prevHref =
    currentPage > 1
      ? `/orders?${filterQs ? `${filterQs}&` : ""}page=${currentPage - 1}`
      : null;
  const nextHref =
    currentPage < totalPages
      ? `/orders?${filterQs ? `${filterQs}&` : ""}page=${currentPage + 1}`
      : null;

  const inputClass =
    "h-10 rounded-md border border-[rgba(17,19,24,0.08)] bg-white/84 px-3 text-[12px] text-[color:var(--ink)] outline-none";
  const filterFieldClass =
    "h-9 rounded-md border border-[rgba(17,19,24,0.08)] bg-white/84 px-3 text-[12px] text-[color:var(--ink)] outline-none focus:border-[var(--ink)]";
  const subtleButtonClass =
    "inline-flex h-9 items-center justify-center rounded-md border border-[rgba(17,19,24,0.1)] bg-[rgba(255,255,255,0.76)] px-3 text-[11px] font-semibold text-[color:var(--ink)] backdrop-blur transition hover:border-[rgba(17,19,24,0.22)] hover:bg-white";
  const primaryButtonClass =
    "inline-flex h-9 items-center justify-center rounded-md bg-[var(--accent)] px-3 text-[11px] font-semibold text-white shadow-[0_12px_26px_-16px_rgba(89,60,251,0.75)] transition hover:-translate-y-0.5 hover:bg-[#4830d4]";
  const orderRows = pageOrders.map((order) => ({
    id: order.id,
    source: order.source,
    status: order.status,
    hasConflict: order.hasConflict,
    vehicleId: order.vehicleId,
    vehicleName: order.vehicle.nickname,
    vehiclePlateNumber: order.vehicle.plateNumber,
    ownerId: order.vehicle.ownerId,
    ownerName: order.vehicle.owner?.name ?? null,
    renterName: order.renterName,
    renterPhone: order.renterPhone,
    pickupDatetime: order.pickupDatetime.toISOString(),
    returnDatetime: order.returnDatetime.toISOString(),
    totalPrice: getOrderNetEarning(order.sourceMetadata, order.totalPrice),
    depositAmount: order.depositAmount,
    pickupLocation: order.pickupLocation,
    returnLocation: order.returnLocation,
    pickupSpot: order.pickupSpot,
    returnSpot: order.returnSpot,
    handoverNote: order.handoverNote,
    paymentMethod: order.paymentMethod,
    contractNumber: order.contractNumber,
    notes: order.notes,
    createdBy: order.createdBy,
    externalOrderId: order.externalOrderId,
    ownerLedgerSyncedAt: order.ownerLedgerSyncedAt?.toISOString() ?? null,
    ...resolveOrderCleaningFees(order),
    depositOutsideTotal: depositOutsideTotal(order),
    feeLines: getOrderFeeLines(order.sourceMetadata),
  }));
  const orderVehicleOptions = vehicles.map((vehicle) => ({
    id: vehicle.id,
    label: vehicle.nickname,
    plateNumber: vehicle.plateNumber,
    secondaryLabel: `${vehicle.brand} ${vehicle.model} ${vehicle.year}`,
    ownerId: vehicle.ownerId,
    ownerName: vehicle.owner?.name,
  }));

  return (
    <div className="space-y-2.5">
      <OrdersMobileBar
        locale={locale}
        filters={{
          q: searchQuery,
          status: statusFilter,
          source: sourceFilter,
          vehicleId: vehicleFilter,
          from: fromFilterRaw,
          to: toFilterRaw,
          sort: sortMode,
        }}
        counts={chipCounts}
        summary={orderMessages.mobile.summary(mobileSummary.count, formatCurrency(mobileSummary.total, locale))}
        vehicles={vehicleSelectOptions.map(({ value, label }) => ({ value, label }))}
        statusOptions={statusSelectOptions}
        sourceOptions={sourceSelectOptions}
        exportHref={`/api/orders/export?${filterQs ? `${filterQs}&` : ""}locale=${locale}`}
        createForm={
          <OfflineOrderCreateForm
            locale={locale}
            vehicleOptions={vehicleSelectOptions}
            statusOptions={statusSelectOptions}
            defaultVehicleId={vehicles[0]?.id ?? ""}
            inputClass={inputClass}
            primaryButtonClass={primaryButtonClass}
          />
        }
      />

      <PendingOrdersPanel
        locale={locale}
        rows={pendingOrders.map((row) => ({
          id: row.id,
          externalOrderId: row.externalOrderId,
          renterName: row.renterName,
          renterPhone: row.renterPhone,
          pickupDatetime: row.pickupDatetime.toISOString(),
          returnDatetime: row.returnDatetime.toISOString(),
          pickupLocation: row.pickupLocation,
          vehicleText: row.vehicleText,
          turoAccount: row.turoAccount,
          matchCount: row.matchCount,
          // So a booking the mail has since cancelled, still parked
          // here, is not counted as a trip under way.
          status: row.status,
          // Recomputed rather than stored: a car added to the fleet
          // today should be offered against a booking parked
          // yesterday, without waiting for a sync to rewrite the row.
          candidateVehicleIds: matchVehiclesForEmail(
            row.vehicleText,
            vehicles,
            row.turoAccount,
          ).matches.map((vehicle) => vehicle.id),
        }))}
        vehicles={vehicles.map((vehicle) => ({
          id: vehicle.id,
          label: vehicle.plateNumber
            ? `${vehicle.plateNumber} · ${vehicle.nickname}`
            : vehicle.nickname,
          // The panel ranks these after the live candidates and never
          // pre-selects one, matching the sync, which will not place a
          // booking on a deactivated car on its own.
          // Archived is the one "no new trips" state since 停用 merged into it.
          deactivated: vehicle.isArchived,
          searchText: [
            vehicle.plateNumber,
            vehicle.nickname,
            `${vehicle.brand} ${vehicle.model} ${vehicle.year}`,
            vehicle.owner?.name,
          ]
            .filter(Boolean)
            .join(" "),
        }))}
      />

      {params.error ? (
        <div className="rounded-lg border border-amber-200/70 bg-[rgba(247,247,247,0.92)] px-4 py-3 text-[12px] text-amber-700 shadow-[0_16px_40px_-36px_rgba(17,19,24,0.45)]">
          {params.error === "paid-direct-booking"
            ? orderMessages.paidDirectBooking
            : orderMessages.importedReadOnly}
        </div>
      ) : null}

      {/*
       * Create form is heavy (12 inputs). Collapsed by default on
       * every viewport so the page opens straight to "search +
       * existing orders" — the more common case. Native <details>
       * gives us a free disclosure animation and a working
       * keyboard / a11y focus story without any client JS.
       */}
      {/* On a phone the bar above takes over: ＋ creates, the search and
          chips filter, ⋯ exports. These desktop cards are hidden there. */}
      <details className="group overflow-hidden rounded-lg border border-[color:var(--line)] bg-[linear-gradient(140deg,rgba(255,255,255,0.92),rgba(247,247,247,0.96))] shadow-[0_24px_60px_-42px_rgba(17,19,24,0.45)] max-sm:hidden">
        <summary className="tap-press flex cursor-pointer list-none items-center justify-between gap-2 px-3 py-3 sm:px-4 sm:py-3.5">
          <div className="min-w-0">
            <p className="text-[9px] uppercase tracking-[0.22em] text-[color:var(--ink-soft)] sm:text-[10px] sm:tracking-[0.24em]">
              {orderMessages.createKicker}
            </p>
            <h2 className="mt-0.5 font-serif text-[0.98rem] font-semibold leading-tight text-[color:var(--ink)] sm:text-[1.2rem] lg:text-[1.28rem]">
              {orderMessages.createTitle}
            </h2>
          </div>
          <span
            aria-hidden
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-[var(--line)] bg-white text-[var(--ink-soft)] transition group-open:rotate-45 group-open:bg-[var(--ink)] group-open:text-white"
          >
            <span className="text-lg leading-none">+</span>
          </span>
        </summary>

        <div className="border-t border-[var(--line)] px-3 py-3 sm:px-4 sm:py-3.5">
          <p className="max-w-3xl text-[12px] text-[color:var(--ink-soft)]">
            {orderMessages.createCopy}
          </p>
          <p className="mt-1 text-[10.5px] text-[color:var(--ink-soft)]">
            {orderMessages.createHint}
          </p>

          <OfflineOrderCreateForm
            locale={locale}
            vehicleOptions={vehicleSelectOptions}
            statusOptions={statusSelectOptions}
            defaultVehicleId={vehicles[0]?.id ?? ""}
            inputClass={inputClass}
            primaryButtonClass={primaryButtonClass}
          />
        </div>
      </details>

      {/*
       * Search + filters. Single GET form so URL state stays
       * shareable and the browser back button does the right thing.
       * The filter row sits inside <details> on mobile so the page
       * opens to a clean "search + results" view; users who want
       * to slice by status / vehicle / date open the panel.
       */}
      <section className="overflow-hidden rounded-lg border border-[color:var(--line)] bg-[rgba(255,255,255,0.88)] p-3 shadow-[0_20px_50px_-40px_rgba(17,19,24,0.4)] max-sm:hidden sm:p-3.5">
        <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <p className="text-[10px] uppercase tracking-[0.22em] text-[color:var(--ink-soft)]">
              {orderMessages.searchKicker}
            </p>
            <h2 className="mt-0.5 font-serif text-[0.98rem] font-semibold leading-tight text-[color:var(--ink)] sm:text-[1.12rem] lg:text-[1.2rem]">
              {orderMessages.searchTitle}
            </h2>
          </div>
          <p className="text-[11px] text-[color:var(--ink-soft)] lg:text-[12px]">
            {orderMessages.searchSummary(totalCount)}
          </p>
        </div>

        <form method="get" className="mt-2.5 space-y-2.5">
          <div className="flex flex-col gap-2 md:flex-row md:items-center">
            <input
              name="q"
              {...SEARCH_FIELD_PROPS}
              defaultValue={searchQuery}
              placeholder={orderMessages.placeholders.search}
              className="h-9 flex-1 rounded-full border border-[rgba(17,19,24,0.08)] bg-white/84 px-4 text-[12px] text-[color:var(--ink)] outline-none"
            />
            <button className={primaryButtonClass}>{orderMessages.searchAction}</button>
            {hasAnyFilter ? (
              <a href="/orders" className={subtleButtonClass}>
                {orderMessages.clearSearch}
              </a>
            ) : null}
          </div>

          <details
            className="group rounded-lg border border-[color:var(--line)] bg-white/65"
            open={activeFilterCount > 0}
          >
            <summary className="tap-press flex cursor-pointer list-none items-center justify-between gap-2 px-3 py-2">
              <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-[color:var(--ink-soft)]">
                {orderMessages.filters.toggleLabel}
                {activeFilterCount > 0 ? (
                  <span className="rounded-full bg-[var(--ink)] px-2 py-0.5 text-[10px] font-semibold tracking-normal text-white">
                    {orderMessages.filters.activeBadge(activeFilterCount)}
                  </span>
                ) : null}
              </span>
              <span
                aria-hidden
                className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[var(--line)] bg-white text-[var(--ink-soft)] transition group-open:rotate-45 group-open:bg-[var(--ink)] group-open:text-white"
              >
                <span className="text-base leading-none">+</span>
              </span>
            </summary>

            <div className="border-t border-[color:var(--line)] px-3 py-3">
              <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-5">
                <label className="block">
                  <span className="mb-1.5 block text-[11px] font-medium uppercase tracking-[0.14em] text-[color:var(--ink-soft)]">
                    {orderMessages.filters.statusLabel}
                  </span>
                  <SearchableSelect
                    name="status"
                    defaultValue={statusFilter}
                    options={[{ value: "", label: orderMessages.filters.allStatuses }, ...statusSelectOptions]}
                    placeholder={orderMessages.filters.allStatuses}
                    searchPlaceholder={orderMessages.filters.statusLabel}
                    className={cn(filterFieldClass, "w-full")}
                  />
                </label>
                <label className="block">
                  <span className="mb-1.5 block text-[11px] font-medium uppercase tracking-[0.14em] text-[color:var(--ink-soft)]">
                    {orderMessages.filters.sourceLabel}
                  </span>
                  <SearchableSelect
                    name="source"
                    defaultValue={sourceFilter}
                    options={sourceSelectOptions}
                    placeholder={orderMessages.filters.allSources}
                    searchPlaceholder={orderMessages.filters.sourceLabel}
                    className={cn(filterFieldClass, "w-full")}
                  />
                </label>
                <label className="block">
                  <span className="mb-1.5 block text-[11px] font-medium uppercase tracking-[0.14em] text-[color:var(--ink-soft)]">
                    {orderMessages.filters.vehicleLabel}
                  </span>
                  <SearchableSelect
                    name="vehicleId"
                    defaultValue={vehicleFilter}
                    options={[{ value: "", label: orderMessages.filters.allVehicles }, ...vehicleSelectOptions]}
                    placeholder={orderMessages.filters.allVehicles}
                    searchPlaceholder={orderMessages.filters.vehicleLabel}
                    className={cn(filterFieldClass, "w-full")}
                  />
                </label>
                <label className="block">
                  <span className="mb-1.5 block text-[11px] font-medium uppercase tracking-[0.14em] text-[color:var(--ink-soft)]">
                    {orderMessages.filters.fromLabel}
                  </span>
                  <input
                    name="from"
                    type="date"
                    defaultValue={fromFilterRaw}
                    className={cn(filterFieldClass, "w-full")}
                  />
                </label>
                <label className="block">
                  <span className="mb-1.5 block text-[11px] font-medium uppercase tracking-[0.14em] text-[color:var(--ink-soft)]">
                    {orderMessages.filters.toLabel}
                  </span>
                  <input
                    name="to"
                    type="date"
                    defaultValue={toFilterRaw}
                    className={cn(filterFieldClass, "w-full")}
                  />
                </label>
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button className={primaryButtonClass}>{orderMessages.filters.applyAction}</button>
                {hasAnyFilter ? (
                  <a href="/orders" className={subtleButtonClass}>
                    {orderMessages.filters.resetAction}
                  </a>
                ) : null}
              </div>
            </div>
          </details>
        </form>
      </section>

      <section className="flex flex-col gap-2 rounded-lg border border-[color:var(--line)] bg-[rgba(255,255,255,0.88)] p-3 max-sm:hidden sm:flex-row sm:items-start sm:justify-between">
        {listSummary ? (
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-semibold text-[color:var(--ink)]">{orderMessages.listSummary.title}</p>
            <p className="text-[11px] text-[color:var(--ink-soft)]">{orderMessages.listSummary.hint}</p>
            <dl className="mt-2 flex flex-wrap gap-x-5 gap-y-1.5 text-[12px] tabular-nums">
              <div>
                <dt className="text-[10px] text-[color:var(--ink-soft)]">{orderMessages.listSummary.orders}</dt>
                <dd className="font-semibold text-[color:var(--ink)]">{listSummary.count}</dd>
              </div>
              <div>
                <dt className="text-[10px] text-[color:var(--ink-soft)]">{orderMessages.listSummary.total}</dt>
                <dd className="font-semibold text-[color:var(--ink)]">{formatCurrency(listSummary.total, locale)}</dd>
              </div>
              {listSummary.taxes.length > 0 ? (
                listSummary.taxes.map((tax) => (
                  <div key={tax.name}>
                    <dt className="text-[10px] text-[color:var(--ink-soft)]">{tax.name}</dt>
                    <dd className="font-semibold text-[color:var(--ink)]">{formatCurrency(tax.amount, locale)}</dd>
                  </div>
                ))
              ) : (
                <div>
                  <dt className="text-[10px] text-[color:var(--ink-soft)]">&nbsp;</dt>
                  <dd className="text-[color:var(--ink-soft)]">{orderMessages.listSummary.noTax}</dd>
                </div>
              )}
              {listSummary.manualCount > 0 ? (
                <>
                  <div>
                    <dt className="text-[10px] text-[color:var(--ink-soft)]">{orderMessages.listSummary.received}</dt>
                    <dd className="font-semibold text-[color:var(--ink)]">{formatCurrency(listSummary.received, locale)}</dd>
                  </div>
                  <div>
                    <dt className="text-[10px] text-[color:var(--ink-soft)]">{orderMessages.listSummary.outstanding}</dt>
                    <dd className={cn("font-semibold", listSummary.outstanding > 0 ? "text-amber-700" : "text-[color:var(--ink)]")}>
                      {formatCurrency(listSummary.outstanding, locale)}
                    </dd>
                  </div>
                </>
              ) : null}
            </dl>
          </div>
        ) : (
          <div className="hidden sm:block" />
        )}
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <Link
            href={`/orders?${buildFilterQueryString({
              q: searchQuery,
              status: statusFilter,
              source: sourceFilter,
              vehicleId: vehicleFilter,
              from: fromFilterRaw,
              to: toFilterRaw,
              sort: sortMode === "pickup" ? "recent" : "pickup",
            })}`}
            className={subtleButtonClass}
          >
            {sortMode === "pickup" ? orderMessages.mobile.sortPickup : orderMessages.mobile.sortRecent} ⇅
          </Link>
          <a
            href={`/api/orders/export?${filterQs ? `${filterQs}&` : ""}locale=${locale}`}
            className={subtleButtonClass}
          >
            {orderMessages.listSummary.exportExcel}
          </a>
        </div>
      </section>

      <OrdersRowList
        orders={orderRows}
        vehicleOptions={orderVehicleOptions}
        locale={locale}
        paymentInfo={Object.fromEntries(
          pageOrders.filter((order) => isManualOfflineOrder(order)).map((order) => {
            const money = orderReceipts(order);
            return [order.id, { received: money.received, outstanding: money.outstanding }];
          }),
        )}
      />

      <section className="hidden">
        {pageOrders.length === 0 ? (
          <div className="rounded-lg border border-[color:var(--line)] bg-[rgba(255,255,255,0.88)] px-4 py-5 text-[12px] text-[color:var(--ink-soft)] shadow-[0_20px_50px_-40px_rgba(17,19,24,0.4)] lg:col-span-2">
            {orderMessages.emptySearch}
          </div>
        ) : null}

        {pageOrders.map((order) => {
          const netEarning = getOrderNetEarning(order.sourceMetadata, order.totalPrice);
          const hasNetEarning = netEarning != null;

          return (
            <article
              key={order.id}
              className="h-fit overflow-hidden rounded-lg border border-[color:var(--line)] bg-[rgba(255,255,255,0.88)] shadow-[0_20px_50px_-40px_rgba(17,19,24,0.4)]"
            >
              <div className="bg-[linear-gradient(180deg,rgba(255,255,255,0.98),rgba(247,247,247,0.98))] px-3 py-3 sm:px-3.5 sm:py-3.5">
                <div className="flex flex-col gap-2 md:flex-row md:items-start md:justify-between">
                  <div className="min-w-0">
                    <h3 className="font-serif text-[0.95rem] font-semibold leading-tight text-[color:var(--ink)] sm:text-[1.08rem] lg:text-[1.12rem]">
                      {order.vehicle.nickname} · {order.renterName}
                    </h3>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1 text-[10.5px] text-[color:var(--ink-soft)]">
                      <span className="rounded-full bg-white/76 px-2 py-0.5 font-semibold shadow-[0_14px_28px_-24px_rgba(17,19,24,0.45)]">
                        {orderMessages.platePrefix}: {order.vehicle.plateNumber || "—"}
                      </span>
                      <span className="rounded-full bg-white/56 px-2 py-0.5">
                        {orderMessages.ownerPrefix}: {order.vehicle.owner?.name ?? "—"}
                      </span>
                    </div>
                    <p className="mt-1.5 text-[11px] leading-snug text-[color:var(--ink-soft)] sm:text-[12px]">
                      {formatDateTime(order.pickupDatetime, locale)} —{" "}
                      {formatDateTime(order.returnDatetime, locale)}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    <StatusBadge value={order.source} locale={locale} />
                    <StatusBadge value={order.status} locale={locale} />
                    {order.hasConflict ? <StatusBadge value="conflict" locale={locale} /> : null}
                  </div>
                </div>

                <div className="mt-3 grid gap-2 text-[12px] text-[color:var(--ink)] sm:grid-cols-2 xl:grid-cols-3">
                  <div>
                    <p className="text-[11px] uppercase tracking-[0.16em] text-[color:var(--ink-soft)]">
                      {orderMessages.phone}
                    </p>
                    <p className="mt-0.5 font-semibold">{order.renterPhone || "—"}</p>
                  </div>
                  <div>
                    <p className="text-[11px] uppercase tracking-[0.16em] text-[color:var(--ink-soft)]">
                      {orderMessages.pickup}
                    </p>
                    <p className="mt-0.5 font-semibold">{order.pickupLocation || "—"}</p>
                  </div>
                  <div>
                    <p className="text-[11px] uppercase tracking-[0.16em] text-[color:var(--ink-soft)]">
                      {orderMessages.return}
                    </p>
                    <p className="mt-0.5 font-semibold">{order.returnLocation || "—"}</p>
                  </div>
                  <div>
                    <p className="text-[11px] uppercase tracking-[0.16em] text-[color:var(--ink-soft)]">
                      {orderMessages.payment}
                    </p>
                    <p className="mt-0.5 font-semibold">{order.paymentMethod || "—"}</p>
                  </div>
                  <div>
                    <p className="text-[11px] uppercase tracking-[0.16em] text-[color:var(--ink-soft)]">
                      {orderMessages.contract}
                    </p>
                    <p className="mt-0.5 font-semibold">{order.contractNumber || "—"}</p>
                  </div>
                  <div>
                    <p className="text-[11px] uppercase tracking-[0.16em] text-[color:var(--ink-soft)]">
                      {orderMessages.createdBy}
                    </p>
                    <p className="mt-0.5 font-semibold">{order.createdBy}</p>
                  </div>
                </div>

                {hasNetEarning ? (
                  <div className="mt-3 overflow-hidden rounded-lg border border-[rgba(17,19,24,0.06)] bg-[linear-gradient(180deg,rgba(17,19,24,0.96),rgba(24,30,41,0.96))] px-3 py-3 text-white">
                    <p className="text-[10px] uppercase tracking-[0.2em] text-white/60">
                      {orderMessages.importedBreakdown}
                    </p>
                    <div className="mt-2 rounded-md bg-white/8 px-3 py-2">
                      <p className="text-[10px] uppercase tracking-[0.16em] text-white/55">
                        {orderMessages.revenuePrefix}
                      </p>
                      <p className="mt-1 text-base font-semibold text-white">
                        {formatCurrency(netEarning, locale)}
                      </p>
                    </div>
                  </div>
                ) : null}

                <div className="mt-3 flex flex-col gap-2">
                  <form action={updateOrderStatusAction} className="flex flex-col gap-2 sm:flex-row sm:items-center">
                    <input type="hidden" name="id" value={order.id} />
                    <SearchableSelect
                      name="status"
                      defaultValue={order.status}
                      options={statusSelectOptions}
                      placeholder={orderMessages.filters.statusLabel}
                      searchPlaceholder={orderMessages.filters.statusLabel}
                      className="h-9 rounded-md border border-[rgba(17,19,24,0.08)] bg-white/84 px-3 text-[12px] text-[color:var(--ink)]"
                    />
                    <button className={subtleButtonClass}>{orderMessages.updateStatus}</button>
                  </form>

                  {order.source === "offline" ? (
                    <form action={deleteOrderAction}>
                      <input type="hidden" name="id" value={order.id} />
                      <button className="inline-flex h-9 items-center justify-center rounded-md border border-rose-200 bg-white/76 px-3 text-[11px] font-semibold text-rose-600 transition hover:border-rose-400 hover:text-rose-700">
                        {orderMessages.deleteOfflineOrder}
                      </button>
                    </form>
                  ) : null}
                </div>
              </div>

              {order.source === "offline" ? (
                <details className="border-t border-[color:var(--line)] bg-[rgba(255,255,255,0.38)] px-3 py-3">
                  <summary className="cursor-pointer list-none text-[12px] font-semibold text-[color:var(--ink)]">
                    {orderMessages.editOfflineOrder}
                  </summary>
                  <form action={saveOfflineOrderAction} className="mt-3 grid gap-2 md:grid-cols-2 xl:grid-cols-4">
                    <input type="hidden" name="id" value={order.id} />
                    <SearchableSelect
                      name="vehicleId"
                      defaultValue={order.vehicleId}
                      options={vehicleSelectOptions}
                      placeholder={orderMessages.filters.vehicleLabel}
                      searchPlaceholder={orderMessages.filters.vehicleLabel}
                      className={inputClass}
                    />
                    <input name="renterName" defaultValue={order.renterName} className={inputClass} />
                    <input
                      name="renterPhone"
                      defaultValue={order.renterPhone ?? ""}
                      className={inputClass}
                    />
                    <SearchableSelect
                      name="status"
                      defaultValue={order.status}
                      options={statusSelectOptions}
                      placeholder={orderMessages.filters.statusLabel}
                      searchPlaceholder={orderMessages.filters.statusLabel}
                      className={inputClass}
                    />
                    <DateTimeField
                      name="pickupDatetime"
                      defaultValue={formatDateTimeLocalInput(order.pickupDatetime)}
                      className="min-w-0 xl:col-span-2"
                    />
                    <DateTimeField
                      name="returnDatetime"
                      defaultValue={formatDateTimeLocalInput(order.returnDatetime)}
                      className="min-w-0 xl:col-span-2"
                    />
                    <input
                      name="totalPrice"
                      type="number"
                      step="0.01"
                      defaultValue={formatCurrencyInputValue(order.totalPrice)}
                      className={inputClass}
                    />
                    <input
                      name="depositAmount"
                      type="number"
                      step="0.01"
                      defaultValue={formatCurrencyInputValue(order.depositAmount)}
                      className={inputClass}
                    />
                    <input
                      name="pickupLocation"
                      defaultValue={order.pickupLocation ?? ""}
                      className={inputClass}
                    />
                    <input
                      name="returnLocation"
                      defaultValue={order.returnLocation ?? ""}
                      className={inputClass}
                    />
                    <input
                      name="paymentMethod"
                      defaultValue={order.paymentMethod ?? ""}
                      className={inputClass}
                    />
                    <input
                      name="contractNumber"
                      defaultValue={order.contractNumber ?? ""}
                      className={inputClass}
                    />
                    <input
                      name="notes"
                      defaultValue={getDisplayOrderNote(order.notes, order.source) ?? ""}
                      className={cn(inputClass, "xl:col-span-4")}
                    />
                    <div className="flex items-center xl:col-span-4">
                      <button className={primaryButtonClass}>{orderMessages.saveOfflineOrder}</button>
                    </div>
                  </form>
                </details>
              ) : null}
            </article>
          );
        })}
      </section>

      {totalCount > PAGE_SIZE ? (
        <nav
          aria-label="Pagination"
          className="flex flex-col items-center gap-2 rounded-lg border border-[color:var(--line)] bg-[rgba(255,255,255,0.88)] px-3 py-2.5 shadow-[0_20px_50px_-40px_rgba(17,19,24,0.4)] sm:flex-row sm:justify-between"
        >
          <p className="text-[12px] text-[color:var(--ink-soft)]">
            {orderMessages.pagination.showingRange(startIndex + 1, endIndex, totalCount)}
          </p>
          <div className="flex items-center gap-2">
            {prevHref ? (
              <Link href={prevHref} className={subtleButtonClass}>
                ← {orderMessages.pagination.previous}
              </Link>
            ) : (
              <span className={cn(subtleButtonClass, "cursor-not-allowed opacity-40")}>
                ← {orderMessages.pagination.previous}
              </span>
            )}
            <span className="rounded-full bg-[var(--ink)] px-3 py-1.5 text-[12px] font-semibold text-white">
              {orderMessages.pagination.pageOf(currentPage, totalPages)}
            </span>
            {nextHref ? (
              <Link href={nextHref} className={subtleButtonClass}>
                {orderMessages.pagination.next} →
              </Link>
            ) : (
              <span className={cn(subtleButtonClass, "cursor-not-allowed opacity-40")}>
                {orderMessages.pagination.next} →
              </span>
            )}
          </div>
        </nav>
      ) : null}
    </div>
  );
}
