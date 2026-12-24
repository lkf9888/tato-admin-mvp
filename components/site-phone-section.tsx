"use client";

import { ChevronDown } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";

/**
 * One block of the site settings form. On a computer it is the plain card
 * it always was; on a phone it folds to a row you tap to open, so the
 * 3,700px page reads as a short list (mobile design 2026-12). Folded
 * fields stay in the form and are still submitted. A checklist link to
 * the block's #id opens it.
 */
export function SitePhoneSection({
  id,
  title,
  className,
  children,
}: {
  id: string;
  title: string;
  className: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const sync = () => {
      if (window.location.hash === `#${id}`) setOpen(true);
    };
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, [id]);

  return (
    <section id={id} className={`${className} scroll-mt-20 max-sm:rounded-[12px] max-sm:p-0 max-sm:shadow-none`}>
      <h3 className="text-[11px] uppercase tracking-[0.18em] text-[color:var(--ink-soft)] max-sm:hidden">{title}</h3>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="tap-press flex min-h-[52px] w-full items-center gap-3 px-3.5 text-left sm:hidden"
      >
        <span className="min-w-0 flex-1 text-[15px] font-medium text-[color:var(--ink)]">{title}</span>
        <ChevronDown
          className={`size-4 shrink-0 text-[color:var(--ink-soft)] transition-transform ${open ? "rotate-180" : ""}`}
          aria-hidden
        />
      </button>
      <div className={open ? "max-sm:border-t max-sm:border-[color:var(--line)] max-sm:px-3.5 max-sm:pb-3.5" : "max-sm:hidden"}>
        {children}
      </div>
    </section>
  );
}
