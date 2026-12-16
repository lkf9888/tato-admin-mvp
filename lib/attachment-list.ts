import "server-only";

import { textContains } from "@/lib/db-text";
import type { OrderAttachmentKind, Prisma } from "@prisma/client";

import { utcToZonedDate } from "@/lib/booking-time";
import { prisma } from "@/lib/prisma";
import { isImageAttachment, isVideoAttachment } from "@/lib/uploads";

/**
 * The photos and documents pages' filter, and the ZIP export's: one
 * definition, so the archive holds exactly what the page lists.
 *
 * Attached to a trip or a car (anything else is a stray upload), of one
 * kind, optionally on some cars, optionally matching a search. Combined
 * with AND -- writing the car filter as a second `OR` key, as the pages
 * once did, silently replaced the "attached to something" condition.
 */
export function attachmentListWhere(
  workspaceId: string,
  filters: { kind: OrderAttachmentKind; vehicleIds: string[]; q: string; scope?: string[] | null },
): Prisma.OrderAttachmentWhereInput {
  const and: Prisma.OrderAttachmentWhereInput[] = [
    { OR: [{ orderId: { not: null } }, { vehicleId: { not: null } }] },
  ];
  // A car-limited member's cars, on top of whatever cars they chose.
  if (filters.scope) {
    and.push({ OR: [{ vehicleId: { in: filters.scope } }, { order: { vehicleId: { in: filters.scope } } }] });
  }
  if (filters.vehicleIds.length) {
    and.push({
      OR: [{ vehicleId: { in: filters.vehicleIds } }, { order: { vehicleId: { in: filters.vehicleIds } } }],
    });
  }
  if (filters.q) {
    and.push({
      OR: [
        { filename: textContains(filters.q) },
        { order: { renterName: textContains(filters.q) } },
        { order: { renterPhone: textContains(filters.q) } },
        { order: { notes: textContains(filters.q) } },
        ...(filters.kind === "document" ? [{ order: { contractNumber: textContains(filters.q) } }] : []),
        { order: { vehicle: { plateNumber: textContains(filters.q) } } },
        { order: { vehicle: { nickname: textContains(filters.q) } } },
        { vehicle: { plateNumber: textContains(filters.q) } },
        { vehicle: { nickname: textContains(filters.q) } },
      ],
    });
  }
  return { workspaceId, isArchived: false, kind: filters.kind, AND: and };
}

/** How many files one page of the photos or documents library holds. */
export const ATTACHMENT_PAGE_SIZE = 48;

/** One row of the photos or documents library, as the browser gets it. */
export type AttachmentListItem = {
  id: string;
  url: string;
  /** The grid's small picture: a photo's WebP thumbnail, null for videos and files. */
  thumbUrl: string | null;
  filename: string | null;
  size: number | null;
  uploadedAt: string;
  isVideo: boolean;
  vehicleLabel: string;
  renterName: string | null;
};

function encodeCursor(uploadedAt: Date, id: string) {
  return `${uploadedAt.getTime()}_${id}`;
}

function decodeCursor(cursor: string | null | undefined) {
  const match = /^(\d+)_(.+)$/.exec(cursor ?? "");
  if (!match) return null;
  return { uploadedAt: new Date(Number(match[1])), id: match[2] };
}

/**
 * One page of the library, newest first, continuing after `cursor`. The
 * cursor is the last row's upload time and id, not an offset, so a file
 * uploaded while someone scrolls neither repeats nor hides a row.
 */
export async function loadAttachmentPage(
  workspaceId: string,
  filters: { kind: OrderAttachmentKind; vehicleIds: string[]; q: string; scope?: string[] | null },
  cursor?: string | null,
  take = ATTACHMENT_PAGE_SIZE,
): Promise<{ items: AttachmentListItem[]; nextCursor: string | null }> {
  const where = attachmentListWhere(workspaceId, filters);
  const after = decodeCursor(cursor);
  if (after) {
    (where.AND as Prisma.OrderAttachmentWhereInput[]).push({
      OR: [
        { uploadedAt: { lt: after.uploadedAt } },
        { uploadedAt: after.uploadedAt, id: { lt: after.id } },
      ],
    });
  }
  const rows = await prisma.orderAttachment.findMany({
    where,
    orderBy: [{ uploadedAt: "desc" }, { id: "desc" }],
    take: take + 1,
    select: {
      id: true,
      orderId: true,
      vehicleId: true,
      filename: true,
      contentType: true,
      size: true,
      uploadedAt: true,
      vehicle: { select: { plateNumber: true, nickname: true } },
      order: {
        select: { renterName: true, vehicle: { select: { plateNumber: true, nickname: true } } },
      },
    },
  });
  const page = rows.slice(0, take);
  const items = page.flatMap((row): AttachmentListItem[] => {
    const vehicle = row.vehicle ?? row.order?.vehicle;
    if (!vehicle) return [];
    const url = row.vehicleId
      ? `/api/vehicles/${row.vehicleId}/attachments/file?attachmentId=${row.id}`
      : `/api/orders/${row.orderId}/attachments/file?attachmentId=${row.id}`;
    const isVideo = isVideoAttachment(row.contentType, row.filename);
    return [
      {
        id: row.id,
        url,
        thumbUrl: !isVideo && isImageAttachment(row.contentType, row.filename) ? `${url}&size=thumb` : null,
        filename: row.filename,
        size: row.size,
        uploadedAt: row.uploadedAt.toISOString(),
        isVideo,
        vehicleLabel: `${vehicle.plateNumber} · ${vehicle.nickname}`,
        renterName: row.order?.renterName ?? null,
      },
    ];
  });
  const last = page[page.length - 1];
  return { items, nextCursor: rows.length > take && last ? encodeCursor(last.uploadedAt, last.id) : null };
}

export function parseAttachmentFilters(params: { vehicle?: string | null; q?: string | null }) {
  return {
    vehicleIds: params.vehicle ? params.vehicle.split(",").filter(Boolean) : [],
    q: params.q?.trim() ?? "",
  };
}

/** A path segment safe in a ZIP on every OS. */
function safeSegment(value: string) {
  return value.replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_").replace(/\s+/g, " ").trim().slice(0, 80) || "_";
}

/**
 * Every matching file, with the folder it goes in: the car, then the trip
 * (pick-up day and guest), or the car's own files. Names are made unique
 * inside a folder, since two phones both call their photo IMG_0001.
 */
export async function buildAttachmentManifest(
  workspaceId: string,
  filters: { kind: OrderAttachmentKind; vehicleIds: string[]; q: string; scope?: string[] | null },
  labels: { vehicleFiles: string },
) {
  const rows = await prisma.orderAttachment.findMany({
    where: attachmentListWhere(workspaceId, filters),
    orderBy: { uploadedAt: "asc" },
    select: {
      id: true,
      orderId: true,
      vehicleId: true,
      filename: true,
      size: true,
      uploadedAt: true,
      vehicle: { select: { plateNumber: true } },
      order: {
        select: { renterName: true, pickupDatetime: true, vehicle: { select: { plateNumber: true } } },
      },
    },
  });

  const used = new Map<string, Set<string>>();
  return rows.map((row) => {
    const plate = row.order?.vehicle.plateNumber ?? row.vehicle?.plateNumber ?? "_";
    const folder = row.order
      ? `${safeSegment(plate)}/${safeSegment(`${utcToZonedDate(row.order.pickupDatetime)} ${row.order.renterName}`)}`
      : `${safeSegment(plate)}/${safeSegment(labels.vehicleFiles)}`;
    const original = safeSegment(row.filename || `${row.id}`);
    const names = used.get(folder) ?? new Set<string>();
    let name = original;
    for (let n = 2; names.has(name.toLowerCase()); n += 1) {
      const dot = original.lastIndexOf(".");
      name = dot > 0 ? `${original.slice(0, dot)} (${n})${original.slice(dot)}` : `${original} (${n})`;
    }
    names.add(name.toLowerCase());
    used.set(folder, names);
    return {
      path: `${folder}/${name}`,
      size: row.size ?? 0,
      // The same route the pages link to, so the files come down with the
      // same access check.
      url: row.vehicleId
        ? `/api/vehicles/${row.vehicleId}/attachments/file?attachmentId=${row.id}`
        : `/api/orders/${row.orderId}/attachments/file?attachmentId=${row.id}`,
    };
  });
}
