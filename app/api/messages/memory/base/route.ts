import { NextResponse } from "next/server";
import { z } from "zod";

import { requireCurrentAdminContext } from "@/lib/auth";
import { isKimiConfigured } from "@/lib/kimi";
import { suggestBase } from "@/lib/memory-base-server";
import { memoryStatus } from "@/lib/memory-http";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const maxDuration = 120;

const schema = z.object({
  /** Both null to begin; then as the last answer gave them. */
  until: z.string().datetime().nullish(),
  cursor: z.number().int().min(0).max(10_000).default(0),
});

/** Suggest entries from what was sent in the last two months, a few at a
 *  time: the page asks again until `next` is null. */
export async function POST(request: Request) {
  const context = await requireCurrentAdminContext().catch(() => null);
  if (!context) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "VALIDATION_ERROR" }, { status: 400 });
  if (!isKimiConfigured()) return NextResponse.json({ error: "ASSISTANT_NOT_CONFIGURED" }, { status: 503 });
  const allowed = await checkRateLimit({
    scope: "memory_base",
    identifier: `${context.workspace.id}:${await getClientIp()}`,
    maxAttempts: 60,
    windowMs: 10 * 60 * 1000,
  });
  if (!allowed.allowed) return NextResponse.json({ error: "RATE_LIMITED" }, { status: 429 });

  const now = new Date();
  const until = parsed.data.until ? new Date(Math.min(new Date(parsed.data.until).getTime(), now.getTime())) : now;
  const done = await suggestBase({
    workspaceId: context.workspace.id,
    until,
    cursor: parsed.data.cursor,
    actor: { name: "TATO", source: "history" },
  });
  if (!done.ok) return NextResponse.json({ error: done.error }, { status: done.error === "SUGGEST_FAILED" ? 502 : memoryStatus(done.error) });
  return NextResponse.json({ until: until.toISOString(), total: done.total, next: done.next, added: done.added });
}
