import { NextResponse } from "next/server";

import { utcToZonedDate } from "@/lib/booking-time";
import { hasScheduledRunSecret } from "@/lib/cron-auth";
import { getMessages, type Locale } from "@/lib/i18n";
import { prisma } from "@/lib/prisma";
import { payableRemindersDue } from "@/lib/vehicle-margin";
import { owedFrom, payableRule } from "@/lib/vehicle-margin-server";
import { notifyCategory } from "@/lib/web-push";

export const runtime = "nodejs";

/**
 * Called daily by `.github/workflows/vehicle-payable-reminders.yml`: tell
 * each operator about bills (/vehicle-roi/margin) coming due within their
 * lead time, or overdue by up to a month, that are neither paid nor
 * already reminded. Through the "alerts" notification category, so it
 * reaches subscribed browsers and the PushPlus WeChat channel and can be
 * switched off with the rest of that category.
 *
 * Once per occurrence: the occurrence row is claimed (remindedAt set)
 * before anything is sent, keyed on payable + due date, so two runs at
 * once cannot both send it. When no channel took it -- no browser accepted
 * it and no WeChat message was queued -- the claim is released and the
 * next run tries again.
 *
 * The message names no bill, amount or car. The alerts category reaches
 * every subscribed device in the workspace and the WeChat group, which
 * includes members who cannot open the margin page; the details are
 * there, behind sign-in.
 */
export async function POST(request: Request) {
  if (!hasScheduledRunSecret(request)) {
    return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  }
  const todayOn = utcToZonedDate(new Date());
  const payables = await prisma.vehiclePayable.findMany({
    where: { stoppedAt: null },
    include: { payments: { select: { dueOn: true, paidAt: true, remindedAt: true } } },
  });
  // A workspace has no language of its own; operator alerts are written in
  // Chinese, like the assistant's and the staff-task ones.
  const locale: Locale = "zh";
  const t = getMessages(locale).vehicleMargin;

  let sent = 0;
  for (const payable of payables) {
    const handled = new Set(payable.payments.filter((p) => p.paidAt || p.remindedAt).map((p) => p.dueOn));
    const from = owedFrom(payable.createdAt);
    const due = payableRemindersDue(
      { ...payableRule(payable), remindDaysBefore: payable.remindDaysBefore },
      todayOn,
      handled,
    ).filter((dueOn) => dueOn >= from);
    for (const dueOn of due) {
      // Claim first. A row already there (paid or reminded in between) is skipped.
      const claimed = await prisma.vehiclePayablePayment.updateMany({
        where: { payableId: payable.id, dueOn, paidAt: null, remindedAt: null },
        data: { remindedAt: new Date() },
      });
      if (claimed.count === 0) {
        try {
          await prisma.vehiclePayablePayment.create({ data: { payableId: payable.id, dueOn, remindedAt: new Date() } });
        } catch {
          continue; // Unique key: another run, or a payment, got there first.
        }
      }
      const startedAt = new Date();
      const body = t.reminderBody(dueOn);
      const result = await notifyCategory(payable.workspaceId, "alerts", {
        title: t.reminderTitle,
        body,
        url: "/vehicle-roi/margin",
        tag: `payable-${payable.id}-${dueOn}`,
      });
      // WeChat counts only if the message is actually in its queue (or was
      // already, within the queue's dedupe window): queuing swallows its
      // own errors, so the setting alone says nothing.
      const queued =
        result.sent > 0
          ? null
          : await prisma.pushPlusMessage.findFirst({
              where: {
                workspaceId: payable.workspaceId,
                title: t.reminderTitle,
                content: { contains: dueOn },
                createdAt: { gte: new Date(startedAt.getTime() - 24 * 60 * 60 * 1000) },
              },
              select: { id: true },
            });
      const taken = result.sent > 0 || Boolean(queued);
      if (!taken) {
        await prisma.vehiclePayablePayment.updateMany({
          where: { payableId: payable.id, dueOn, paidAt: null },
          data: { remindedAt: null },
        });
        continue;
      }
      sent += 1;
    }
  }
  return NextResponse.json({ ok: true, sent });
}
