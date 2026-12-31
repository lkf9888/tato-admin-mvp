"use client";

import { X } from "lucide-react";
import { useEffect } from "react";

import type { getMessages, Locale } from "@/lib/i18n";
import type { MemoryFields, MemoryItem, MemoryKind } from "@/lib/memory";

export type MemoryCopy = ReturnType<typeof getMessages>["memoryPage"];
/** Words the memory page shares with the library it replaces. */
export type LibraryCopy = ReturnType<typeof getMessages>["messageLibrary"];
export type MemoryVehicle = { id: string; label: string; nickname?: string | null };

export const KIND_TONE: Record<MemoryKind, string> = {
  reply: "bg-[var(--brand-soft)] text-[var(--brand)]",
  message: "bg-[var(--brand-soft)] text-[var(--brand)]",
  fact: "bg-[var(--ok-bg)] text-[var(--ok-fg)]",
  rule: "bg-[var(--warn-bg)] text-[var(--warn-fg)]",
  lesson: "bg-[var(--warn-bg)] text-[var(--warn-fg)]",
};

export const chipToggle = (active: boolean) =>
  `tap-press rounded-full border px-2.5 py-1 text-[12px] font-semibold transition ${
    active
      ? "border-[var(--ink)] bg-[var(--ink)] text-[var(--surface)]"
      : "border-[var(--line-strong)] bg-[var(--surface)] text-[var(--ink-mid)]"
  }`;

export const PRIMARY_BUTTON =
  "tap-press inline-flex h-9 items-center justify-center gap-1.5 rounded-full bg-[var(--ink)] px-4 text-[13px] font-bold text-[var(--surface)] disabled:opacity-50";
export const PLAIN_BUTTON =
  "tap-press inline-flex h-9 items-center justify-center gap-1.5 rounded-full border border-[var(--line-strong)] px-3.5 text-[13px] font-semibold text-[var(--ink)] disabled:opacity-50";

export function Chip({ children, tone }: { children: React.ReactNode; tone?: "bad" | "warn" }) {
  const tones = {
    bad: "bg-[var(--bad-bg)] text-[var(--bad-fg)]",
    warn: "bg-[var(--warn-bg)] text-[var(--warn-fg)]",
  };
  return (
    <span className={`rounded-full px-2 py-0.5 ${tone ? tones[tone] : "bg-[var(--surface-muted)] text-[var(--ink-mid)]"}`}>
      {children}
    </span>
  );
}

/** A sheet from the bottom on a phone, a centred window elsewhere. */
export function Dialog({
  title,
  closeLabel,
  onClose,
  footer,
  children,
}: {
  title: string;
  closeLabel: string;
  onClose: () => void;
  footer?: React.ReactNode;
  children: React.ReactNode;
}) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-center bg-black/40 backdrop-blur-sm sm:items-center sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="flex max-h-[92dvh] w-full max-w-2xl flex-col rounded-t-2xl border border-[var(--line)] bg-[var(--surface)] shadow-2xl sm:rounded-2xl"
      >
        <div className="flex items-center justify-between gap-3 border-b border-[var(--line)] px-4 py-3">
          <h3 className="min-w-0 truncate text-[15px] font-bold text-[var(--ink)]">{title}</h3>
          <button type="button" onClick={onClose} aria-label={closeLabel} className="tap-press hit-area text-[var(--ink-soft)]">
            <X className="h-5 w-5" aria-hidden />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">{children}</div>
        {footer ? <div className="border-t border-[var(--line)] px-4 py-3">{footer}</div> : null}
      </div>
    </div>
  );
}

export const formatDay = (iso: string, locale: Locale) =>
  new Date(iso).toLocaleDateString(locale === "en" ? "en-CA" : locale === "zh-Hant" ? "zh-TW" : "zh-CN", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });

/** Which cars, in a few words. */
export function coverageLabel(
  item: Pick<MemoryItem, "scope" | "groupName" | "covers">,
  plates: Record<string, string>,
  t: MemoryCopy,
) {
  if (item.scope === "fleet") return t.scopes.fleet;
  const covers = item.covers ?? [];
  if (covers.length === 0) return item.groupName ? `${item.groupName} · ${t.coversNone}` : t.coversNone;
  if (item.scope === "group") return `${item.groupName ?? t.scopes.group} · ${t.coversCars(covers.length)}`;
  const names = covers.slice(0, 3).map((id) => plates[id] ?? t.archivedCar);
  return covers.length > 3 ? `${names.join("、")} … ${t.coversCars(covers.length)}` : names.join("、");
}

/** Everything about an entry besides its words: who for, when, and how. */
export function MemoryChips({
  item,
  plates,
  titles,
  t,
  library,
  locale,
}: {
  item: MemoryItem;
  plates: Record<string, string>;
  titles: Record<string, string>;
  t: MemoryCopy;
  library: LibraryCopy;
  locale: Locale;
}) {
  const now = Date.now();
  const expired = item.validUntil != null && new Date(item.validUntil).getTime() < now;
  const early = item.validFrom != null && new Date(item.validFrom).getTime() > now;
  return (
    <div className="mt-1.5 flex flex-wrap items-center gap-1 text-[11px]">
      <Chip tone={item.covers?.length === 0 ? "bad" : undefined}>{coverageLabel(item, plates, t)}</Chip>
      {item.stages.length > 0 ? <Chip>{item.stages.map((stage) => library.stages[stage]).join("、")}</Chip> : null}
      {item.locations.length > 0 ? (
        <Chip>{`${library.locationRoles[item.locationRole ?? "unconfirmed"]} · ${library.atLocation(item.locations.join(" / "))}`}</Chip>
      ) : null}
      {early ? <Chip tone="warn">{t.from(formatDay(item.validFrom!, locale))}</Chip> : null}
      {item.validUntil ? (
        <Chip tone={expired ? "bad" : undefined}>{expired ? library.expired : library.validUntil(formatDay(item.validUntil, locale))}</Chip>
      ) : null}
      {item.audience === "internal" ? <Chip tone="warn">{t.internal}</Chip> : null}
      {item.locked ? <Chip>{t.locked}</Chip> : null}
      {item.overridesId ? <Chip>{t.overridesChip(titles[item.overridesId] ?? "?")}</Chip> : null}
      {!item.aiEnabled ? <Chip tone="warn">{library.aiOff}</Chip> : null}
    </div>
  );
}

/** What the server is sent: the entry itself, without what it adds. */
export const fieldsOfItem = (item: MemoryFields): MemoryFields => ({
  scope: item.scope,
  groupId: item.groupId,
  vehicleIds: item.vehicleIds,
  kind: item.kind,
  title: item.title,
  content: item.content,
  triggers: item.triggers,
  stages: item.stages,
  locations: item.locations,
  locationRole: item.locationRole,
  validFrom: item.validFrom,
  validUntil: item.validUntil,
  audience: item.audience,
  aiEnabled: item.aiEnabled,
  locked: item.locked,
  overridesId: item.overridesId,
  basis: item.basis,
});

export async function callMemory<T>(url: string, init?: { method: string; body: unknown }): Promise<{ data: T } | { error: string }> {
  try {
    const response = await fetch(url, init ? { method: init.method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(init.body) } : undefined);
    const data = (await response.json().catch(() => ({}))) as T & { error?: string };
    return response.ok ? { data } : { error: data.error ?? String(response.status) };
  } catch {
    return { error: "" };
  }
}

export const errorText = (code: string, t: MemoryCopy) => t.errors[code] ?? t.failed(code);
