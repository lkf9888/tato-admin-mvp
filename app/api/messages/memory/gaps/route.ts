import { NextResponse } from "next/server";
import { z } from "zod";

import { requireCurrentAdminContext } from "@/lib/auth";
import { listGaps } from "@/lib/auto-reply-trial";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

/** What guests asked that memory does not answer. */
export async function GET() {
  const context = await requireCurrentAdminContext().catch(() => null);
  if (!context) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  return NextResponse.json({ gaps: await listGaps(context.workspace.id) });
}

/** It has been answered, or needs no answer. Asked again, it comes back. */
export async function POST(request: Request) {
  const context = await requireCurrentAdminContext().catch(() => null);
  if (!context) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  const parsed = z.object({ close: z.string().min(1).max(60) }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "VALIDATION_ERROR" }, { status: 400 });
  const { count } = await prisma.memoryGap.updateMany({
    where: { id: parsed.data.close, workspaceId: context.workspace.id, closedAt: null },
    data: { closedAt: new Date(), closedBy: context.user.name },
  });
  return count ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
}
