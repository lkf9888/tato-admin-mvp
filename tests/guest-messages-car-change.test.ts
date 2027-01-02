import assert from "node:assert/strict";
import test, { after, before } from "node:test";

import { loadGuestMessagesPage } from "../lib/guest-messages-data";
import { renderTemplate } from "../lib/message-placeholders";
import { getOrderPickupInfo, saveOrderPickupInfo } from "../lib/order-pickup-info";
import { updateOrderAndCar } from "../lib/order-vehicle-change";
import { prisma } from "../lib/prisma";

// A template on the messages page must not fill in the code of the car a
// trip has left. Needs the test database.
const enabled = Boolean(process.env.MEMORY_TEST_DB) && /@(localhost|127\.0\.0\.1)[:/]/.test(process.env.DATABASE_URL ?? "");
const db = (name: string, run: () => Promise<void>) => test(name, { skip: !enabled }, run);

const ws = `msgswap-${process.pid}-${Date.now()}`;
const [carA, carB, trip, plain] = [`${ws}-a`, `${ws}-b`, `${ws}-o1`, `${ws}-o2`];

before(async () => {
  if (!enabled) return;
  await prisma.workspace.create({ data: { id: ws, slug: ws, name: ws } });
  for (const [id, pickupPassword] of [[carA, "1111"], [carB, "2222"]]) {
    await prisma.vehicle.create({ data: { id, workspaceId: ws, plateNumber: id, nickname: id, brand: "Toyota", model: "Sienna", year: 2022, pickupPassword } });
  }
  await prisma.messageTemplate.create({ data: { id: `${ws}-t`, workspaceId: ws, label: "Pickup", content: "Your code is {{pickup_code}}.", kind: "reply" } });
  for (const [id, renterName] of [[trip, "Maria"], [plain, "Oscar"]]) {
    await prisma.order.create({
      data: {
        id, workspaceId: ws, vehicleId: carA, source: "turo", externalOrderId: id, renterName, status: "booked", createdBy: "test",
        pickupDatetime: new Date("2027-03-01T18:00:00Z"), returnDatetime: new Date("2027-03-03T18:00:00Z"),
      },
    });
    await prisma.inboundEmail.create({
      data: { workspaceId: ws, messageId: id, fromAddress: "x", subject: "x", bodyText: "x", guestText: "What is the code?", guestName: renterName, kind: "GUEST_MESSAGE", receivedAt: new Date(), orderId: id },
    });
  }
});
after(async () => {
  if (enabled) await prisma.workspace.delete({ where: { id: ws } });
  await prisma.$disconnect();
});

const shown = async (id: string) => {
  const order = (await loadGuestMessagesPage(ws)).orders.find((item) => item.id === id);
  assert.ok(order);
  return { code: order.pickupCode, mask: order.codeToMask };
};
const markReady = async () => {
  const { order, state } = (await getOrderPickupInfo(ws, trip))!;
  const saved = await saveOrderPickupInfo({ workspaceId: ws, orderId: trip, actor: "staff", data: { ready: true, previewHash: state.messageHash!, vehicleId: order.vehicleId } });
  assert.ok(saved.ok);
};

db("no code is filled in after a car change until the card is marked ready again", async () => {
  await saveOrderPickupInfo({ workspaceId: ws, orderId: trip, actor: "staff", data: { templateId: `${ws}-t`, lockboxCode: "4471" } });
  // Typed but not marked ready yet: as before.
  assert.deepEqual(await shown(trip), { code: "4471", mask: "4471" });
  await markReady();
  await updateOrderAndCar({ orderId: trip, actor: "Kevin", data: { vehicleId: carB } });

  const moved = await shown(trip);
  // Not the old one, nor the new car's own; the old one is still kept from the AI.
  assert.deepEqual(moved, { code: null, mask: "4471" });
  const { text, missing } = renderTemplate("Your code is {{pickup_code}}.", { pickupCode: moved.code } as never);
  assert.deepEqual([text, missing], ["Your code is {{pickup_code}}.", ["pickup_code"]]);

  await markReady();
  assert.deepEqual(await shown(trip), { code: "4471", mask: "4471" });
});

db("a trip without a card of its own gets the new car's code", async () => {
  assert.equal((await shown(plain)).code, "1111");
  await updateOrderAndCar({ orderId: plain, actor: "Kevin", data: { vehicleId: carB } });
  assert.equal((await shown(plain)).code, "2222");
});
