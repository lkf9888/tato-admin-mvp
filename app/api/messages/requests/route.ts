import { NextResponse } from "next/server";

import { requireCurrentAdminContext } from "@/lib/auth";
import { loadPendingTuroRequestsStrict } from "@/lib/turo-pending-requests-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Turo requests still waiting on the operator, for the inbox's pinned
 * list to refresh itself: an operator who answers on Turo and comes back
 * to an open tab should see the request go once Turo's follow-up mail
 * lands, without reloading.
 */
export async function GET() {
  let context;
  try {
    context = await requireCurrentAdminContext();
  } catch {
    return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  }
  let requests;
  try {
    requests = await loadPendingTuroRequestsStrict(context.workspace.id);
  } catch (error) {
    console.error("pending Turo requests failed", error);
    // Not an empty list: the pinned cards keep what they show.
    return NextResponse.json({ error: "UNAVAILABLE" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
  return NextResponse.json({ requests }, { headers: { "Cache-Control": "no-store" } });
}
