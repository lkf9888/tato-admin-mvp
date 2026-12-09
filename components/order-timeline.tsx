"use client";

import { useEffect, useState } from "react";

import { getMessages, type Locale } from "@/lib/i18n";
import type { OrderTimeline as Timeline } from "@/lib/order-timeline";
import { cn, formatCurrency, formatDateTime } from "@/lib/utils";

/**
 * Booked / confirmed / cancelled times and, for a cancelled trip, what
 * it was expected to earn, what it still earns, and the difference. A
 * line with no known value is left out, never a guessed date; a cancelled
 * trip always says what it kept. `refreshKey` re-reads it after a save.
 */
export function OrderTimeline({
  orderId,
  locale,
  refreshKey,
}: {
  orderId: string;
  locale: Locale;
  refreshKey?: string;
}) {
  const t = getMessages(locale).orderPanel;
  const [data, setData] = useState<Timeline | null>(null);

  useEffect(() => {
    let live = true;
    fetch(`/api/orders/${encodeURIComponent(orderId)}/timeline`)
      .then((response) => (response.ok ? response.json() : null))
      .then((body) => {
        if (live) setData(body?.timeline ?? null);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [orderId, refreshKey]);

  if (!data) return null;
  const rows: Array<[string, string, boolean?]> = [];
  if (data.bookedAt) rows.push([t.timelineBooked, formatDateTime(data.bookedAt, locale)]);
  if (data.confirmedAt) rows.push([t.timelineConfirmed, formatDateTime(data.confirmedAt, locale)]);
  if (data.cancelled) {
    if (data.cancelledAt) rows.push([t.timelineCancelled, formatDateTime(data.cancelledAt, locale), true]);
    if (data.earningBeforeCancel != null) rows.push([t.timelineBefore, formatCurrency(data.earningBeforeCancel, locale)]);
    rows.push([t.timelineKept, data.kept != null ? formatCurrency(data.kept, locale) : t.timelineNotSettled]);
    if (data.notReceived != null && data.notReceived > 0) {
      rows.push([t.timelineNotReceived, formatCurrency(data.notReceived, locale), true]);
    }
  }
  if (rows.length === 0) return null;

  return (
    <dl
      className={cn(
        "mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-0.5 rounded-lg border px-3 py-2 text-[12px]",
        data.cancelled ? "border-rose-200 bg-rose-50/60" : "border-[var(--line)] bg-[var(--surface)]",
      )}
    >
      {rows.map(([label, value, strong]) => (
        <div key={label} className="contents">
          <dt className="text-[color:var(--ink-soft)]">{label}</dt>
          <dd className={cn("tabular-nums text-[color:var(--ink)]", strong && "font-semibold text-rose-700")}>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
