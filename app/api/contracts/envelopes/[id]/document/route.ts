import { timingSafeEqual } from "crypto";
import { readFile, stat } from "fs/promises";
import { NextRequest, NextResponse } from "next/server";

import { getCurrentAdminUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { resolveUploadPath } from "@/lib/uploads";

export const runtime = "nodejs";

type Params = Promise<{ id: string }>;

function tokensMatch(supplied: string, expected: string) {
  const a = Buffer.from(supplied, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/**
 * The document an envelope is signed on: the copy frozen when it was sent
 * (v1.92.0, see lib/contract-send.ts). Before, the signing page loaded the
 * template's own file route, which serves whatever the template holds now --
 * so a template edited after sending showed the signer a different document
 * from the one they would sign, and a retired template showed nothing.
 *
 * Same two callers as the signed-PDF route: a signer, with their recipient
 * token on the link, or an admin of the workspace that owns the envelope.
 * A voided envelope is not served to signers.
 */
export async function GET(request: NextRequest, { params }: { params: Params }) {
  const { id } = await params;
  const envelope = await prisma.contractEnvelope.findUnique({
    where: { id },
    select: {
      title: true,
      status: true,
      workspaceId: true,
      pdfPathname: true,
      recipients: { select: { token: true } },
    },
  });
  if (!envelope?.pdfPathname) {
    return NextResponse.json({ error: "DOCUMENT_NOT_FOUND" }, { status: 404 });
  }

  const suppliedToken = request.nextUrl.searchParams.get("token")?.trim() || "";
  let authorized =
    envelope.status !== "VOIDED" &&
    suppliedToken.length > 0 &&
    envelope.recipients.some((recipient) => tokensMatch(suppliedToken, recipient.token));
  if (!authorized) {
    const user = await getCurrentAdminUser();
    authorized = Boolean(
      user?.workspaceId && envelope.workspaceId && user.workspaceId === envelope.workspaceId,
    );
  }
  if (!authorized) {
    // Same shape as not-found, so the route cannot be used to probe ids.
    return NextResponse.json({ error: "DOCUMENT_NOT_FOUND" }, { status: 404 });
  }

  const absolutePath = resolveUploadPath(envelope.pdfPathname);
  const fileStat = await stat(absolutePath).catch(() => null);
  if (!fileStat?.isFile()) {
    return NextResponse.json({ error: "FILE_NOT_FOUND" }, { status: 404 });
  }

  const file = await readFile(absolutePath);
  return new NextResponse(new Uint8Array(file), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Length": String(file.length),
      "Content-Disposition": `inline; filename="${encodeURIComponent(`${envelope.title}.pdf`)}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
