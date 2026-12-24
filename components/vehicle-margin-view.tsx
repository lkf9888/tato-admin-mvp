"use client";

import { ChevronRight } from "lucide-react";
import { Fragment, useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import {
  createPayableAction,
  deletePayableAction,
  markPayablePaidAction,
  stopPayableAction,
} from "@/app/(admin)/vehicle-roi/margin/actions";
import { getLocaleTag, getMessages, type Locale } from "@/lib/i18n";
import { PAYABLE_INTERVALS } from "@/lib/vehicle-margin";
import { cn, formatCurrency, formatCurrencyCompact } from "@/lib/utils";

type Cell = { month: string; revenue: number; owner: number; payables: number; margin: number };
type Row = { key: string; label: string; fleet: boolean; cells: Cell[] };
type Bill = {
  id: string;
  name: string;
  vehicleId: string | null;
  amount: number;
  interval: string;
  firstDueOn: string;
  remindDaysBefore: number;
  note: string | null;
  stopped: boolean;
  nextDue: string | null;
  overdue: boolean;
  lastPaidOn: string | null;
};

function monthLabel(month: string, locale: Locale) {
  const [y, m] = month.split("-").map(Number);
  return new Intl.DateTimeFormat(getLocaleTag(locale), { month: "short", year: "2-digit" }).format(new Date(y, m - 1, 1));
}

export function VehicleMarginView({
  locale,
  months,
  rows,
  bills,
  vehicles,
  vehicleLabels,
  canEditBills,
}: {
  locale: Locale;
  months: string[];
  rows: Row[];
  bills: Bill[];
  vehicles: Array<{ id: string; label: string }>;
  vehicleLabels: Record<string, string>;
  canEditBills: boolean;
}) {
  const t = getMessages(locale).vehicleMargin;
  const router = useRouter();
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [pending, startTransition] = useTransition();
  const money = (value: number) => formatCurrency(value, locale);
  // Whole dollars on the phone list: cents widen every row for nothing.
  const short = (value: number) => formatCurrencyCompact(value, locale);
  const run = (fn: () => Promise<unknown>) => startTransition(async () => {
    await fn();
    router.refresh();
  });

  const totals = months.map((month, i) => rows.reduce((sum, row) => sum + row.cells[i].margin, 0));

  return (
    <div className="space-y-5">
      {/* Phone (mobile design 2026-12): one car per row with its total for
          the period; a tap lists its months, each with revenue, owner's
          share and bills underneath. */}
      {rows.length === 0 ? null : (
        <ul className="overflow-hidden rounded-[12px] border border-[var(--line)] bg-[var(--surface)] tabular-nums lg:hidden">
          {rows.map((row) => {
            const total = row.cells.reduce((sum, c) => sum + c.margin, 0);
            const expanded = open === row.key;
            return (
              <li key={row.key} className="border-t border-[var(--line)] first:border-t-0">
                <button
                  type="button"
                  onClick={() => setOpen(expanded ? null : row.key)}
                  aria-expanded={expanded}
                  className="tap-press flex min-h-[52px] w-full items-center gap-3 px-3.5 py-2.5 text-left"
                >
                  <span className={cn("min-w-0 flex-1 truncate text-[15px] font-medium text-[var(--ink)]", row.fleet && "italic text-[var(--ink-soft)]")}>
                    {row.label}
                  </span>
                  <span className={cn("shrink-0 text-[15px] font-semibold", total < 0 ? "text-[var(--bad-fg)]" : "text-[var(--ink)]")}>
                    {short(total)}
                  </span>
                  <ChevronRight aria-hidden className={cn("size-4 shrink-0 text-[var(--ink-soft)]/70 transition-transform", expanded && "rotate-90")} />
                </button>
                {expanded ? (
                  <ul className="divide-y divide-[var(--line)] border-t border-[var(--line)] bg-[var(--surface-muted)]">
                    {[...row.cells].reverse().map((c) => (
                      <li key={c.month} className="px-3.5 py-2">
                        <div className="flex justify-between text-[14px]">
                          <span className="font-medium text-[var(--ink)]">{monthLabel(c.month, locale)}</span>
                          <span className={cn("font-semibold", c.margin < 0 ? "text-[var(--bad-fg)]" : "text-[var(--ink)]")}>
                            {c.revenue || c.owner || c.payables ? short(c.margin) : "—"}
                          </span>
                        </div>
                        {c.revenue || c.owner || c.payables ? (
                          <p className="mt-0.5 text-[12px] text-[var(--ink-soft)]">
                            {t.revenue} {short(c.revenue)} · − {t.owner} {short(c.owner)}
                            {c.payables ? ` · − ${t.bills} ${short(c.payables)}` : ""}
                          </p>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </li>
            );
          })}
          <li className="flex min-h-[52px] items-center justify-between border-t border-[var(--line)] px-3.5 py-2.5 text-[15px] font-semibold">
            <span>{t.total}</span>
            <span className="pr-7">{short(totals.reduce((a, b) => a + b, 0))}</span>
          </li>
        </ul>
      )}
      <div className={cn("overflow-x-auto rounded-lg border border-[var(--line)] bg-[var(--surface)]", rows.length > 0 && "max-lg:hidden")}>
        {rows.length === 0 ? (
          <p className="px-3 py-6 text-center text-[13px] text-[var(--ink-soft)]">{t.noData}</p>
        ) : (
          <table className="w-full min-w-[640px] text-[12.5px] tabular-nums">
            <thead>
              <tr className="border-b border-[var(--line)] text-[11px] text-[var(--ink-soft)]">
                <th className="px-3 py-2 text-left font-medium">{t.car}</th>
                {months.map((month) => (
                  <th key={month} className="px-2 py-2 text-right font-medium">{monthLabel(month, locale)}</th>
                ))}
                <th className="px-3 py-2 text-right font-medium">{t.total}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const total = row.cells.reduce((sum, c) => sum + c.margin, 0);
                const expanded = open === row.key;
                return (
                  <Fragment key={row.key}>
                    <tr
                      className="cursor-pointer border-b border-[var(--line)] hover:bg-[var(--accent-soft)]"
                      onClick={() => setOpen(expanded ? null : row.key)}
                      aria-expanded={expanded}
                    >
                      <td className={cn("px-3 py-1.5 text-left", row.fleet && "italic text-[var(--ink-soft)]")}>{row.label}</td>
                      {row.cells.map((c) => (
                        <td key={c.month} className={cn("px-2 py-1.5 text-right", c.margin < 0 && "text-rose-700")}>
                          {c.revenue || c.owner || c.payables ? money(c.margin) : "—"}
                        </td>
                      ))}
                      <td className={cn("px-3 py-1.5 text-right font-semibold", total < 0 && "text-rose-700")}>{money(total)}</td>
                    </tr>
                    {expanded
                      ? ([
                          [t.revenue, "revenue", 1],
                          [t.owner, "owner", -1],
                          [t.bills, "payables", -1],
                        ] as const).map(([label, key, sign]) => (
                          <tr key={key} className="border-b border-[var(--line)] bg-[var(--accent-soft)]/40 text-[11.5px] text-[var(--ink-mid)]">
                            <td className="px-3 py-1 pl-6 text-left">{sign < 0 ? `− ${label}` : label}</td>
                            {row.cells.map((c) => (
                              <td key={c.month} className="px-2 py-1 text-right">{c[key] ? money(c[key]) : "—"}</td>
                            ))}
                            <td className="px-3 py-1 text-right">{money(row.cells.reduce((s, c) => s + c[key], 0))}</td>
                          </tr>
                        ))
                      : null}
                  </Fragment>
                );
              })}
              <tr className="font-semibold">
                <td className="px-3 py-2 text-left">{t.total}</td>
                {totals.map((value, i) => (
                  <td key={months[i]} className={cn("px-2 py-2 text-right", value < 0 && "text-rose-700")}>{money(value)}</td>
                ))}
                <td className="px-3 py-2 text-right">{money(totals.reduce((a, b) => a + b, 0))}</td>
              </tr>
            </tbody>
          </table>
        )}
      </div>

      <section className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-[14px] font-semibold text-[var(--ink)]">{t.billsTitle}</h2>
          {canEditBills ? (
            <button type="button" className="btn-secondary text-[12.5px]" onClick={() => setAdding((v) => !v)}>
              {t.addBill}
            </button>
          ) : null}
        </div>
        <p className="max-w-2xl text-[12px] text-[var(--ink-soft)]">{t.billsIntro}</p>

        {adding && canEditBills ? (
          <form
            className="grid gap-2 rounded-lg border border-[var(--line)] bg-[var(--surface)] p-3 sm:grid-cols-3"
            action={(formData) =>
              run(async () => {
                const result = await createPayableAction(formData);
                if (result.ok) setAdding(false);
              })
            }
          >
            <label className="grid gap-1 text-[11.5px] text-[var(--ink-soft)] sm:col-span-2">
              {t.name}
              <input name="name" required maxLength={120} placeholder={t.namePlaceholder} className="input" />
            </label>
            <label className="grid gap-1 text-[11.5px] text-[var(--ink-soft)]">
              {t.vehicle}
              <select name="vehicleId" className="input" defaultValue="">
                <option value="">{t.wholeFleet}</option>
                {vehicles.map((v) => (
                  <option key={v.id} value={v.id}>{v.label}</option>
                ))}
              </select>
            </label>
            <label className="grid gap-1 text-[11.5px] text-[var(--ink-soft)]">
              {t.amount}
              <input name="amount" type="number" min="0.01" step="0.01" required inputMode="decimal" className="input" />
            </label>
            <label className="grid gap-1 text-[11.5px] text-[var(--ink-soft)]">
              {t.interval}
              <select name="interval" className="input" defaultValue="MONTHLY">
                {PAYABLE_INTERVALS.map((value) => (
                  <option key={value} value={value}>{t.intervals[value]}</option>
                ))}
              </select>
            </label>
            <label className="grid gap-1 text-[11.5px] text-[var(--ink-soft)]">
              {t.firstDue}
              <input name="firstDueOn" type="date" required className="input" />
            </label>
            <label className="grid gap-1 text-[11.5px] text-[var(--ink-soft)]">
              {t.remindBefore}
              <input name="remindDaysBefore" type="number" min="0" max="60" defaultValue={7} className="input" />
            </label>
            <label className="grid gap-1 text-[11.5px] text-[var(--ink-soft)] sm:col-span-2">
              {t.note}
              <input name="note" maxLength={500} className="input" />
            </label>
            <div className="sm:col-span-3">
              <button type="submit" className="btn-primary" disabled={pending}>{t.save}</button>
            </div>
          </form>
        ) : null}

        {bills.length === 0 ? (
          <p className="text-[12.5px] text-[var(--ink-soft)]">{t.noBills}</p>
        ) : (
          <ul className="divide-y divide-[var(--line)] rounded-lg border border-[var(--line)] bg-[var(--surface)]">
            {bills.map((bill) => (
              <li key={bill.id} className={cn("flex flex-wrap items-center gap-x-4 gap-y-1 px-3 py-2 text-[12.5px] max-lg:gap-y-2 max-lg:py-3 max-lg:text-[15px]", bill.stopped && "opacity-60")}>
                <div className="min-w-0 flex-1">
                  <div className="font-medium text-[var(--ink)]">{bill.name}</div>
                  <div className="text-[11.5px] text-[var(--ink-soft)]">
                    {bill.vehicleId ? (vehicleLabels[bill.vehicleId] ?? "—") : t.wholeFleet} · {money(bill.amount)} ·{" "}
                    {t.intervals[bill.interval] ?? bill.interval}
                    {bill.note ? ` · ${bill.note}` : ""}
                  </div>
                </div>
                <div className="text-[11.5px] tabular-nums">
                  {bill.stopped ? (
                    t.stopped
                  ) : bill.nextDue ? (
                    <span className={cn(bill.overdue && "font-semibold text-rose-700")}>
                      {bill.overdue ? t.overdue : t.nextDue} {bill.nextDue}
                    </span>
                  ) : null}
                  {bill.lastPaidOn ? <span className="ml-2 text-[var(--ink-soft)]">{t.paidOn(bill.lastPaidOn)}</span> : null}
                </div>
                {canEditBills ? (
                  <div className="flex gap-1">
                    {bill.nextDue && !bill.stopped ? (
                      <button type="button" className="btn-secondary text-[12px] max-lg:min-h-11 max-lg:text-[14px]" disabled={pending}
                        onClick={() => run(() => markPayablePaidAction(bill.id, bill.nextDue!))}>
                        {t.markPaid}
                      </button>
                    ) : null}
                    {!bill.stopped ? (
                      <button type="button" className="btn-secondary text-[12px] max-lg:min-h-11 max-lg:text-[14px]" disabled={pending}
                        onClick={() => run(() => stopPayableAction(bill.id))}>
                        {t.stop}
                      </button>
                    ) : null}
                    <button type="button" className="btn-danger text-[12px] max-lg:min-h-11 max-lg:text-[14px]" disabled={pending}
                      onClick={() => {
                        if (window.confirm(t.confirmRemove)) run(() => deletePayableAction(bill.id));
                      }}>
                      {t.remove}
                    </button>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
