"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { CountPill, useNavBadges } from "@/components/nav-badges";
import { cn } from "@/lib/utils";

export type MobileSegment = { href: string; label: string; also?: string[] };

/** Whether a path is a segment's page (or a page under it). */
export function onSegment(path: string, segment: MobileSegment) {
  return [segment.href, ...(segment.also ?? [])].some(
    (href) => path === href || path.startsWith(`${href}/`),
  );
}

/**
 * The second row of the phone's top bar on pages that share a tab:
 * 日历 | 订单 under Calendar, 客人 | 动态 | 待办 under Messages
 * (mobile design 2026-12). Each segment is a link to its own page, so
 * the pages stay as they are and only the way to them changes. Shown
 * only on a phone, and only when the current page is one of the group.
 */
export function MobileSectionSwitch({ groups }: { groups: MobileSegment[][] }) {
  const pathname = usePathname() ?? "";
  const badges = useNavBadges();
  const group = groups.find((segments) => segments.some((segment) => onSegment(pathname, segment)));
  if (!group || group.length < 2) return null;

  return (
    <nav aria-label="Sections" className="px-3 pb-2">
      <div
        className="grid rounded-[10px] bg-[var(--surface-muted)] p-0.5"
        style={{ gridTemplateColumns: `repeat(${group.length}, minmax(0, 1fr))` }}
      >
        {group.map((segment) => {
          const active = onSegment(pathname, segment);
          return (
            <Link
              key={segment.href}
              href={segment.href}
              prefetch
              aria-current={active ? "page" : undefined}
              className={cn(
                // 36px to the eye, 44px to the thumb: the ::after reaches 4px
                // above and below (mobile design 2026-12, taps >= 44px).
                "tap-compact relative flex h-9 items-center justify-center gap-1.5 rounded-lg px-2 text-[14px] after:absolute after:inset-x-0 after:-inset-y-1 after:content-['']",
                active
                  ? "bg-[var(--surface)] font-semibold text-[var(--ink)] shadow-[0_1px_2px_rgba(0,0,0,0.08)]"
                  : "font-medium text-[var(--ink-soft)]",
              )}
            >
              <span className="truncate">{segment.label}</span>
              <CountPill count={badges[segment.href] ?? 0} />
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
