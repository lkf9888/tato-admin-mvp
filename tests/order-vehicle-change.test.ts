import assert from "node:assert/strict";
import test, { after, before } from "node:test";

import { listDueMessages, saveMessageRule } from "../lib/message-rules";
import { saveOrderHandover } from "../lib/order-handover";
import { getOrderPickupInfo, recordPickupInfoSent, saveOrderPickupInfo } from "../lib/order-pickup-info";
import { CAR_CHANGED, updateOrderAndCar } from "../lib/order-vehicle-change";
import { prisma } from "../lib/prisma";

// What is true of one car must not follow a trip to another. Needs the
// test database, as tests/memory-migrate.test.ts does.
const enabled = Boolean(process.env.MEMORY_TEST_DB) && /@(localhost|127\.0\.0\.1)[:/]/.test(process.env.DATABASE_URL ?? "");
const db = (name: string, run: () => Promise<void>) => test(name, { skip: !enabled }, run);

const ws = `carswap-${process.pid}-${Date.now()}`;
const [carA, carB] = [`${ws}-a`, `${ws}-b`];
// Names neither car nor plate: the text alone cannot tell the car changed.
const template = `${ws}-t`;
let made = 0;

async function readyTrip() {
  const id = `${ws}-o${(made += 1)}`;
  await prisma.order.create({
    data: {
      id, workspaceId: ws, vehicleId: carA, source: "turo", externalOrderId: id, renterName: "Guest", status: "booked",
      pickupDatetime: new Date("2027-03-01T18:00:00Z"), returnDatetime: new Date("2027-03-03T18:00:00Z"), createdBy: "test",
    },
  });
  await saveOrderHandover({ orderId: id, workspaceId: ws, actor: "staff", values: { pickupSpot: "P3 stall 12", returnSpot: "P3", handoverNote: "front plate" } });
  await saveOrderPickupInfo({ workspaceId: ws, orderId: id, actor: "staff", data: { templateId: template, lockboxCode: "4471" } });
  await markReady(id);
  assert.equal((await pickup(id)).status, "ready");
  return id;
}
const pickup = async (id: string) => (await getOrderPickupInfo(ws, id))!.state;
const markReady = async (id: string, seen?: { messageHash: string | null; vehicleId?: string }) => {
  const { messageHash, vehicleId } = seen ?? (await pickup(id));
  return saveOrderPickupInfo({ workspaceId: ws, orderId: id, actor: "staff", data: { ready: true, previewHash: messageHash!, vehicleId } });
};
const cleared = (id: string) => prisma.activityLog.findMany({ where: { entityId: id, action: "order_handover_cleared" } });

before(async () => {
  if (!enabled) return;
  await prisma.workspace.create({ data: { id: ws, slug: ws, name: ws } });
  for (const id of [carA, carB]) {
    await prisma.vehicle.create({ data: { id, workspaceId: ws, plateNumber: id, nickname: id, brand: "Toyota", model: "Sienna", year: 2022 } });
  }
  await prisma.messageTemplate.create({ data: { id: template, workspaceId: ws, label: "Pickup", content: "Your code is {{pickup_code}}.", kind: "reply" } });
});

after(async () => {
  if (enabled) await prisma.workspace.delete({ where: { id: ws } });
  await prisma.$disconnect();
});

db("another car empties the handover and takes the pickup text back to a draft", async () => {
  const id = await readyTrip();
  const order = await updateOrderAndCar({ orderId: id, actor: "Kevin", data: { vehicleId: carB, renterName: "New name" } });
  assert.deepEqual(
    [order.vehicleId, order.renterName, order.pickupSpot, order.returnSpot, order.handoverNote],
    [carB, "New name", null, null, null],
  );
  const state = await pickup(id);
  // The text is letter for letter the one marked ready, and still a draft.
  assert.deepEqual([state.status, state.carChanged, state.changedSinceReady, state.readyBy], ["draft", true, false, null]);
  assert.equal(state.lockboxCode, "4471");

  const [log] = await cleared(id);
  assert.deepEqual(JSON.parse(log.metadata!), { fromVehicleId: carA, toVehicleId: carB, pickupSpot: "P3 stall 12", returnSpot: "P3" });
  assert.equal(log.actor, "Kevin");

  // Staff look at it and mark it ready for the new car.
  await markReady(id);
  const again = await pickup(id);
  assert.deepEqual([again.status, again.carChanged], ["ready", false]);
});

db("editing the code keeps the warning until somebody marks it ready", async () => {
  const id = await readyTrip();
  await updateOrderAndCar({ orderId: id, actor: "Kevin", data: { vehicleId: carB } });
  await saveOrderPickupInfo({ workspaceId: ws, orderId: id, actor: "staff", data: { lockboxCode: "9902" } });
  const state = await pickup(id);
  assert.deepEqual([state.status, state.carChanged], ["draft", true]);
});

db("the same car, at another time, keeps everything", async () => {
  const id = await readyTrip();
  const order = await updateOrderAndCar({
    orderId: id, actor: "Kevin", data: { vehicleId: carA, pickupDatetime: new Date("2027-03-01T20:00:00Z") },
  });
  assert.deepEqual([order.pickupSpot, order.handoverNote], ["P3 stall 12", "front plate"]);
  assert.equal((await pickup(id)).status, "ready");
  assert.equal((await cleared(id)).length, 0);
});

db("information already sent for the old car asks staff to tell the guest", async () => {
  const id = await readyTrip();
  const sent = await recordPickupInfoSent(
    ws, { reservationId: id, sentAt: new Date(), license: "confirmed", channel: "turo", messageHash: (await pickup(id)).messageHash! }, "assistant",
  );
  assert.equal(sent.ok, true);
  assert.equal((await pickup(id)).sentDiffers, false);
  await updateOrderAndCar({ orderId: id, actor: "Kevin", data: { vehicleId: carB } });
  assert.equal((await pickup(id)).sentDiffers, true);
});

db("a page opened before the change can neither approve the code nor put the old stall back", async () => {
  const id = await readyTrip();
  const old = await pickup(id);
  await updateOrderAndCar({ orderId: id, actor: "Kevin", data: { vehicleId: carB } });
  // The same text, so the hash alone would pass; with no car named either.
  assert.equal((await pickup(id)).messageHash, old.messageHash);
  for (const seen of [old, { messageHash: old.messageHash }]) {
    const result = await markReady(id, seen);
    assert.deepEqual([result.ok, !result.ok && result.error], [false, "PREVIEW_CHANGED"]);
  }
  const stall = { pickupSpot: "P3 stall 12" };
  assert.equal(await saveOrderHandover({ orderId: id, workspaceId: ws, actor: "staff", values: { ...stall, vehicleId: carA } }), null);
  assert.equal((await prisma.order.findUniqueOrThrow({ where: { id } })).pickupSpot, null);
  assert.deepEqual([(await pickup(id)).status, (await pickup(id)).carChanged], ["draft", true]);
  const saved = await saveOrderHandover({ orderId: id, workspaceId: ws, actor: "staff", values: { pickupSpot: "P1", vehicleId: carB } });
  assert.equal(saved?.pickupSpot, "P1");
});

db("a first code typed for the old car is not kept for the new one", async () => {
  const id = `${ws}-first`;
  await prisma.order.create({
    data: {
      id, workspaceId: ws, vehicleId: carA, source: "turo", externalOrderId: id, renterName: "Guest", status: "booked",
      pickupDatetime: new Date("2027-03-07T18:00:00Z"), returnDatetime: new Date("2027-03-08T18:00:00Z"), createdBy: "test",
    },
  });
  await updateOrderAndCar({ orderId: id, actor: "Kevin", data: { vehicleId: carB } });
  const save = (vehicleId: string) =>
    saveOrderPickupInfo({ workspaceId: ws, orderId: id, actor: "staff", data: { lockboxCode: "4471", vehicleId } });
  const refused = await save(carA);
  assert.equal(!refused.ok && refused.error, "PREVIEW_CHANGED");
  assert.equal(await prisma.orderPickupInfo.count({ where: { orderId: id } }), 0);
  assert.equal((await save(carB)).ok, true);
});

db("saves at the same moment as the change cannot bring the old car back", async () => {
  for (let round = 0; round < 8; round += 1) {
    const id = await readyTrip();
    const seen = await pickup(id);
    await Promise.all([
      updateOrderAndCar({ orderId: id, actor: "Kevin", data: { vehicleId: carB } }),
      saveOrderPickupInfo({ workspaceId: ws, orderId: id, actor: "staff", data: { lockboxCode: "4471" } }),
      markReady(id, seen),
      saveOrderHandover({ orderId: id, workspaceId: ws, actor: "staff", values: { pickupSpot: "P3 stall 12", vehicleId: carA } }),
    ]);
    const order = await prisma.order.findUniqueOrThrow({ where: { id } });
    assert.deepEqual([order.vehicleId, order.pickupSpot], [carB, null]);
    assert.equal((await pickup(id)).status, "draft");
  }
});

db("two saves at once: whichever car it ends on, the old details are gone if it moved", async () => {
  for (let round = 0; round < 8; round += 1) {
    const id = await readyTrip();
    await Promise.all([
      updateOrderAndCar({ orderId: id, actor: "one", data: { vehicleId: carB } }),
      updateOrderAndCar({ orderId: id, actor: "two", data: { vehicleId: carA } }),
    ]);
    const order = await prisma.order.findUniqueOrThrow({ where: { id } });
    assert.equal(order.pickupSpot, null);
    assert.equal((await pickup(id)).status, "draft");
  }
});

db("a scheduled message has neither the old stall nor the code until staff confirm", async () => {
  const id = await readyTrip();
  const spot = `${ws}-spot`;
  await prisma.messageTemplate.create({
    data: { id: spot, workspaceId: ws, label: "Spot", content: "{{pickup_spot}} / {{handover_note}} / {{pickup_code}}", kind: "reply" },
  });
  await saveMessageRule(ws, {
    name: "Before pickup", templateId: spot, trigger: "before_pickup", offsetHours: 2, source: "all", vehicleIds: null, enabled: true, autoEmail: false,
  });
  // The new car has a standing code of its own; it must not step in.
  await prisma.vehicle.update({ where: { id: carB }, data: { pickupPassword: "0000" } });
  const due = async () =>
    (await listDueMessages(ws, new Date("2027-03-01T16:30:00Z"))).find((message) => message.orderId === id)!;
  assert.equal((await due()).text, "P3 stall 12 / front plate / 4471");
  await updateOrderAndCar({ orderId: id, actor: "Kevin", data: { vehicleId: carB } });
  const after = await due();
  assert.doesNotMatch(after.text, /stall 12|front plate|4471|0000/);
  assert.deepEqual([...after.missing].sort(), ["handover_note", "pickup_code", "pickup_spot"]);
});

db("a trip with nothing recorded moves without a log line", async () => {
  const id = `${ws}-plain`;
  await prisma.order.create({
    data: {
      id, workspaceId: ws, vehicleId: carA, source: "offline", renterName: "Guest", status: "booked",
      pickupDatetime: new Date("2027-03-05T18:00:00Z"), returnDatetime: new Date("2027-03-06T18:00:00Z"), createdBy: "test",
    },
  });
  await updateOrderAndCar({ orderId: id, actor: "Kevin", data: { vehicleId: carB } });
  assert.equal((await cleared(id)).length, 0);
  assert.equal(await prisma.orderPickupInfo.count({ where: { orderId: id, readyHash: CAR_CHANGED } }), 0);
});
