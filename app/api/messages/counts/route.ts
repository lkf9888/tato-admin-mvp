import { NextResponse } from "next/server";

import { countOpenTuroTasks } from "@/lib/agent-turo-tasks";
import { requireCurrentAdminContext } from "@/lib/auth";
import { inboxThreadsForBadge } from "@/lib/guest-thread-state";
import { requestThreadKey } from "@/lib/turo-pending-requests";
import { listDueMessages } from "@/lib/message-rules";
import { prisma } from "@/lib/prisma";
import { loadPendingTuroRequests } from "@/lib/turo-pending-requests-server";
import { countOpenUpdates } from "@/lib/turo-updates-data";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * The numbers the navigation shows as badges, in one cheap call meant to
 * be polled:
 *
 * - needsReply: guest conversations with a message not yet opened (the
 *   key keeps its old name for the nav). It counted every unhandled
 *   conversation, so opening one changed nothing and the badge read as
 *   stuck; "Needs reply" on the page still counts those. A Turo request
 *   to book or to change a trip counts too, once per conversation,
 *   until Turo's follow-up settles it or it is marked handled;
 * - pendingOrders: Turo bookings not yet on a car (the orders page's
 *   unassigned basket);
 * - scheduledDue: scheduled guest messages due now and not yet sent;
 * - updatesOpen: Turo mail that needs action -- the updates page's
 *   "Needs action" count, from the same function;
 * - turoTasksOpen: the phone assistant's open Turo to-dos (/turo-tasks).
 */
export async function GET() {
  const { workspace } = await requireCurrentAdminContext();
  const [inbox, requests, pendingOrders, scheduledDue, updatesOpen, turoTasksOpen] = await Promise.all([
    inboxThreadsForBadge(workspace.id),
    loadPendingTuroRequests(workspace.id),
    prisma.pendingOrder.count({ where: { workspaceId: workspace.id } }),
    listDueMessages(workspace.id).then((due) => due.length),
    countOpenUpdates(workspace.id),
    countOpenTuroTasks(workspace.id),
  ]);
  // A request on a conversation already unread is one item, not two;
  // the same rule as the inbox's "Conversation" link.
  const needsReply = new Set([
    ...inbox.unreadKeys,
    ...requests.map((request) => requestThreadKey(request, inbox.threads) ?? `request:${request.emailId}`),
  ]).size;
  return NextResponse.json(
    { needsReply, pendingOrders, scheduledDue, updatesOpen, turoTasksOpen },
    { headers: { "Cache-Control": "no-store" } },
  );
}
