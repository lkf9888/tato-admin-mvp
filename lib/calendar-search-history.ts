/**
 * The calendar search box's recent searches: the last few a person settled
 * on, kept in this browser per workspace and member, so a shared computer
 * never shows one member's searches (guest names, phone numbers) to another.
 * Client-safe: no server imports.
 */

export const SEARCH_HISTORY_MAX = 5;
export const SEARCH_HISTORY_STORAGE_KEY = "tato:calendar-search-history:v1";
/** A browser rarely serves more than a few people; older scopes are dropped. */
const MAX_SCOPES = 8;

/** Newest first, case-insensitive de-dupe, at most five. Returns `history` itself when nothing changes. */
export function pushSearchHistory(history: string[], term: string): string[] {
  const text = term.trim().replace(/\s+/g, " ").slice(0, 80);
  if (text.length < 2) return history;
  if (history[0] === text) return history;
  const key = text.toLowerCase();
  return [text, ...history.filter((item) => item.toLowerCase() !== key)].slice(0, SEARCH_HISTORY_MAX);
}

export function removeSearchHistory(history: string[], term: string): string[] {
  return history.filter((item) => item !== term);
}

type Store = Record<string, string[]>;

/** The stored map of scope → searches; anything malformed reads as empty. */
export function parseSearchHistoryStore(raw: string | null): Store {
  try {
    const parsed = JSON.parse(raw ?? "null");
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const store: Store = {};
    for (const [scope, items] of Object.entries(parsed)) {
      if (!Array.isArray(items)) continue;
      store[scope] = items.filter((item): item is string => typeof item === "string").slice(0, SEARCH_HISTORY_MAX);
    }
    return store;
  } catch {
    return {};
  }
}

/** The store with `scope` set to `items`, moved to the end (newest), old scopes trimmed. */
export function withScopeHistory(store: Store, scope: string, items: string[]): Store {
  const next: Store = {};
  for (const [key, value] of Object.entries(store)) if (key !== scope) next[key] = value;
  if (items.length) next[scope] = items;
  const keys = Object.keys(next);
  for (const key of keys.slice(0, Math.max(0, keys.length - MAX_SCOPES))) delete next[key];
  return next;
}
