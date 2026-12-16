import assert from "node:assert/strict";
import { test } from "node:test";

import { textContains } from "../lib/db-text";

test("textContains is a plain contains on SQLite and adds mode on Postgres", () => {
  const saved = process.env.DATABASE_URL;
  try {
    process.env.DATABASE_URL = "file:./dev.db";
    assert.deepEqual(textContains("abc"), { contains: "abc" });
    assert.deepEqual(textContains("C:\\temp"), { contains: "C:\\temp" });
    process.env.DATABASE_URL = "postgresql://localhost:5432/tato_dev";
    assert.deepEqual(textContains("abc"), { contains: "abc", mode: "insensitive" });
    assert.deepEqual(textContains("C:\\temp"), { contains: "C:\\\\temp", mode: "insensitive" });
  } finally {
    process.env.DATABASE_URL = saved;
  }
});
