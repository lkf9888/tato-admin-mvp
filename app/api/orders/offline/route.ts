import { OrderSource, OrderStatus } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { z } from "zod";

import { requireAccessContext, requireCurrentAdminContext } from "@/lib/auth";
import { syncOrderOwnerLedger } from "@/lib/owner-ledger";
import { syncOrderStaffTasks } from "@/lib/staff-order-tasks";
import { findConflictingOrders, logActivity, reconcileVehicleConflicts } from "@/lib/orders";
import { blocksPlainCancel, PAID_DIRECT_BOOKING } from "@/lib/orders-cancel-guard";
import { isRepeatOfflineOrder, recentOfflineOrdersWhere, serializeOfflineOrderCreate } from "@/lib/offline-order-dedupe";
import { cancellationFields } from "@/lib/order-timeline";
import { updateOrderAndCar } from "@/lib/order-vehicle-change";
import { prisma } from "@/lib/prisma";
import { roundCurrencyAmount } from "@/lib/utils";

const manualOrderSchema = z.object({
  vehicleId: z.string().min(1),
  renterName: z.string().trim().min(2),
  renterPhone: z.string().trim().optional(),
  pickupDatetime: z.string().min(1),
  returnDatetime: z.string().min(1),
  totalPrice: z.preprocess((value) => {
    if (value == null || value === "") return undefined;
    if (typeof value === "number") return value;
    if (typeof value === "string") return Number(value);
    return value;
  }, z.number().nonnegative().optional()),
});

function cleanOptional(value?: string | null) {
  const normalized = value?.trim();
  return normalized ? normalized : undefined;
}

function revalidateOrderSurfaces() {
  ["/dashboard", "/orders", "/calendar"].forEach((path) => revalidatePath(path));
  revalidatePath("/share/[token]", "page");
}

async function fetchOrderForResponse(id: string) {
  const { workspace } = await requireCurrentAdminContext();
  return prisma.order.findFirstOrThrow({
    where: { id, workspaceId: workspace.id, isArchived: false },
    include: { vehicle: { include: { owner: true } } },
  });
}

type OrderForResponse = Awaited<ReturnType<typeof fetchOrderForResponse>>;

function buildResponseOrder(order: OrderForResponse) {
  return {
    id: order.id,
    source: order.source,
    status: order.status,
    hasConflict: order.hasConflict,
    vehicleId: order.vehicleId,
    vehicleName: order.vehicle.nickname,
    vehiclePlateNumber: order.vehicle.plateNumber,
    ownerId: order.vehicle.ownerId,
    ownerName: order.vehicle.owner?.name ?? null,
    renterName: order.renterName,
    renterPhone: order.renterPhone,
    pickupDatetime: order.pickupDatetime.toISOString(),
    returnDatetime: order.returnDatetime.toISOString(),
    totalPrice: order.totalPrice,
    depositAmount: order.depositAmount,
    pickupLocation: order.pickupLocation,
    returnLocation: order.returnLocation,
    paymentMethod: order.paymentMethod,
    contractNumber: order.contractNumber,
    notes: order.notes,
    createdBy: order.createdBy,
    externalOrderId: order.externalOrderId,
    ownerLedgerSyncedAt: order.ownerLedgerSyncedAt?.toISOString() ?? null,
  };
}

export async function POST(request: Request) {
  const { workspace, user, vehicleIds } = await requireAccessContext();

  try {
    const parsed = manualOrderSchema.parse(await request.json());
    const pickupDatetime = new Date(parsed.pickupDatetime);
    const returnDatetime = new Date(parsed.returnDatetime);

    if (
      Number.isNaN(pickupDatetime.getTime()) ||
      Number.isNaN(returnDatetime.getTime()) ||
      returnDatetime <= pickupDatetime
    ) {
      return NextResponse.json({ error: "INVALID_DATES" }, { status: 400 });
    }

    const vehicle = await prisma.vehicle.findFirst({
      where: { id: parsed.vehicleId, workspaceId: workspace.id },
      select: { id: true },
    });

    if (!vehicle || (vehicleIds && !vehicleIds.includes(vehicle.id))) {
      return NextResponse.json({ error: "VEHICLE_NOT_FOUND" }, { status: 404 });
    }

    // A double click sends this twice: the second request gets the trip
    // the first just made instead of a copy (lib/offline-order-dedupe.ts).
    const data = {
      workspaceId: workspace.id,
      source: OrderSource.offline,
      status: OrderStatus.booked,
      vehicleId: parsed.vehicleId,
      renterName: parsed.renterName,
      renterPhone: cleanOptional(parsed.renterPhone),
      pickupDatetime,
      returnDatetime,
      totalPrice: roundCurrencyAmount(parsed.totalPrice),
      createdBy: user.name,
    };
    const { order, repeat } = await serializeOfflineOrderCreate(workspace.id, async () => {
      const now = new Date();
      const recent = await prisma.order.findMany({
        where: recentOfflineOrdersWhere(workspace.id, parsed.vehicleId, now),
        orderBy: { createdAt: "desc" },
        take: 5,
      });
      const same = recent.find((row) => isRepeatOfflineOrder(row, data, now));
      if (same) return { order: same, repeat: true };
      return { order: await prisma.order.create({ data }), repeat: false };
    });

    // Run again for a repeat too: these are idempotent, and they finish a
    // first attempt that saved the trip but failed partway through them.
    await reconcileVehicleConflicts(order.vehicleId);
    await syncOrderStaffTasks(order.id, { origin: new URL(request.url).origin });
    // A repeat is logged only if the first attempt failed before its log line.
    const alreadyLogged =
      repeat &&
      (await prisma.activityLog.findFirst({
        where: { workspaceId: workspace.id, entityId: order.id, action: "offline_order_created" },
        select: { id: true },
      }));
    if (!alreadyLogged) {
      await logActivity({
        workspaceId: workspace.id,
        actor: user.name,
        action: "offline_order_created",
        entityType: "Order",
        entityId: order.id,
        metadata: {
          source: "offline",
          renterName: order.renterName,
          vehicleId: order.vehicleId,
        },
      });
    }

    revalidateOrderSurfaces();
    const refreshed = await fetchOrderForResponse(order.id);
    const conflicts = await findConflictingOrders({
      vehicleId: order.vehicleId,
      pickupDatetime: order.pickupDatetime,
      returnDatetime: order.returnDatetime,
      excludeOrderId: order.id,
    });
    return NextResponse.json({
      order: buildResponseOrder(refreshed),
      // Reported, not refused. Overlaps are legal here -- a fleet does
      // double-book and sort it out -- but "Conflict" with no name sends
      // the operator hunting for a trip the server already found.
      conflicts: conflicts.map((conflict) => ({
        id: conflict.id,
        renterName: conflict.renterName,
        pickupDatetime: conflict.pickupDatetime.toISOString(),
        returnDatetime: conflict.returnDatetime.toISOString(),
        source: conflict.source,
      })),
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: "VALIDATION_ERROR" }, { status: 400 });
    }
    return NextResponse.json({ error: "SAVE_FAILED" }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  const { workspace, user, vehicleIds } = await requireAccessContext();

  try {
    const payload = (await request.json()) as Record<string, unknown>;
    const id = typeof payload.id === "string" ? payload.id : "";

    if (!id) {
      return NextResponse.json({ error: "MISSING_ID" }, { status: 400 });
    }

    const existing = await prisma.order.findFirst({
      where: { id, workspaceId: workspace.id, isArchived: false },
    });

    if (!existing || (vehicleIds && !vehicleIds.includes(existing.vehicleId))) {
      return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
    }

    if (existing.source !== OrderSource.offline) {
      return NextResponse.json({ error: "READ_ONLY_SOURCE" }, { status: 403 });
    }

    const parsed = manualOrderSchema.parse(payload);
    const pickupDatetime = new Date(parsed.pickupDatetime);
    const returnDatetime = new Date(parsed.returnDatetime);

    if (
      Number.isNaN(pickupDatetime.getTime()) ||
      Number.isNaN(returnDatetime.getTime()) ||
      returnDatetime <= pickupDatetime
    ) {
      return NextResponse.json({ error: "INVALID_DATES" }, { status: 400 });
    }

    const vehicle = await prisma.vehicle.findFirst({
      where: { id: parsed.vehicleId, workspaceId: workspace.id },
      select: { id: true },
    });

    if (!vehicle || (vehicleIds && !vehicleIds.includes(vehicle.id))) {
      return NextResponse.json({ error: "VEHICLE_NOT_FOUND" }, { status: 404 });
    }

    const order = await updateOrderAndCar({
      orderId: existing.id,
      actor: user.name,
      data: {
        vehicleId: parsed.vehicleId,
        renterName: parsed.renterName,
        renterPhone: cleanOptional(parsed.renterPhone),
        pickupDatetime,
        returnDatetime,
        totalPrice: roundCurrencyAmount(parsed.totalPrice),
      },
    });

    await reconcileVehicleConflicts(order.vehicleId);
    if (existing.vehicleId !== order.vehicleId) {
      await reconcileVehicleConflicts(existing.vehicleId);
    }
    await syncOrderStaffTasks(order.id, { origin: new URL(request.url).origin });

    await logActivity({
      workspaceId: workspace.id,
      actor: user.name,
      action: "offline_order_updated",
      entityType: "Order",
      entityId: order.id,
      metadata: {
        source: "offline",
        renterName: order.renterName,
        vehicleId: order.vehicleId,
      },
    });

    revalidateOrderSurfaces();
    const refreshed = await fetchOrderForResponse(order.id);
    const conflicts = await findConflictingOrders({
      vehicleId: order.vehicleId,
      pickupDatetime: order.pickupDatetime,
      returnDatetime: order.returnDatetime,
      excludeOrderId: order.id,
    });
    return NextResponse.json({
      order: buildResponseOrder(refreshed),
      // Reported, not refused. Overlaps are legal here -- a fleet does
      // double-book and sort it out -- but "Conflict" with no name sends
      // the operator hunting for a trip the server already found.
      conflicts: conflicts.map((conflict) => ({
        id: conflict.id,
        renterName: conflict.renterName,
        pickupDatetime: conflict.pickupDatetime.toISOString(),
        returnDatetime: conflict.returnDatetime.toISOString(),
        source: conflict.source,
      })),
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: "VALIDATION_ERROR" }, { status: 400 });
    }
    return NextResponse.json({ error: "SAVE_FAILED" }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  const { workspace, user, vehicleIds } = await requireAccessContext();

  try {
    const payload = (await request.json()) as Record<string, unknown>;
    const id = typeof payload.id === "string" ? payload.id : "";

    if (!id) {
      return NextResponse.json({ error: "MISSING_ID" }, { status: 400 });
    }

    const existing = await prisma.order.findFirst({
      where: { id, workspaceId: workspace.id, isArchived: false },
    });

    if (!existing || (vehicleIds && !vehicleIds.includes(existing.vehicleId))) {
      return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
    }

    if (existing.source !== OrderSource.offline) {
      return NextResponse.json({ error: "READ_ONLY_SOURCE" }, { status: 403 });
    }

    if (blocksPlainCancel(existing)) {
      return NextResponse.json({ error: PAID_DIRECT_BOOKING }, { status: 409 });
    }

    const archivedOrder = await prisma.order.update({
      where: { id: existing.id },
      data: {
        isArchived: true,
        status: OrderStatus.cancelled,
        ...cancellationFields(existing, OrderStatus.cancelled),
      },
    });

    await syncOrderOwnerLedger(archivedOrder.id);
    await syncOrderStaffTasks(archivedOrder.id, { origin: new URL(request.url).origin });
    await reconcileVehicleConflicts(existing.vehicleId);
    await logActivity({
      workspaceId: workspace.id,
      actor: user.name,
      action: "offline_order_deleted",
      entityType: "Order",
      entityId: id,
      metadata: {
        source: "offline",
        vehicleId: existing.vehicleId,
      },
    });

    revalidateOrderSurfaces();
    return NextResponse.json({ deletedId: id, archivedId: id });
  } catch {
    return NextResponse.json({ error: "DELETE_FAILED" }, { status: 500 });
  }
}
