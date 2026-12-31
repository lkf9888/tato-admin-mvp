import { NextResponse } from "next/server";
import { z } from "zod";

import { canManageTeam } from "@/lib/access";
import { requireCurrentAdminContext } from "@/lib/auth";
import { HANDOFF_REASONS } from "@/lib/auto-reply-rules";
import { clearReplay, listRuns, replay, trialReport } from "@/lib/auto-reply-trial";
import { isKimiConfigured } from "@/lib/kimi";
import { prisma } from "@/lib/prisma";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const maxDuration = 180;

const query = z.object({
  batch: z.enum(["live", "replay"]).default("replay"),
  filter: z.enum(["would_send", "wrong", "unread", "handoff", "no_reply"]).default("would_send"),
  reason: z.enum(HANDOFF_REASONS).optional(),
  skip: z.coerce.number().int().min(0).max(10_000).default(0),
});

const change = z.discriminatedUnion("action", [
  // No "on": the AI writes, staff send. See AutoReplySetting.
  z.object({ action: z.literal("mode"), mode: z.enum(["off", "draft"]) }),
  z.object({ action: z.literal("replay"), target: z.number().int().min(1).max(1000) }),
  z.object({ action: z.literal("clear") }),
  z.object({ action: z.literal("verdict"), id: z.string().min(1).max(60), verdict: z.enum(["ok", "minor", "severe"]).nullable() }),
]);

/** The numbers, and a page of what the AI made of each message. */
export async function GET(request: Request) {
  const context = await requireCurrentAdminContext().catch(() => null);
  if (!context) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  const parsed = query.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!parsed.success) return NextResponse.json({ error: "VALIDATION_ERROR" }, { status: 400 });
  const [report, page] = await Promise.all([trialReport(context.workspace.id, parsed.data.batch), listRuns(context.workspace.id, parsed.data)]);
  return NextResponse.json({ report, ...page });
}

export async function POST(request: Request) {
  const context = await requireCurrentAdminContext().catch(() => null);
  if (!context) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  const parsed = change.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "VALIDATION_ERROR" }, { status: 400 });
  // What the AI may do, and the word on what it did, are the owner's.
  if (!canManageTeam(context.user)) return NextResponse.json({ error: "OWNER_ONLY" }, { status: 403 });
  const workspaceId = context.workspace.id;
  const input = parsed.data;

  if (input.action === "mode") {
    const by = { mode: input.mode, updatedBy: context.user.name };
    await prisma.autoReplySetting.createMany({ data: [{ workspaceId }], skipDuplicates: true });
    // Pressed twice, it still counts from the first.
    await prisma.autoReplySetting.updateMany({
      where: { workspaceId, mode: { not: input.mode } },
      data: input.mode === "draft" ? { ...by, since: new Date() } : by,
    });
    return NextResponse.json({ mode: input.mode });
  }
  if (input.action === "clear") {
    await clearReplay(workspaceId);
    return NextResponse.json({ ok: true });
  }
  if (input.action === "verdict") {
    const { count } = await prisma.autoReplyRun.updateMany({
      where: { id: input.id, workspaceId, outcome: "would_send" },
      data: { verdict: input.verdict, verdictBy: input.verdict ? context.user.name : null, verdictAt: input.verdict ? new Date() : null },
    });
    return count ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  }

  if (!isKimiConfigured()) return NextResponse.json({ error: "ASSISTANT_NOT_CONFIGURED" }, { status: 503 });
  const allowed = await checkRateLimit({
    scope: "auto_reply_replay",
    identifier: `${workspaceId}:${await getClientIp()}`,
    maxAttempts: 200,
    windowMs: 60 * 60 * 1000,
  });
  if (!allowed.allowed) return NextResponse.json({ error: "RATE_LIMITED" }, { status: 429 });
  const done = await replay({ workspaceId, target: input.target });
  return done.ok ? NextResponse.json(done) : NextResponse.json({ error: done.error }, { status: 409 });
}
