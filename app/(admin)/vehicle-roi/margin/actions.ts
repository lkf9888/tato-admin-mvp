"use server";

import { revalidatePath } from "next/cache";

import { requireSectionContext } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { isPayableInterval, payableDueDates } from "@/lib/vehicle-margin";
import { payableRule } from "@/lib/vehicle-margin-server";
import { utcToZonedDate } from "@/lib/booking-time";

/**
 * The operator's own bills. Not open to members limited to some cars:
 * a bill is about the business, and a fleet-wide one about every car.
 */
async function context() {
  return requireSectionContext("/vehicle-roi");
}

const PATH = "/vehicle-roi/margin";
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export async function createPayableAction(formData: FormData) {
  const { user, workspace } = await context();
  const name = String(formData.get("name") ?? "").trim().slice(0, 120);
  const amount = Number(formData.get("amount"));
  const interval = String(formData.get("interval") ?? "");
  const firstDueOn = String(formData.get("firstDueOn") ?? "");
  const remind = Math.round(Number(formData.get("remindDaysBefore") ?? 7));
  const vehicleIdRaw = String(formData.get("vehicleId") ?? "");
  const note = String(formData.get("note") ?? "").trim().slice(0, 500) || null;
  if (!name || !Number.isFinite(amount) || amount <= 0 || !isPayableInterval(interval) || !DATE.test(firstDueOn)) {
    return { ok: false as const, error: "INVALID" };
  }
  let vehicleId: string | null = null;
  if (vehicleIdRaw) {
    const vehicle = await prisma.vehicle.findFirst({
      where: { id: vehicleIdRaw, workspaceId: workspace.id },
      select: { id: true },
    });
    if (!vehicle) return { ok: false as const, error: "INVALID" };
    vehicleId = vehicle.id;
  }
  await prisma.vehiclePayable.create({
    data: {
      workspaceId: workspace.id,
      vehicleId,
      name,
      amount: Math.round(amount * 100) / 100,
      interval,
      firstDueOn,
      remindDaysBefore: Number.isFinite(remind) ? Math.min(60, Math.max(0, remind)) : 7,
      note,
      createdBy: user.email ?? null,
    },
  });
  revalidatePath(PATH);
  return { ok: true as const };
}

async function ownPayable(workspaceId: string, id: string) {
  return prisma.vehiclePayable.findFirst({ where: { id, workspaceId } });
}

/** Marks one occurrence paid. Idempotent per occurrence (payableId + dueOn is unique). */
export async function markPayablePaidAction(id: string, dueOn: string) {
  const { workspace } = await context();
  const payable = await ownPayable(workspace.id, id);
  if (!payable || !DATE.test(dueOn)) return { ok: false as const };
  // Only a real occurrence of this bill, so a hand-made request cannot invent one.
  const rule = payableRule(payable);
  if (!payableDueDates(rule, dueOn).includes(dueOn)) return { ok: false as const };
  const now = new Date();
  await prisma.vehiclePayablePayment.upsert({
    where: { payableId_dueOn: { payableId: payable.id, dueOn } },
    create: { payableId: payable.id, dueOn, paidAt: now },
    update: { paidAt: now },
  });
  revalidatePath(PATH);
  return { ok: true as const, paidOn: utcToZonedDate(now) };
}

export async function stopPayableAction(id: string) {
  const { workspace } = await context();
  const payable = await ownPayable(workspace.id, id);
  if (!payable) return { ok: false as const };
  await prisma.vehiclePayable.update({ where: { id: payable.id }, data: { stoppedAt: payable.stoppedAt ?? new Date() } });
  revalidatePath(PATH);
  return { ok: true as const };
}

export async function deletePayableAction(id: string) {
  const { workspace } = await context();
  const payable = await ownPayable(workspace.id, id);
  if (!payable) return { ok: false as const };
  await prisma.vehiclePayable.delete({ where: { id: payable.id } });
  revalidatePath(PATH);
  return { ok: true as const };
}
