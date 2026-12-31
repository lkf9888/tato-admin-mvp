import assert from "node:assert/strict";
import test from "node:test";

import { appliesTo, buildKnowledgeBlock, rankForConversation, toKnowledgeEntry, type KnowledgeEntry } from "../lib/message-knowledge";
import { fromMemoryDraft, toMemoryDraft } from "../components/memory-editor";
import { canMakeRequest } from "../lib/access";
import { forbiddenInMemory, phoneNumbersIn, groupVehicleIds, isSensitiveText, memoryToEntry, toTemplateRow, type MemoryFields, type MemoryRow } from "../lib/memory";
import { createCodeMask } from "../lib/guest-reply-rules";

const at = new Date("2026-12-31T20:00:00Z");
const row = (over: Partial<MemoryRow> = {}): MemoryRow => ({
  id: "m1", scope: "fleet", groupId: null, kind: "fact", title: "Return", content: "Park in P3.",
  triggers: [], stages: [], locations: [], locationRole: null, validFrom: null, validUntil: null,
  audience: "all", aiEnabled: true, locked: false, overridesId: null, createdAt: at, updatedAt: at,
  vehicles: [], group: null, ...over,
});
const legacy = (over: Record<string, unknown> = {}) =>
  toKnowledgeEntry({
    id: "t1", label: "Return", content: "Park in P3.", kind: "fact", triggers: null, vehicleId: null, vehicleIds: null,
    stages: null, locations: null, locationRole: null, validUntil: null, aiEnabled: true, updatedAt: at, ...over,
  });
const scope = { vehicleId: "a", stage: "during" as const, pickupLocation: "YVR", returnLocation: "YVR", now: at };
const cars = [
  { id: "a", brand: "Toyota", model: "Sienna", year: 2022 },
  { id: "b", brand: "toyota", model: "sienna ", year: 2024 },
  { id: "c", brand: "Toyota", model: "Corolla", year: 2022 },
];

test("a damaged limit covers nothing, never everything", () => {
  assert.equal(appliesTo(legacy(), scope), true);
  for (const field of ["vehicleIds", "stages", "locations"]) {
    for (const value of ["{not json", "[]", '"a"', "null"]) {
      assert.equal(appliesTo(legacy({ [field]: value }), scope), false, `${field}=${value}`);
    }
  }
  assert.equal(appliesTo(legacy({ stages: '["someday"]' }), scope), false);
});

test("an entry whose cars or group are gone covers nobody", () => {
  assert.deepEqual(memoryToEntry(row({ scope: "vehicles" }), cars).vehicleIds, []);
  assert.deepEqual(memoryToEntry(row({ scope: "group", groupId: "g" }), cars).vehicleIds, []);
  assert.deepEqual(memoryToEntry(row({ scope: "unheard of" }), cars).vehicleIds, []);
  assert.equal(appliesTo(memoryToEntry(row({ scope: "vehicles" }), cars), scope), false);
  assert.equal(memoryToEntry(row(), cars).vehicleIds, null);
});

test("a model group is read live, within its years, and a retired one is empty", () => {
  const group = { id: "g", name: "Sienna", brand: "Toyota", model: "Sienna", yearFrom: null, yearTo: null, archivedAt: null, members: [] };
  assert.deepEqual(groupVehicleIds(group, cars), ["a", "b"]);
  assert.deepEqual(groupVehicleIds({ ...group, yearFrom: 2023 }, cars), ["b"]);
  assert.deepEqual(groupVehicleIds({ ...group, brand: null, model: null, members: [{ vehicleId: "c" }, { vehicleId: "gone" }] }, cars), ["c"]);
  assert.deepEqual(groupVehicleIds({ ...group, archivedAt: at }, cars), []);
});

test("internal, future and switched-off entries are not given to a guest reply", () => {
  assert.equal(appliesTo(memoryToEntry(row({ audience: "internal" }), cars), scope), false);
  assert.equal(appliesTo(memoryToEntry(row({ validFrom: new Date(at.getTime() + 1000) }), cars), scope), false);
  assert.equal(appliesTo(memoryToEntry(row({ validFrom: at }), cars), scope), true);
  assert.equal(appliesTo(memoryToEntry(row({ aiEnabled: false }), cars), scope), false);
});

test("a narrower entry replaces the one it names, where it applies, unless that one is locked", () => {
  const wide = memoryToEntry(row({ id: "wide" }), cars);
  const own = memoryToEntry(row({ id: "own", scope: "vehicles", vehicles: [{ vehicleId: "a" }], overridesId: "wide" }), cars);
  const ids = (entries: KnowledgeEntry[], vehicleId: string) =>
    rankForConversation(entries, { ...scope, vehicleId }, "").map(({ entry }) => entry.id);
  assert.deepEqual(ids([wide, own], "a"), ["own"]);
  assert.deepEqual(ids([wide, own], "c"), ["wide"]);
  assert.deepEqual(ids([{ ...wide, locked: true }, own], "a").sort(), ["own", "wide"]);
});

test("a memory and the template it was copied from make the same prompt", () => {
  const memory = row({
    id: "t1", kind: "reply", title: "YVR", content: "Hi {{guest}}, P3 at {{pickup_location}}. Code {{pickup_code}}.",
    scope: "vehicles", vehicles: [{ vehicleId: "a" }], triggers: ["where is it", "在哪"], stages: ["before_pickup", "during"],
    locations: ["YVR"], locationRole: "pickup",
  });
  const back = toTemplateRow({ ...memory, status: "active", deletedAt: null }, at)!;
  const block = (entry: KnowledgeEntry) =>
    buildKnowledgeBlock({ entries: [entry], scope, question: "where", context: { guest: "Sam", pickupLocation: "YVR" }, vehicleLabels: { a: "X" } }).text;
  assert.equal(block(toKnowledgeEntry({ id: "t1", ...back })), block(memoryToEntry(memory, cars)));
  assert.match(block(memoryToEntry(memory, cars))!, /\{\{pickup_code\}\}/);
});

test("the old table gets no copy of what it would show too widely", () => {
  const stored = (over: Partial<MemoryRow>, extra = {}) => toTemplateRow({ ...row(over), status: "active", deletedAt: null, ...extra }, at);
  assert.ok(stored({}));
  assert.equal(stored({ scope: "vehicles" }), null);
  assert.equal(stored({ scope: "group", groupId: "g" }), null);
  assert.equal(stored({ audience: "internal" }), null);
  assert.equal(stored({ validFrom: new Date(at.getTime() + 1000) }), null);
  assert.equal(stored({}, { status: "pending" }), null);
  assert.equal(stored({}, { deletedAt: at }), null);
});

test("codes and guests' phone numbers are refused; placeholders and shop numbers are not", () => {
  for (const text of ["Lockbox code: 4471", "密码是 8890", "door code is A12B", "PIN 0042", "取车码：4471", "开锁码 88A1", "The code is 4471", "lockbox: 4471", "code {{4471}}", "code {{A4471}}", "Lockbox code: 44-71", "密码是 4 4 7 1", "PIN 447-1"]) {
    assert.equal(forbiddenInMemory(text), "SECRET_IN_CONTENT", text);
  }
  assert.equal(forbiddenInMemory("Lockbox code {{pickup_code}}, stall 204"), null);
  assert.equal(forbiddenInMemory("取车密码 {{pickup_code}}，车位 204；postal code V6X1A1；车牌 SD101B"), null);
  assert.equal(forbiddenInMemory("Call 604-555-0142"), null);
  assert.equal(forbiddenInMemory("604 555 0199 604 555 0142", (digits) => digits === "6045550142"), "GUEST_PHONE_IN_CONTENT");
  assert.equal(forbiddenInMemory("Call 604/555/0142", (digits) => digits === "6045550142"), "GUEST_PHONE_IN_CONTENT");
  assert.equal(forbiddenInMemory("Call +1 (604) 555-0142", (digits) => digits === "6045550142"), "GUEST_PHONE_IN_CONTENT");
});

test("codes set apart are masked for the AI, and come back as written", () => {
  const codes = createCodeMask(["8812"]);
  for (const text of ["Lockbox code: 44-71, then PIN 447-1.", "取车码 44-71", "取車碼 4471", "取件码：44 - 71", "It opens with 88-12, 8 8 1 2 or 88 - 12."]) {
    const masked = codes.mask(text);
    assert.ok(!/44|71|88|12/.test(masked), masked);
    assert.equal(codes.restore(masked), text);
  }
  const plain = "Engine code P0420, postal code V6X1A1, 车牌号码 SD101B, 故障代码 P0420, 优惠码 SAVE20";
  assert.equal(codes.mask(plain), plain);
});

test("an entry edited without touching its dates keeps their hours", () => {
  const { id: _id, vehicles: _v, group: _g, createdAt: _c, updatedAt: _u, ...rest } = row();
  const fields = { ...rest, vehicleIds: [], basis: null, validFrom: "2026-12-31T23:00:00.000Z", validUntil: "2027-01-01T01:00:00.000Z" } as MemoryFields;
  const draft = toMemoryDraft(fields);
  const same = fromMemoryDraft({ ...draft, title: "New" });
  assert.deepEqual([same.validFrom, same.validUntil], [fields.validFrom, fields.validUntil]);
  const moved = fromMemoryDraft({ ...draft, validUntil: "2027-02-03" });
  assert.equal(moved.validUntil, new Date("2027-02-03T23:59:59").toISOString());
});

test("tokens are minted by members who may change the messages page, never by viewers", () => {
  const member = (role: string, pageAccess: string[] | null = null) => ({ role, pageAccess: pageAccess && JSON.stringify(pageAccess), vehicleScope: null }) as never;
  const mint = (user: never) => canMakeRequest(user, "/api/agent/tokens", "POST");
  assert.equal(mint(member("OWNER")), true);
  assert.equal(mint(member("ADMIN")), true);
  assert.equal(mint(member("ADMIN", ["/calendar"])), false);
  assert.equal(mint(member("VIEWER")), false);
});

test("a text of nothing but spaces does not hold the server up", () => {
  const started = performance.now();
  for (const word of ["code", "取车", "combo", "PIN is"]) assert.equal(forbiddenInMemory(word + " ".repeat(8000) + "x"), null);
  assert.ok(performance.now() - started < 1000);
});

test("charging a car is not charging a guest", () => {
  for (const text of ["Please charge the car before you return it", "charge to 80%", "The charger is in the trunk"]) assert.equal(isSensitiveText(text), false, text);
  for (const text of ["We charge $40", "you will be charged for it", "an extra charge applies", "charge your card", "charge to your card", "cleaning charges"]) assert.equal(isSensitiveText(text), true, text);
});

test("a password told in other words is refused too; saying there is one is not", () => {
  const codes = ["4471", "8080", "key in the glovebox"];
  for (const text of [
    "Pickup password is 4471", "Gate password: GREEN", "The gate password is green.", "Enter 9921 at the gate", "press 9921#", "密码是 abc123", "暗号是芝麻开门。", "code: BLUE", "密码：４４７１",
    "https://door.example/open?pin=9921", "The lockbox opens with 8080", "Stall 12.\n4471\nBack door.",
  ]) assert.equal(forbiddenInMemory(text, undefined, codes), "SECRET_IN_CONTENT", text);
  for (const text of [
    "The code is required at pickup.", "The password is in the app.", "The Wi-Fi password is printed on the card", "The password is required.", "Dial 604 555 0123 for roadside help", "密码会在取车前发给你",
    "Pick up at 4471 No. 3 Road, Richmond", "The keys are in the glovebox", "Charge to 80 percent before return", "Use 1800 Main St as the address", "Use 91 octane", "Your access code arrives 24 hours before the trip",
  ]) assert.equal(forbiddenInMemory(text, undefined, codes), null, text);
});

test("a guest's phone is known by its last digits, however short or spaced", () => {
  assert.ok(phoneNumbersIn("9123 4567").includes("91234567"));
  assert.ok(phoneNumbersIn("604\u2011555\u20110142").includes("6045550142"));
  assert.ok(phoneNumbersIn("604-555-\n0142").includes("6045550142"));
  assert.ok(phoneNumbersIn("６０４ ５５５ ０１４２").includes("6045550142"));
  assert.deepEqual(phoneNumbersIn("stall 204, level 3, 10:30"), []);
});
