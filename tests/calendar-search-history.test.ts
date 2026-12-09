import assert from "node:assert/strict";
import test from "node:test";

import {
  SEARCH_HISTORY_MAX,
  parseSearchHistoryStore,
  pushSearchHistory,
  removeSearchHistory,
  withScopeHistory,
} from "../lib/calendar-search-history";

test("a search goes to the front, once, case-insensitively", () => {
  assert.deepEqual(pushSearchHistory(["Tesla", "John"], "john"), ["john", "Tesla"]);
  assert.deepEqual(pushSearchHistory([], "  Model   Y "), ["Model Y"]);
});

test("one letter and repeats change nothing", () => {
  const history = ["Tesla"];
  assert.equal(pushSearchHistory(history, "a"), history);
  assert.equal(pushSearchHistory(history, " Tesla "), history);
});

test("at most five are kept", () => {
  let history: string[] = [];
  for (const term of ["aa", "bb", "cc", "dd", "ee", "ff"]) history = pushSearchHistory(history, term);
  assert.equal(history.length, SEARCH_HISTORY_MAX);
  assert.deepEqual(history, ["ff", "ee", "dd", "cc", "bb"]);
});

test("one search can be removed", () => {
  assert.deepEqual(removeSearchHistory(["aa", "bb"], "aa"), ["bb"]);
});

test("each workspace member has their own list, and a malformed store reads as empty", () => {
  const store = withScopeHistory(withScopeHistory({}, "w1:u1", ["aa"]), "w1:u2", ["bb"]);
  assert.deepEqual(store["w1:u1"], ["aa"]);
  assert.deepEqual(store["w1:u2"], ["bb"]);
  assert.deepEqual(parseSearchHistoryStore(JSON.stringify(store)), store);
  assert.deepEqual(parseSearchHistoryStore("{oops"), {});
  assert.deepEqual(parseSearchHistoryStore(JSON.stringify(["aa"])), {});
  assert.deepEqual(parseSearchHistoryStore(JSON.stringify({ s: [1, "aa"] })), { s: ["aa"] });
});

test("only the newest eight scopes are kept, and an emptied list is dropped", () => {
  let store = {};
  for (let i = 0; i < 10; i += 1) store = withScopeHistory(store, `s${i}`, ["aa"]);
  assert.deepEqual(Object.keys(store), ["s2", "s3", "s4", "s5", "s6", "s7", "s8", "s9"]);
  assert.equal("s9" in withScopeHistory(store, "s9", []), false);
});
