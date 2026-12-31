import assert from "node:assert/strict";
import test, { after, before } from "node:test";

import { listAssistantMemory } from "../lib/assistant-memory";
import {
  applyMigration, compareWorkspace, MigrationBlocked, planMigration, switchToLegacy, switchToMemory,
} from "../lib/memory-migrate";
import {
  confirmMemory, createMemory, deleteMemory, fieldsOf, proposeMemory, restoreMemory, revertMemory, updateMemory, withLibraryLock,
} from "../lib/memory-server";
import { deleteKnowledge, findKnowledge, loadKnowledge, proposeKnowledge, saveKnowledge, type KnowledgeInput } from "../lib/message-knowledge-server";
import { suggestBase } from "../lib/memory-base-server";
import { listGroups, retireGroup, saveGroup } from "../lib/memory-items";
import { claimRuleSend, listDueMessages, saveMessageRule } from "../lib/message-rules";
import { getOrderPickupInfo, saveOrderPickupInfo } from "../lib/order-pickup-info";
import { prisma } from "../lib/prisma";

// Runs against a real Postgres: the move is transactions, constraints and
// cascades, none of which a stand-in would test. Each run makes and removes
// its own workspace. MEMORY_TEST_DB says the database is a test one.
const enabled = Boolean(process.env.MEMORY_TEST_DB) && /@(localhost|127\.0\.0\.1)[:/]/.test(process.env.DATABASE_URL ?? "");
const db = (name: string, run: () => Promise<void>) => test(name, { skip: !enabled }, run);

const ws = `memtest-${process.pid}-${Date.now()}`;
const car = (n: number) => `${ws}-car${n}`;
const owner = { name: "Kevin", source: "owner" as const };
const form = (over: Partial<KnowledgeInput> = {}): KnowledgeInput => ({
  label: "停车", content: "停在 P3。", kind: "fact", triggers: ["where to park"], vehicleIds: null, stages: null, locations: null,
  locationRole: null, validUntil: null, aiEnabled: true, ...over,
});
/** The old form on Memory: what an agent on the old endpoint suggests, and
 *  the owner then confirms. */
const saveOnMemory = async (input: KnowledgeInput) => {
  const proposed = await proposeKnowledge(ws, { action: "save", input }, { name: "agent:x", source: "agent" });
  assert.ok(proposed, "the workspace is on Memory");
  if (!proposed.ok) return proposed;
  return withLibraryLock(ws, (tx) => confirmMemory(tx, ws, proposed.memory.id, owner));
};
const dropOnMemory = (id: string) => withLibraryLock(ws, (tx) => deleteMemory(tx, ws, id, owner));
const ids = async () => (await loadKnowledge(ws)).map((entry) => entry.id).sort();
const reset = async () => {
  await prisma.memory.deleteMany({ where: { workspaceId: ws } });
  await prisma.memorySetting.deleteMany({ where: { workspaceId: ws } });
  await prisma.messageTemplate.deleteMany({ where: { workspaceId: ws } });
  await prisma.assistantMemory.deleteMany({ where: { workspaceId: ws } });
  await prisma.vehicleReplyKnowledge.deleteMany({ where: { workspaceId: ws } });
};
/** One of every shape the old table holds. */
const seed = async () => {
  await reset();
  await saveKnowledge(ws, form({ label: "全车队" }));
  await saveKnowledge(ws, form({ label: "单车", vehicleIds: [car(1)] }));
  await saveKnowledge(ws, form({ label: "两车", vehicleIds: [car(1), car(2)], stages: ["during"], kind: "rule" }));
  await saveKnowledge(ws, form({ label: "YVR", kind: "reply", content: "Hi {{guest}} {{pickup_code}}", locations: ["YVR"], locationRole: "pickup" }));
  await saveKnowledge(ws, form({ label: "两头", locations: ["YVR"], validUntil: "2030-01-01T00:00:00Z", aiEnabled: false }));
  await prisma.messageTemplate.create({ data: { workspaceId: ws, label: "旧单车", content: "x", vehicleId: car(3) } });
  await prisma.assistantMemory.create({ data: { workspaceId: ws, content: "回复要短" } });
  await prisma.vehicleReplyKnowledge.create({ data: { workspaceId: ws, vehicleId: car(2), content: "充电线在后备箱" } });
};
const blocked = (code: string) => (error: unknown) => error instanceof MigrationBlocked && error.code === code;

before(async () => {
  if (!enabled) return;
  await prisma.workspace.create({ data: { id: ws, slug: ws, name: ws } });
  for (const n of [1, 2, 3]) {
    await prisma.vehicle.create({
      data: { id: car(n), workspaceId: ws, plateNumber: car(n), nickname: "t", brand: "Toyota", model: n === 3 ? "Corolla" : "Sienna", year: 2022 },
    });
  }
  await prisma.order.create({
    data: {
      workspaceId: ws, vehicleId: car(1), source: "turo", status: "booked", renterName: "Sam", renterPhone: "+1 (604) 555-0142",
      pickupDatetime: new Date(), returnDatetime: new Date(Date.now() + 86_400_000), pickupLocation: "YVR Airport", returnLocation: "Office",
      createdBy: "test",
    } as never,
  });
});
after(async () => {
  if (!enabled) return;
  await reset();
  await prisma.order.deleteMany({ where: { workspaceId: ws } });
  await prisma.vehicle.deleteMany({ where: { workspaceId: ws } });
  await prisma.workspace.delete({ where: { id: ws } });
  await prisma.$disconnect();
});

db("planning writes nothing, applying copies everything once and keeps the ids", async () => {
  await seed();
  const old = await ids();
  assert.equal((await planMigration(ws)).created, 8);
  assert.equal(await prisma.memory.count({ where: { workspaceId: ws } }), 0);
  assert.equal((await applyMigration(ws)).created, 8);
  const again = await applyMigration(ws);
  assert.deepEqual([again.created, again.updated, again.deleted, again.unchanged], [0, 0, 0, 8]);
  const compared = await compareWorkspace(ws);
  assert.deepEqual(compared.differences, []);
  assert.equal(compared.scenarios, 4 * 4 * 2);
  await switchToMemory(ws, "test");
  const now = await ids();
  assert.ok(old.every((id) => now.includes(id)));
  assert.equal(now.length, 8);
  assert.deepEqual(await listAssistantMemory(ws), []);
});

db("an edit or a delete in the old library after copying is brought over by the switch", async () => {
  await seed();
  await applyMigration(ws);
  const entries = await loadKnowledge(ws);
  const [fleet, single] = ["全车队", "单车"].map((label) => entries.find((entry) => entry.label === label)!);
  await saveKnowledge(ws, form({ id: fleet.id, label: "全车队", content: "改过" }));
  await deleteKnowledge(ws, single.id);
  assert.ok((await compareWorkspace(ws)).differences.length > 0);
  const { copied } = await switchToMemory(ws, "test");
  assert.deepEqual([copied.updated, copied.deleted], [1, 1]);
  assert.equal((await loadKnowledge(ws)).find((entry) => entry.id === fleet.id)?.content, "改过");
  assert.ok(!(await ids()).includes(single.id));
});

db("a difference or an unreadable limit stops the switch and leaves the old library in place", async () => {
  await seed();
  await prisma.messageTemplate.create({ data: { workspaceId: ws, label: "坏", content: "x", vehicleIds: "{oops" } });
  await assert.rejects(() => switchToMemory(ws, "test"), blocked("BLOCKING_PROBLEMS"));
  assert.equal(await prisma.memory.count({ where: { workspaceId: ws } }), 0);
  await prisma.messageTemplate.deleteMany({ where: { workspaceId: ws, label: "坏" } });
  await prisma.messageTemplate.create({ data: { workspaceId: ws, label: "码", content: "Lockbox code: 4471" } });
  await assert.rejects(() => switchToMemory(ws, "test"), blocked("BLOCKING_PROBLEMS"));
  assert.equal(await prisma.memorySetting.count({ where: { workspaceId: ws } }), 0);
});

db("going back shows every edit the old library can hold, and widens nothing", async () => {
  await seed();
  await switchToMemory(ws, "test");
  const entries = await loadKnowledge(ws);
  const of = (label: string) => entries.find((entry) => entry.label === label)!;
  await saveOnMemory(form({ id: of("全车队").id, label: "全车队", content: "新文字" }));
  await dropOnMemory(of("YVR").id);
  const added = await saveOnMemory(form({ label: "新加", vehicleIds: [car(2)] }));
  assert.ok(added.ok);
  // Made internal, then a group: neither has a form in the old table.
  const group = await prisma.vehicleGroup.create({ data: { workspaceId: ws, name: "Sienna", brand: "Toyota", model: "Sienna" } });
  await withLibraryLock(ws, async (tx) => {
    const rows = await tx.memory.findMany({ where: { workspaceId: ws }, include: { vehicles: true, group: { include: { members: true } } } });
    const single = rows.find((item) => item.title === "单车")!;
    const both = rows.find((item) => item.title === "两车")!;
    assert.ok((await updateMemory(tx, ws, single.id, { ...fieldsOf(single), audience: "internal" }, owner)).ok);
    assert.ok((await updateMemory(tx, ws, both.id, { ...fieldsOf(both), scope: "group", groupId: group.id, vehicleIds: [] }, owner)).ok);
  });
  const grouped = (await loadKnowledge(ws)).find((entry) => entry.label === "两车")!;
  assert.deepEqual([...grouped.vehicleIds!].sort(), [car(1), car(2)]);

  // It would drop two entries from view, so somebody has to say so.
  await assert.rejects(() => switchToLegacy(ws, "test"), blocked("WOULD_CHANGE"));
  await switchToLegacy(ws, "test", { acceptLoss: true });
  const back = await loadKnowledge(ws);
  assert.deepEqual(back.map((entry) => entry.label).sort(), ["全车队", "旧单车", "两头", "新加"].sort());
  assert.equal(back.find((entry) => entry.label === "全车队")?.content, "新文字");
  assert.deepEqual(back.find((entry) => entry.label === "新加")?.vehicleIds, [car(2)]);
  assert.equal((await listAssistantMemory(ws)).length, 1);

  // And forward again: what only Memory could say is still there.
  await switchToMemory(ws, "test");
  const forward = await loadKnowledge(ws);
  assert.equal(forward.find((entry) => entry.label === "两车")?.groupName, "Sienna");
  assert.equal(forward.find((entry) => entry.label === "单车")?.audience, "internal");
});

db("an entry keeps its versions; any one, and a deleted one, can be put back", async () => {
  await seed();
  await switchToMemory(ws, "test");
  const { id } = (await loadKnowledge(ws)).find((entry) => entry.label === "全车队")!;
  await saveOnMemory(form({ id, label: "全车队", content: "第二版" }));
  await withLibraryLock(ws, async (tx) => {
    assert.equal((await updateMemory(tx, ws, id, fieldsOf((await tx.memory.findUniqueOrThrow({ where: { id }, include: { vehicles: true, group: { include: { members: true } } } }))), owner, { expectedVersion: 1 })).ok, false);
    // Read at version 1, changed since: neither way back may write over it.
    assert.deepEqual(await revertMemory(tx, ws, id, 1, owner, { expectedVersion: 1 }), { ok: false, error: "VERSION_CONFLICT" });
    assert.ok((await revertMemory(tx, ws, id, 1, owner, { expectedVersion: 2 })).ok);
    assert.ok((await deleteMemory(tx, ws, id, owner)).ok);
  });
  assert.equal((await findKnowledge(ws, [id])).entries.length, 0);
  assert.equal(await prisma.messageTemplate.count({ where: { id } }), 0);
  await withLibraryLock(ws, async (tx) =>
    assert.deepEqual(await restoreMemory(tx, ws, id, owner, { expectedVersion: 3 }), { ok: false, error: "VERSION_CONFLICT" }));
  await withLibraryLock(ws, async (tx) => assert.ok((await restoreMemory(tx, ws, id, owner, { expectedVersion: 4 })).ok));
  assert.equal((await findKnowledge(ws, [id])).entries[0].content, "停在 P3。");
  assert.equal((await prisma.messageTemplate.findUniqueOrThrow({ where: { id } })).content, "停在 P3。");
  const history = await prisma.memoryRevision.findMany({ where: { memoryId: id }, orderBy: { version: "asc" } });
  assert.deepEqual(history.map((item) => item.action), ["migrated", "updated", "restored", "deleted", "restored"]);
});

db("a proposal reaches no reader until confirmed, and confirming an edit changes the entry it names", async () => {
  await seed();
  await switchToMemory(ws, "test");
  const agent = { name: "agent:x", source: "agent" as const };
  const target = (await loadKnowledge(ws)).find((entry) => entry.label === "全车队")!;
  const fields = { scope: "fleet" as const, groupId: null, vehicleIds: [], kind: "fact" as const, title: "全车队", content: "建议的文字", triggers: [], stages: [], locations: [], locationRole: null, validFrom: null, validUntil: null, audience: "all" as const, aiEnabled: true, locked: false, overridesId: null, basis: null };
  const before = await ids();
  const proposal = await withLibraryLock(ws, (tx) => proposeMemory(tx, ws, { action: "update", targetId: target.id, fields }, agent));
  assert.ok(proposal.ok);
  const again = await withLibraryLock(ws, (tx) => proposeMemory(tx, ws, { action: "update", targetId: target.id, fields }, agent));
  assert.ok(again.ok && again.memory.id === proposal.memory.id);
  const inside = await withLibraryLock(ws, (tx) => proposeMemory(tx, ws, { action: "update", targetId: target.id, fields: { ...fields, audience: "internal" } }, agent));
  assert.ok(inside.ok && inside.memory.id !== proposal.memory.id && inside.memory.audience === "internal");
  assert.deepEqual(await ids(), before);
  assert.equal(await prisma.messageTemplate.count({ where: { id: proposal.memory.id } }), 0);
  await withLibraryLock(ws, async (tx) => assert.ok((await confirmMemory(tx, ws, proposal.memory.id, owner)).ok));
  assert.deepEqual(await ids(), before);
  assert.equal((await loadKnowledge(ws)).find((entry) => entry.id === target.id)?.content, "建议的文字");

  // The entry has changed since the second proposal: not applied blind.
  const stale = await withLibraryLock(ws, (tx) => proposeMemory(tx, ws, { action: "delete", targetId: target.id, reason: null }, agent));
  assert.ok(stale.ok);
  await saveOnMemory(form({ id: target.id, label: "全车队", content: "刚改的" }));
  const late = await withLibraryLock(ws, (tx) => confirmMemory(tx, ws, stale.memory.id, owner));
  assert.deepEqual(late, { ok: false, error: "VERSION_CONFLICT" });
  assert.equal((await loadKnowledge(ws)).find((entry) => entry.id === target.id)?.content, "刚改的");
});

db("refused: no cars, another workspace's car, a code, a guest's phone", async () => {
  await seed();
  await switchToMemory(ws, "test");
  const error = async (over: Partial<KnowledgeInput>) => {
    const saved = await saveOnMemory(form(over));
    return saved.ok ? null : saved.error;
  };
  assert.equal(await error({ vehicleIds: [] }), "VEHICLE_REQUIRED");
  assert.equal(await error({ vehicleIds: ["elsewhere"] }), "VEHICLE_NOT_FOUND");
  assert.equal(await error({ content: "Lockbox code: 4471" }), "SECRET_IN_CONTENT");
  assert.equal(await error({ content: "Sam: 604 555 0142" }), "GUEST_PHONE_IN_CONTENT");
  assert.equal(await error({ content: "Office: 604 555 0199" }), null);
});

db("a car that is removed narrows its entries, never widens them", async () => {
  await seed();
  await switchToMemory(ws, "test");
  await prisma.vehicle.delete({ where: { id: car(3) } });
  const left = (await loadKnowledge(ws)).find((entry) => entry.label === "旧单车")!;
  assert.deepEqual(left.vehicleIds, []);
  await prisma.vehicle.create({ data: { id: car(3), workspaceId: ws, plateNumber: car(3), nickname: "t", brand: "Toyota", model: "Corolla", year: 2022 } });
});

db("the old form cannot turn a limit that matches nothing into the whole fleet", async () => {
  const removeCar3 = () => prisma.vehicle.delete({ where: { id: car(3) } });
  const addCar3 = () =>
    prisma.vehicle.create({ data: { id: car(3), workspaceId: ws, plateNumber: car(3), nickname: "t", brand: "Toyota", model: "Corolla", year: 2022 } });
  await seed();
  // Copying writes the old single-car column down as a list, so deleting
  // the car no longer empties the only record of the limit.
  await applyMigration(ws);
  await removeCar3();
  const single = (await loadKnowledge(ws)).find((entry) => entry.label === "旧单车")!;
  assert.deepEqual(single.vehicleIds, [car(3)]);
  const { copied } = await switchToMemory(ws, "test").catch(async (error) => { await addCar3(); throw error; });
  assert.ok(copied.problems.some((item) => item.problem.includes("no longer exist")));
  const dead = (await loadKnowledge(ws)).find((entry) => entry.id === single.id)!;
  assert.deepEqual(dead.vehicleIds, []);
  assert.deepEqual(await saveOnMemory(form({ id: dead.id, label: "旧单车", content: "y" })), { ok: false, error: "SCOPE_UNCLEAR" });
  await addCar3();

  // The same on the old library, where the list still names the lost car.
  await seed();
  const old = (await loadKnowledge(ws)).find((entry) => entry.label === "单车")!;
  await prisma.messageTemplate.update({ where: { id: old.id }, data: { vehicleIds: '["gone"]', vehicleId: null } });
  assert.deepEqual(await saveKnowledge(ws, form({ id: old.id })), { ok: false, error: "SCOPE_UNCLEAR" });

  await reset();
  const damaged = await prisma.messageTemplate.create({ data: { workspaceId: ws, label: "坏", content: "x", locations: "[]" } });
  assert.deepEqual(await saveKnowledge(ws, form({ id: damaged.id })), { ok: false, error: "SCOPE_UNCLEAR" });
});

db("the old form keeps a group a group, and refuses an old reading of it", async () => {
  await reset();
  await switchToMemory(ws, "test");
  const group = await prisma.vehicleGroup.create({ data: { workspaceId: ws, name: "S", brand: "Toyota", model: "Sienna" } });
  const made = await withLibraryLock(ws, (tx) =>
    createMemory(tx, ws, { scope: "group", groupId: group.id, vehicleIds: [], kind: "fact", title: "组", content: "x", triggers: [], stages: [], locations: [], locationRole: null, validFrom: null, validUntil: null, audience: "all", aiEnabled: true, locked: false, overridesId: null, basis: null }, owner));
  assert.ok(made.ok);
  const { id } = made.memory;
  assert.ok((await saveOnMemory(form({ id, label: "组", vehicleIds: [car(2), car(1)] }))).ok);
  assert.equal((await prisma.memory.findUniqueOrThrow({ where: { id } })).scope, "group");
  for (const vehicleIds of [[car(1)], [car(1), car(1)]]) {
    assert.deepEqual(await saveOnMemory(form({ id, label: "组", vehicleIds })), { ok: false, error: "VERSION_CONFLICT" });
  }
  assert.deepEqual(await saveOnMemory(form({ id, label: "组" })), { ok: false, error: "VERSION_CONFLICT" });

  // Another workspace's group cannot be named, even past the checks.
  const other = await prisma.workspace.create({ data: { slug: `${ws}-b`, name: "b" } });
  const theirs = await prisma.vehicleGroup.create({ data: { workspaceId: other.id, name: "T", brand: "Toyota", model: "Sienna" } });
  await assert.rejects(() => prisma.memory.update({ where: { id }, data: { groupId: theirs.id } }));
  await prisma.workspace.delete({ where: { id: other.id } });
});

db("saving the same words again, or going over the limit, does not wedge or hide anything", async () => {
  await seed();
  await applyMigration(ws);
  const entry = (await loadKnowledge(ws)).find((item) => item.label === "全车队")!;
  await saveKnowledge(ws, form({ id: entry.id, label: "全车队" }));
  await switchToMemory(ws, "test");

  await reset();
  await prisma.messageTemplate.createMany({ data: Array.from({ length: 499 }, (_, n) => ({ workspaceId: ws, label: `t${n}`, content: "x" })) });
  await prisma.assistantMemory.createMany({ data: [{ workspaceId: ws, content: "a" }, { workspaceId: ws, content: "b" }] });
  await assert.rejects(() => switchToMemory(ws, "test"), blocked("BLOCKING_PROBLEMS"));
});

db("going back says so when an override would stop working", async () => {
  await reset();
  await saveKnowledge(ws, form({ label: "全", kind: "rule" }));
  await switchToMemory(ws, "test");
  const [wide] = await loadKnowledge(ws);
  await withLibraryLock(ws, async (tx) => {
    const row = await tx.memory.findUniqueOrThrow({ where: { id: wide.id }, include: { vehicles: true, group: { include: { members: true } } } });
    assert.ok((await createMemory(tx, ws, { ...fieldsOf(row), scope: "vehicles", vehicleIds: [car(1)], content: "停在 P2。", overridesId: wide.id }, owner)).ok);
  });
  await assert.rejects(() => switchToLegacy(ws, "test"), blocked("WOULD_CHANGE"));
});

db("a guest's phone in an old template stops the move; the owner's words are kept without codes", async () => {
  await seed();
  await prisma.messageTemplate.create({ data: { workspaceId: ws, label: "电话", content: "Sam 604 555 0142 778 555 0100" } });
  await assert.rejects(() => switchToMemory(ws, "test"), blocked("BLOCKING_PROBLEMS"));
  await prisma.messageTemplate.deleteMany({ where: { workspaceId: ws, label: "电话" } });
  await switchToMemory(ws, "test");
  const [entry] = await loadKnowledge(ws);
  await withLibraryLock(ws, (tx) => deleteMemory(tx, ws, entry.id, { ...owner, ownerSaid: "删掉，取车码 4471，打 604-555-0142" }));
  const last = await prisma.memoryRevision.findFirstOrThrow({ where: { memoryId: entry.id }, orderBy: { version: "desc" } });
  assert.equal(last.ownerSaid, "删掉，取车[code]，打 [number]");

  // Lines inside one phrasing are phrasings, so the old table reads the same.
  assert.ok((await saveOnMemory(form({ label: "多行", triggers: ["airport\nparking"] }))).ok);
  await switchToLegacy(ws, "test");
  await prisma.assistantMemory.create({ data: { workspaceId: ws, content: "取车码 4471，打给 Sam" } });
  assert.ok(!JSON.stringify(await planMigration(ws)).includes("4471"));
});

db("a scheduled message and pickup information keep to the entry's own cars and addresses", async () => {
  await seed();
  await switchToMemory(ws, "test");
  const only1 = await saveOnMemory(form({ label: "取车", kind: "reply", content: "停在 P3，密码 {{pickup_code}}", vehicleIds: [car(1)], locations: ["YVR"], locationRole: "pickup" }));
  assert.ok(only1.ok);
  assert.ok((await saveMessageRule(ws, { name: "r", enabled: true, templateId: only1.memory.id, trigger: "after_pickup", offsetHours: 0, source: "all", vehicleIds: null, autoEmail: false })).ok);
  const first = await prisma.order.findFirstOrThrow({ where: { workspaceId: ws } });
  assert.deepEqual((await listDueMessages(ws)).map((due) => due.orderId), [first.id]);
  const pickup = () => saveOrderPickupInfo({ workspaceId: ws, orderId: first.id, actor: "t", data: { templateId: only1.memory.id, lockboxCode: "4471" } });
  const saved = await pickup();
  assert.ok(saved.ok && saved.state.message?.includes("4471"));

  // Its own code is only a draft: no message may carry the car's old one.
  await prisma.vehicle.update({ where: { id: car(1) }, data: { pickupPassword: "9999" } });
  assert.deepEqual((await listDueMessages(ws)).map((due) => [due.text.includes("9999"), due.missing]), [[false, ["pickup_code"]]]);

  // The car is swapped: the directions are no longer this trip's.
  await prisma.order.update({ where: { id: first.id }, data: { vehicleId: car(2) } });
  assert.deepEqual(await listDueMessages(ws), []);
  assert.equal((await getOrderPickupInfo(ws, first.id))?.state.message, null);
  assert.deepEqual(await pickup(), { ok: false, error: "TEMPLATE_NOT_FOUND" });
  await prisma.order.update({ where: { id: first.id }, data: { vehicleId: car(1), pickupLocation: "Downtown" } });
  assert.deepEqual(await listDueMessages(ws), []);
  await prisma.order.update({ where: { id: first.id }, data: { pickupLocation: "YVR Airport" } });
  await prisma.orderPickupInfo.deleteMany({ where: { workspaceId: ws } });
  await prisma.messageRule.deleteMany({ where: { workspaceId: ws } });
});

db("on Memory the old writers write nothing, even when the switch comes in between", async () => {
  await seed();
  const target = (await loadKnowledge(ws)).find((entry) => entry.label === "全车队")!;
  // The old endpoint asked while the workspace was on the old library...
  assert.equal(await proposeKnowledge(ws, { action: "delete", id: target.id }, { name: "agent:x", source: "agent" }), null);
  await switchToMemory(ws, "test");
  // ...and goes on to save or delete after the switch.
  assert.deepEqual(await saveKnowledge(ws, form({ id: target.id, label: "全车队", content: "偷改" })), { ok: false, error: "MOVED" });
  assert.equal(await deleteKnowledge(ws, target.id), "MOVED");
  assert.equal((await loadKnowledge(ws)).find((entry) => entry.id === target.id)?.content, "停在 P3。");
});

db("a group is changed or retired only as it was last seen, and its name holds no code", async () => {
  await reset();
  await prisma.vehicleGroup.deleteMany({ where: { workspaceId: ws } });
  await switchToMemory(ws, "test");
  const input = { name: "Sienna", brand: "Toyota", model: "Sienna", yearFrom: null, yearTo: null, vehicleIds: [] };
  const save = (over: object) => withLibraryLock(ws, (tx) => saveGroup(tx, ws, { ...input, ...over }, owner));
  assert.deepEqual(await save({ name: "Lockbox code: 4471" }), { ok: false, error: "SECRET_IN_CONTENT" });
  assert.deepEqual(await save({ name: "Sam 604/555/0142" }), { ok: false, error: "GUEST_PHONE_IN_CONTENT" });
  assert.ok((await save({})).ok);
  const seen = (await listGroups(ws)).groups[0];
  assert.ok((await save({ id: seen.id, seen: seen.seen, vehicleIds: [car(3)] })).ok);
  assert.deepEqual(await save({ id: seen.id, seen: seen.seen, name: "旧表单" }), { ok: false, error: "VERSION_CONFLICT" });
  const now = (await listGroups(ws)).groups[0];
  assert.deepEqual([now.name, now.vehicleIds], ["Sienna", [car(3)]]);

  // Written for the group after the person was asked: not swept up with it.
  const base = { kind: "fact" as const, content: "x", triggers: [], stages: [], locations: [], locationRole: null, validFrom: null, validUntil: null, audience: "all" as const, aiEnabled: true, locked: false, overridesId: null, basis: null };
  const written = await withLibraryLock(ws, (tx) => createMemory(tx, ws, { ...base, title: "组", scope: "group", groupId: now.id, vehicleIds: [] }, owner));
  assert.ok(written.ok);
  const retire = (memories: string[]) => withLibraryLock(ws, (tx) => retireGroup(tx, ws, { id: now.id, seen: now.seen, memories }, owner));
  assert.deepEqual(await retire(["another"]), { ok: false, error: "VERSION_CONFLICT" });
  assert.ok((await retire([written.memory.id])).ok);
});

db("the same suggestion twice is one, however its lines are broken", async () => {
  await reset();
  await switchToMemory(ws, "test");
  const fields = { scope: "fleet" as const, groupId: null, vehicleIds: [], kind: "fact" as const, title: "停车", content: "x", triggers: ["airport\nparking"], stages: [], locations: [" YVR "], locationRole: "pickup" as const, validFrom: null, validUntil: null, audience: "all" as const, aiEnabled: true, locked: false, overridesId: null, basis: null };
  const propose = () => withLibraryLock(ws, (tx) => proposeMemory(tx, ws, { action: "create", fields }, { name: "agent:x", source: "agent" }));
  const [first, again] = [await propose(), await propose()];
  assert.ok(first.ok && again.ok && first.memory.id === again.memory.id);
});

db("the reports and the record of what was sent hold no codes", async () => {
  await reset();
  await prisma.messageTemplate.create({ data: { workspaceId: ws, label: "Lockbox code: 44-71", content: "x" } });
  assert.ok(!JSON.stringify(await compareWorkspace(ws)).includes("44-71"));
  await reset();
  const saved = await saveKnowledge(ws, form({ kind: "reply" }));
  assert.ok(saved.ok);
  const rule = await saveMessageRule(ws, { name: "r", enabled: true, templateId: saved.entry.id, trigger: "after_pickup", offsetHours: 0, source: "all", vehicleIds: null, autoEmail: false });
  assert.ok(rule.ok);
  const order = await prisma.order.findFirstOrThrow({ where: { workspaceId: ws } });
  await prisma.vehicle.update({ where: { id: order.vehicleId }, data: { pickupPassword: "8812" } });
  const { id: ruleId } = await prisma.messageRule.findFirstOrThrow({ where: { workspaceId: ws, templateId: saved.entry.id } });
  assert.ok(await claimRuleSend({ workspaceId: ws, ruleId, orderId: order.id, text: "The box opens with 8812. Park at P3.", actor: "t" }));
  const sent = await prisma.messageRuleSend.findFirstOrThrow({ where: { ruleId, orderId: order.id } });
  assert.equal(sent.text, "The box opens with [code]. Park at P3.");
});

db("the history's passages wait for the owner, once each, and with a blank in them cannot be confirmed", async () => {
  await reset();
  await switchToMemory(ws, "test");
  await prisma.turoConversationMessage.deleteMany({ where: { workspaceId: ws } });
  const until = new Date();
  const passages = [
    (n: number) => `Hi ${["Sam", "Ana", "Lee"][n % 3]}! Please return the car full with 87 gas and park it at the office before ${1 + n}:30 PM. Lockbox code: 44-7${n}.`,
    () => "Bring your driver licence and the same card you booked with, we have to see both before we hand over the keys.",
  ];
  await prisma.turoConversationMessage.createMany({
    data: passages.flatMap((body, p) =>
      Array.from({ length: 6 }, (_, n) => ({
        workspaceId: ws, reservationId: `h${n}`, externalId: `h${p}-${n}`, direction: "outbound" as const, body: body(n), sentAt: new Date(until.getTime() - (n + 1) * 86_400_000), createdAt: until,
      })),
    ),
  });
  const shown: string[] = [];
  const run = (cursor = 0) =>
    suggestBase({
      workspaceId: ws, until, cursor, actor: { name: "TATO", source: "history" },
      describe: async (batch) => batch.map((passage, n) => { shown.push(passage.content); return { title: `段 ${n}`, triggers: ["how do I return it"], skip: false }; }),
    });
  assert.deepEqual(await run(), { ok: true, total: 2, next: null, added: 2 });
  assert.ok(!/Sam|Ana|Lee|44-7/.test(shown.join()), shown.join());
  assert.deepEqual(await ids(), []);
  const pending = await prisma.memory.findMany({ where: { workspaceId: ws, status: "pending" } });
  assert.ok(pending.every((item) => item.source === "history" && item.basis?.startsWith("待核对")));

  const blank = pending.find((item) => item.content.includes("[待填"))!;
  const licence = pending.find((item) => item.id !== blank.id)!;
  const confirm = (id: string, corrected?: object) =>
    withLibraryLock(ws, async (tx) => confirmMemory(tx, ws, id, owner, {
      corrected: corrected ? { ...fieldsOf(await tx.memory.findUniqueOrThrow({ where: { id }, include: { vehicles: true, group: { include: { members: true } } } })), ...corrected } : null,
    }));
  assert.deepEqual(await confirm(blank.id), { ok: false, error: "NEEDS_FILLING" });
  assert.ok((await confirm(blank.id, { content: "Return it full with 87 gas and park it at the office before 5:30 PM." })).ok);
  assert.ok((await confirm(licence.id)).ok);
  assert.match((await prisma.memory.findUniqueOrThrow({ where: { id: licence.id } })).basis!, /^依据/);
  // Two people at once: the second finds them taken.
  await prisma.memory.deleteMany({ where: { workspaceId: ws } });
  const both = await Promise.all([run(), run()]);
  assert.equal(both.reduce((sum, item) => sum + (item.ok ? item.added : 0), 0), 2);
  assert.equal(await prisma.memory.count({ where: { workspaceId: ws } }), 2);
  const again = (await prisma.memory.findMany({ where: { workspaceId: ws } })).find((item) => !item.content.includes("[待填"))!;
  // One the model says nothing about is still put before the owner.
  await prisma.memory.deleteMany({ where: { workspaceId: ws } });
  const silent = await suggestBase({ workspaceId: ws, until, cursor: 0, actor: { name: "TATO", source: "history" }, describe: async (batch) => batch.map(() => null) });
  assert.deepEqual([silent.ok && silent.added, (await prisma.memory.findMany({ where: { workspaceId: ws } })).every((item) => item.title.length > 5)], [2, true]);
  await prisma.memory.deleteMany({ where: { workspaceId: ws } });
  await run();
  const licenceAgain = (await prisma.memory.findMany({ where: { workspaceId: ws } })).find((item) => item.content === again.content)!;
  // Turned down or taken, it does not come back, even in other words.
  await withLibraryLock(ws, (tx) => deleteMemory(tx, ws, licenceAgain.id, owner));
  assert.deepEqual(await run(), { ok: true, total: 2, next: null, added: 0 });
});

db("a new group is suggested for what was written for exactly its cars", async () => {
  await reset();
  await prisma.vehicleGroup.deleteMany({ where: { workspaceId: ws } });
  await switchToMemory(ws, "test");
  const base = { kind: "fact" as const, content: "x", triggers: [], stages: [], locations: [], locationRole: null, validFrom: null, validUntil: null, audience: "all" as const, aiEnabled: true, locked: false, overridesId: null, basis: null, scope: "vehicles" as const, groupId: null };
  const add = (title: string, vehicleIds: string[]) => withLibraryLock(ws, (tx) => createMemory(tx, ws, { ...base, title, vehicleIds }, owner));
  const [same] = [await add("两台", [car(1), car(2)]), await add("一台", [car(1)]), await add("三台", [car(1), car(2), car(3)])];
  assert.ok(same.ok);
  const made = await withLibraryLock(ws, (tx) => saveGroup(tx, ws, { name: "Sienna", brand: "Toyota", model: "Sienna", vehicleIds: [] }, owner));
  assert.ok(made.ok);
  const waiting = await prisma.memory.findMany({ where: { workspaceId: ws, status: "pending" } });
  assert.deepEqual(waiting.map((item) => [item.proposal, item.targetId, item.groupId]), [["update", same.memory.id, made.id]]);
  // The group's cars change: what was suggested for the ones it had goes.
  const edit = async (vehicleIds: string[], model: string) => {
    const { updatedAt } = await prisma.vehicleGroup.findUniqueOrThrow({ where: { id: made.id } });
    return withLibraryLock(ws, (tx) => saveGroup(tx, ws, { id: made.id, seen: updatedAt.toISOString(), name: "Sienna", brand: "Toyota", model, vehicleIds }, owner));
  };
  assert.ok((await edit([car(3)], "Sienna")).ok);
  assert.deepEqual(await withLibraryLock(ws, (tx) => confirmMemory(tx, ws, waiting[0].id, owner)), { ok: false, error: "NOT_FOUND" });
  // It now has the three cars another entry was written for.
  const forThree = await prisma.memory.findMany({ where: { workspaceId: ws, status: "pending", deletedAt: null } });
  assert.deepEqual(forThree.map((item) => item.title), ["三台"]);
  // Turned down by the owner, it is not asked again when the group is saved.
  await withLibraryLock(ws, (tx) => deleteMemory(tx, ws, forThree[0].id, owner));
  assert.ok((await edit([car(3)], "Sienna")).ok);
  assert.equal(await prisma.memory.count({ where: { workspaceId: ws, status: "pending", deletedAt: null } }), 0);
  await prisma.memory.updateMany({ where: { id: same.memory.id }, data: { basis: "店主说的" } });
  const fresh = await withLibraryLock(ws, (tx) => saveGroup(tx, ws, { name: "Sienna 2", brand: "Toyota", model: "Sienna", vehicleIds: [] }, owner));
  assert.ok(fresh.ok);
  const [next] = await prisma.memory.findMany({ where: { workspaceId: ws, status: "pending", deletedAt: null } });
  assert.match(next.basis!, /^店主说的 /);
  assert.ok((await withLibraryLock(ws, (tx) => confirmMemory(tx, ws, next.id, owner))).ok);
  const entry = (await loadKnowledge(ws)).find((item) => item.label === "两台")!;
  assert.deepEqual([entry.groupName, [...entry.vehicleIds!].sort()], ["Sienna 2", [car(1), car(2)]]);
});

db("an old entry with a blank left in it stops the move, and says why", async () => {
  await reset();
  await saveKnowledge(ws, form({ label: "还车", content: "Please return before [待填：时间]." }));
  const plan = await planMigration(ws);
  assert.deepEqual(plan.problems.map((item) => [item.label, item.blocking]), [["还车", true]]);
  await assert.rejects(applyMigration(ws), blocked("BLOCKING_PROBLEMS"));
  assert.equal(await prisma.memory.count({ where: { workspaceId: ws } }), 0);
});

db("until the switch, scheduled messages and pickup texts go out as before; the switch says which will change", async () => {
  await seed();
  const entries = await loadKnowledge(ws);
  const single = await saveKnowledge(ws, form({ label: "一号车", kind: "reply", content: "停在 P3。", vehicleIds: [car(2)] }));
  assert.ok(single.ok);
  const rule = await saveMessageRule(ws, { name: "取车前", enabled: true, templateId: single.entry.id, trigger: "booked", offsetHours: 0, source: "all", vehicleIds: null, autoEmail: false } as never);
  assert.ok(rule.ok, JSON.stringify(rule));
  // The only trip is car 1's, and the entry car 2's: sent all the same.
  assert.equal((await listDueMessages(ws)).length, 1);
  const { compared } = await switchToMemory(ws, "test");
  assert.deepEqual(compared.timed, ["取车前: some cars only"]);
  assert.equal((await listDueMessages(ws)).length, 0);
  // An entry that becomes a rule for the AI is not a message any more.
  const update = (over: object) =>
    withLibraryLock(ws, async (tx) => {
      const row = await tx.memory.findUniqueOrThrow({ where: { id: single.entry.id }, include: { vehicles: true, group: { include: { members: true } } } });
      assert.ok((await updateMemory(tx, ws, row.id, { ...fieldsOf(row), ...over }, owner)).ok);
    });
  await update({ scope: "fleet", vehicleIds: [] });
  assert.equal((await listDueMessages(ws)).length, 1);
  await update({ kind: "rule" });
  assert.equal((await listDueMessages(ws)).length, 0);
  assert.ok(entries.length > 0);
  await prisma.messageRule.deleteMany({ where: { workspaceId: ws } });
});

db("a note gone from the old tables, or another car's, is a difference; a person may still go back", async () => {
  await seed();
  await switchToMemory(ws, "test");
  // What a version from before the switch would do, not knowing of it.
  await prisma.assistantMemory.deleteMany({ where: { workspaceId: ws } });
  await prisma.vehicleReplyKnowledge.updateMany({ where: { workspaceId: ws }, data: { vehicleId: car(1) } });
  const { differences } = await compareWorkspace(ws);
  assert.equal(differences.filter((item) => item.startsWith("note")).length, 2, differences.join("\n"));
  await assert.rejects(() => switchToLegacy(ws, "test"), blocked("READERS_DIFFER"));
  await switchToLegacy(ws, "test", { acceptLoss: true });
  assert.equal((await prisma.memorySetting.findUniqueOrThrow({ where: { workspaceId: ws } })).reader, "legacy");
});

db("a code on file and a guest's short or foreign number are refused", async () => {
  await seed();
  await switchToMemory(ws, "test");
  await prisma.vehicle.update({ where: { id: car(2) }, data: { pickupPassword: "8080" } });
  await prisma.order.updateMany({ where: { workspaceId: ws }, data: { renterPhone: "+852 9123 4567" } });
  const error = async (content: string) => {
    const saved = await saveOnMemory(form({ content }));
    return saved.ok ? null : saved.error;
  };
  assert.equal(await error("The box opens with 8080"), "SECRET_IN_CONTENT");
  assert.equal(await error("Pick up at 8080 No. 3 Road"), null);
  assert.equal(await error("Ask at 9123 4567"), "GUEST_PHONE_IN_CONTENT");
  assert.equal(await error("Ask at +852\u20119123\u20114567"), "GUEST_PHONE_IN_CONTENT");
  await prisma.vehicle.update({ where: { id: car(2) }, data: { pickupPassword: null } });
  await prisma.order.updateMany({ where: { workspaceId: ws }, data: { renterPhone: "+1 (604) 555-0142" } });
});

db("the history is not read by the model while the workspace is on the old library", async () => {
  await seed();
  let asked = 0;
  const result = await suggestBase({ workspaceId: ws, until: new Date(), cursor: 0, actor: owner, describe: async () => ((asked += 1), []) });
  assert.deepEqual([result, asked], [{ ok: false, error: "NOT_ENABLED" }, 0]);
});
