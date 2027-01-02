import assert from "node:assert/strict";
import test, { after, before } from "node:test";

import { CAR_CHANGED } from "../lib/order-vehicle-change";
import { importTuroOrders } from "../lib/orders";
import { prisma } from "../lib/prisma";

// A CSV that puts a known trip on another car must not leave the old car's
// stall and key behind. Needs the test database.
const enabled = Boolean(process.env.MEMORY_TEST_DB) && /@(localhost|127\.0\.0\.1)[:/]/.test(process.env.DATABASE_URL ?? "");
const db = (name: string, run: () => Promise<void>) => test(name, { skip: !enabled }, run);

const ws = `csvswap-${process.pid}-${Date.now()}`;
const [carA, carB] = [`${ws}-a`, `${ws}-b`];

before(async () => {
  if (!enabled) return;
  await prisma.workspace.create({ data: { id: ws, slug: ws, name: ws } });
  for (const id of [carA, carB]) {
    await prisma.vehicle.create({ data: { id, workspaceId: ws, plateNumber: id, nickname: id, brand: "Toyota", model: "Sienna", year: 2022, turoVehicleCode: id } });
  }
});
after(async () => {
  if (enabled) await prisma.workspace.delete({ where: { id: ws } });
  await prisma.$disconnect();
});

async function trip(reservation: string) {
  await prisma.order.create({
    data: {
      id: `${ws}-${reservation}`, workspaceId: ws, vehicleId: carA, source: "turo", externalOrderId: reservation, renterName: "Guest", status: "booked", createdBy: "test",
      pickupDatetime: new Date("2027-03-01T18:00:00Z"), returnDatetime: new Date("2027-03-03T18:00:00Z"), pickupSpot: "P3 stall 12", returnSpot: "P3", handoverNote: "front plate",
      pickupInfo: { create: { workspaceId: ws, lockboxCode: "4471", readyHash: "seen", readyAt: new Date(), readyBy: "staff" } },
    },
  });
}

async function imported(reservation: string, car: string, status: string) {
  const row = { car, guest: "Guest", start: "2027-03-01 10:00 AM", end: "2027-03-03 10:00 AM", id: reservation, status };
  await importTuroOrders({
    workspaceId: ws, fileName: "t.csv", actor: "test", rows: [row],
    mapping: { externalVehicleId: "car", renterName: "guest", pickupDatetime: "start", returnDatetime: "end", externalOrderId: "id", status: "status" },
  });
  return prisma.order.findUniqueOrThrow({ where: { id: `${ws}-${reservation}` }, include: { pickupInfo: true } });
}

db("a CSV that moves a trip to another car clears what was true of the old one", async () => {
  for (const [reservation, status] of [["500001", "Booked"], ["500002", "Guest cancellation"]]) {
    await trip(reservation);
    const order = await imported(reservation, carB, status);
    assert.deepEqual([order.vehicleId, order.pickupSpot, order.returnSpot, order.handoverNote, order.pickupInfo?.readyHash], [carB, null, null, null, CAR_CHANGED], status);
  }
});

db("a CSV that names the same car keeps them", async () => {
  await trip("500003");
  const order = await imported("500003", carA, "Booked");
  assert.deepEqual([order.vehicleId, order.pickupSpot, order.handoverNote, order.pickupInfo?.readyHash], [carA, "P3 stall 12", "front plate", "seen"]);
});
