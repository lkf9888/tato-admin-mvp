import assert from "node:assert/strict";
import test, { after, before } from "node:test";

import * as catalogue from "../app/api/agent/route";
import * as entry from "../app/api/agent/memory/[id]/route";
import * as context from "../app/api/agent/memory/context/route";
import * as proposals from "../app/api/agent/memory/proposals/route";
import * as library from "../app/api/agent/memory/route";
import * as old from "../app/api/agent/message-templates/route";
import { createAgentToken, type AgentScope } from "../lib/agent-auth";
import { switchToLegacy, switchToMemory } from "../lib/memory-migrate";
import { loadKnowledge, saveKnowledge } from "../lib/message-knowledge-server";
import { prisma } from "../lib/prisma";

// What a token may do to what guests are told, asked of the real routes.
// Needs the test database, as tests/memory-migrate.test.ts does.
const enabled = Boolean(process.env.MEMORY_TEST_DB) && /@(localhost|127\.0\.0\.1)[:/]/.test(process.env.DATABASE_URL ?? "");
const db = (name: string, run: () => Promise<void>) => test(name, { skip: !enabled }, run);

const ws = `memapi-${process.pid}-${Date.now()}`;
const tokens: Record<string, string> = {};
const fields = (over: Record<string, unknown> = {}) => ({ scope: "fleet", kind: "fact", title: "停车", content: "停在 P3。", ...over });

async function call(
  handler: (request: Request, extra: never) => Promise<Response>,
  who: string,
  method: string,
  path = "",
  body?: unknown,
  id?: string,
) {
  const response = await handler(
    new Request(`http://localhost/api/agent${path}`, {
      method,
      headers: { authorization: `Bearer ${tokens[who] ?? who}`, "content-type": "application/json" },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }),
    { params: Promise.resolve({ id }) } as never,
  );
  return { status: response.status, body: await response.json() };
}
const active = async () => (await loadKnowledge(ws)).map((item) => item.label).sort();

before(async () => {
  if (!enabled) return;
  for (const id of [ws, `${ws}-other`]) await prisma.workspace.create({ data: { id, slug: id, name: id } });
  await prisma.vehicle.create({
    data: { id: `${ws}-car`, workspaceId: ws, plateNumber: ws, nickname: "t", brand: "Toyota", model: "Sienna", year: 2022 },
  });
  const make = async (name: string, scopes: AgentScope[], workspaceId = ws) => {
    tokens[name] = (await createAgentToken({ workspaceId, name, scopes, createdBy: "test" })).token;
  };
  await make("read", ["read"]);
  await make("templates", ["read", "templates:write"]);
  await make("propose", ["read", "memory:propose"]);
  await make("write", ["read", "memory:write"]);
  await make("other", ["read", "memory:write"], `${ws}-other`);
  await saveKnowledge(ws, {
    label: "加油", content: "加 87 号。", kind: "fact", triggers: [], vehicleIds: null, stages: null, locations: null, locationRole: null, validUntil: null, aiEnabled: true,
  });
});
after(async () => {
  if (!enabled) return;
  for (const id of [ws, `${ws}-other`]) await prisma.workspace.delete({ where: { id } });
  await prisma.$disconnect();
});

db("before the switch the new endpoints are closed and the old ones say nothing of leaving", async () => {
  for (const [handler, method, path] of [[library.GET, "GET", "/memory"], [context.GET, "GET", "/memory/context"]] as const) {
    assert.equal((await call(handler, "read", method, path)).status, 409);
  }
  assert.equal((await call(library.POST, "write", "POST", "/memory", { fields: fields(), ownerSaid: "记下来" })).status, 409);
  assert.equal((await call(old.GET, "read", "GET", "/message-templates")).body.deprecated, undefined);
  const paths = (await call(catalogue.GET, "write", "GET")).body.writeEndpoints?.map((item: { path: string }) => item.path) ?? [];
  assert.ok(!paths.some((path: string) => path.includes("/memory")));
  await switchToMemory(ws, "test");
});

db("a token only suggests unless it may write and brings the owner's words", async () => {
  const body = { action: "create", fields: fields() };
  assert.equal((await call(proposals.POST, "nonsense", "POST", "", body)).status, 401);
  assert.equal((await call(proposals.POST, "read", "POST", "", body)).status, 401);
  assert.equal((await call(library.POST, "propose", "POST", "", { fields: fields(), ownerSaid: "记下来" })).status, 401);
  assert.equal((await call(library.POST, "templates", "POST", "", { fields: fields(), ownerSaid: "记下来" })).status, 401);

  const first = await call(proposals.POST, "propose", "POST", "", body);
  const again = await call(proposals.POST, "templates", "POST", "", body);
  assert.deepEqual([first.status, again.status, again.body.item.id], [202, 202, first.body.item.id]);
  const bare = await call(library.POST, "write", "POST", "", { fields: fields({ title: "儿童座椅" }) });
  assert.deepEqual([bare.status, bare.body.item.status], [202, "pending"]);
  assert.deepEqual(await active(), ["加油"]);

  const said = await call(library.POST, "write", "POST", "", { fields: fields({ title: "冬胎" }), ownerSaid: "冬胎的事记一下" });
  assert.deepEqual([said.status, said.body.item.status], [200, "active"]);
  assert.deepEqual(await active(), ["冬胎", "加油"].sort());
  const { history } = (await call(entry.GET, "read", "GET", "", undefined, said.body.item.id)).body;
  assert.deepEqual([history[0].actor, history[0].ownerSaid], ["agent:write", "冬胎的事记一下"]);
});

db("changing, deleting and confirming need the owner's words and the version last read", async () => {
  const target = (await loadKnowledge(ws)).find((item) => item.label === "加油")!;
  const act = (who: string, body: unknown, id = target.id) => call(entry.POST, who, "POST", "", body, id);
  assert.equal((await act("write", { action: "delete", expectedVersion: 1 })).body.error, "OWNER_WORDS_REQUIRED");
  assert.equal((await act("propose", { action: "delete", expectedVersion: 1, ownerSaid: "删掉" })).status, 401);
  assert.equal((await act("write", { action: "delete", expectedVersion: 9, ownerSaid: "删掉" })).status, 409);
  assert.equal((await act("other", { action: "delete", expectedVersion: 1, ownerSaid: "删掉" })).status, 409);
  await switchToMemory(`${ws}-other`, "test");
  assert.equal((await act("other", { action: "delete", expectedVersion: 1, ownerSaid: "删掉" })).status, 404);
  assert.equal((await call(entry.GET, "other", "GET", "", undefined, target.id)).status, 404);
  const pending = (await call(library.GET, "read", "GET", "/memory?status=pending")).body.data;
  assert.equal((await act("write", { action: "confirm", expectedVersion: 1 }, pending[0].id)).status, 403);
  assert.deepEqual((await call(library.GET, "other", "GET", "/memory?status=pending")).body.data, []);
  const changed = await act("write", { action: "update", expectedVersion: 1, fields: fields({ title: "加油", content: "加 91 号。" }), ownerSaid: "改成 91" });
  assert.deepEqual([changed.status, changed.body.item.version, changed.body.item.content], [200, 2, "加 91 号。"]);
});

db("a misspelt or missing limit, another shop's car and a code are refused", async () => {
  const post = async (over: Record<string, unknown>) => (await call(proposals.POST, "propose", "POST", "", { action: "create", fields: fields(over) })).body.error;
  assert.equal(await post({ vehicles: ["x"] }), "VALIDATION_ERROR");
  assert.equal(await post({ scope: undefined }), "VALIDATION_ERROR");
  assert.equal(await post({ scope: "vehicles", vehicleIds: ["someone-elses"] }), "VEHICLE_NOT_FOUND");
  assert.match(await post({ content: "Lockbox code is 4471" }), /SECRET|CODE/);
});

db("the old endpoints read as before, name their end and only suggest", async () => {
  const read = await call(old.GET, "templates", "GET", "/message-templates");
  assert.deepEqual(read.body.data.map((item: { label: string }) => item.label).sort(), await active());
  assert.match(read.body.deprecated.stopsAfter, /^\d{4}-\d\d-\d\d$/);
  const saved = await call(old.POST, "templates", "POST", "", { label: "洗车", content: "不用洗。", kind: "fact" });
  const removed = await call(old.DELETE, "templates", "DELETE", "", { id: read.body.data[0].id });
  assert.deepEqual([saved.status, removed.status], [202, 202]);
  assert.equal((await active()).length, read.body.data.length);
  assert.ok((await prisma.memorySetting.findUniqueOrThrow({ where: { workspaceId: ws } })).oldApiUsedAt);
});

db("internal, car-only and waiting entries never reach a reply for an unknown car", async () => {
  const add = (over: Record<string, unknown>) => call(library.POST, "write", "POST", "", { fields: fields(over), ownerSaid: "记下来" });
  assert.equal((await add({ title: "内部", audience: "internal" })).status, 200);
  assert.equal((await add({ title: "单车", scope: "vehicles", vehicleIds: [`${ws}-car`] })).status, 200);
  const titles = async (query: string) =>
    (await call(context.GET, "read", "GET", `/memory/context?stage=during${query}`)).body.data.map((item: { title: string }) => item.title).sort();
  assert.deepEqual(await titles(""), ["冬胎", "加油"].sort());
  assert.deepEqual(await titles(`&vehicleId=${ws}-car`), ["冬胎", "加油", "单车"].sort());
});

db("the old read gives only what may be used; what a trip's notes hold of codes and phones stays here", async () => {
  const add = (over: Record<string, unknown>) => call(library.POST, "write", "POST", "", { fields: fields(over), ownerSaid: "记下来" });
  assert.equal((await add({ title: "停用", aiEnabled: false })).status, 200);
  assert.equal((await add({ title: "过期", validUntil: "2020-01-01T00:00:00Z" })).status, 200);
  assert.equal((await add({ title: "交接", kind: "reply", content: "{{handover_note}} {{pickup_spot}}" })).status, 200);
  const listed = (await call(old.GET, "read", "GET", "/message-templates")).body.data.map((item: { label: string }) => item.label);
  for (const label of ["停用", "过期", "内部"]) assert.ok(!listed.includes(label), label);

  await prisma.vehicle.update({ where: { id: `${ws}-car` }, data: { pickupPassword: "8812" } });
  await prisma.order.create({
    data: {
      workspaceId: ws, vehicleId: `${ws}-car`, source: "turo", status: "booked", externalOrderId: `${ws}-r`, renterName: "Sam", totalPrice: 1, createdBy: "test",
      pickupDatetime: new Date(Date.now() - 3_600_000), returnDatetime: new Date(Date.now() + 3_600_000),
      handoverNote: "Box on the rear wheel, opens with 88-12. Lockbox code: 44-71. Guest 604/555/0123.", pickupSpot: "P3",
    },
  });
  for (const handler of [context.GET, old.GET]) {
    const { status, body } = await call(handler, "read", "GET", `/x?reservationId=${ws}-r&q=where`);
    assert.equal(status, 200);
    const text = JSON.stringify(body);
    assert.ok(text.includes("Box on the rear wheel") && text.includes("P3"));
    for (const secret of ["88-12", "44-71", "604/555/0123"]) assert.ok(!text.includes(secret), secret);
  }
});

db("putting an entry back needs the version read, and nothing is read once the workspace leaves Memory", async () => {
  const made = await call(library.POST, "write", "POST", "", { fields: fields({ title: "雪链" }), ownerSaid: "记下来" });
  const { id } = made.body.item;
  const act = (body: unknown) => call(entry.POST, "write", "POST", "", body, id);
  assert.equal((await act({ action: "delete", expectedVersion: 1, ownerSaid: "删掉" })).status, 200);
  assert.equal((await act({ action: "restore", ownerSaid: "放回来" })).status, 400);
  assert.equal((await act({ action: "restore", expectedVersion: 1, ownerSaid: "放回来" })).status, 409);
  assert.equal((await act({ action: "restore", expectedVersion: 2, ownerSaid: "放回来" })).status, 200);
  await switchToLegacy(ws, "test", { acceptLoss: true });
  assert.equal((await call(entry.GET, "read", "GET", "", undefined, id)).status, 409);
});

db("a token that may not read is not shown the entry its suggestion is about", async () => {
  await switchToMemory(ws, "test");
  tokens.blind = (await createAgentToken({ workspaceId: ws, name: "blind", scopes: ["memory:propose"], createdBy: "test" })).token;
  const target = (await loadKnowledge(ws))[0];
  const asked = await call(proposals.POST, "blind", "POST", "/memory/proposals", { action: "delete", targetId: target.id, reason: "旧了" });
  assert.equal(asked.status, 202);
  assert.deepEqual(Object.keys(asked.body.item).sort(), ["id", "status"]);
  assert.ok(!JSON.stringify(asked.body).includes(target.content));
});
