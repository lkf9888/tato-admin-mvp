"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { cn } from "@/lib/utils";

/**
 * The three views of /vehicle-roi.
 *
 * Real routes rather than client-side tabs: each view is its own URL, so
 * a bookmark, a shared link or the back button lands on the same tab,
 * and the fleet view's database query only runs when the fleet view is
 * the one being looked at.
 */
export function VehicleRoiTabs({
  label,
  labels,
}: {
  /** The page's name; the nav has no visible heading to borrow it from. */
  label: string;
  labels: { fleet: string; estimate: string; ranking: string; margin: string };
}) {
  const pathname = usePathname();
  const tabs = [
    { href: "/vehicle-roi", label: labels.fleet },
    { href: "/vehicle-roi/estimate", label: labels.estimate },
    { href: "/vehicle-roi/ranking", label: labels.ranking },
    { href: "/vehicle-roi/margin", label: labels.margin },
  ];

  return (
    <>
    {/* Phone (mobile design 2026-12): the same four links as a segmented
        switch, 36px to the eye and 44px to the thumb, like the shell's. */}
    <nav aria-label={label} className="lg:hidden">
      <div className="grid grid-cols-4 rounded-[10px] bg-[var(--surface-muted)] p-0.5">
        {tabs.map((tab) => {
          const active = pathname === tab.href;
          return (
            <Link
              key={tab.href}
              href={tab.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "tap-compact relative flex h-9 items-center justify-center rounded-lg px-1 text-[14px] after:absolute after:inset-x-0 after:-inset-y-1 after:content-['']",
                active
                  ? "bg-[var(--surface)] font-semibold text-[var(--ink)] shadow-[0_1px_2px_rgba(0,0,0,0.08)]"
                  : "font-medium text-[var(--ink-soft)]",
              )}
            >
              <span className="truncate">{tab.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
    <nav className="flex gap-1 overflow-x-auto max-lg:hidden" aria-label={label}>
      {tabs.map((tab) => {
        const active = pathname === tab.href;
        return (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "whitespace-nowrap rounded-md px-3 py-1.5 text-[13px] font-medium transition-colors",
              active
                ? "bg-[var(--ink)] text-white"
                : "text-[var(--ink-mid)] hover:bg-[var(--accent-soft-strong)]",
            )}
          >
            {tab.label}
          </Link>
        );
      })}
    </nav>
    </>
  );
}
