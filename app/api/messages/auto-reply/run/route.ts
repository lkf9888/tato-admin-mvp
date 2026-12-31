import { NextResponse } from "next/server";

import { runLive } from "@/lib/auto-reply-trial";
import { hasScheduledRunSecret } from "@/lib/cron-auth";
import { isKimiConfigured } from "@/lib/kimi";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const maxDuration = 300;

/**
 * Called by `.github/workflows/auto-reply-trial.yml`: write drafts for the
 * messages that came, for each workspace that has them on. Nothing is
 * sent. A conversation opened before its turn gets its draft then, so
 * nothing depends on this running at once.
 */
export async function POST(request: Request) {
  if (!hasScheduledRunSecret(request)) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  if (!isKimiConfigured()) return NextResponse.json({ workspaces: 0, decided: 0 });
  const on = await prisma.autoReplySetting.findMany({ where: { mode: "draft" }, select: { workspaceId: true } });
  // The last answer started may take two minutes more.
  const until = Date.now() + 150_000;
  let decided = 0;
  let failed = 0;
  let unanswered = 0;
  let stuck = 0;
  for (const { workspaceId } of on) {
    try {
      const done = await runLive(workspaceId, undefined, undefined, until);
      decided += done.decided;
      unanswered += done.failed;
      stuck += done.stuck;
    } catch (error) {
      failed += 1;
      console.error("[auto-reply] drafts failed", workspaceId, error instanceof Error ? ((error as { code?: string }).code ?? error.name) : "unknown");
    }
  }
  // A message the AI failed on is tried again next time. Failing then too,
  // with nothing else written, is something to be told about.
  return NextResponse.json({ workspaces: on.length, decided, failed, unanswered }, { status: failed || (stuck > 0 && decided === 0) ? 500 : 200 });
}
