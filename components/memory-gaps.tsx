"use client";

import { useState } from "react";

import { callMemory, Chip, errorText, formatDay, PLAIN_BUTTON, PRIMARY_BUTTON, type MemoryCopy } from "@/components/memory-parts";
import type { Gap } from "@/lib/auto-reply-trial";
import type { Locale } from "@/lib/i18n";

/** What guests asked that memory does not answer, most asked first. */
export function MemoryGaps({ gaps, plates, onWrite, onDone, t, locale }: {
  gaps: Gap[] | null;
  plates: Record<string, string>;
  /** Write it as a memory; saving takes the gap off the list. */
  onWrite: (gap: Gap) => void;
  onDone: () => Promise<void>;
  t: MemoryCopy;
  locale: Locale;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");

  async function ignore(gap: Gap) {
    if (!window.confirm(t.gapIgnoreConfirm)) return;
    setBusy(gap.id);
    setError("");
    const result = await callMemory("/api/messages/memory/gaps", { method: "POST", body: { close: gap.id } });
    if ("error" in result) setError(errorText(result.error, t));
    await onDone();
    setBusy(null);
  }

  return (
    <div className="grid content-start gap-2">
      <p className="text-[12.5px] leading-5 text-[var(--ink-soft)]">{t.gapsIntro}</p>
      {error ? (
        <p role="alert" className="text-[12.5px] text-[var(--bad-fg)]">
          {error}
        </p>
      ) : null}
      {!gaps || gaps.length === 0 ? (
        <p className="rounded-xl border border-dashed border-[var(--line-strong)] p-6 text-center text-[13px] text-[var(--ink-soft)]">{gaps ? t.gapsEmpty : t.loading}</p>
      ) : null}
      <ul className="grid gap-2">
        {gaps?.map((gap) => (
          <li key={gap.id} className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <div className="min-w-0 flex-1 basis-48">
                <h3 className="text-[14px] font-semibold text-[var(--ink)]">{gap.subject}</h3>
                <p className="mt-0.5 text-[12px] tabular-nums text-[var(--ink-soft)]">
                  {t.gapTimes(gap.times, gap.recent)} · {formatDay(gap.lastAt, locale)}
                </p>
              </div>
              <div className="flex gap-2">
                <button type="button" disabled={busy !== null} onClick={() => void ignore(gap)} className={PLAIN_BUTTON}>
                  {t.gapIgnore}
                </button>
                <button type="button" disabled={busy !== null} onClick={() => onWrite(gap)} className={PRIMARY_BUTTON}>
                  {t.gapWrite}
                </button>
              </div>
            </div>
            {gap.vehicleIds.length > 0 ? (
              <div className="mt-1.5 flex flex-wrap gap-1 text-[11px]">
                {gap.vehicleIds.slice(0, 4).map((id) => (
                  <Chip key={id}>{plates[id] ?? t.archivedCar}</Chip>
                ))}
                {gap.vehicleIds.length > 4 ? <Chip>{t.coversCars(gap.vehicleIds.length)}</Chip> : null}
              </div>
            ) : null}
            {gap.answers.length > 0 ? (
              <div className="mt-2 text-[12.5px] leading-5 text-[var(--ink-mid)]">
                <p className="text-[11.5px] text-[var(--ink-soft)]">{t.gapAnswers}</p>
                {gap.answers.map((answer) => (
                  <p key={answer} className="mt-1 line-clamp-4 whitespace-pre-wrap break-words">
                    {answer}
                  </p>
                ))}
              </div>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}
