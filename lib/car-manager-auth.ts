import "server-only";

import { createHash, randomBytes } from "crypto";

/**
 * Signing in from Car Manager (app.speedxauto.co), the SpeedX platform
 * that also opens 修车助手, 拍照屋 and 车辆定位. A second way in beside
 * /login, which stays exactly as it is for everyone else.
 *
 *   /auth/car-manager/start     random state in a __Host- cookie; off to
 *                               Car Manager with sha256(state)
 *   /auth/car-manager/exchange  Car Manager sends the browser back with a
 *                               one-time code; we trade code + state for
 *                               the member's claims, server to server
 *   /auth/car-manager/bind      first time only: the person types their own
 *                               TATO password, binding the Car Manager
 *                               account to that TATO user. Never by email.
 *
 * Only for one Car Manager tenant (SpeedX) and one TATO workspace. With
 * CAR_MANAGER_AUTH not "on", or anything missing, the routes 404 and every
 * Car Manager session stops working: TATO is as it was.
 *
 * Same flow as the 拍照屋 side (photo-sso-wt/car_manager_sso.py). The
 * claims come from a server-to-server TLS response, so the access token's
 * payload is decoded, not verified.
 */

export const MODULE = "tato";
export const STATE_COOKIE = "__Host-tato-cm-state";
export const BIND_COOKIE = "__Host-tato-cm-bind";

/** Options for both cookies: __Host- needs Secure, path / and no domain. */
export function hostCookie(maxAge: number) {
  return { httpOnly: true, secure: true, sameSite: "lax" as const, path: "/", maxAge };
}
export const STATE_SECONDS = 300;
export const BIND_SECONDS = 600;
/** A Car Manager session lasts at most this long; then back through Car Manager. */
export const SESSION_SECONDS = 12 * 3600;
/** How often Car Manager is asked whether the member is still a member. */
export const RECHECK_SECONDS = 60;
/** Prefix of the session cookie's value that marks a Car Manager session. */
export const SESSION_MARK = "~cm_";

const USER_AGENT = "tato-car-manager-sso/1.0";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TOKEN = /^[A-Za-z0-9_-]{20,200}$/;

export type CarManagerConfig = {
  appUrl: string;
  serviceUrl: string;
  serviceKey: string;
  tenantId: string;
  workspaceId: string;
};

/** The configuration, or null when it is off or incomplete. */
export function carManagerConfig(env: NodeJS.ProcessEnv = process.env): CarManagerConfig | null {
  if ((env.CAR_MANAGER_AUTH ?? "").trim().toLowerCase() !== "on") return null;
  const appUrl = (env.CAR_MANAGER_APP_URL ?? "").trim().replace(/\/+$/, "");
  const serviceUrl = (env.CAR_MANAGER_SERVICE_URL ?? "").trim().replace(/\/+$/, "") || appUrl;
  const serviceKey = env.CAR_MANAGER_SERVICE_KEY ?? "";
  const tenantId = (env.CAR_MANAGER_TENANT_ID ?? "").trim().toLowerCase();
  const workspaceId = (env.CAR_MANAGER_WORKSPACE_ID ?? "").trim();
  // https only; a local fake Car Manager on http://localhost is allowed
  // outside production, for trying the flow end to end.
  const allowed = (url: string) =>
    url.startsWith("https://") || (env.NODE_ENV !== "production" && /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(url));
  if (
    !allowed(appUrl) ||
    !allowed(serviceUrl) ||
    serviceKey.length < 32 ||
    !UUID.test(tenantId) ||
    !workspaceId
  ) {
    return null;
  }
  return { appUrl, serviceUrl, serviceKey, tenantId, workspaceId };
}

export function newState() {
  const state = randomBytes(32).toString("base64url");
  return { state, hash: createHash("sha256").update(state).digest("hex") };
}

export function startLocation(config: CarManagerConfig, stateHash: string) {
  return `${config.appUrl}/m/${MODULE}?state_hash=${stateHash}`;
}

export function isToken(value: unknown): value is string {
  return typeof value === "string" && TOKEN.test(value);
}

/** Only the failure's kind and status: never tokens, keys, emails or bodies. */
function log(what: string, reason: string) {
  console.warn(`[car-manager] ${what} failed: ${reason}`);
}

function why(error: unknown) {
  if (error instanceof HttpError) return `HTTP ${error.status}`;
  return error instanceof Error ? error.name : "unknown";
}

class HttpError extends Error {
  constructor(readonly status: number) {
    super(`HTTP ${status}`);
  }
}

type Post = (url: string, key: string, body: unknown) => Promise<unknown>;

/** POST JSON with the service key. No redirects: the key goes only where configured. */
const post: Post = async (url, key, body) => {
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", "x-service-key": key, "user-agent": USER_AGENT },
    body: JSON.stringify(body),
    redirect: "manual",
    cache: "no-store",
    signal: AbortSignal.timeout(5000),
  });
  if (response.status !== 200 || !response.body) throw new HttpError(response.status);
  // Stop reading at 64 KB rather than take whatever is sent.
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > 65536) {
      await reader.cancel();
      throw new Error("TooLarge");
    }
    chunks.push(value);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
};

function decodeClaims(access: unknown): Record<string, unknown> | null {
  if (typeof access !== "string") return null;
  try {
    const part = access.split(".")[1];
    if (!part) return null;
    const value = JSON.parse(Buffer.from(part, "base64url").toString("utf8"));
    return value && typeof value === "object" ? value : null;
  } catch {
    return null;
  }
}

const NAV_MODULES = ["repair", "photo", "gps", "tato"] as const;

/** Only the modules the bar knows, in its order; TATO itself is always there. */
export function navMods(mods: unknown): string[] {
  const list = Array.isArray(mods) ? mods : [];
  return NAV_MODULES.filter((m) => m === MODULE || list.includes(m));
}

export type CarManagerClaims = {
  sub: string;
  tid: string;
  sid: string;
  mods: string[];
  /** For prefilling the bind form only. Never used to pick the TATO user. */
  email: string | null;
};

/** Trade a one-time code for the member's claims; null on anything wrong. */
export async function exchangeCode(
  config: CarManagerConfig,
  code: string,
  state: string,
  http: Post = post,
): Promise<CarManagerClaims | null> {
  if (!isToken(code) || !isToken(state)) return null;
  try {
    const response = await http(`${config.serviceUrl}/v1/service/exchange`, config.serviceKey, {
      code,
      module: MODULE,
      state,
    });
    const body = response && typeof response === "object" ? (response as Record<string, unknown>) : {};
    const claims = decodeClaims(body.access);
    if (!claims) {
      log("exchange", "no usable access token");
      return null;
    }
    const { sub, tid, sid, mods, exp } = claims;
    if (
      typeof tid !== "string" ||
      tid.toLowerCase() !== config.tenantId ||
      typeof sub !== "string" ||
      !UUID.test(sub) ||
      typeof sid !== "string" ||
      !UUID.test(sid) ||
      !Array.isArray(mods) ||
      !mods.includes(MODULE) ||
      typeof exp !== "number" ||
      !Number.isFinite(exp) ||
      exp * 1000 <= Date.now()
    ) {
      log("exchange", "claims do not match (tenant, module, ids or expiry)");
      return null;
    }
    const email = typeof body.email === "string" && body.email.length <= 254 ? body.email.trim() : null;
    return { sub: sub.toLowerCase(), tid: config.tenantId, sid: sid.toLowerCase(), mods: navMods(mods), email };
  } catch (error) {
    log("exchange", why(error));
    return null;
  }
}

/** Is the member still a member with TATO? The modules for the bar, or null (any error too). */
export async function recheckMembership(
  config: CarManagerConfig,
  session: { cmSub: string; cmTenantId: string; cmSid: string },
  http: Post = post,
): Promise<string[] | null> {
  try {
    const response = await http(`${config.serviceUrl}/v1/service/membership`, config.serviceKey, {
      sub: session.cmSub,
      tid: session.cmTenantId,
      sid: session.cmSid,
    });
    const body = response && typeof response === "object" ? (response as Record<string, unknown>) : {};
    if (body.active === true && Array.isArray(body.mods) && body.mods.includes(MODULE)) {
      return navMods(body.mods);
    }
    log("recheck", "member inactive or without TATO");
  } catch (error) {
    log("recheck", why(error));
  }
  return null;
}

/** The session cookie's value for a Car Manager session. */
export function carManagerSessionValue(userId: string, sessionId: string) {
  return `${userId}${SESSION_MARK}${sessionId}`;
}

/** Splits a session cookie's value; sessionId is null for a password session. */
export function parseSessionValue(value: string) {
  const at = value.indexOf(SESSION_MARK);
  if (at < 0) return { userId: value, sessionId: null };
  return { userId: value.slice(0, at), sessionId: value.slice(at + SESSION_MARK.length) || null };
}

export const NAV_HOME = "https://app.speedxauto.co/";
export const NAV_SETTINGS = "https://app.speedxauto.co/account";
export const NAV_LINKS: ReadonlyArray<{ mod: string; label: string; href: string }> = [
  { mod: "repair", label: "Fixdesk", href: "https://repair.speedxrental.com/workbench/auth/start" },
  { mod: "photo", label: "自动拍照屋", href: "https://carwash.speedxrental.com/auth/start" },
  { mod: "gps", label: "GPS 定位", href: "https://gps.speedxrental.com/auth/start" },
  { mod: "tato", label: "TATO", href: "/dashboard" },
];
