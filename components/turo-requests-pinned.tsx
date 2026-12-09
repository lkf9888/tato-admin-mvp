"use client";

import { Check, ExternalLink, MessageSquare } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { InlineSpinner } from "@/components/turo-task-progress";
import { getMessages, type Locale } from "@/lib/i18n";
import type { PendingTuroRequest } from "@/lib/turo-pending-requests";

/**
 * Turo requests to book or to change a trip, pinned above the guest
 * conversations with the time left to answer. Answering happens on
 * Turo; this only makes sure nobody misses one. See
 * lib/turo-pending-requests.ts for when one leaves the list.
 */
export function TuroRequestsPinned({
  locale,
  requests,
  threadKeyFor,
  onOpenThread,
  onHandled,
}: {
  locale: Locale;
  requests: PendingTuroRequest[];
  /** The conversation a request belongs to, when there is one. */
  threadKeyFor: (request: PendingTuroRequest) => string | null;
  onOpenThread: (key: string) => void;
  onHandled: () => void;
}) {
  const t = getMessages(locale).guestMessagesPage;
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState<string | null>(null);
  const [hidden, setHidden] = useState<Set<string>>(() => new Set());
  // The page's list, then whatever the server says since: the operator
  // answers on Turo in another tab and comes back to this one.
  const [list, setList] = useState(requests);
  // Bumped by every list that arrives -- a poll's or the page's -- so an
  // answer from before it is dropped instead of undoing it.
  const generation = useRef(0);
  useEffect(() => {
    generation.current += 1;
    setList(requests);
  }, [requests]);

  // A countdown that does not move reads as broken; a minute is the
  // finest grain it shows.
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  // Refetch on return to the tab and once a minute while it is open, so
  // a request Turo settled leaves and a new one arrives.
  useEffect(() => {
    let cancelled = false;
    // Only the newest answer is applied: a slow earlier one must not
    // bring back a request a later poll or page refresh already dropped.
    const refresh = async () => {
      if (document.visibilityState !== "visible") return;
      const ticket = ++generation.current;
      try {
        const response = await fetch("/api/messages/requests", { cache: "no-store" });
        if (!response.ok) return;
        const body = (await response.json()) as { requests?: PendingTuroRequest[] };
        if (!cancelled && ticket === generation.current && Array.isArray(body.requests)) {
          generation.current += 1;
          setList(body.requests);
        }
      } catch {
        // Keep what is shown; the next tick tries again.
      }
    };
    const timer = window.setInterval(() => void refresh(), 60_000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);

  const visible = list.filter(
    (request) => !hidden.has(request.emailId) && new Date(request.expiresAt).getTime() > now,
  );
  if (visible.length === 0) return null;

  async function markHandled(request: PendingTuroRequest) {
    const emailId = request.emailId;
    setBusy(emailId);
    try {
      const response = await fetch("/api/messages/acknowledge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ emailIds: request.emailIds?.length ? request.emailIds : [emailId] }),
      });
      if (response.ok) {
        setHidden((current) => new Set(current).add(emailId));
        onHandled();
      }
    } finally {
      setBusy(null);
    }
  }

  return (
    <section aria-label={t.requestsTitle} className="shrink-0 border-b border-amber-300 bg-amber-50 lg:max-h-[55%] lg:overflow-y-auto">
      <h2 className="px-3 pb-1 pt-2 text-[11.5px] font-bold uppercase tracking-wide text-amber-900">
        {t.requestsTitle} {visible.length}
      </h2>
      <ul className="grid gap-1.5 px-2 pb-2">
        {visible.map((request) => {
          const left = new Date(request.expiresAt).getTime() - now;
          const minutesLeft = Math.max(0, Math.floor(left / 60_000));
          const urgent = request.respondByAt !== null && minutesLeft < 120;
          const threadKey = threadKeyFor(request);
          const car = [request.vehiclePlate, request.vehicleLabel].filter(Boolean).join(" · ");
          return (
            <li key={request.emailId} className="rounded-lg border border-amber-300 bg-white px-2.5 py-2 shadow-sm">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-[13.5px] font-bold text-[var(--ink)]">
                    {request.guestName ?? "—"}
                    <span className="ml-1.5 rounded-full bg-amber-100 px-1.5 py-px align-middle text-[10.5px] font-semibold text-amber-900">
                      {request.kind === "booking" ? t.requestBooking : t.requestChange}
                    </span>
                  </p>
                  {car ? <p className="truncate text-[11.5px] text-[var(--ink-soft)]">{car}</p> : null}
                </div>
                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums ${
                    request.respondByAt === null
                      ? "bg-[var(--surface-muted)] text-[var(--ink-mid)]"
                      : urgent
                        ? "bg-rose-600 text-white"
                        : "bg-amber-500 text-white"
                  }`}
                >
                  {request.respondByAt === null
                    ? t.requestNoDeadline
                    : t.requestLeft(Math.floor(minutesLeft / 60), minutesLeft % 60)}
                </span>
              </div>

              <dl className="mt-1 grid gap-0.5 text-[11.5px] text-[var(--ink-mid)]">
                {request.tripStart ? (
                  <div className="flex gap-1.5">
                    <dt className="shrink-0 text-[var(--ink-soft)]">{t.requestPickup}</dt>
                    <dd className="tabular-nums">
                      {request.tripStart}
                      {request.tripStartWas ? (
                        <span className="ml-1 text-[var(--ink-soft)] line-through">
                          {t.requestWas} {request.tripStartWas}
                        </span>
                      ) : null}
                    </dd>
                  </div>
                ) : null}
                {request.tripEnd ? (
                  <div className="flex gap-1.5">
                    <dt className="shrink-0 text-[var(--ink-soft)]">{t.requestReturn}</dt>
                    <dd className="tabular-nums">
                      {request.tripEnd}
                      {request.tripEndWas ? (
                        <span className="ml-1 text-[var(--ink-soft)] line-through">
                          {t.requestWas} {request.tripEndWas}
                        </span>
                      ) : null}
                    </dd>
                  </div>
                ) : null}
                {request.earnings ? (
                  <div className="tabular-nums">
                    {t.requestEarn(request.earnings)}
                    {request.earningsWas ? (
                      <span className="ml-1 text-[var(--ink-soft)] line-through">
                        {t.requestWas} {request.earningsWas}
                      </span>
                    ) : null}
                  </div>
                ) : null}
              </dl>
              {request.guestNote ? (
                <p className="mt-1 line-clamp-3 whitespace-pre-line text-[12px] leading-[1.4] text-[var(--ink)]">
                  {request.guestNote}
                </p>
              ) : null}

              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                {request.turoUrl ? (
                  <a
                    href={request.turoUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="tap-press tap-compact inline-flex h-7 items-center gap-1 rounded-full bg-[var(--ink)] px-2.5 text-[11.5px] font-semibold text-white"
                  >
                    <ExternalLink className="h-3 w-3" aria-hidden />
                    {t.requestOpenTuro}
                  </a>
                ) : null}
                {threadKey ? (
                  <button
                    type="button"
                    onClick={() => onOpenThread(threadKey)}
                    className="tap-press tap-compact inline-flex h-7 items-center gap-1 rounded-full border border-[var(--line-strong)] px-2.5 text-[11.5px] font-semibold text-[var(--ink-mid)]"
                  >
                    <MessageSquare className="h-3 w-3" aria-hidden />
                    {t.requestOpenThread}
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => void markHandled(request)}
                  disabled={busy === request.emailId}
                  className="tap-press tap-compact ml-auto inline-flex h-7 items-center gap-1 rounded-full border border-[var(--line-strong)] px-2.5 text-[11.5px] font-semibold text-[var(--ink-mid)] disabled:opacity-60"
                >
                  {busy === request.emailId ? <InlineSpinner className="h-3 w-3" /> : <Check className="h-3 w-3" aria-hidden />}
                  {t.requestHandled}
                </button>
              </div>
            </li>
          );
        })}
      </ul>
      <p className="px-3 pb-2 text-[11px] leading-[1.45] text-amber-900/80">{t.requestNote}</p>
    </section>
  );
}
