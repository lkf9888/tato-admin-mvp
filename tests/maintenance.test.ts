import assert from "node:assert/strict";
import { test } from "node:test";

import { NextRequest } from "next/server";

import { middleware } from "../middleware";

const KEY = "k".repeat(24);

type Init = NonNullable<ConstructorParameters<typeof NextRequest>[1]>;

async function run(state: string | undefined, url: string, init: Init & { cookie?: string } = {}) {
  const saved = { m: process.env.TATO_MAINTENANCE, k: process.env.TATO_MAINTENANCE_KEY };
  if (state) process.env.TATO_MAINTENANCE = state;
  else delete process.env.TATO_MAINTENANCE;
  process.env.TATO_MAINTENANCE_KEY = KEY;
  try {
    const { cookie, ...rest } = init;
    const headers = new Headers(rest.headers);
    if (cookie) headers.set("cookie", cookie);
    return await middleware(new NextRequest(new URL(url, "https://tatocar.co"), { ...rest, headers }));
  } finally {
    if (saved.m === undefined) delete process.env.TATO_MAINTENANCE;
    else process.env.TATO_MAINTENANCE = saved.m;
    if (saved.k === undefined) delete process.env.TATO_MAINTENANCE_KEY;
    else process.env.TATO_MAINTENANCE_KEY = saved.k;
  }
}

test("off: requests pass through", async () => {
  const response = await run(undefined, "/s/speedx");
  assert.notEqual(response.status, 503);
});

test("migrating: pages and API get 503, health passes", async () => {
  assert.equal((await run("migrating", "/s/speedx")).status, 503);
  const api = await run("migrating", "/api/stripe/webhook", { method: "POST" });
  assert.equal(api.status, 503);
  assert.equal(api.headers.get("retry-after"), "1800");
  assert.deepEqual(await api.json(), { error: "MAINTENANCE" });
  assert.notEqual((await run("migrating", "/api/health")).status, 503);
  // No unlocking while migrating, even with the key.
  assert.equal((await run("migrating", "/dashboard", { cookie: `tato-maintenance=${KEY}` })).status, 503);
});

test("verifying: only an unlocked browser gets through", async () => {
  assert.equal((await run("verifying", "/dashboard")).status, 503);
  assert.equal((await run("verifying", "/dashboard", { cookie: "tato-maintenance=wrong" })).status, 503);
  assert.notEqual((await run("verifying", "/dashboard", { cookie: `tato-maintenance=${KEY}` })).status, 503);

  const bad = await run("verifying", "/maintenance-unlock", { method: "POST", body: new URLSearchParams({ key: "nope" }) });
  assert.equal(bad.status, 503);
  const good = await run("verifying", "/maintenance-unlock", { method: "POST", body: new URLSearchParams({ key: KEY }) });
  assert.equal(good.status, 303);
  assert.match(good.headers.get("set-cookie") ?? "", /tato-maintenance=k{24}/);
});
