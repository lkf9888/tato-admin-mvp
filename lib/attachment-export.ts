import "server-only";

import { NextResponse } from "next/server";

import { buildAttachmentManifest, parseAttachmentFilters } from "@/lib/attachment-list";
import { canUseSection } from "@/lib/access";
import { requireAccessContext } from "@/lib/auth";

/**
 * Shared with `/api/exports/attachments/document`: the path picks the kind,
 * so each kind's ZIP sits under its own page's section in lib/access.ts.
 * `?kind=document` on the photos path is still honoured for a member who
 * has both pages; the kind's own page is checked either way.
 */
export async function attachmentManifestResponse(request: Request, pathKind: "photo" | "document") {
  const { user, workspace, vehicleIds } = await requireAccessContext();
  const url = new URL(request.url);
  const kind = pathKind === "document" || url.searchParams.get("kind") === "document" ? "document" : "photo";
  if (!canUseSection(user, kind === "document" ? "/documents" : "/photos")) {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }
  const zh = url.searchParams.get("locale") !== "en";
  const items = await buildAttachmentManifest(
    workspace.id,
    {
      kind,
      scope: vehicleIds,
      ...parseAttachmentFilters({ vehicle: url.searchParams.get("vehicle"), q: url.searchParams.get("q") }),
    },
    { vehicleFiles: zh ? "车辆资料" : "Vehicle files" },
  );
  return NextResponse.json({ items }, { headers: { "Cache-Control": "no-store" } });
}
