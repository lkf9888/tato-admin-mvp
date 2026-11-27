import { after } from "next/server";

import { requireCurrentAdminContext } from "@/lib/auth";
import { healStuckEnvelopes } from "@/lib/contract-finalize";
import { prisma } from "@/lib/prisma";
import { getI18n } from "@/lib/i18n-server";
import { getAppUrl } from "@/lib/stripe";
import ContractsClient from "./ContractsClient";

// Opening the page can finish an envelope whose PDF failed earlier.
export const maxDuration = 300;

export default async function ContractsPage() {
  const { workspace, user } = await requireCurrentAdminContext();
  const { locale } = await getI18n();

  // An envelope with every signature in but no document repairs itself on
  // the next visit here; the signers cannot re-submit to unstick it.
  await healStuckEnvelopes(workspace.id, {
    publicBase: getAppUrl().replace(/\/$/, ""),
    defer: (task) => after(task),
  });

  const [templates, envelopes, bookings, textPresets] = await Promise.all([
    prisma.contractTemplate.findMany({
      where: { workspaceId: workspace.id, active: true },
      orderBy: { createdAt: "desc" },
      include: {
        fields: { orderBy: [{ page: "asc" }, { sortOrder: "asc" }] },
        recipients: { orderBy: { signingOrder: "asc" } },
      },
    }),
    prisma.contractEnvelope.findMany({
      where: { workspaceId: workspace.id },
      orderBy: { createdAt: "desc" },
      take: 100,
      include: {
        template: { select: { id: true, name: true } },
        recipients: { orderBy: { signingOrder: "asc" } },
        order: {
          select: {
            id: true,
            renterName: true,
            pickupDatetime: true,
            returnDatetime: true,
            vehicle: { select: { plateNumber: true, nickname: true } },
          },
        },
      },
    }),
    prisma.order.findMany({
      // Cancelled trips stay on the calendar as a strip now, unarchived;
      // nobody signs a contract for one.
      where: { workspaceId: workspace.id, isArchived: false, status: { not: "cancelled" } },
      orderBy: { pickupDatetime: "desc" },
      take: 200,
      select: {
        id: true,
        renterName: true,
        pickupDatetime: true,
        returnDatetime: true,
        vehicle: { select: { plateNumber: true, nickname: true } },
      },
    }),
    prisma.contractTextPreset.findMany({
      where: { workspaceId: workspace.id },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  return (
    <ContractsClient
      locale={locale}
      userId={workspace.id}
      userEmail={user.email}
      templates={JSON.parse(JSON.stringify(templates))}
      envelopes={JSON.parse(JSON.stringify(envelopes.map(({ order, ...envelope }) => ({
        ...envelope,
        booking: order
          ? {
              id: order.id,
              guestName: order.renterName,
              checkIn: order.pickupDatetime,
              checkOut: order.returnDatetime,
              property: {
                name: order.vehicle.plateNumber,
                nickname: order.vehicle.nickname,
              },
            }
          : null,
      }))))}
      textPresets={JSON.parse(JSON.stringify(textPresets))}
      bookings={bookings.map((booking) => ({
        id: booking.id,
        guestName: booking.renterName,
        guestEmail: null,
        checkIn: booking.pickupDatetime.toISOString(),
        checkOut: booking.returnDatetime.toISOString(),
        property: {
          name: booking.vehicle.plateNumber,
          nickname: booking.vehicle.nickname,
        },
      }))}
    />
  );
}
