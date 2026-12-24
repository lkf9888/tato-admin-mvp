import Link from "next/link";

import { DepositOverviewActions } from "@/components/deposit-overview-actions";
import { DirectBookingSubpageFrame } from "@/components/direct-booking-subpage-frame";
import { requireCurrentWorkspace } from "@/lib/auth";
import { SEARCH_FIELD_PROPS } from "@/lib/search-field-props";
import { formatBookingMoment, utcToZonedDate } from "@/lib/booking-time";
import { DEPOSIT_RETURN_DAYS, listDeposits, type DepositRow } from "@/lib/direct-booking-deposits";
import { getI18n } from "@/lib/i18n-server";
import { prisma } from "@/lib/prisma";
import { formatCurrency } from "@/lib/utils";

type SearchParams = Promise<{ q?: string; vehicle?: string; history?: string; page?: string }>;

/** Deposits per page on a phone (mobile design 2026-12: the list ran to 19,000px). */
const PHONE_PAGE_SIZE = 20;

/**
 * Every deposit held, and the ones given back: how each came in, when
 * it is due back, and where it goes. Search and a car filter, because
 * the question is usually "what do we owe this person".
 */
export default async function DepositsPage({ searchParams }: { searchParams: SearchParams }) {
  const workspace = await requireCurrentWorkspace();
  const query = await searchParams;
  const history = query.history === "1";
  const [{ locale, messages }, rows, vehicles] = await Promise.all([
    getI18n(),
    listDeposits({ workspaceId: workspace.id, history, query: query.q, vehicleId: query.vehicle || undefined }),
    prisma.vehicle.findMany({
      where: { workspaceId: workspace.id, isArchived: false },
      select: { id: true, plateNumber: true, nickname: true, brand: true, model: true },
      orderBy: { plateNumber: "asc" },
    }),
  ]);
  const copy = messages.directBookingDeposits;
  const money = (value: number) => formatCurrency(value, locale);
  const day = (value: Date) => formatBookingMoment(value).slice(0, 10);
  const now = new Date();
  const total = rows.reduce((sum, row) => sum + row.amount, 0);
  const tabHref = (toHistory: boolean, page?: number) => {
    const params = new URLSearchParams();
    if (query.q) params.set("q", query.q);
    if (query.vehicle) params.set("vehicle", query.vehicle);
    if (toHistory) params.set("history", "1");
    if (page && page > 1) params.set("page", String(page));
    return `/direct-booking/deposits${params.size ? `?${params}` : ""}`;
  };
  const phoneCopy = messages.directBookingPhone;

  // Phone: overdue first, then due this week, then later; one page at a time.
  const weekAhead = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
  const phoneGroupOf = (row: DepositRow) =>
    history || row.settled ? "returned" : row.returnAt <= now && row.dueBy < now ? "overdue" : row.dueBy <= weekAhead ? "thisWeek" : "later";
  const phoneOrder = ["overdue", "thisWeek", "later", "returned"] as const;
  const phoneSorted = phoneOrder.flatMap((group) => rows.filter((row) => phoneGroupOf(row) === group));
  const phonePages = Math.max(1, Math.ceil(phoneSorted.length / PHONE_PAGE_SIZE));
  const phonePage = Math.min(phonePages, Math.max(1, Number.parseInt(query.page ?? "1", 10) || 1));
  const phoneRows = phoneSorted.slice((phonePage - 1) * PHONE_PAGE_SIZE, phonePage * PHONE_PAGE_SIZE);
  const phoneGroups = phoneOrder
    .map((group) => ({ group, rows: phoneRows.filter((row) => phoneGroupOf(row) === group) }))
    .filter((entry) => entry.rows.length > 0);

  function due(row: DepositRow) {
    if (row.pickupAt > now) return { text: copy.upcoming, tone: "text-[color:var(--ink-soft)]" };
    if (row.returnAt > now) return { text: copy.onTrip, tone: "text-[color:var(--ink-soft)]" };
    return row.dueBy < now
      ? { text: copy.overdue(day(row.dueBy)), tone: "font-semibold text-[color:var(--bad-fg)]" }
      : { text: copy.dueBy(day(row.dueBy)), tone: "text-[color:var(--ink)]" };
  }

  return (
    <div className="space-y-3">
      <DirectBookingSubpageFrame workspaceId={workspace.id} locale={locale} active="deposits" />
      <section className="rounded-lg border border-[color:var(--line)] bg-[rgba(255,255,255,0.88)] px-3 py-3 max-sm:border-0 max-sm:bg-transparent max-sm:p-0 sm:px-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2 max-sm:px-1">
          <h3 className="text-[1.05rem] font-semibold text-[color:var(--ink)] max-sm:hidden">{copy.title}</h3>
          {!history && rows.length > 0 ? (
            <p className="text-[12px] font-medium tabular-nums text-[color:var(--ink)] max-sm:text-[13px]">
              {copy.totalHeld(rows.length, money(total))}
            </p>
          ) : null}
        </div>
        <p className="mt-1 max-w-3xl text-[12px] leading-5 text-[color:var(--ink-soft)] max-sm:hidden">{copy.intro(DEPOSIT_RETURN_DAYS)}</p>

        <div className="mt-3 flex flex-wrap items-center gap-2 max-sm:mt-2 max-sm:flex-col max-sm:items-stretch">
          <div className="flex gap-1 rounded-md border border-[color:var(--line)] bg-[var(--surface-muted)] p-0.5 max-sm:grid max-sm:grid-cols-2 max-sm:rounded-[10px] max-sm:border-0">
            {[false, true].map((toHistory) => (
              <Link
                key={String(toHistory)}
                href={tabHref(toHistory)}
                className={`rounded px-3 py-1.5 text-[12px] font-medium max-sm:flex max-sm:h-9 max-sm:items-center max-sm:justify-center max-sm:rounded-lg max-sm:text-[14px] ${
                  toHistory === history ? "bg-white text-[color:var(--ink)] shadow-sm" : "text-[color:var(--ink-soft)]"
                }`}
              >
                {toHistory ? copy.history : copy.held}
              </Link>
            ))}
          </div>
          <form className="flex min-w-0 flex-1 flex-wrap gap-2" action="/direct-booking/deposits">
            {history ? <input type="hidden" name="history" value="1" /> : null}
            <input
              name="q"
              type="search"
              {...SEARCH_FIELD_PROPS}
              defaultValue={query.q ?? ""}
              placeholder={copy.searchPlaceholder}
              className="h-8 min-w-0 flex-1 rounded-md border border-[color:var(--line)] bg-white px-2 text-[12px] max-sm:h-11 max-sm:basis-full max-sm:rounded-[10px] max-sm:px-3 max-sm:text-[15px] sm:max-w-xs"
            />
            <select
              name="vehicle"
              defaultValue={query.vehicle ?? ""}
              className="h-8 min-w-0 max-w-[12rem] rounded-md border border-[color:var(--line)] bg-white px-2 text-[12px] max-sm:h-11 max-sm:max-w-none max-sm:flex-1 max-sm:rounded-[10px] max-sm:text-[15px]"
            >
              <option value="">{copy.allVehicles}</option>
              {vehicles.map((vehicle) => (
                <option key={vehicle.id} value={vehicle.id}>
                  {vehicle.plateNumber} · {vehicle.nickname?.trim() || `${vehicle.brand} ${vehicle.model}`}
                </option>
              ))}
            </select>
            <button type="submit" className="h-8 rounded-md border border-[color:var(--line)] bg-white px-3 text-[12px] font-medium max-sm:h-11 max-sm:rounded-[10px] max-sm:text-[14px]">
              {copy.filterAction}
            </button>
          </form>
        </div>

        {rows.length === 0 ? (
          <p className="mt-3 text-[12px] text-[color:var(--ink-soft)] max-sm:px-1 max-sm:text-[15px]">{history ? copy.emptyHistory : copy.empty}</p>
        ) : null}
      </section>

      {/* Phone: grouped, one line per deposit, the details folded (mobile design 2026-12). */}
      <div className="space-y-4 sm:hidden">
        {phoneGroups.map(({ group, rows: groupRows }) => (
          <section key={group} className="space-y-1.5">
            <h3
              className={`px-1 text-[13px] font-semibold ${
                group === "overdue" ? "text-[color:var(--bad-fg)]" : "text-[color:var(--ink-soft)]"
              }`}
            >
              {phoneCopy[group]} · {groupRows.length}
            </h3>
            <ul className="overflow-hidden rounded-[12px] border border-[color:var(--line)] bg-[var(--surface)]">
              {groupRows.map((row) => {
                const status = due(row);
                return (
                  <li key={row.orderId} className="border-t border-[color:var(--line)] first:border-t-0">
                    <details className="group">
                      <summary className="tap-press flex min-h-[52px] cursor-pointer list-none items-center gap-3 px-3.5 py-2.5 [&::-webkit-details-marker]:hidden">
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[15px] font-medium text-[color:var(--ink)]">{row.renterName}</span>
                          <span className="mt-0.5 block truncate text-[13px] text-[color:var(--ink-soft)]">
                            {row.plateNumber} ·{" "}
                            <span className={row.settled ? "text-[color:var(--ok-fg)]" : status.tone}>
                              {row.settled ? copy.returned(day(row.settled.at), money(row.settled.refunded)) : status.text}
                            </span>
                          </span>
                        </span>
                        <span className="shrink-0 text-[15px] font-semibold tabular-nums text-[color:var(--ink)]">
                          {money(row.amount)}
                        </span>
                      </summary>
                      <div className="space-y-2 border-t border-[color:var(--line)] bg-[var(--surface-muted)] px-3.5 py-3 text-[13px]">
                        <p className="text-[color:var(--ink-mid)]">
                          {row.vehicleLabel} · {formatBookingMoment(row.pickupAt)} – {formatBookingMoment(row.returnAt)}
                        </p>
                        {row.renterPhone || row.renterEmail ? (
                          <p className="break-all text-[color:var(--ink-mid)]">
                            {[row.renterPhone, row.renterEmail].filter(Boolean).join(" · ")}
                          </p>
                        ) : null}
                        <dl className="grid gap-1.5">
                          <div className="flex justify-between gap-3">
                            <dt className="text-[color:var(--ink-soft)]">{copy.colCollected}</dt>
                            <dd className={`text-right ${row.collectedVia ? "text-[color:var(--ink)]" : "text-[color:var(--warn-fg)]"}`}>
                              {row.collectedVia ? copy.via[row.collectedVia] : copy.notRecorded}
                              {row.collectedAt ? ` · ${day(row.collectedAt)}` : ""}
                            </dd>
                          </div>
                          <div className="flex justify-between gap-3">
                            <dt className="shrink-0 text-[color:var(--ink-soft)]">{copy.colRefundTo}</dt>
                            <dd
                              className={`min-w-0 break-all text-right ${
                                row.viaStripe || row.refundTo ? "text-[color:var(--ink)]" : "text-[color:var(--warn-fg)]"
                              }`}
                            >
                              {row.viaStripe ? copy.refundToCard : row.refundTo || copy.notRecorded}
                            </dd>
                          </div>
                          {row.settled && row.settled.refunded < row.amount ? (
                            <div className="flex justify-between gap-3">
                              <dt className="text-[color:var(--ink-soft)]">{copy.colDue}</dt>
                              <dd className="text-right text-[color:var(--ink)]">
                                {copy.kept(money(row.amount - row.settled.refunded))}
                              </dd>
                            </div>
                          ) : null}
                        </dl>
                        {row.settled?.note ? <p className="text-[color:var(--ink-mid)]">{row.settled.note}</p> : null}
                        {!row.settled ? (
                          <DepositOverviewActions
                            locale={locale}
                            orderId={row.orderId}
                            amount={row.amount}
                            viaStripe={row.viaStripe}
                            collectedVia={row.viaStripe ? null : row.collectedVia}
                            collectedOn={row.collectedAt && !row.viaStripe ? utcToZonedDate(row.collectedAt) : ""}
                            refundTo={row.refundTo}
                          />
                        ) : null}
                        <Link
                          href={`/orders/${row.orderId}`}
                          className="inline-flex min-h-11 items-center text-[14px] font-medium text-[color:var(--brand)]"
                        >
                          {copy.openOrder} ›
                        </Link>
                      </div>
                    </details>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
        {phonePages > 1 ? (
          <nav className="flex items-center justify-between gap-2 px-1 text-[14px]">
            {phonePage > 1 ? (
              <Link
                href={tabHref(history, phonePage - 1)}
                className="flex h-11 items-center rounded-[10px] border border-[color:var(--line)] bg-[var(--surface)] px-4 font-medium text-[color:var(--ink)]"
              >
                {phoneCopy.prev}
              </Link>
            ) : (
              <span />
            )}
            <span className="text-[13px] text-[color:var(--ink-soft)]">{phoneCopy.page(phonePage, phonePages)}</span>
            {phonePage < phonePages ? (
              <Link
                href={tabHref(history, phonePage + 1)}
                className="flex h-11 items-center rounded-[10px] border border-[color:var(--line)] bg-[var(--surface)] px-4 font-medium text-[color:var(--ink)]"
              >
                {phoneCopy.next}
              </Link>
            ) : (
              <span />
            )}
          </nav>
        ) : null}
      </div>

      {rows.map((row) => {
        const status = due(row);
        return (
          <article
            key={row.orderId}
            className="max-sm:hidden rounded-lg border border-[color:var(--line)] bg-[rgba(255,255,255,0.88)] px-3 py-3 text-[12px] sm:px-4"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[14px] font-semibold text-[color:var(--ink)]">
                  {row.renterName}{" "}
                  <span className="font-normal text-[color:var(--ink-soft)]">
                    {[row.renterPhone, row.renterEmail].filter(Boolean).join(" · ")}
                  </span>
                </p>
                <p className="mt-0.5 text-[color:var(--ink-mid)]">
                  {row.plateNumber} · {row.vehicleLabel} · {formatBookingMoment(row.pickupAt)} – {formatBookingMoment(row.returnAt)}
                </p>
              </div>
              <div className="text-right">
                <p className="text-[15px] font-semibold tabular-nums text-[color:var(--ink)]">{money(row.amount)}</p>
                <Link href={`/orders/${row.orderId}`} className="inline-block py-1.5 text-[12px] text-[color:var(--ink-soft)] underline">
                  {copy.openOrder}
                </Link>
              </div>
            </div>

            <dl className="mt-2 grid gap-x-4 gap-y-1 sm:grid-cols-3">
              <div>
                <dt className="text-[11px] text-[color:var(--ink-soft)]">{copy.colCollected}</dt>
                <dd className={row.collectedVia ? "text-[color:var(--ink)]" : "text-[color:var(--warn-fg)]"}>
                  {row.collectedVia ? copy.via[row.collectedVia] : copy.notRecorded}
                  {row.collectedAt ? ` · ${day(row.collectedAt)}` : ""}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-[color:var(--ink-soft)]">{copy.colDue}</dt>
                <dd className={row.settled ? "text-[color:var(--ok-fg)]" : status.tone}>
                  {row.settled
                    ? `${copy.returned(day(row.settled.at), money(row.settled.refunded))}${
                        row.settled.refunded < row.amount ? ` · ${copy.kept(money(row.amount - row.settled.refunded))}` : ""
                      }`
                    : status.text}
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="text-[11px] text-[color:var(--ink-soft)]">{copy.colRefundTo}</dt>
                <dd className={`break-all ${row.viaStripe || row.refundTo ? "text-[color:var(--ink)]" : "text-[color:var(--warn-fg)]"}`}>
                  {row.viaStripe ? copy.refundToCard : row.refundTo || copy.notRecorded}
                </dd>
              </div>
            </dl>
            {row.settled?.note ? <p className="mt-1 text-[color:var(--ink-mid)]">{row.settled.note}</p> : null}

            {!row.settled ? (
              <DepositOverviewActions
                locale={locale}
                orderId={row.orderId}
                amount={row.amount}
                viaStripe={row.viaStripe}
                collectedVia={row.viaStripe ? null : row.collectedVia}
                collectedOn={row.collectedAt && !row.viaStripe ? utcToZonedDate(row.collectedAt) : ""}
                refundTo={row.refundTo}
              />
            ) : null}
          </article>
        );
      })}
    </div>
  );
}
