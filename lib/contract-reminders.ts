import "server-only";

import { sendContractSigningEmail } from "@/lib/contract-email";
import { writeContractAuditLog } from "@/lib/contract-signing";
import { prisma } from "@/lib/prisma";
import { getWorkspaceMailIdentity } from "@/lib/site-sender";
import { getAppUrl } from "@/lib/stripe";

const DAY_MS = 24 * 60 * 60 * 1000;
const RETRY_AFTER_FAILURE_MS = 60 * 60 * 1000;

/**
 * Expire contracts past their deadline, and remind whoever a contract is
 * waiting on (from HostHub, v1.93.0).
 *
 * EXPIRED existed as a status and as a check on the signing page, but nothing
 * ever set it -- so an expired contract stayed 等待签署 forever. Reminders
 * did not exist: a renter who missed the first email was never asked again.
 *
 * Runs with the direct-booking scan every 15 minutes
 * (`/api/direct-booking/reminders`); each reminder is due `reminderEveryDays`
 * after the send or the last reminder, and is claimed before it is sent so
 * two overlapping runs cannot both send it.
 */
export async function runContractReminderScan(now = new Date()) {
  let errors = 0;

  // Only while someone still has to sign: an envelope whose signatures are
  // all in is waiting for its document, which the next page load makes.
  const overdue = await prisma.contractEnvelope.findMany({
    where: {
      status: { in: ["SENT", "PARTIALLY_SIGNED"] },
      expiresAt: { lt: now },
      recipients: { some: { status: { in: ["PENDING", "VIEWED"] } } },
    },
    select: { id: true, workspaceId: true },
  });
  let expired = 0;
  for (const envelope of overdue) {
    const result = await prisma.contractEnvelope.updateMany({
      where: {
        id: envelope.id,
        status: { in: ["SENT", "PARTIALLY_SIGNED"] },
        recipients: { some: { status: { in: ["PENDING", "VIEWED"] } } },
      },
      data: { status: "EXPIRED" },
    });
    if (!result.count) continue;
    expired++;
    await writeContractAuditLog({
      workspaceId: envelope.workspaceId,
      envelopeId: envelope.id,
      event: "EXPIRED",
    }).catch(() => {
      errors++;
    });
  }

  const open = await prisma.contractEnvelope.findMany({
    where: {
      status: { in: ["SENT", "PARTIALLY_SIGNED"] },
      reminderEveryDays: { not: null },
      OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
    },
    select: {
      id: true,
      workspaceId: true,
      title: true,
      message: true,
      sentAt: true,
      lastReminderAt: true,
      reminderEveryDays: true,
      recipients: {
        orderBy: { signingOrder: "asc" },
        select: { id: true, name: true, email: true, status: true, token: true },
      },
    },
  });
  const publicBase = getAppUrl().replace(/\/$/, "");
  let reminded = 0;
  for (const envelope of open) {
    const every = (envelope.reminderEveryDays ?? 0) * DAY_MS;
    const last = envelope.lastReminderAt ?? envelope.sentAt;
    if (!every || !last || now.getTime() - last.getTime() < every) continue;
    const next = envelope.recipients.find((r) => r.status === "PENDING" || r.status === "VIEWED");
    if (!next) continue;
    // Claimed only while it is still out for signature and still waiting
    // on this person: signed, declined or voided since the read, no mail.
    const claimed = await prisma.contractEnvelope.updateMany({
      where: {
        id: envelope.id,
        lastReminderAt: envelope.lastReminderAt,
        status: { in: ["SENT", "PARTIALLY_SIGNED"] },
        recipients: { some: { id: next.id, status: { in: ["PENDING", "VIEWED"] } } },
      },
      data: { lastReminderAt: now },
    });
    if (!claimed.count) continue;
    const identity = await getWorkspaceMailIdentity(envelope.workspaceId);
    const result = await sendContractSigningEmail({
      to: next.email,
      recipientName: next.name,
      contractTitle: envelope.title,
      senderName: identity.brandName,
      brandName: identity.brandName,
      from: identity.from,
      signingUrl: `${publicBase}/sign/${next.token}`,
      message: envelope.message,
      reminder: true,
    });
    await writeContractAuditLog({
      workspaceId: envelope.workspaceId,
      envelopeId: envelope.id,
      recipientId: next.id,
      event: result.ok ? "REMINDER_SENT" : "EMAIL_FAILED",
      metadata: result.ok ? { email: next.email } : { email: next.email, ...result, reason: "reminder" },
    }).catch(() => {});
    if (result.ok) {
      reminded++;
    } else {
      errors++;
      // A failed send does not use up the interval: try again in an hour
      // rather than in N days (and not every 15 minutes either).
      await prisma.contractEnvelope
        .updateMany({
          where: { id: envelope.id, lastReminderAt: now },
          data: { lastReminderAt: new Date(now.getTime() - every + RETRY_AFTER_FAILURE_MS) },
        })
        .catch(() => {});
    }
  }

  return { expired, reminded, errors };
}
