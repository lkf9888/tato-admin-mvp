import { NextResponse } from "next/server";
import { z } from "zod";

import { requireCurrentAdminContext } from "@/lib/auth";
import { draftFor, markUsed } from "@/lib/auto-reply-trial";
import { isKimiConfigured } from "@/lib/kimi";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const maxDuration = 180;

const opened = z.object({ orderId: z.string().trim().min(1).max(60).nullable(), emailIds: z.array(z.string().trim().min(1).max(60)).min(1).max(60) });
const sent = z.object({ id: z.string().trim().min(1).max(60), edited: z.boolean() });

/** The AI's draft for the conversation staff have opened. It is put before
 *  them; sending it is theirs to do, on Turo. */
export async function POST(request: Request) {
  const context = await requireCurrentAdminContext().catch(() => null);
  if (!context) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  const parsed = opened.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "VALIDATION_ERROR" }, { status: 400 });
  if (!isKimiConfigured()) return NextResponse.json({ draft: null });
  const allowed = await checkRateLimit({
    scope: "auto_reply_draft",
    identifier: `${context.workspace.id}:${await getClientIp()}`,
    maxAttempts: 120,
    windowMs: 10 * 60 * 1000,
  });
  if (!allowed.allowed) return NextResponse.json({ error: "RATE_LIMITED" }, { status: 429 });
  return NextResponse.json({ draft: await draftFor({ workspaceId: context.workspace.id, emailIds: parsed.data.emailIds, orderId: parsed.data.orderId }) });
}

/** Staff copied it to Turo, as it was or changed. */
export async function PATCH(request: Request) {
  const context = await requireCurrentAdminContext().catch(() => null);
  if (!context) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  const parsed = sent.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "VALIDATION_ERROR" }, { status: 400 });
  const done = await markUsed({ workspaceId: context.workspace.id, ...parsed.data, by: context.user.name });
  return done ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
}
