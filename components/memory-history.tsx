"use client";

import { useEffect, useState } from "react";

import { callMemory, Dialog, errorText, formatDay, PLAIN_BUTTON, type LibraryCopy, type MemoryCopy } from "@/components/memory-parts";
import { InlineSpinner } from "@/components/turo-task-progress";
import type { Locale } from "@/lib/i18n";
import type { MemoryFields, MemoryItem } from "@/lib/memory";

type Version = { version: number; action: string; actor: string; ownerSaid: string | null; at: string; fields: MemoryFields };

/** Every version of an entry, newest first, any of which can be made the
 *  current one again. */
export function MemoryHistory({
  item,
  onClose,
  onReverted,
  t,
  library,
  locale,
}: {
  item: MemoryItem;
  onClose: () => void;
  onReverted: () => void;
  t: MemoryCopy;
  library: LibraryCopy;
  locale: Locale;
}) {
  const [versions, setVersions] = useState<Version[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<number | null>(null);

  useEffect(() => {
    let alive = true;
    void callMemory<{ history: Version[] }>(`/api/messages/memory/${item.id}`).then((result) => {
      if (!alive) return;
      if ("error" in result) setError(errorText(result.error, t));
      else setVersions(result.data.history);
    });
    return () => {
      alive = false;
    };
  }, [item.id, t]);

  async function revert(version: number) {
    setBusy(version);
    setError("");
    const result = await callMemory(`/api/messages/memory/${item.id}`, { method: "POST", body: { action: "revert", version, expectedVersion: item.version } });
    setBusy(null);
    if ("error" in result) setError(errorText(result.error, t));
    else onReverted();
  }

  return (
    <Dialog title={t.historyTitle(item.title)} closeLabel={library.cancel} onClose={onClose}>
      {error ? (
        <p role="alert" className="mb-2 text-[12px] text-[var(--bad-fg)]">
          {error}
        </p>
      ) : null}
      {versions === null && !error ? <p className="py-6 text-center text-[13px] text-[var(--ink-soft)]">{t.loading}</p> : null}
      <ol className="grid gap-2">
        {versions?.map((version, index) => {
          const deleted = version.action === "deleted";
          const cars =
            version.fields.scope === "vehicles" ? `${t.scopes.vehicles} · ${t.coversCars(version.fields.vehicleIds.length)}` : t.scopes[version.fields.scope];
          return (
            <li key={version.version} className="rounded-lg border border-[var(--line)] p-3">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <p className="min-w-0 flex-1 text-[12.5px] font-semibold text-[var(--ink)]">
                  {t.historyActions[version.action as keyof MemoryCopy["historyActions"]] ?? version.action}
                  <span className="ml-1.5 font-normal text-[var(--ink-soft)]">
                    {version.actor} · {formatDay(version.at, locale)}
                  </span>
                </p>
                {index === 0 ? (
                  <span className="text-[11.5px] font-semibold text-[var(--ink-soft)]">{t.current}</span>
                ) : deleted || item.deletedAt ? null : (
                  <button type="button" disabled={busy !== null} onClick={() => void revert(version.version)} className={`${PLAIN_BUTTON} h-8`}>
                    {busy === version.version ? <InlineSpinner /> : null}
                    {t.revert}
                  </button>
                )}
              </div>
              {version.ownerSaid ? (
                <p className="mt-1 text-[12px] leading-5 text-[var(--ink-mid)]">
                  {t.ownerSaid}: “{version.ownerSaid}”
                </p>
              ) : null}
              {deleted ? null : (
                <>
                  <p className="mt-1.5 text-[11.5px] text-[var(--ink-soft)]">
                    {t.kinds[version.fields.kind]} · {version.fields.title} · {cars}
                  </p>
                  <p className="mt-0.5 whitespace-pre-wrap break-words text-[12.5px] leading-5 text-[var(--ink-mid)]">{version.fields.content}</p>
                </>
              )}
            </li>
          );
        })}
      </ol>
    </Dialog>
  );
}
