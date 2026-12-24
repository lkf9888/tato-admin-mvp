import "server-only";

import { cookies } from "next/headers";

import { readSignedPayload } from "@/lib/auth";
import { BIND_COOKIE, carManagerConfig } from "@/lib/car-manager-auth";
import { prisma } from "@/lib/prisma";

/** The pending Car Manager sign-in this browser holds, if it is still good. */
export async function pendingBind() {
  const config = carManagerConfig();
  if (!config) return null;
  const store = await cookies();
  const id = readSignedPayload(store.get(BIND_COOKIE)?.value);
  if (!id) return null;
  const session = await prisma.carManagerSession.findUnique({ where: { id } });
  if (
    !session ||
    session.userId ||
    session.revokedAt ||
    session.expiresAt <= new Date() ||
    session.cmTenantId !== config.tenantId
  ) {
    return null;
  }
  return { config, session };
}
