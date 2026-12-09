import "server-only";

import { createHmac, timingSafeEqual } from "crypto";

import { prisma } from "@/lib/prisma";

/**
 * Asking to delete a TATO account without signing in (/legal/delete-account),
 * which Google Play and the App Store require.
 *
 * The emailed link carries a signed token naming the account, valid for an
 * hour -- stateless, so asking needs no table and leaves nothing behind for
 * an address that never confirms. Opening the link only shows a confirm
 * button; the button's POST makes the request, so a mail scanner following
 * links cannot. Confirming deletes nothing either: it sends the request to
 * the operator, who deletes the workspace or the member within 30 days as
 * the privacy policy says. There is no automatic workspace wipe.
 */

export const DELETE_REQUEST_TTL_MS = 60 * 60 * 1000;
const PURPOSE = "account-delete-request";

function secret() {
  const base = process.env.SESSION_SECRET;
  if (base) return `${base}:${PURPOSE}`;
  if (process.env.NODE_ENV === "production") {
    throw new Error("SESSION_SECRET must be set in production.");
  }
  // A derived key either way, so this token can never pass as a session cookie.
  return `local-dev-secret:${PURPOSE}`;
}

function sign(payload: string) {
  return createHmac("sha256", secret()).update(payload).digest("base64url");
}

/**
 * The token names the account and the address it was sent to: a link mailed
 * to an old address stops working once the account changes its email.
 */
export function signDeleteRequestToken(userId: string, email: string, now = Date.now()): string {
  const payload = Buffer.from(
    JSON.stringify({ uid: userId, em: email.toLowerCase(), exp: now + DELETE_REQUEST_TTL_MS }),
  ).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

/** The account id and address, or null for a missing, forged or expired token. */
export function verifyDeleteRequestToken(token: unknown, now = Date.now()): { userId: string; email: string } | null {
  if (typeof token !== "string") return null;
  const [payload, signature, extra] = token.split(".");
  if (!payload || !signature || extra !== undefined) return null;
  const expected = Buffer.from(sign(payload));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      uid?: unknown;
      em?: unknown;
      exp?: unknown;
    };
    if (typeof data.uid !== "string" || !data.uid || typeof data.em !== "string" || !data.em) return null;
    if (typeof data.exp !== "number" || data.exp < now) return null;
    return { userId: data.uid, email: data.em };
  } catch {
    return null;
  }
}

/** The account a token names, if it still has the address the link was sent to. */
export async function findDeleteRequestUser(token: unknown) {
  const claim = verifyDeleteRequestToken(token);
  if (!claim) return null;
  const user = await prisma.user.findUnique({
    where: { id: claim.userId },
    select: { id: true, name: true, email: true, role: true, workspaceId: true, workspace: { select: { name: true } } },
  });
  return user && user.email.toLowerCase() === claim.email ? user : null;
}

/**
 * Requests already handed to the operator, per account, so a second click
 * says "received" without mailing the operator again. Set only after the
 * operator's email was accepted.
 */
const filedAt = new Map<string, number>();
const FILED_WINDOW_MS = 10 * 60_000;

export function wasDeleteRequestFiled(userId: string, now = Date.now()) {
  const at = filedAt.get(userId);
  return at !== undefined && now - at < FILED_WINDOW_MS;
}

export function markDeleteRequestFiled(userId: string, now = Date.now()) {
  filedAt.set(userId, now);
  if (filedAt.size > 5000) filedAt.clear();
}

/**
 * Where the emailed link points. Never the request's own Host header: this
 * endpoint is public, and a forged Host would mail the account owner a
 * valid token on someone else's domain.
 */
export function deleteLinkBaseUrl(): string | null {
  const fromEnv = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (fromEnv) return fromEnv.replace(/\/$/, "");
  return process.env.NODE_ENV === "production" ? "https://tatocar.co" : "http://localhost:3000";
}

/**
 * At most one email per address and a few per IP in a window, per server
 * (TATO runs as one container). Not a real limiter -- it only stops someone
 * filling an inbox by pressing the button over and over.
 */
const lastSentByKey = new Map<string, number[]>();

export function allowDeleteRequestMail(keys: { email: string; ip: string }, now = Date.now()): boolean {
  const limits: Array<[string, number, number]> = [
    [`email:${keys.email}`, 1, 60_000],
    [`ip:${keys.ip}`, 10, 60 * 60_000],
  ];
  for (const [key, max, windowMs] of limits) {
    const recent = (lastSentByKey.get(key) ?? []).filter((at) => now - at < windowMs);
    if (recent.length >= max) return false;
  }
  for (const [key, , windowMs] of limits) {
    lastSentByKey.set(key, [...(lastSentByKey.get(key) ?? []).filter((at) => now - at < windowMs), now]);
  }
  if (lastSentByKey.size > 5000) lastSentByKey.clear();
  return true;
}

/** Plain text as a minimal HTML email body: escaped, line breaks kept, links clickable. */
export function textToMailHtml(text: string) {
  const escaped = text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const linked = escaped.replace(/https?:\/\/[^\s<]+/g, (url) => `<a href="${url}">${url}</a>`);
  return `<div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 540px; margin: 0 auto; padding: 24px; color: #111318; font-size: 14px; line-height: 22px; white-space: pre-wrap; word-break: break-word;">${linked}</div>`;
}
