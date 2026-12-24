"use client";

import { BusyLabel } from "@/components/booking-spinner";
import { useState, useTransition } from "react";

import { getMessages, type Locale } from "@/lib/i18n";
import {
  continueConnectOnboarding,
  openConnectDashboard,
  disconnectConnectAccount,
  refreshConnectStatus,
  startConnectExistingAccount,
  startConnectOnboarding,
} from "@/lib/payouts-actions";

type ConnectStatus = "not_started" | "pending" | "restricted" | "active";

type PayoutsSnapshot = {
  accountId: string | null;
  country: "CA" | "US" | null;
  chargesEnabled: boolean;
  payoutsEnabled: boolean;
  detailsSubmitted: boolean;
  onboardedAtLabel: string | null;
};

const STATUS_TONE: Record<
  ConnectStatus,
  {
    dot: string;
    card: string;
  }
> = {
  not_started: {
    dot: "bg-[var(--ink-soft)]",
    card: "border-[var(--line)] bg-[var(--surface-muted)]/60",
  },
  pending: {
    dot: "bg-amber-500",
    card: "border-amber-200 bg-amber-50/70",
  },
  restricted: {
    dot: "bg-orange-500",
    card: "border-[color:var(--warn-fg)]/30 bg-[var(--warn-bg)]",
  },
  active: {
    dot: "bg-emerald-500",
    card: "border-emerald-200 bg-emerald-50/80",
  },
};

export function PayoutsPanel({
  locale,
  configured,
  snapshot,
  status,
  returnedFromStripe,
  canConnectExisting,
  linkedExisting,
  linkError,
}: {
  locale: Locale;
  configured: boolean;
  snapshot: PayoutsSnapshot;
  status: ConnectStatus;
  returnedFromStripe: boolean;
  canConnectExisting: boolean;
  linkedExisting: boolean;
  /** Why the trip to Stripe to link an existing account did not finish. */
  linkError: string | null;
}) {
  const messages = getMessages(locale);
  const t = messages.payoutsPage;

  const [country, setCountry] = useState<"CA" | "US">(snapshot.country ?? "CA");
  const [error, setError] = useState<{ code?: string; detail?: string } | null>(
    linkError ? { code: "LINK_RETURN", detail: linkError } : null,
  );
  const [notice, setNotice] = useState<string>(
    linkedExisting ? t.connectedNotice : returnedFromStripe ? t.returnedNotice : "",
  );
  const [isStarting, startStart] = useTransition();
  const [isResuming, startResume] = useTransition();
  const [isDashboardOpening, startDashboard] = useTransition();
  const [isRefreshing, startRefresh] = useTransition();
  const [isLinking, startLink] = useTransition();
  const [isDisconnecting, startDisconnect] = useTransition();

  const statusTone = STATUS_TONE[status];

  const statusTitle =
    status === "active"
      ? t.statusActiveTitle
      : status === "restricted"
        ? t.statusRestrictedTitle
        : status === "pending"
          ? t.statusPendingTitle
          : t.statusNotStartedTitle;
  const statusCopy =
    status === "active"
      ? t.statusActiveCopy
      : status === "restricted"
        ? t.statusRestrictedCopy
        : status === "pending"
          ? t.statusPendingCopy
          : t.statusNotStartedCopy;

  function handleStart() {
    if (!configured) return;
    setError(null);
    setNotice("");
    const formData = new FormData();
    formData.set("country", country);
    startStart(async () => {
      const result = await startConnectOnboarding(formData);
      if (!result.ok) {
        setError({ code: result.code, detail: result.error });
        return;
      }
      window.location.href = result.url;
    });
  }

  function handleConnectExisting() {
    if (!configured) return;
    setError(null);
    setNotice("");
    startLink(async () => {
      const result = await startConnectExistingAccount();
      if (!result.ok) {
        setError({ code: result.code, detail: result.error });
        return;
      }
      window.location.href = result.url;
    });
  }

  function handleDisconnect() {
    if (!configured || !snapshot.accountId) return;
    if (!window.confirm(t.disconnectConfirm(snapshot.accountId))) return;
    setError(null);
    setNotice("");
    startDisconnect(async () => {
      const result = await disconnectConnectAccount();
      if (!result.ok) {
        setError({ code: result.code, detail: result.error });
        return;
      }
      setNotice(t.disconnectedNotice);
    });
  }

  function handleResume() {
    if (!configured) return;
    setError(null);
    setNotice("");
    startResume(async () => {
      const result = await continueConnectOnboarding();
      if (!result.ok) {
        setError({ code: result.code, detail: result.error });
        return;
      }
      window.location.href = result.url;
    });
  }

  function handleDashboard() {
    if (!configured) return;
    setError(null);
    setNotice("");
    startDashboard(async () => {
      const result = await openConnectDashboard();
      if (!result.ok) {
        setError({ code: result.code, detail: result.error });
        return;
      }
      window.open(result.url, "_blank", "noopener,noreferrer");
    });
  }

  function handleRefresh() {
    if (!configured) return;
    setError(null);
    setNotice("");
    startRefresh(async () => {
      const result = await refreshConnectStatus();
      if (!result.ok) {
        setError({ code: result.code, detail: result.error });
        return;
      }
      setNotice(status === "active" ? t.refreshedNotice : t.refreshedPendingNotice);
      // Server action revalidated the path; Next will re-render this route.
    });
  }

  return (
    <div className="space-y-3">
      <h1 className="sr-only">{t.kicker}</h1>
      {/* What the platform keeps is a fact about money, not decoration,
          so it stays when the page's hero card went. */}
      <p className="inline-flex items-center gap-2 rounded-full border border-[var(--line)] bg-white/60 px-2.5 py-0.5 text-[11px] text-[var(--ink-soft)] max-sm:hidden">
        <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]" />
        {t.platformFeeNote}
      </p>

      {!configured && (
        <div className="rounded-lg border border-[color:var(--bad-fg)]/30 bg-[var(--bad-bg)] px-4 py-3 text-[12px] text-[color:var(--bad-fg)]">
          {t.notConfigured}
        </div>
      )}

      {/* Phone: the status and its button only (mobile design 2026-12). */}
      <section className="rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-3 max-sm:hidden sm:px-4">
        <p className="text-[10px] uppercase tracking-[0.24em] text-[var(--ink-soft)]">
          {t.howItWorks}
        </p>
        <ol className="mt-2 space-y-1.5 text-[12px] leading-5 text-[var(--ink)]">
          {t.howSteps.map((step, index) => (
            <li key={index} className="flex gap-3">
              <span className="mt-0.5 inline-flex h-5 w-5 flex-none items-center justify-center rounded-full bg-[var(--accent)]/10 text-[11px] font-semibold text-[var(--accent)]">
                {index + 1}
              </span>
              <span>{step}</span>
            </li>
          ))}
        </ol>
      </section>

      <section className={`rounded-lg border px-3 py-3 max-sm:rounded-[12px] max-sm:px-3.5 sm:px-4 ${statusTone.card}`}>
        <p className="text-[10px] uppercase tracking-[0.24em] text-[var(--ink-soft)] max-sm:text-[12px] max-sm:tracking-normal">
          {t.statusKicker}
        </p>
        <div className="mt-1.5 flex items-center gap-2">
          <span className={`h-2.5 w-2.5 rounded-full ${statusTone.dot}`} />
          <h2 className="text-[1rem] font-semibold text-[var(--ink)] max-sm:text-[17px]">{statusTitle}</h2>
        </div>
        <p className="mt-1.5 text-[12px] leading-5 text-[var(--ink-soft)] max-sm:text-[13px]">{statusCopy}</p>

        {snapshot.accountId && (
          <dl className="max-sm:hidden mt-3 grid grid-cols-1 gap-2 text-[12px] sm:grid-cols-2">
            <div>
              <dt className="text-[11px] uppercase tracking-[0.3em] text-[var(--ink-soft)]">
                {t.accountIdLabel}
              </dt>
              <dd className="mt-1 font-mono text-xs text-[var(--ink)] break-all">
                {snapshot.accountId}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] uppercase tracking-[0.3em] text-[var(--ink-soft)]">
                {t.countryFieldLabel}
              </dt>
              <dd className="mt-1 text-[var(--ink)]">
                {snapshot.country === "CA"
                  ? t.countryCA
                  : snapshot.country === "US"
                    ? t.countryUS
                    : "—"}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] uppercase tracking-[0.3em] text-[var(--ink-soft)]">
                {t.chargesLabel}
              </dt>
              <dd className="mt-1 text-[var(--ink)]">
                {snapshot.chargesEnabled ? t.enabled : t.disabled}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] uppercase tracking-[0.3em] text-[var(--ink-soft)]">
                {t.payoutsLabel}
              </dt>
              <dd className="mt-1 text-[var(--ink)]">
                {snapshot.payoutsEnabled ? t.enabled : t.disabled}
              </dd>
            </div>
            {snapshot.onboardedAtLabel && (
              <div className="sm:col-span-2">
                <dt className="text-[11px] uppercase tracking-[0.3em] text-[var(--ink-soft)]">
                  {t.onboardedAtLabel}
                </dt>
                <dd className="mt-1 text-[var(--ink)]">{snapshot.onboardedAtLabel}</dd>
              </div>
            )}
          </dl>
        )}
      </section>

      <section className="rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-3 max-sm:rounded-[12px] max-sm:px-3.5 sm:px-4">
        {status === "not_started" ? (
          <div className="space-y-3">
            <div>
              <label className="text-[11px] uppercase tracking-[0.3em] text-[var(--ink-soft)]">
                {t.countryLabel}
              </label>
              <div className="mt-2 flex gap-2">
                {(["CA", "US"] as const).map((option) => (
                  <button
                    key={option}
                    type="button"
                    onClick={() => setCountry(option)}
                    className={`rounded-md border px-3 py-1.5 text-[12px] transition max-sm:min-h-11 max-sm:flex-1 max-sm:rounded-[10px] max-sm:text-[15px] ${
                      country === option
                        ? "border-[var(--accent)] bg-[var(--accent)] text-white"
                        : "border-[var(--line)] bg-white text-[var(--ink)] hover:bg-[var(--surface-muted)]"
                    }`}
                  >
                    {option === "CA" ? t.countryCA : t.countryUS}
                  </button>
                ))}
              </div>
            </div>
            <button
              type="button"
              onClick={handleStart}
              disabled={!configured || isStarting}
              className="inline-flex items-center justify-center rounded-md bg-[var(--ink)] px-4 py-2 text-[12px] font-medium text-white max-sm:min-h-11 max-sm:w-full max-sm:rounded-[10px] max-sm:text-[15px] transition hover:bg-[var(--ink)]/90 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <BusyLabel busy={isStarting} idle={t.connectAction} working={t.connectLoading} />
            </button>

            {canConnectExisting ? (
              <div className="border-t border-[var(--line)] pt-3">
                <p className="text-[12px] font-medium text-[var(--ink)]">{t.existingTitle}</p>
                <p className="mt-0.5 max-w-xl text-[12px] leading-5 text-[var(--ink-soft)]">
                  {t.existingCopy}
                </p>
                <button
                  type="button"
                  onClick={handleConnectExisting}
                  disabled={!configured || isLinking}
                  className="mt-2 inline-flex items-center justify-center rounded-md border border-[var(--line)] bg-white px-4 py-2 text-[12px] font-medium text-[var(--ink)] max-sm:min-h-11 max-sm:w-full max-sm:rounded-[10px] max-sm:text-[15px] transition hover:bg-[var(--surface-muted)] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <BusyLabel busy={isLinking} idle={t.existingAction} working={t.connectLoading} />
                </button>
              </div>
            ) : null}
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            {status !== "active" && (
              <button
                type="button"
                onClick={handleResume}
                disabled={!configured || isResuming}
                className="inline-flex items-center justify-center rounded-md bg-[var(--ink)] px-4 py-2 text-[12px] font-medium text-white max-sm:min-h-11 max-sm:w-full max-sm:rounded-[10px] max-sm:text-[15px] transition hover:bg-[var(--ink)]/90 disabled:cursor-not-allowed disabled:opacity-60"
              >
                <BusyLabel busy={isResuming} idle={t.continueAction} working={t.connectLoading} />
              </button>
            )}
            <button
              type="button"
              onClick={handleDashboard}
              disabled={!configured || isDashboardOpening}
              className="inline-flex items-center justify-center rounded-md border border-[var(--line)] bg-white px-4 py-2 text-[12px] font-medium text-[var(--ink)] max-sm:min-h-11 max-sm:w-full max-sm:rounded-[10px] max-sm:text-[15px] transition hover:bg-[var(--surface-muted)] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {t.dashboardAction}
            </button>
            <button
              type="button"
              onClick={handleRefresh}
              disabled={!configured || isRefreshing}
              className="inline-flex items-center justify-center rounded-md border border-[var(--line)] bg-white px-4 py-2 text-[12px] font-medium text-[var(--ink)] max-sm:min-h-11 max-sm:w-full max-sm:rounded-[10px] max-sm:text-[15px] transition hover:bg-[var(--surface-muted)] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isRefreshing ? t.refreshing : t.refreshAction}
            </button>
            <button
              type="button"
              onClick={handleDisconnect}
              disabled={!configured || isDisconnecting}
              className="inline-flex items-center justify-center rounded-md px-3 py-2 text-[12px] font-medium text-[color:var(--bad-fg)] max-sm:min-h-11 max-sm:w-full max-sm:text-[14px] transition hover:bg-[var(--bad-bg)] disabled:cursor-not-allowed disabled:opacity-60 sm:ml-auto"
            >
              <BusyLabel busy={isDisconnecting} idle={t.disconnectAction} working={t.connectLoading} />
            </button>
          </div>
        )}

        {error && (
          <div className="mt-3 rounded-lg border border-[color:var(--bad-fg)]/30 bg-[var(--bad-bg)] px-3 py-2 text-[12px] leading-5 text-[color:var(--bad-fg)]">
            <p>
              {error.code === "CONNECT_NOT_ENABLED"
                ? t.errorConnectNotEnabled
                : error.code === "CONNECT_UNDER_REVIEW"
                  ? t.errorConnectUnderReview
                  : error.code === "NOT_CONFIGURED"
                    ? t.errorNotConfigured
                    : error.code === "INVALID_COUNTRY"
                      ? t.errorInvalidCountry
                      : error.code === "ALREADY_CONNECTED"
                        ? t.errorAlreadyConnected
                        : error.code === "LINK_RETURN"
                          ? (t.connectReturnErrors[error.detail ?? ""] ?? t.connectReturnErrors.failed)
                          : t.genericError}
            </p>
            {error.code === "CONNECT_NOT_ENABLED" || error.code === "CONNECT_UNDER_REVIEW" ? (
              <a
                href="https://dashboard.stripe.com/connect/set-up"
                target="_blank"
                rel="noopener noreferrer"
                className="mt-1 inline-block font-medium underline underline-offset-2"
              >
                {t.connectSetupLink} ↗
              </a>
            ) : null}
            {/* Stripe's own words stay visible for anything we could not
                name -- a translated guess would hide the one line that
                says what actually went wrong. */}
            {error.detail && (error.code === "UNKNOWN" || !error.code) ? (
              <p className="mt-1 text-[color:var(--bad-fg)]/80">{t.errorStripeSays(error.detail)}</p>
            ) : null}
          </div>
        )}
        {notice && !error && (
          <p className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-[12px] text-emerald-800">
            {notice}
          </p>
        )}
      </section>
    </div>
  );
}
