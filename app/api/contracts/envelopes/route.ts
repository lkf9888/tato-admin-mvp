import { after, NextRequest, NextResponse } from "next/server";

import { requireCurrentAdminContext } from "@/lib/auth";
import { healStuckEnvelopes } from "@/lib/contract-finalize";
import { sendEnvelope } from "@/lib/contract-send-envelope";
import { prisma } from "@/lib/prisma";

// Repairing a stuck envelope regenerates its PDF, far more work than a
// plain listing.
export const runtime = "nodejs";
export const maxDuration = 300;

export async function GET(req: NextRequest) {
  const { workspace } = await requireCurrentAdminContext();

  // Repair envelopes whose PDF failed after the last signature, before
  // listing them, so they read as completed.
  await healStuckEnvelopes(workspace.id, {
    publicBase: getPublicBase(req),
    req,
    defer: (task) => after(task),
  });

  const envelopes = await prisma.contractEnvelope.findMany({
    where: { workspaceId: workspace.id },
    orderBy: { createdAt: "desc" },
    take: 100,
    include: {
      template: { select: { id: true, name: true } },
      order: {
        select: {
          id: true,
          renterName: true,
          pickupDatetime: true,
          returnDatetime: true,
          vehicle: { select: { plateNumber: true, nickname: true } },
        },
      },
      recipients: { orderBy: { signingOrder: "asc" } },
    },
  });

  return NextResponse.json({ envelopes: envelopes.map(serializeEnvelope) });
}

export async function POST(req: NextRequest) {
  const { workspace, user } = await requireCurrentAdminContext();
  const body = await req.json().catch(() => null);
  const result = await sendEnvelope({
    workspaceId: workspace.id,
    senderName: user.name,
    body,
    publicBase: getPublicBase(req),
    req,
  });
  if (!result.ok) return NextResponse.json(result.body, { status: result.status });
  return NextResponse.json({
    envelope: serializeEnvelope(result.envelope),
    emailFailures: result.emailFailures,
  });
}

function serializeEnvelope<T extends {
  order?: {
    id: string;
    renterName: string | null;
    pickupDatetime: Date;
    returnDatetime: Date;
    vehicle: { plateNumber: string; nickname: string | null };
  } | null;
}>(envelope: T) {
  const { order, ...rest } = envelope;
  return {
    ...rest,
    booking: order
      ? {
          id: order.id,
          guestName: order.renterName,
          checkIn: order.pickupDatetime.toISOString(),
          checkOut: order.returnDatetime.toISOString(),
          property: {
            name: order.vehicle.plateNumber,
            nickname: order.vehicle.nickname,
          },
        }
      : null,
  };
}

function getPublicBase(req: NextRequest) {
  const origin = req.headers.get("origin") || new URL(req.url).origin;
  return (process.env.APP_URL || origin).replace(/\/$/, "");
}
