import { NextResponse } from "next/server";

import { allowDeleteRequestMail, deleteLinkBaseUrl, signDeleteRequestToken, textToMailHtml } from "@/lib/account-deletion";
import { sendMail } from "@/lib/email";
import { getI18n } from "@/lib/i18n-server";
import { prisma } from "@/lib/prisma";
import { getClientIp } from "@/lib/rate-limit";
import { normalizeEmail } from "@/lib/utils";

export const runtime = "nodejs";

/**
 * Ask, without signing in, for a TATO account to be deleted. Nothing is
 * deleted or even requested here: if the address has an account, it gets a
 * one-hour confirmation link (lib/account-deletion.ts).
 *
 * Always answers the same, whether or not the address has an account, so
 * this cannot be used to ask "does this person use TATO?".
 */
const SAME_ANSWER = { ok: true };

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { email?: unknown } | null;
  const email = typeof body?.email === "string" ? normalizeEmail(body.email).slice(0, 254) : "";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return NextResponse.json(SAME_ANSWER);

  try {
    if (!allowDeleteRequestMail({ email, ip: await getClientIp() })) return NextResponse.json(SAME_ANSWER);
    const user = await prisma.user.findUnique({ where: { email }, select: { id: true, email: true } });
    const base = deleteLinkBaseUrl();
    if (!user || !base) return NextResponse.json(SAME_ANSWER);

    const { messages } = await getI18n();
    const copy = messages.accountDeletion;
    const url = `${base}/legal/delete-account/confirm?token=${encodeURIComponent(signDeleteRequestToken(user.id, user.email))}`;
    const text = copy.linkMailBody(url);
    await sendMail({ to: user.email, subject: copy.linkMailSubject, text, html: textToMailHtml(text) });
  } catch (error) {
    console.error("[account-deletion] request failed", error);
  }
  return NextResponse.json(SAME_ANSWER);
}
