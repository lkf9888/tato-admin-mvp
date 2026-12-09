import { NextResponse } from "next/server";

import {
  findDeleteRequestUser,
  markDeleteRequestFiled,
  textToMailHtml,
  wasDeleteRequestFiled,
} from "@/lib/account-deletion";
import { sendMail } from "@/lib/email";
import { getI18n } from "@/lib/i18n-server";
import { logActivity } from "@/lib/orders";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

/**
 * The confirming click behind the emailed link. The token proves the person
 * controls the address. This files the request -- an email to the operator
 * with everything needed to act on it, a line in the workspace's activity
 * log, and a receipt to the person -- and deletes nothing: the operator
 * deletes within 30 days, as the privacy policy says.
 */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { token?: unknown } | null;
  const user = await findDeleteRequestUser(body?.token);
  if (!user) return NextResponse.json({ error: "BAD_TOKEN" }, { status: 400 });

  // The request must reach a person, or the page would promise a deletion
  // nobody hears about.
  const operator = (process.env.FEEDBACK_RECIPIENT_EMAIL || process.env.LEGAL_CONTACT_EMAIL || "").trim();
  if (!operator) {
    console.error("[account-deletion] no FEEDBACK_RECIPIENT_EMAIL or LEGAL_CONTACT_EMAIL to send the request to");
    return NextResponse.json({ error: "NOT_CONFIGURED" }, { status: 502 });
  }

  // A second click after the operator already has it is the same request.
  // Marked only once the operator's email was accepted, so a failed first
  // attempt never answers a retry with "received".
  if (wasDeleteRequestFiled(user.id)) return NextResponse.json({ ok: true });

  const owner = user.role === "OWNER";
  const members = user.workspaceId ? await prisma.user.count({ where: { workspaceId: user.workspaceId } }) : 0;
  const operatorText = [
    "A TATO account asked to be deleted from the public account-deletion page, and confirmed from its own mailbox.",
    "",
    `Name: ${user.name}`,
    `Email: ${user.email}`,
    `User id: ${user.id}`,
    `Role: ${user.role}`,
    `Workspace: ${user.workspace?.name ?? "(none)"} (${user.workspaceId ?? "-"}), ${members} account(s)`,
    "",
    owner
      ? "Owner: delete the workspace and everything in it, and its members' accounts, within 30 days."
      : "Team member: remove this account within 30 days; the workspace stays with its owner.",
    "Payment and tax records are kept as the law requires. Reply to reach the person.",
  ].join("\n");
  const filed = await sendMail({
    to: operator,
    subject: `[TATO] Account deletion request: ${user.name} <${user.email}>`,
    text: operatorText,
    html: textToMailHtml(operatorText),
    replyTo: user.email,
  });
  if (!filed.ok) return NextResponse.json({ error: "SEND_FAILED" }, { status: 502 });
  markDeleteRequestFiled(user.id);

  if (user.workspaceId) {
    await logActivity({
      workspaceId: user.workspaceId,
      actor: user.name,
      action: "account_deletion_requested",
      entityType: "User",
      entityId: user.id,
      metadata: { email: user.email, role: user.role },
    }).catch(() => undefined);
  }

  const { messages } = await getI18n();
  const copy = messages.accountDeletion;
  const receipt = copy.doneMailBody(user.email);
  await sendMail({
    to: user.email,
    subject: copy.doneMailSubject,
    text: receipt,
    html: textToMailHtml(receipt),
    replyTo: operator,
  }).catch(() => undefined);

  return NextResponse.json({ ok: true });
}
