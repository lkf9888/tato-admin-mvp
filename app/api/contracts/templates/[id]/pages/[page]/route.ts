import { NextRequest, NextResponse } from "next/server";

import { requireCurrentAdminContext } from "@/lib/auth";
import { removeTemplatePage } from "@/lib/contract-template-pages";

export const runtime = "nodejs";
export const maxDuration = 60;

type Params = Promise<{ id: string; page: string }>;

/** Take one page out of a template; fields on it go, later ones move up. */
export async function DELETE(req: NextRequest, { params }: { params: Params }) {
  const { id, page } = await params;
  const { workspace } = await requireCurrentAdminContext();
  const result = await removeTemplatePage({
    workspaceId: workspace.id,
    templateId: id,
    page: Number(page),
    baseUrl: publicBase(req),
  });
  if (!result.ok) return NextResponse.json(result.body, { status: result.status });
  return NextResponse.json({ template: result.template, removedFields: result.changedFields });
}

function publicBase(req: NextRequest) {
  const origin = req.headers.get("origin") || new URL(req.url).origin;
  return (process.env.APP_URL || origin).replace(/\/$/, "");
}
