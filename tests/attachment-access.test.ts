import assert from "node:assert/strict";
import test from "node:test";

import { canOpenAttachmentFile, canOpenPath } from "../lib/access";

const member = (pages: string[], vehicleScope: string | null = null) => ({
  role: "ADMIN",
  pageAccess: JSON.stringify(pages),
  vehicleScope,
});

test("a member with only the documents page can list and open its files", () => {
  const docs = member(["/documents"]);
  assert.equal(canOpenPath(docs, "/api/exports/attachments/document"), true);
  assert.equal(canOpenPath(docs, "/api/attachments/document"), true);
  assert.equal(canOpenPath(docs, "/api/orders/o1/attachments/file"), true);
  assert.equal(canOpenPath(docs, "/api/vehicles/v1/attachments/file"), true);
  // ...but not the photos page's lists, nor the trip itself.
  assert.equal(canOpenPath(docs, "/api/exports/attachments"), false);
  assert.equal(canOpenPath(docs, "/api/attachments/photo"), false);
  assert.equal(canOpenPath(docs, "/api/orders/o1"), false);
  assert.equal(canOpenPath(docs, "/api/orders/o1/attachments"), false);
});

test("a member with only the photos page can open files but not the documents list", () => {
  const photos = member(["/photos"]);
  assert.equal(canOpenPath(photos, "/api/exports/attachments"), true);
  assert.equal(canOpenPath(photos, "/api/vehicles/v1/attachments/file"), true);
  assert.equal(canOpenPath(photos, "/api/exports/attachments/document"), false);
});

test("a member with neither page cannot open attachment files", () => {
  assert.equal(canOpenPath(member(["/calendar"]), "/api/orders/o1/attachments/file"), false);
});

test("a car-limited documents member keeps the per-car check on files", () => {
  const limited = member(["/documents"], JSON.stringify(["v1"]));
  assert.equal(canOpenPath(limited, "/api/exports/attachments/document"), true);
  assert.equal(canOpenPath(limited, "/api/vehicles/v1/attachments/file"), true);
});

test("a file opens through its trip or car page, or the page for its own kind", () => {
  assert.equal(canOpenAttachmentFile(member(["/documents"]), "/orders", "document"), true);
  assert.equal(canOpenAttachmentFile(member(["/documents"]), "/orders", "photo"), false);
  assert.equal(canOpenAttachmentFile(member(["/photos"]), "/vehicles", "document"), false);
  assert.equal(canOpenAttachmentFile(member(["/photos"]), "/vehicles", "photo"), true);
  assert.equal(canOpenAttachmentFile(member(["/orders"]), "/orders", "document"), true);
  assert.equal(canOpenAttachmentFile(member(["/orders"]), "/vehicles", "document"), false);
});
