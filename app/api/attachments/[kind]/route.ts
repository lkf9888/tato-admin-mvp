import { NextResponse } from "next/server";

import { loadAttachmentPage, parseAttachmentFilters } from "@/lib/attachment-list";
import { canUseSection } from "@/lib/access";
import { requireAccessContext } from "@/lib/auth";

export const runtime = "nodejs";

type Params = Promise<{ kind: string }>;

/**
 * The next page of the photos (`/api/attachments/photo`) or documents
 * (`/api/attachments/document`) library, after `?cursor=`, with the same
 * `vehicle` and `q` filters the page used. Each path belongs to its own
 * page's section in lib/access.ts, and a member limited to some cars only
 * ever gets files of those cars.
 */
export async function GET(request: Request, { params }: { params: Params }) {
  const { kind: rawKind } = await params;
  if (rawKind !== "photo" && rawKind !== "document") {
    return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  }
  const { user, workspace, vehicleIds } = await requireAccessContext();
  // Checked here as well as by path: the path check sees the raw URL, and an
  // encoded segment (`%70hoto`) would reach this handler as "photo" without
  // matching the section's prefix.
  if (!canUseSection(user, rawKind === "photo" ? "/photos" : "/documents")) {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }
  const url = new URL(request.url);
  const page = await loadAttachmentPage(
    workspace.id,
    {
      kind: rawKind,
      scope: vehicleIds,
      ...parseAttachmentFilters({ vehicle: url.searchParams.get("vehicle"), q: url.searchParams.get("q") }),
    },
    url.searchParams.get("cursor"),
  );
  return NextResponse.json(page, { headers: { "Cache-Control": "no-store" } });
}
