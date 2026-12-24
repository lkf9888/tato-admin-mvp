import { ChevronRight } from "lucide-react";
import Link from "next/link";

import { cn } from "@/lib/utils";

/**
 * The phone's list: one white card per group, one row per thing, two
 * lines at most (what it is, then one line of detail), the value or a
 * status on the right and a chevron when the row opens something.
 * Mobile design 2026-12 (batch 0): rows are at least 52px, text 15/13px,
 * page edge 12px, card radius 12px. Pages move their phone lists onto
 * this instead of squeezing a table into 390px.
 */
export function ListGroup({
  title,
  children,
  className,
}: {
  title?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("space-y-1.5", className)}>
      {title ? (
        <h3 className="px-1 text-[13px] font-semibold text-[var(--ink-soft)]">{title}</h3>
      ) : null}
      <ul className="overflow-hidden rounded-[var(--radius-list,12px)] border border-[var(--line)] bg-[var(--surface)]">
        {children}
      </ul>
    </section>
  );
}

type RowContent = {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  /** An icon component shown before the title. */
  icon?: React.ComponentType<{ className?: string; strokeWidth?: number; "aria-hidden"?: boolean }>;
  /** Value, status label or badge on the right. */
  trailing?: React.ReactNode;
  active?: boolean;
};

function RowBody({ title, subtitle, icon: Icon, trailing, active, chevron }: RowContent & { chevron: boolean }) {
  return (
    <>
      {Icon ? (
        <Icon
          className={cn("size-5 shrink-0", active ? "text-[var(--brand)]" : "text-[var(--ink-soft)]")}
          strokeWidth={1.75}
          aria-hidden
        />
      ) : null}
      <span className="min-w-0 flex-1">
        <span
          className={cn(
            "block truncate text-[15px] leading-snug",
            active ? "font-semibold text-[var(--brand)]" : "font-medium text-[var(--ink)]",
          )}
        >
          {title}
        </span>
        {subtitle ? (
          <span className="mt-0.5 block truncate text-[13px] leading-snug text-[var(--ink-soft)]">{subtitle}</span>
        ) : null}
      </span>
      {trailing ? <span className="shrink-0 text-[13px] text-[var(--ink-soft)]">{trailing}</span> : null}
      {chevron ? <ChevronRight className="size-4 shrink-0 text-[var(--ink-soft)]/70" aria-hidden /> : null}
    </>
  );
}

const rowClass =
  "tap-press flex min-h-[52px] w-full items-center gap-3 px-3.5 py-2.5 text-left transition-colors hover:bg-[var(--surface-muted)]";

/** A row that opens a page. */
export function ListRowLink({
  href,
  prefetch,
  ...content
}: RowContent & { href: string; prefetch?: boolean }) {
  return (
    <li className="border-t border-[var(--line)] first:border-t-0">
      <Link
        href={href}
        prefetch={prefetch}
        aria-current={content.active ? "page" : undefined}
        className={rowClass}
      >
        <RowBody {...content} chevron />
      </Link>
    </li>
  );
}

/** A row that does something in place (opens a sheet, toggles). */
export function ListRowButton({
  onClick,
  chevron = true,
  ...content
}: RowContent & { onClick: () => void; chevron?: boolean }) {
  return (
    <li className="border-t border-[var(--line)] first:border-t-0">
      <button type="button" onClick={onClick} className={rowClass}>
        <RowBody {...content} chevron={chevron} />
      </button>
    </li>
  );
}

/** A row that only shows something. */
export function ListRow(content: RowContent) {
  return (
    <li className="border-t border-[var(--line)] first:border-t-0">
      <div className="flex min-h-[52px] w-full items-center gap-3 px-3.5 py-2.5">
        <RowBody {...content} chevron={false} />
      </div>
    </li>
  );
}
