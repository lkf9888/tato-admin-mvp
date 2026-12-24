"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import type { AttachmentListItem } from "@/lib/attachment-list";
import type { Locale } from "@/lib/i18n";
import { formatDateTime } from "@/lib/utils";

type Copy = {
  vehicleFile: string;
  loadMore: string;
  loading: string;
  loadFailed: string;
  // Documents table only.
  file?: string;
  order?: string;
  uploaded?: string;
  open?: string;
};

function formatSize(bytes: number | null) {
  if (bytes == null) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * The photos or documents library. The server renders the first page; the
 * next ones are fetched from /api/attachments/<kind> as the end of the list
 * nears the screen (or the button is pressed), with the same filters.
 */
export function AttachmentLibrary({
  kind,
  initialItems,
  initialCursor,
  query,
  locale,
  copy,
}: {
  kind: "photo" | "document";
  initialItems: AttachmentListItem[];
  initialCursor: string | null;
  /** The page's own filters, already encoded (`vehicle=…&q=…`). */
  query: string;
  locale: Locale;
  copy: Copy;
}) {
  const [items, setItems] = useState(initialItems);
  const [cursor, setCursor] = useState(initialCursor);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const busy = useRef(false);
  // A new first page (the filters changed) drops answers to older requests.
  const generation = useRef(0);

  useEffect(() => {
    generation.current += 1;
    busy.current = false;
    setItems(initialItems);
    setCursor(initialCursor);
    setLoading(false);
    setFailed(false);
  }, [initialItems, initialCursor]);

  const loadMore = useCallback(async () => {
    if (!cursor || busy.current) return;
    const gen = generation.current;
    busy.current = true;
    setLoading(true);
    setFailed(false);
    try {
      const params = [query, `cursor=${encodeURIComponent(cursor)}`].filter(Boolean).join("&");
      const response = await fetch(`/api/attachments/${kind}?${params}`, { cache: "no-store" });
      if (!response.ok) throw new Error(String(response.status));
      const page = (await response.json()) as { items: AttachmentListItem[]; nextCursor: string | null };
      if (gen !== generation.current) return;
      setItems((previous) => {
        const seen = new Set(previous.map((item) => item.id));
        return [...previous, ...page.items.filter((item) => !seen.has(item.id))];
      });
      setCursor(page.nextCursor);
    } catch {
      if (gen === generation.current) setFailed(true);
    } finally {
      if (gen === generation.current) {
        busy.current = false;
        setLoading(false);
      }
    }
  }, [cursor, kind, query]);

  const observer = useRef<IntersectionObserver | null>(null);
  const sentinelRef = useCallback(
    (element: HTMLDivElement | null) => {
      observer.current?.disconnect();
      observer.current = null;
      if (!element || typeof IntersectionObserver === "undefined") return;
      observer.current = new IntersectionObserver(
        (entries) => {
          if (entries.some((entry) => entry.isIntersecting)) void loadMore();
        },
        { rootMargin: "600px 0px" },
      );
      observer.current.observe(element);
    },
    [loadMore],
  );

  const more = cursor ? (
    <div ref={failed ? undefined : sentinelRef} className="flex justify-center py-3">
      <button type="button" className="btn-secondary" disabled={loading} onClick={() => void loadMore()}>
        {loading ? copy.loading : failed ? copy.loadFailed : copy.loadMore}
      </button>
    </div>
  ) : null;

  if (kind === "photo") {
    return (
      <>
        {/* Phone (mobile design 2026-12, batch 4): two thumbnails a row. */}
        <section className="grid gap-2.5 max-sm:grid-cols-2 max-sm:gap-2 sm:grid-cols-2 xl:grid-cols-4">
          {items.map((item) => (
            <article key={item.id} className="overflow-hidden rounded-lg border border-[var(--line)] bg-[var(--surface)]">
              <a href={item.url} target="_blank" rel="noreferrer" className="block h-36 max-sm:h-28">
                {item.isVideo ? (
                  <VideoTile />
                ) : (
                  <Thumb src={item.url} thumb={item.thumbUrl} alt={item.filename ?? "attachment"} />
                )}
              </a>
              <div className="space-y-1 px-3 py-2 max-sm:px-2.5">
                <p className="truncate text-[12px] font-semibold text-[var(--ink)] max-sm:text-[13px]">{item.vehicleLabel}</p>
                <p className="truncate text-[11px] text-[var(--ink-soft)]" suppressHydrationWarning>
                  {item.renterName ?? copy.vehicleFile} · {formatDateTime(item.uploadedAt, locale)}
                </p>
              </div>
            </article>
          ))}
        </section>
        {more}
      </>
    );
  }

  return (
    <>
      {/* Phone (mobile design 2026-12, batch 4): one file a row -- name,
          then car · renter · date; the row opens the file. */}
      <ul className="overflow-hidden rounded-[12px] border border-[var(--line)] bg-[var(--surface)] sm:hidden">
        {items.map((item) => (
          <li key={item.id} className="border-t border-[var(--line)] first:border-t-0">
            <a href={item.url} target="_blank" rel="noreferrer" className="tap-press flex min-h-[56px] items-center gap-3 px-3.5 py-2.5">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] font-medium text-[var(--ink)]">{item.filename ?? "attachment"}</span>
                <span className="block truncate text-[13px] text-[var(--ink-soft)]" suppressHydrationWarning>
                  {item.vehicleLabel} · {item.renterName ?? copy.vehicleFile} · {formatDateTime(item.uploadedAt, locale)}
                </span>
              </span>
              <span className="shrink-0 text-[13px] text-[var(--ink-soft)]">{formatSize(item.size)}</span>
            </a>
          </li>
        ))}
      </ul>
      <section className="overflow-hidden rounded-lg border border-[var(--line)] bg-white max-sm:hidden">
        <div className="grid grid-cols-[1.35fr_1.2fr_0.8fr_0.55fr] gap-2 border-b border-[var(--line)] bg-[var(--surface-muted)] px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--ink-soft)]">
          <span>{copy.file}</span>
          <span>{copy.order}</span>
          <span>{copy.uploaded}</span>
          <span />
        </div>
        <div className="divide-y divide-[var(--line)]">
          {items.map((item) => (
            <article key={item.id} className="grid grid-cols-[1.35fr_1.2fr_0.8fr_0.55fr] gap-2 px-3 py-2.5 text-[12px]">
              <div className="min-w-0">
                <p className="truncate font-semibold text-[var(--ink)]">{item.filename ?? "attachment"}</p>
                <p className="mt-0.5 text-[10.5px] text-[var(--ink-soft)]">{formatSize(item.size)}</p>
              </div>
              <div className="min-w-0 text-[var(--ink-soft)]">
                <p className="truncate font-semibold text-[var(--ink)]">{item.vehicleLabel}</p>
                <p className="truncate">{item.renterName ?? copy.vehicleFile}</p>
              </div>
              <p className="text-[var(--ink-soft)]" suppressHydrationWarning>
                {formatDateTime(item.uploadedAt, locale)}
              </p>
              <a href={item.url} target="_blank" rel="noreferrer" className="text-right text-[11px] font-semibold text-[var(--ink)]">
                {copy.open}
              </a>
            </article>
          ))}
        </div>
      </section>
      {more}
    </>
  );
}

/**
 * A lazy grid picture: the small WebP first, the original if the thumbnail
 * fails, so a grid never ends up with broken squares.
 */
function Thumb({ src, thumb, alt }: { src: string; thumb: string | null; alt: string }) {
  const [useOriginal, setUseOriginal] = useState(false);
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={thumb && !useOriginal ? thumb : src}
      alt={alt}
      className="h-full w-full bg-[var(--surface-muted)] object-cover"
      loading="lazy"
      decoding="async"
      // An image that failed before hydration attached onError.
      ref={(element) => {
        if (element?.complete && element.naturalWidth === 0 && thumb && !useOriginal) setUseOriginal(true);
      }}
      onError={() => {
        if (thumb && !useOriginal) setUseOriginal(true);
      }}
    />
  );
}

/**
 * A video's grid cell: a dark tile with a play badge. No <video> element,
 * so a page of clips downloads nothing until one is opened.
 */
function VideoTile() {
  return (
    <div className="flex h-full w-full items-center justify-center bg-[var(--ink)]">
      <div className="flex h-9 w-9 items-center justify-center rounded-full bg-white/20">
        <span className="ml-0.5 text-sm leading-none text-white">▶</span>
      </div>
    </div>
  );
}
