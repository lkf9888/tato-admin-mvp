import assert from "node:assert/strict";
import test from "node:test";

import { OFFLINE_ORDER_DEDUPE_MS, isRepeatOfflineOrder, serializeOfflineOrderCreate } from "../lib/offline-order-dedupe";

const now = new Date("2026-12-08T10:00:00Z");
const trip = {
  vehicleId: "v1",
  renterName: "Li Wei",
  pickupDatetime: new Date("2026-12-10T17:00:00Z"),
  returnDatetime: new Date("2026-12-12T17:00:00Z"),
};

test("the same car, renter and dates moments later is a repeat", () => {
  assert.equal(isRepeatOfflineOrder({ ...trip, createdAt: new Date(now.getTime() - 800) }, { ...trip, renterName: " li  wei " }, now), true);
});

test("the same trip typed with a different phone, price or contract is a new trip", () => {
  const recent = { ...trip, renterPhone: "604", totalPrice: 300, contractNumber: null, createdAt: new Date(now.getTime() - 800) };
  assert.equal(isRepeatOfflineOrder(recent, { ...trip, renterPhone: "604", totalPrice: 300, contractNumber: "" }, now), true);
  assert.equal(isRepeatOfflineOrder(recent, { ...trip, renterPhone: "778", totalPrice: 300 }, now), false);
  assert.equal(isRepeatOfflineOrder(recent, { ...trip, renterPhone: "604", totalPrice: 320 }, now), false);
  assert.equal(isRepeatOfflineOrder(recent, { ...trip, renterPhone: "604", totalPrice: 300, contractNumber: "C-1" }, now), false);
});

test("a fuller trip from the orders page is not a repeat of a bare one from the calendar", () => {
  const fromOrdersPage = { ...trip, totalPrice: 300, contractNumber: "C-1", depositAmount: 500, createdAt: new Date(now.getTime() - 800) };
  assert.equal(isRepeatOfflineOrder(fromOrdersPage, { ...trip, totalPrice: 300, renterPhone: null }, now), false);
});

test("anything different, or older than the window, is a new trip", () => {
  const recent = { ...trip, createdAt: new Date(now.getTime() - 800) };
  assert.equal(isRepeatOfflineOrder(recent, { ...trip, vehicleId: "v2" }, now), false);
  assert.equal(isRepeatOfflineOrder(recent, { ...trip, renterName: "Wang" }, now), false);
  assert.equal(isRepeatOfflineOrder(recent, { ...trip, returnDatetime: new Date("2026-12-13T17:00:00Z") }, now), false);
  assert.equal(
    isRepeatOfflineOrder({ ...trip, createdAt: new Date(now.getTime() - OFFLINE_ORDER_DEDUPE_MS - 1) }, trip, now),
    false,
  );
});

test("creates for one workspace run one at a time", async () => {
  const log: string[] = [];
  const slow = (name: string, ms: number) => async () => {
    log.push(`${name} start`);
    await new Promise((resolve) => setTimeout(resolve, ms));
    log.push(`${name} end`);
    return name;
  };
  const results = await Promise.all([
    serializeOfflineOrderCreate("w1", slow("a", 20)),
    serializeOfflineOrderCreate("w1", slow("b", 1)),
  ]);
  assert.deepEqual(results, ["a", "b"]);
  assert.deepEqual(log, ["a start", "a end", "b start", "b end"]);
});

test("a failed create does not block the next one", async () => {
  await assert.rejects(serializeOfflineOrderCreate("w2", async () => Promise.reject(new Error("boom"))));
  assert.equal(await serializeOfflineOrderCreate("w2", async () => "ok"), "ok");
});
