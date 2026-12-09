import { readFile, stat } from "fs/promises";
import { NextRequest, NextResponse } from "next/server";

import { readAttachmentThumb } from "@/lib/attachment-thumbs";
import { canOpenAttachmentFile } from "@/lib/access";
import { requireCurrentAdminContext } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { resolveUploadPath } from "@/lib/uploads";

export const runtime = "nodejs";

type Params = Promise<{ vehicleId: string }>;

export async function GET(request: NextRequest, { params }: { params: Params }) {
  const { vehicleId } = await params;
  const attachmentId = request.nextUrl.searchParams.get("attachmentId");
  if (!attachmentId) {
    return NextResponse.json({ error: "ATTACHMENT_ID_REQUIRED" }, { status: 400 });
  }

  const { user, workspace } = await requireCurrentAdminContext();
  const attachment = await prisma.orderAttachment.findFirst({
    where: {
      id: attachmentId,
      vehicleId,
      workspaceId: workspace.id,
      isArchived: false,
    },
  });

  if (!attachment) {
    return NextResponse.json({ error: "ATTACHMENT_NOT_FOUND" }, { status: 404 });
  }
  if (!canOpenAttachmentFile(user, "/vehicles", attachment.kind)) {
    return NextResponse.json({ error: "ATTACHMENT_NOT_FOUND" }, { status: 404 });
  }

  const absolutePath = resolveUploadPath(attachment.pathname);
  const fileStat = await stat(absolutePath).catch(() => null);
  if (!fileStat?.isFile()) {
    return NextResponse.json({ error: "FILE_NOT_FOUND" }, { status: 404 });
  }

  // `size=thumb`: the photo grids' small WebP. Anything that cannot be
  // shrunk (a video, a PDF, HEIC) falls through to the original.
  if (request.nextUrl.searchParams.get("size") === "thumb") {
    const thumb = await readAttachmentThumb(attachment);
    if (thumb) {
      return new NextResponse(new Uint8Array(thumb), {
        headers: {
          "Content-Type": "image/webp",
          "Content-Length": String(thumb.length),
          "Cache-Control": "private, max-age=86400",
        },
      });
    }
  }

  const file = await readFile(absolutePath);
  return new NextResponse(file, {
    headers: {
      "Content-Type": attachment.contentType || "application/octet-stream",
      "Content-Length": String(file.length),
      "Content-Disposition": `inline; filename="${encodeURIComponent(attachment.filename || "attachment")}"`,
      "Cache-Control": "private, max-age=300",
    },
  });
}
