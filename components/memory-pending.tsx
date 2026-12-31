"use client";

import { useState } from "react";

import {
  callMemory,
  errorText,
  KIND_TONE,
  MemoryChips,
  PLAIN_BUTTON,
  PRIMARY_BUTTON,
  type LibraryCopy,
  type MemoryCopy,
} from "@/components/memory-parts";
import { InlineSpinner } from "@/components/turo-task-progress";
import type { Locale } from "@/lib/i18n";
import { hasBlank, needsLook, type MemoryItem } from "@/lib/memory";

/** Suggestions waiting for the owner: new entries, changes and removals. */
export function MemoryPending({
  items,
  active,
  plates,
  titles,
  onEdit,
  onDone,
  aiReady,
  t,
  library,
  locale,
}: {
  items: MemoryItem[];
  active: MemoryItem[];
  plates: Record<string, string>;
  titles: Record<string, string>;
  /** Correct it first; saving then confirms it. */
  onEdit: (item: MemoryItem, targetVersion: number | null) => void;
  onDone: () => Promise<void>;
  aiReady: boolean;
  t: MemoryCopy;
  library: LibraryCopy;
  locale: Locale;
}) {
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<string | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState("");
  const [reading, setReading] = useState<{ done: number; total: number } | null>(null);
  const [read, setRead] = useState<number | null>(null);
  const targets = new Map(active.map((item) => [item.id, item]));

  // Only new entries are taken in bulk: a change or a removal is agreed to
  // with the entry it touches in view.
  // Nor is one with something in it to look at first.
  const additions = items.filter((item) => !item.proposal && !needsLook(item));
  const picked = additions.filter((item) => chosen.has(item.id));

  const confirm = (item: MemoryItem, targetVersion: number | null) =>
    callMemory(`/api/messages/memory/${item.id}`, { method: "POST", body: { action: "confirm", expectedVersion: item.version, targetVersion } });

  async function act(item: MemoryItem, run: () => ReturnType<typeof callMemory>) {
    setBusy(item.id);
    setError("");
    const result = await run();
    if ("error" in result) setError(errorText(result.error, t));
    await onDone();
    setBusy(null);
  }

  async function confirmPicked() {
    setError("");
    let failed = 0;
    setProgress({ done: 0, total: picked.length });
    for (const [index, item] of picked.entries()) {
      if ("error" in (await confirm(item, null))) failed += 1;
      setProgress({ done: index + 1, total: picked.length });
    }
    setChosen(new Set());
    await onDone();
    setProgress(null);
    if (failed > 0) setError(t.selectedFailed(failed));
  }

  /** Ask for a few at a time until the history has been gone through. */
  async function fromHistory() {
    setError("");
    setRead(null);
    let [cursor, until, added]: [number | null, string | null, number] = [0, null, 0];
    setReading({ done: 0, total: 0 });
    while (cursor !== null) {
      const result: { data: { until: string; total: number; next: number | null; added: number } } | { error: string } = await callMemory(
        "/api/messages/memory/base",
        { method: "POST", body: { cursor, until } },
      );
      if ("error" in result) {
        setError(errorText(result.error, t));
        break;
      }
      ({ until, next: cursor } = result.data);
      added += result.data.added;
      setReading({ done: cursor ?? result.data.total, total: result.data.total });
      if (result.data.added > 0) await onDone();
    }
    setReading(null);
    setRead(added);
  }

  return (
    <div className="grid content-start gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <p className="min-w-0 flex-1 basis-64 text-[12.5px] leading-5 text-[var(--ink-soft)]">{t.pendingIntro}</p>
        {aiReady ? (
          <button type="button" disabled={reading !== null || busy !== null || progress !== null} onClick={() => void fromHistory()} className={PLAIN_BUTTON}>
            {reading ? <InlineSpinner /> : null}
            {reading ? t.fromHistoryReading(reading.done, reading.total) : t.fromHistory}
          </button>
        ) : null}
        {additions.length > 1 ? (
          <>
            <label className="tap-press flex items-center gap-1.5 text-[12.5px] font-semibold text-[var(--ink)]">
              <input
                type="checkbox"
                className="h-4 w-4"
                checked={picked.length === additions.length}
                onChange={(event) => setChosen(new Set(event.target.checked ? additions.map((item) => item.id) : []))}
              />
              {t.selectAll}
            </label>
            <button type="button" disabled={picked.length === 0 || progress !== null || busy !== null} onClick={() => void confirmPicked()} className={PRIMARY_BUTTON}>
              {progress ? <InlineSpinner /> : null}
              {progress ? t.confirmingSelected(progress.done, progress.total) : t.confirmSelected(picked.length)}
            </button>
          </>
        ) : null}
      </div>
      {error ? (
        <p role="alert" className="text-[12.5px] text-[var(--bad-fg)]">
          {error}
        </p>
      ) : null}
      {read !== null && !error ? (
        <p role="status" className="text-[12.5px] text-[var(--ink-mid)]">
          {t.fromHistoryDone(read)}
        </p>
      ) : null}
      {items.length === 0 ? (
        <p className="rounded-xl border border-dashed border-[var(--line-strong)] p-6 text-center text-[13px] text-[var(--ink-soft)]">{t.pendingEmpty}</p>
      ) : null}
      <ul className="grid gap-2">
        {items.map((item) => {
          const target = item.targetId ? targets.get(item.targetId) : undefined;
          const gone = item.proposal !== null && !target;
          const changed = target != null && item.targetVersion != null && target.version !== item.targetVersion;
          const waiting = busy !== null || progress !== null;
          const chips = (shown: MemoryItem) => <MemoryChips item={shown} plates={plates} titles={titles} t={t} library={library} locale={locale} />;
          const words = "mt-1.5 whitespace-pre-wrap break-words text-[12.5px] leading-5 text-[var(--ink-mid)]";
          return (
            <li key={item.id} className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3">
              <div className="flex items-start gap-2">
                {additions.length > 1 && additions.includes(item) ? (
                  <input
                    type="checkbox"
                    aria-label={item.title}
                    className="mt-0.5 h-4 w-4 shrink-0"
                    checked={chosen.has(item.id)}
                    onChange={(event) => {
                      const next = new Set(chosen);
                      if (event.target.checked) next.add(item.id);
                      else next.delete(item.id);
                      setChosen(next);
                    }}
                  />
                ) : null}
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded-full bg-[var(--ink)] px-2 py-0.5 text-[10.5px] font-bold text-[var(--surface)]">{t.proposals[item.proposal ?? "create"]}</span>
                    <span className={`rounded-full px-2 py-0.5 text-[10.5px] font-bold ${KIND_TONE[item.kind]}`}>{t.kinds[item.kind]}</span>
                    {!item.proposal && needsLook(item) ? <span className="rounded-full bg-[var(--warn-bg)] px-2 py-0.5 text-[10.5px] font-bold text-[var(--warn-fg)]">{t.toCheck}</span> : null}
                    <h3 className="min-w-0 flex-1 basis-40 text-[14px] font-semibold text-[var(--ink)]">{item.title}</h3>
                  </div>

                  {item.proposal === "update" && target ? (
                    <div className="mt-2 grid gap-2 sm:grid-cols-2">
                      <div className="rounded-lg bg-[var(--surface-muted)] p-2.5">
                        <p className="text-[11.5px] font-semibold text-[var(--ink-soft)]">
                          {t.proposalNow}
                          {target.title !== item.title ? ` · ${target.title}` : ""}
                        </p>
                        {chips(target)}
                        <p className={words}>{target.content}</p>
                      </div>
                      <div className="rounded-lg border border-[var(--line)] p-2.5">
                        <p className="text-[11.5px] font-semibold text-[var(--ink-soft)]">{t.proposalAfter}</p>
                        {chips(item)}
                        <p className={words}>{item.content}</p>
                      </div>
                    </div>
                  ) : (
                    <>
                      {chips(target ?? item)}
                      {item.triggers.length > 0 && !item.proposal ? (
                        <p className="mt-1.5 text-[11.5px] text-[var(--ink-soft)]">
                          {library.guestsAsk}: {item.triggers.join(" / ")}
                        </p>
                      ) : null}
                      <p className={words}>{(target ?? item).content}</p>
                    </>
                  )}

                  <p className="mt-1.5 break-words text-[11.5px] leading-4 text-[var(--ink-soft)]">
                    {t.sources[item.source as keyof MemoryCopy["sources"]] ?? item.source}
                    {item.writer ? ` · ${item.writer}` : ""}
                    {item.basis ? ` · ${item.basis}` : ""}
                  </p>
                  {gone ? <p className="mt-1 text-[12px] text-[var(--bad-fg)]">{t.targetGone}</p> : null}
                  {changed ? <p className="mt-1 text-[12px] text-[var(--warn-fg)]">{t.targetChanged}</p> : null}

                  <div className="mt-2.5 flex flex-wrap gap-2">
                    {gone || (item.proposal !== "delete" && hasBlank(item)) ? null : (
                      <button type="button" disabled={waiting} onClick={() => void act(item, () => confirm(item, target?.version ?? null))} className={PRIMARY_BUTTON}>
                        {busy === item.id ? <InlineSpinner /> : null}
                        {item.proposal === "delete" ? t.confirmDelete : t.confirm}
                      </button>
                    )}
                    {gone || item.proposal === "delete" ? null : (
                      <button type="button" disabled={waiting} onClick={() => onEdit(item, target?.version ?? null)} className={hasBlank(item) ? PRIMARY_BUTTON : PLAIN_BUTTON}>
                        {t.confirmEdited}
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={waiting}
                      onClick={() =>
                        void act(item, () =>
                          callMemory(`/api/messages/memory/${item.id}`, { method: "POST", body: { action: "delete", expectedVersion: item.version } }),
                        )
                      }
                      className="tap-press h-9 rounded-full px-3 text-[13px] font-semibold text-[var(--ink-soft)] disabled:opacity-50"
                    >
                      {t.reject}
                    </button>
                  </div>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
