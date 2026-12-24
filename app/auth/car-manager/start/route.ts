import { NextResponse } from "next/server";

import { carManagerConfig, hostCookie, newState, startLocation, STATE_COOKIE, STATE_SECONDS } from "@/lib/car-manager-auth";

export const dynamic = "force-dynamic";

/** Step 1 of signing in from Car Manager (lib/car-manager-auth.ts). */
export async function GET() {
  const config = carManagerConfig();
  if (!config) return new NextResponse("Not found", { status: 404 });

  const { state, hash } = newState();
  const response = NextResponse.redirect(startLocation(config, hash), 303);
  // __Host-: Secure, path /, no domain. Lax so the top-level return from
  // Car Manager carries it.
  response.cookies.set(STATE_COOKIE, state, hostCookie(STATE_SECONDS));
  response.headers.set("cache-control", "no-store");
  return response;
}
