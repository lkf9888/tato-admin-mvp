"use client";

import { X } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";

import {
  SEARCH_HISTORY_STORAGE_KEY,
  parseSearchHistoryStore,
  pushSearchHistory,
  removeSearchHistory,
  withScopeHistory,
} from "@/lib/calendar-search-history";
import { SEARCH_FIELD_PROPS } from "@/lib/search-field-props";

export type CalendarSearchHistory = {
  items: string[];
  record: (term: string) => void;
  remove: (term: string) => void;
};

/**
 * The recent searches of one workspace member in this browser. `scope` is
 * null on views that keep none (the public share view).
 */
export function useCalendarSearchHistory(scope: string | null): CalendarSearchHistory {
  const [items, setItems] = useState<string[]>([]);
  const itemsRef = useRef<string[]>([]);

  // Read after mount: never another scope's terms, never on the server.
  useEffect(() => {
    let next: string[] = [];
    try {
      if (scope) next = parseSearchHistoryStore(localStorage.getItem(SEARCH_HISTORY_STORAGE_KEY))[scope] ?? [];
    } catch {
      // Storage blocked: the list lives for this visit only.
    }
    itemsRef.current = next;
    setItems(next);
  }, [scope]);

  const save = useCallback(
    (next: string[]) => {
      if (!scope || next === itemsRef.current) return;
      itemsRef.current = next;
      setItems(next);
      try {
        const store = parseSearchHistoryStore(localStorage.getItem(SEARCH_HISTORY_STORAGE_KEY));
        localStorage.setItem(SEARCH_HISTORY_STORAGE_KEY, JSON.stringify(withScopeHistory(store, scope, next)));
      } catch {
        // Private mode or a full store: the list still works for this visit.
      }
    },
    [scope],
  );

  const record = useCallback((term: string) => save(pushSearchHistory(itemsRef.current, term)), [save]);
  const remove = useCallback((term: string) => save(removeSearchHistory(itemsRef.current, term)), [save]);
  return { items, record, remove };
}

/**
 * The calendar's search input with its recent searches: focusing it lists
 * the last five, each one a click to search again or × to forget. A search
 * is remembered when the person settles on it -- Enter, or leaving the box.
 */
export function CalendarSearchField({
  value,
  onChange,
  placeholder,
  ariaLabel,
  className,
  history,
  labels,
  autoFocus,
  onEnter,
  inlineMenu = false,
}: {
  value: string;
  onChange: (next: string) => void;
  placeholder: string;
  ariaLabel: string;
  className: string;
  history: CalendarSearchHistory;
  labels: { recent: string; remove: string };
  autoFocus?: boolean;
  /** After Enter has recorded the search (the phone sheet closes itself). */
  onEnter?: () => void;
  /** List the searches under the box in the flow instead of floating over
   *  the page: the phone's bottom sheet would push a floating list off-screen. */
  inlineMenu?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const showMenu = open && history.items.length > 0;

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape") setOpen(false);
    if (event.key === "Enter") {
      history.record(value);
      setOpen(false);
      onEnter?.();
    }
  }

  return (
    <div
      className="relative w-full min-w-0"
      // Close when focus leaves the whole field, not just the input: Tab
      // moves on into the list and its × buttons.
      onBlur={(event) => {
        if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
        history.record(value);
        setOpen(false);
      }}
    >
      <input
        type="search"
        {...SEARCH_FIELD_PROPS}
        aria-label={ariaLabel}
        autoFocus={autoFocus}
        value={value}
        onChange={(event) => {
          onChange(event.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        onKeyDown={onKeyDown}
        placeholder={placeholder}
        className={className}
      />
      {showMenu ? (
        <div
          className={
            inlineMenu
              ? "mt-2 overflow-hidden rounded-lg border border-[var(--line)] bg-white py-1 text-[14px]"
              : "absolute left-0 right-0 top-full z-40 mt-1 overflow-hidden rounded-lg border border-[var(--line)] bg-white py-1 text-[12px] shadow-lg"
          }
          // Keep focus in the input, so a click on a row lands before blur closes the list.
          onMouseDown={(event) => event.preventDefault()}
        >
          <p className="px-3 py-1 text-[10.5px] font-semibold text-[var(--ink-soft)]">{labels.recent}</p>
          {history.items.map((term) => (
            <div key={term} className="flex items-center hover:bg-[var(--surface-muted)]">
              <button
                type="button"
                className="min-w-0 flex-1 truncate px-3 py-1.5 text-left text-[var(--ink)]"
                onClick={() => {
                  onChange(term);
                  history.record(term);
                  setOpen(false);
                }}
              >
                {term}
              </button>
              <button
                type="button"
                aria-label={`${labels.remove}: ${term}`}
                className="px-3 py-1.5 text-[var(--ink-soft)] hover:text-[var(--ink)]"
                onClick={() => history.remove(term)}
              >
                <X className="h-3.5 w-3.5" aria-hidden />
              </button>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
