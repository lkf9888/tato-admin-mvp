import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";

/**
 * The frame both direct-booking pages share: the summary header and the
 * row of tabs. The first four tabs live on /direct-booking and switch in
 * place; the rental website is its own page (/direct-booking/site), so
 * on that page every tab is a link. One set of classes keeps the two
 * rows looking like the same control.
 */

// Hidden on a phone: there the three segments (车辆 · 押金 · 网站) and
// the rows under the car list take its place (mobile design 2026-12).
export const TAB_BAR_CLASS =
  "flex gap-1 max-sm:hidden overflow-x-auto rounded-lg border border-[color:var(--line)] bg-[rgba(255,255,255,0.88)] p-1 shadow-[0_20px_50px_-40px_rgba(17,19,24,0.4)]";

export function tabClass(selected: boolean) {
  return `flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-3 py-1.5 text-[12px] font-medium transition-colors ${
    selected
      ? "bg-[var(--ink)] text-white"
      : "text-[color:var(--ink-soft)] hover:bg-[var(--surface-muted)] hover:text-[color:var(--ink)]"
  }`;
}

export function tabBadgeClass(selected: boolean) {
  return `rounded-full px-1.5 text-[10px] tabular-nums ${
    selected ? "bg-white/20 text-white" : "bg-[var(--surface-muted)] text-[color:var(--ink-soft)]"
  }`;
}

export type DirectBookingSection =
  | "vehicles"
  | "rules"
  | "locations"
  | "email"
  | "agreement"
  | "requests"
  | "deposits"
  | "ads"
  | "pricing"
  | "site";

export function directBookingSectionHref(section: DirectBookingSection) {
  if (section === "vehicles") return "/direct-booking";
  if (section === "site") return "/direct-booking/site";
  if (section === "requests") return "/direct-booking/requests";
  if (section === "deposits") return "/direct-booking/deposits";
  if (section === "ads") return "/direct-booking/ads";
  if (section === "pricing") return "/direct-booking/pricing";
  return `/direct-booking?tab=${section}`;
}

/**
 * The top of every direct-booking page: no hero card (the tabs say
 * where you are), a page name for screen readers, and one line only
 * when something needs doing -- renters cannot pay while Stripe is not
 * connected.
 */
export function DirectBookingHeader({
  pageName,
  stripeReady,
  stripeMissingLabel,
}: {
  pageName: string;
  stripeReady: boolean;
  stripeMissingLabel: string;
}) {
  return (
    <>
      <h1 className="sr-only">{pageName}</h1>
      {!stripeReady ? (
        <Link
          href="/payouts"
          className="block rounded-md border max-sm:hidden border-[color:var(--bad-fg)]/25 bg-[var(--bad-bg)] px-3 py-2 text-[12px] font-medium text-[color:var(--bad-fg)]"
        >
          {stripeMissingLabel} →
        </Link>
      ) : null}
    </>
  );
}

/** The tab row as plain links, for the page that is not /direct-booking. */
export function DirectBookingLinkTabs({
  label,
  active,
  items,
}: {
  label: string;
  active: DirectBookingSection;
  items: Array<{ key: DirectBookingSection; label: string; badge?: string | number | null }>;
}) {
  return (
    <nav aria-label={label} className={TAB_BAR_CLASS}>
      {items.map((item) => {
        const selected = item.key === active;
        return (
          <Link
            key={item.key}
            href={directBookingSectionHref(item.key)}
            aria-current={selected ? "page" : undefined}
            className={tabClass(selected)}
          >
            {item.label}
            {item.badge != null && item.badge !== "" ? (
              <span className={tabBadgeClass(selected)}>{item.badge}</span>
            ) : null}
          </Link>
        );
      })}
    </nav>
  );
}

export type DirectBookingPhoneSegment = "vehicles" | "deposits" | "site";

/**
 * The phone's three segments over the direct-booking pages: the cars,
 * the deposits and the website (mobile design 2026-12). Every other
 * section is a row under the car list, opened with a way back.
 */
export function DirectBookingPhoneSegments({
  label,
  active,
  labels,
}: {
  label: string;
  active: DirectBookingPhoneSegment;
  labels: Record<DirectBookingPhoneSegment, string>;
}) {
  const segments: DirectBookingPhoneSegment[] = ["vehicles", "deposits", "site"];
  return (
    <nav aria-label={label} className="sm:hidden">
      <div className="grid grid-cols-3 rounded-[10px] bg-[var(--surface-muted)] p-0.5">
        {segments.map((segment) => {
          const selected = segment === active;
          return (
            <Link
              key={segment}
              href={directBookingSectionHref(segment)}
              aria-current={selected ? "page" : undefined}
              className={`tap-compact relative flex h-9 items-center justify-center rounded-lg px-2 text-[14px] after:absolute after:inset-x-0 after:-inset-y-1 after:content-[''] ${
                selected
                  ? "bg-[var(--surface)] font-semibold text-[color:var(--ink)] shadow-[0_1px_2px_rgba(0,0,0,0.08)]"
                  : "font-medium text-[color:var(--ink-soft)]"
              }`}
            >
              <span className="truncate">{labels[segment]}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

/** The way back to the car list from a section opened from its rows, on a phone. */
export function DirectBookingPhoneBack({
  backLabel,
  title,
  href = "/direct-booking",
  onBack,
}: {
  backLabel: string;
  title: string;
  href?: string;
  /** In place of the link, for a section that switches without leaving the page. */
  onBack?: () => void;
}) {
  const className =
    "tap-compact -ml-1 flex min-h-11 items-center gap-0.5 pr-2 text-[15px] font-medium text-[color:var(--ink-soft)]";
  return (
    <div className="flex items-center gap-2 sm:hidden">
      {onBack ? (
        <button type="button" onClick={onBack} className={className}>
          <ChevronLeft className="size-5" aria-hidden />
          {backLabel}
        </button>
      ) : (
        <Link href={href} className={className}>
          <ChevronLeft className="size-5" aria-hidden />
          {backLabel}
        </Link>
      )}
      <h2 className="min-w-0 truncate text-[17px] font-semibold text-[color:var(--ink)]">{title}</h2>
    </div>
  );
}

/**
 * The phone's version of the Stripe line: a row on the first page only,
 * not repeated on every section (mobile design 2026-12).
 */
export function DirectBookingPhoneStripeBanner({
  stripeReady,
  title,
  body,
  action,
}: {
  stripeReady: boolean;
  title: string;
  body: string;
  action: string;
}) {
  if (stripeReady) return null;
  return (
        <Link
          href="/payouts"
          className="tap-press flex min-h-[52px] items-center gap-3 rounded-[12px] border border-[color:var(--bad-fg)]/25 bg-[var(--bad-bg)] px-3.5 py-2.5 sm:hidden"
        >
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] font-semibold text-[color:var(--bad-fg)]">{title}</span>
            <span className="block text-[13px] text-[color:var(--bad-fg)]/85">{body}</span>
          </span>
          <span className="shrink-0 text-[13px] font-medium text-[color:var(--bad-fg)]">{action}</span>
          <ChevronRight className="size-4 shrink-0 text-[color:var(--bad-fg)]" aria-hidden />
        </Link>
  );
}
