"use client";

import { CloseButton } from "@/components/back-button";
import { ListGroup, ListRowLink } from "@/components/list-row";
import { CountPill, NavBadge, useNavBadges } from "@/components/nav-badges";
import { NAV_ICONS, type NavIconName } from "@/components/nav-icons";
import { CalendarDays, MessageSquare, MoreHorizontal, Sun } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { cn } from "@/lib/utils";

/**
 * iOS-style bottom tab bar for the admin shell on mobile. Four slots
 * since the mobile design of 2026-12: 今天 · 日历 · 消息 · 更多, as on
 * HostHub. Calendar also covers orders and Messages also covers Turo
 * updates and to-dos: those pages are switched between on the top bar's
 * second row (MobileSectionSwitch), so every one is still a tap away.
 * "More" opens the rest as grouped lists. Hidden on `lg` and above; the
 * desktop sidebar takes over there.
 *
 * Active state is driven by `usePathname` so a deep route under the
 * tab (e.g. /vehicles/edit/foo) still keeps the parent tab highlighted.
 *
 * The bar pins to the bottom and adds `pb-safe` (env(safe-area-inset-
 * bottom)) so it sits *above* the iOS home indicator instead of under
 * it. Pages that scroll need bottom padding equivalent to the bar's
 * height plus the safe-area inset, applied in the AppShell `<main>`.
 */

type SidebarItem = { href: string; label: string; icon?: NavIconName; also?: string[]; hint?: string };
type SidebarGroup = { label: string; items: SidebarItem[] };

/** How far the sheet must be pulled down, in px, to close on release. */
const DISMISS_DRAG = 80;

export function BottomTabBar({
  labels,
  moreItems,
  moreGroups,
  moreFooter,
}: {
  labels: {
    today: string;
    messages: string;
    calendar: string;
    more: string;
    moreTitle: string;
  };
  // The 'More' sheet renders every nav row that didn't fit in the four
  // tabs. Passed down from AppShell so the source of truth for the
  // total nav stays in one place.
  moreItems: SidebarItem[];
  /** The same items under the sidebar's group headings, for the sheet. */
  moreGroups?: SidebarGroup[];
  // Slot at the bottom of the More sheet for non-nav controls
  // (language switcher, sign-out, version chip, etc.) so the mobile
  // shell exposes everything the desktop sidebar does without needing
  // a second drawer.
  moreFooter?: React.ReactNode;
}) {
  const [moreOpen, setMoreOpen] = useState(false);
  const [dragY, setDragY] = useState(0);
  const dragStart = useRef<number | null>(null);
  const pathname = usePathname();

  // Close the More sheet on route change so it doesn't linger across
  // navigations.
  useEffect(() => {
    setMoreOpen(false);
  }, [pathname]);

  // "Contact" in the sheet opens the contact form over it; close the
  // sheet so the form is not left sitting on top of a menu.
  useEffect(() => {
    const close = () => setMoreOpen(false);
    window.addEventListener("tato:open-contact", close);
    return () => window.removeEventListener("tato:open-contact", close);
  }, []);

  // Lock background scroll when the More sheet is open. Same pattern
  // as the existing MobileNav drawer.
  useEffect(() => {
    if (!moreOpen) return;
    const original = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMoreOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = original;
      window.removeEventListener("keydown", onKey);
      setDragY(0);
    };
  }, [moreOpen]);

  // Pull the sheet down by its handle to close it, as on iOS. Only the
  // handle and title row drag: the list below scrolls.
  const dragHandlers = {
    onPointerDown: (event: React.PointerEvent) => {
      dragStart.current = event.clientY;
      event.currentTarget.setPointerCapture(event.pointerId);
    },
    onPointerMove: (event: React.PointerEvent) => {
      if (dragStart.current === null) return;
      setDragY(Math.max(0, event.clientY - dragStart.current));
    },
    onPointerUp: () => {
      if (dragStart.current === null) return;
      dragStart.current = null;
      if (dragY > DISMISS_DRAG) setMoreOpen(false);
      else setDragY(0);
    },
    onPointerCancel: () => {
      dragStart.current = null;
      setDragY(0);
    },
  };

  const groups: SidebarGroup[] = moreGroups ?? [{ label: "", items: moreItems }];

  const tabs: Array<{
    label: string;
    Icon: React.ComponentType<{ className?: string }>;
    /** The pages this tab stands for, first the one it opens. */
    hrefs: string[];
  }> = [
    { label: labels.today, Icon: Sun, hrefs: ["/dashboard"] },
    { label: labels.calendar, Icon: CalendarDays, hrefs: ["/calendar", "/orders"] },
    { label: labels.messages, Icon: MessageSquare, hrefs: ["/messages", "/updates", "/turo-tasks"] },
  ];

  // A team member's navigation is already cut to their pages; a tab
  // opens the first of its pages they may see, and goes when they may
  // see none of them.
  const allowed = new Set(moreItems.map((item) => item.href));
  const visibleTabs = tabs
    .map((tab) => ({ ...tab, hrefs: tab.hrefs.filter((href) => allowed.has(href)) }))
    .filter((tab) => tab.hrefs.length > 0);

  const onTab = (tab: { hrefs: string[] }) =>
    tab.hrefs.some((href) => pathname === href || pathname.startsWith(`${href}/`));
  const isMoreActive = !visibleTabs.some(onTab);

  // What is waiting behind each tab: the counts of all its pages, and
  // behind "More" the counts of everything without a tab, so a reply to
  // answer is visible from the bar.
  const badges = useNavBadges();
  const countOf = (hrefs: string[]) => hrefs.reduce((sum, href) => sum + (badges[href] ?? 0), 0);
  const tabbed = new Set(visibleTabs.flatMap((tab) => tab.hrefs));
  const moreCount = countOf(moreItems.map((item) => item.href).filter((href) => !tabbed.has(href)));

  return (
    <>
      {/* Bar itself — fixed to the bottom, full width, sits above
          everything except modals. The `pb-safe` adds the iOS home
          indicator inset so the touch targets never get clipped. */}
      <nav
        aria-label="Primary"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-[var(--line)] bg-[var(--surface)]/95 pb-safe backdrop-blur lg:hidden"
      >
        <div
          className="mx-auto grid max-w-2xl"
          style={{ gridTemplateColumns: `repeat(${visibleTabs.length + 1}, minmax(0, 1fr))` }}
        >
          {visibleTabs.map((tab) => {
            const active = onTab(tab);
            return (
              <Link
                key={tab.hrefs[0]}
                href={tab.hrefs[0]}
                prefetch
                aria-current={active ? "page" : undefined}
                className={cn(
                  "tap-press tap-compact flex h-[56px] flex-col items-center justify-center gap-1 px-1 text-[12px]",
                  active
                    ? "font-semibold text-[var(--ink)]"
                    : "font-medium text-[var(--ink-soft)] hover:text-[var(--ink)]",
                )}
              >
                <span className="relative">
                  <tab.Icon
                    className={cn(
                      "h-[22px] w-[22px]",
                      active ? "stroke-[2.2] text-[var(--brand-mark,var(--ink))]" : "stroke-[1.8]",
                    )}
                  />
                  <CountPill count={countOf(tab.hrefs)} className="absolute -right-3 -top-1.5" />
                </span>
                <span className="leading-none">{tab.label}</span>
              </Link>
            );
          })}

          <button
            type="button"
            onClick={() => setMoreOpen(true)}
            aria-haspopup="dialog"
            aria-expanded={moreOpen}
            className={cn(
              "tap-press tap-compact flex h-[56px] flex-col items-center justify-center gap-1 px-1 text-[12px]",
              isMoreActive || moreOpen
                ? "font-semibold text-[var(--ink)]"
                : "font-medium text-[var(--ink-soft)] hover:text-[var(--ink)]",
            )}
          >
            <span className="relative">
              <MoreHorizontal
                className={cn(
                  "h-[22px] w-[22px]",
                  isMoreActive || moreOpen ? "stroke-[2.2] text-[var(--brand-mark,var(--ink))]" : "stroke-[1.8]",
                )}
              />
              <CountPill count={moreCount} className="absolute -right-3 -top-1.5" />
            </span>
            <span className="leading-none">{labels.more}</span>
          </button>
        </div>
      </nav>

      {/* "More" sheet, rising from the bottom where the thumb already
          is. Tapping outside, pressing Escape or pulling it down closes
          it; rows close it through the route-change effect. */}
      {moreOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={labels.moreTitle}
          className="fixed inset-0 z-40 flex items-end justify-center lg:hidden"
        >
          <button
            type="button"
            aria-label="Close menu"
            onClick={() => setMoreOpen(false)}
            className="tato-fade-in absolute inset-0 bg-black/40"
          />
          <div
            className="tato-sheet-up relative flex max-h-[88dvh] w-full max-w-xl flex-col rounded-t-2xl bg-[var(--surface)] pb-safe shadow-[0_-20px_60px_rgba(0,0,0,0.22)]"
            style={dragY ? { transform: `translateY(${dragY}px)`, transition: "none" } : undefined}
          >
            <div {...dragHandlers} className="shrink-0 cursor-grab touch-none select-none px-4 pt-2 pb-2">
              <div aria-hidden className="mx-auto h-1.5 w-10 rounded-full bg-[var(--line-strong)]" />
              <div className="mt-2 flex items-center justify-between">
                <h2 className="text-[15px] font-semibold text-[var(--ink)]">{labels.moreTitle}</h2>
                <span onPointerDown={(event) => event.stopPropagation()}>
                  <CloseButton onClick={() => setMoreOpen(false)} label="Close menu" />
                </span>
              </div>
            </div>

            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain bg-[var(--surface-muted)] px-3 pt-2 pb-3">
              {groups.map((group) => (
                <ListGroup key={group.label || "all"} title={group.label || undefined}>
                  {group.items.map((item) => (
                    <ListRowLink
                      key={item.href}
                      href={item.href}
                      prefetch
                      title={item.label}
                      subtitle={item.hint}
                      icon={item.icon ? NAV_ICONS[item.icon] : undefined}
                      active={[item.href, ...(item.also ?? [])].some(
                        (href) => pathname === href || pathname.startsWith(`${href}/`),
                      )}
                      trailing={<NavBadge href={item.href} />}
                    />
                  ))}
                </ListGroup>
              ))}

              {moreFooter ? <div className="px-1 pt-2">{moreFooter}</div> : null}
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
