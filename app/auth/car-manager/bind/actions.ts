"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { createSignedSessionPayload, normalizeEmail, validateAdminCredentials } from "@/lib/auth";
import { BIND_COOKIE, carManagerSessionValue, hostCookie, recheckMembership, SESSION_SECONDS } from "@/lib/car-manager-auth";
import { prisma } from "@/lib/prisma";
import { checkRateLimit, getClientIp, recordFailedAttempt, resetAttempts } from "@/lib/rate-limit";
import { pendingBind } from "./pending";
import { ADMIN_COOKIE, ADMIN_SESSION_MAX_AGE_SECONDS, adminCookieOptions } from "@/lib/session-cookie";

// The same buckets and limits as /login (app/actions.ts), so the bind form
// is no way around the sign-in lockout.
const EMAIL_LIMIT = 5;
const IP_LIMIT = 10;
const WINDOW_MS = 15 * 60 * 1000;

/**
 * First sign-in from Car Manager: the person's own TATO email and password
 * bind their Car Manager account to that TATO user. Only users of the
 * SpeedX workspace can be bound.
 */
export async function bindCarManagerAction(formData: FormData) {
  const pending = await pendingBind();
  if (!pending) redirect("/auth/car-manager/bind?failed=1");
  const { config, session } = pending;
  // The form names the sign-in it was shown for. A second tab that started
  // another Car Manager sign-in has replaced the cookie since: refuse
  // rather than bind this TATO user to the other Car Manager account.
  if (formData.get("pending") !== session.id) redirect("/auth/car-manager/bind?error=changed");

  const email = normalizeEmail(String(formData.get("email") ?? ""));
  const password = String(formData.get("password") ?? "");
  const ip = await getClientIp();

  for (const [scope, identifier, maxAttempts] of [
    ["login_email", email, EMAIL_LIMIT],
    ["login_ip", ip, IP_LIMIT],
    ["car_manager_bind", session.cmSub, EMAIL_LIMIT],
  ] as const) {
    if (!identifier) continue;
    const decision = await checkRateLimit({ scope, identifier, maxAttempts, windowMs: WINDOW_MS });
    if (!decision.allowed) redirect("/auth/car-manager/bind?error=throttled");
  }

  const fail = async (error: string) => {
    for (const [scope, identifier] of [
      ["login_email", email],
      ["login_ip", ip],
      ["car_manager_bind", session.cmSub],
    ] as const) {
      if (identifier) await recordFailedAttempt({ scope, identifier, windowMs: WINDOW_MS });
    }
    redirect(`/auth/car-manager/bind?error=${error}`);
  };

  const credentials = email && password ? await validateAdminCredentials(email, password) : null;
  if (!credentials) return fail("invalid");
  const user = credentials.user;
  // One message for both: which of the two was wrong is not said.
  if (user.workspaceId !== config.workspaceId) return fail("invalid");

  // The pending sign-in can be ten minutes old: Car Manager must still say
  // this member has TATO before a binding is made or replaced.
  if (!(await recheckMembership(config, session))) {
    await prisma.carManagerSession.updateMany({ where: { id: session.id }, data: { revokedAt: new Date() } });
    redirect("/auth/car-manager/bind?failed=1");
  }

  const now = new Date();
  const bound = await prisma.$transaction(async (tx) => {
    // Claim the pending sign-in once: a second submit finds it taken.
    const claimed = await tx.carManagerSession.updateMany({
      where: { id: session.id, userId: null, revokedAt: null, expiresAt: { gt: now } },
      data: {
        userId: user.id,
        email: null,
        checkedAt: now,
        expiresAt: new Date(now.getTime() + SESSION_SECONDS * 1000),
      },
    });
    if (claimed.count !== 1) return false;
    // A new binding replaces an old one on either side.
    await tx.carManagerLink.deleteMany({
      where: { cmTenantId: session.cmTenantId, OR: [{ cmSub: session.cmSub }, { userId: user.id }] },
    });
    await tx.carManagerLink.create({
      data: { cmTenantId: session.cmTenantId, cmSub: session.cmSub, userId: user.id, workspaceId: config.workspaceId },
    });
    return true;
  });
  if (!bound) redirect("/auth/car-manager/bind?failed=1");

  await resetAttempts({ scope: "login_email", identifier: email });
  await resetAttempts({ scope: "car_manager_bind", identifier: session.cmSub });

  const store = await cookies();
  store.set(BIND_COOKIE, "", hostCookie(0));
  store.set(
    ADMIN_COOKIE,
    createSignedSessionPayload(carManagerSessionValue(user.id, session.id)),
    adminCookieOptions(ADMIN_SESSION_MAX_AGE_SECONDS),
  );
  redirect("/dashboard");
}
