import { NextRequest, NextResponse } from "next/server";

import { requireCurrentAdminContext } from "@/lib/auth";
import { moveTemplatePage } from "@/lib/contract-template-pages";

export const runtime = "nodejs";
export const maxDuration = 60;

type Params = Promise<{ id: string }>;

/** Move one page to another position; every field travels with its page. */
export async function PATCH(req: NextRequest, { params }: { params: Params }) {
  const { id } = await params;
  const { workspace } = await requireCurrentAdminContext();
  const body = (await req.json().catch(() => null)) as { from?: unknown; to?: unknown } | null;
  const result = await moveTemplatePage({
    workspaceId: workspace.id,
    templateId: id,
    from: Number(body?.from),
    to: Number(body?.to),
    baseUrl: publicBase(req),
  });
  if (!result.ok) return NextResponse.json(result.body, { status: result.status });
  return NextResponse.json({ template: result.template, moved: result.changedFields });
}

function publicBase(req: NextRequest) {
  const origin = req.headers.get("origin") || new URL(req.url).origin;
  return (process.env.APP_URL || origin).replace(/\/$/, "");
}
