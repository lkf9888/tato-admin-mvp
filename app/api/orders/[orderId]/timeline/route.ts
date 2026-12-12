import { InboundEmailKind } from "@prisma/client";
import { NextResponse } from "next/server";

import { requireCurrentAdminContext } from "@/lib/auth";
import { buildOrderTimeline } from "@/lib/order-timeline";
import { prisma } from "@/lib/prisma";

type Params = Promise<{ orderId: string }>;

/** Activity entries that record an order being cancelled. */
const CANCEL_ACTIONS = ["direct_booking_cancelled", "booking_cancel_approved"];

/**
 * One order's booked / confirmed / cancelled times. Where the order's own
 * field is empty, a time already recorded elsewhere stands in: the
 * arrival of Turo's booking or cancellation email linked to this trip,
 * or the activity entry of a cancel made in TATO. Nothing is guessed.
 */
export async function GET(_request: Request, { params }: { params: Params }) {
  const { orderId } = await params;
  const { workspace } = await requireCurrentAdminContext();
  const order = await prisma.order.findFirst({
    where: { id: orderId, workspaceId: workspace.id },
    select: {
      id: true,
      source: true,
      status: true,
      createdAt: true,
      bookedAt: true,
      confirmedAt: true,
      cancelledAt: true,
      earningBeforeCancel: true,
      totalPrice: true,
      depositAmount: true,
      sourceMetadata: true,
    },
  });
  if (!order) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });

  const [bookingEmail, cancelEmail, cancelLog, payments] = await Promise.all([
    order.bookedAt || order.source !== "turo"
      ? null
      : prisma.inboundEmail.findFirst({
          where: { workspaceId: workspace.id, orderId: order.id, kind: InboundEmailKind.BOOKING_CREATED },
          orderBy: { receivedAt: "asc" },
          select: { receivedAt: true },
        }),
    order.cancelledAt || order.status !== "cancelled"
      ? null
      : prisma.inboundEmail.findFirst({
          where: { workspaceId: workspace.id, orderId: order.id, kind: InboundEmailKind.BOOKING_CANCELLED },
          orderBy: { receivedAt: "asc" },
          select: { receivedAt: true },
        }),
    order.cancelledAt || order.status !== "cancelled"
      ? null
      : prisma.activityLog.findFirst({
          where: { workspaceId: workspace.id, entityId: order.id, action: { in: CANCEL_ACTIONS } },
          orderBy: { createdAt: "asc" },
          select: { createdAt: true },
        }),
    order.status !== "cancelled"
      ? []
      : prisma.orderPayment.findMany({ where: { orderId: order.id }, select: { amount: true, paidAt: true, note: true } }),
  ]);
  // Only an instalment plan's rows are everything that was paid; on any
  // other booking they are extra charges, already in totalPrice.
  const paidTotal = payments.some((payment) => payment.note?.startsWith("Period "))
    ? payments.reduce((sum, payment) => (payment.paidAt ? sum + payment.amount : sum), 0)
    : null;

  return NextResponse.json({
    timeline: buildOrderTimeline(order, {
      bookingEmailAt: bookingEmail?.receivedAt ?? null,
      cancelRecordedAt: cancelEmail?.receivedAt ?? cancelLog?.createdAt ?? null,
      paidTotal,
    }),
  });
}
