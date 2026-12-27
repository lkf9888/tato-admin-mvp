import { NextResponse, type NextRequest } from "next/server";

import { createSignedSessionPayload } from "@/lib/auth";
import {
  BIND_COOKIE,
  BIND_SECONDS,
  carManagerConfig,
  carManagerSessionValue,
  exchangeCode,
  hostCookie,
  SESSION_SECONDS,
  STATE_COOKIE,
} from "@/lib/car-manager-auth";
import { prisma } from "@/lib/prisma";
import { ADMIN_COOKIE, ADMIN_SESSION_MAX_AGE_SECONDS, adminCookieOptions } from "@/lib/session-cookie";

export const dynamic = "force-dynamic";

/**
 * A relative Location: behind Railway's proxy `request.url` is the
 * container's own address (https://0.0.0.0:8080), so an absolute URL built
 * from it sends the browser nowhere. Browsers resolve a relative one against
 * the address they actually used.
 */
function seeOther(path: string) {
  return new NextResponse(null, { status: 303, headers: { Location: path } });
}

/** A __Host- cookie is only replaced by one with the same Secure and path. */
function dropState(response: NextResponse) {
  response.cookies.set(STATE_COOKIE, "", hostCookie(0));
}

/**
 * Step 2: Car Manager sends the browser back with a one-time code. A bound
 * account goes straight in; the first time, on to the password bind.
 */
export async function GET(request: NextRequest) {
  const config = carManagerConfig();
  if (!config) return new NextResponse("Not found", { status: 404 });

  const failed = () => {
    const response = seeOther("/auth/car-manager/bind?failed=1");
    dropState(response);
    return response;
  };

  const code = request.nextUrl.searchParams.get("code") ?? "";
  const state = request.cookies.get(STATE_COOKIE)?.value ?? "";
  const claims = await exchangeCode(config, code, state);
  if (!claims) return failed();

  const now = Date.now();
  const link = await prisma.carManagerLink.findUnique({
    where: { cmTenantId_cmSub: { cmTenantId: claims.tid, cmSub: claims.sub } },
    include: { user: { select: { workspaceId: true } } },
  });

  if (link && link.workspaceId === config.workspaceId && link.user.workspaceId === config.workspaceId) {
    const session = await prisma.carManagerSession.create({
      data: {
        cmTenantId: claims.tid,
        cmSub: claims.sub,
        cmSid: claims.sid,
        userId: link.userId,
        mods: JSON.stringify(claims.mods),
        expiresAt: new Date(now + SESSION_SECONDS * 1000),
      },
    });
    const response = seeOther("/dashboard");
    dropState(response);
    response.cookies.set(BIND_COOKIE, "", hostCookie(0));
    response.cookies.set(
      ADMIN_COOKIE,
      createSignedSessionPayload(carManagerSessionValue(link.userId, session.id)),
      adminCookieOptions(ADMIN_SESSION_MAX_AGE_SECONDS),
    );
    return response;
  }

  // First time (or the old binding no longer fits): hold the checked claims
  // for ten minutes while the person proves who they are in TATO.
  const pending = await prisma.carManagerSession.create({
    data: {
      cmTenantId: claims.tid,
      cmSub: claims.sub,
      cmSid: claims.sid,
      email: claims.email,
      mods: JSON.stringify(claims.mods),
      expiresAt: new Date(now + BIND_SECONDS * 1000),
    },
  });
  const response = seeOther("/auth/car-manager/bind");
  dropState(response);
  response.cookies.set(BIND_COOKIE, createSignedSessionPayload(pending.id), hostCookie(BIND_SECONDS));
  return response;
}
