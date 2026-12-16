import "server-only";

import { randomUUID } from "crypto";

import { NextResponse } from "next/server";

import { resolveAgentToken, touchAgentToken, type AgentContext } from "@/lib/agent-auth";
import { corsHeaders, withCors } from "@/lib/agent-cors";
import { parseDate } from "@/lib/agent-read";
import type { ReportPeriod } from "@/lib/agent-marketing-report";
import { isPostgres } from "@/lib/db-text";
import { prisma } from "@/lib/prisma";
import { formatRetryAfterSeconds } from "@/lib/rate-limit";

/**
 * The door to `/api/agent/marketing/*`.
 *
 * 401 for no valid token, 403 for a valid token without
 * `marketing:read`, 429 past 60 calls a minute per token. OPTIONS is
 * the one other method answered: a browser's CORS preflight, which
 * carries no token and returns no data. The rate
 * limit reuses the login limiter's table: every call counts as an
 * "attempt", which is a write per request -- acceptable for a handful
 * of aggregate calls a day, and the agreed bound on a runaway loop.
 */
export const MARKETING_RATE_LIMIT = { maxAttempts: 60, windowMs: 60_000 };

export async function gateMarketing(
  request: Request,
): Promise<{ ok: true; agent: AgentContext } | { ok: false; response: NextResponse }> {
  const resolved = await resolveAgentToken(request);
  if (!resolved) return { ok: false, response: withCors({ error: "UNAUTHORIZED" }, { status: 401 }) };
  if (!resolved.scopes.includes("marketing:read")) {
    return { ok: false, response: withCors({ error: "FORBIDDEN", required: "marketing:read" }, { status: 403 }) };
  }

  // One statement counts this call and restarts a stale window, and
  // hands back this call's own count: no gap for concurrent calls to
  // slip through, as a check-then-count or count-then-reset would leave.
  // Refused calls count too, which only keeps a hammering client out
  // until the window ends. SQLite stores Prisma's DateTime as epoch
  // milliseconds; Postgres as timestamp(3), so the same statement is
  // written once per database (lib/db-text.ts, docs/postgres-迁移方案.md).
  const now = Date.now();
  const cutoff = now - MARKETING_RATE_LIMIT.windowMs;
  // Postgres: times go in as UTC text cast to timestamp, so the
  // session's time zone never shifts them (a Date parameter is bound as
  // timestamptz and would be converted to session-local wall time).
  const utc = (ms: number) => new Date(ms).toISOString();
  const [row] = isPostgres()
    ? await prisma.$queryRaw<Array<{ attempts: number | bigint; windowStart: Date }>>`
        INSERT INTO "RateLimitAttempt" ("id", "scope", "identifier", "attempts", "windowStart", "lastAttemptAt")
        VALUES (${randomUUID()}, 'agent_marketing', ${resolved.tokenId}, 1, CAST(${utc(now)} AS timestamp), CAST(${utc(now)} AS timestamp))
        ON CONFLICT ("scope", "identifier") DO UPDATE SET
          "attempts" = CASE WHEN "RateLimitAttempt"."windowStart" < CAST(${utc(cutoff)} AS timestamp) THEN 1 ELSE "RateLimitAttempt"."attempts" + 1 END,
          "windowStart" = CASE WHEN "RateLimitAttempt"."windowStart" < CAST(${utc(cutoff)} AS timestamp) THEN CAST(${utc(now)} AS timestamp) ELSE "RateLimitAttempt"."windowStart" END,
          "lastAttemptAt" = CAST(${utc(now)} AS timestamp)
        RETURNING "attempts", "windowStart"
      `
    : await prisma.$queryRaw<Array<{ attempts: number | bigint; windowStart: number | bigint }>>`
        INSERT INTO "RateLimitAttempt" ("id", "scope", "identifier", "attempts", "windowStart", "lastAttemptAt")
        VALUES (${randomUUID()}, 'agent_marketing', ${resolved.tokenId}, 1, ${now}, ${now})
        ON CONFLICT ("scope", "identifier") DO UPDATE SET
          "attempts" = CASE WHEN "windowStart" < ${cutoff} THEN 1 ELSE "attempts" + 1 END,
          "windowStart" = CASE WHEN "windowStart" < ${cutoff} THEN ${now} ELSE "windowStart" END,
          "lastAttemptAt" = ${now}
        RETURNING "attempts", "windowStart"
      `;
  if (row && Number(row.attempts) > MARKETING_RATE_LIMIT.maxAttempts) {
    const retryAfter = formatRetryAfterSeconds((row.windowStart instanceof Date ? row.windowStart.getTime() : Number(row.windowStart)) + MARKETING_RATE_LIMIT.windowMs - now);
    return {
      ok: false,
      response: NextResponse.json(
        { error: "RATE_LIMITED", retryAfterSeconds: retryAfter },
        { status: 429, headers: { ...corsHeaders(), "Retry-After": String(retryAfter) } },
      ),
    };
  }

  return { ok: true, agent: await touchAgentToken(resolved) };
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** `from`, `to` (YYYY-MM-DD, by trip start) and `fleet`, or a 400. */
export function parseMarketingQuery(
  request: Request,
): { ok: true; period: ReportPeriod; fleet: "managed" | "all"; params: URLSearchParams } | { ok: false; response: NextResponse } {
  const params = new URL(request.url).searchParams;
  // undefined: malformed; null: not given.
  const read = (name: string): string | null | undefined => {
    const raw = params.get(name)?.trim() || null;
    if (raw == null) return null;
    // Round-trip so 2026-02-31 is refused rather than read as March 3.
    if (!DAY.test(raw) || parseDate(`${raw}T00:00:00Z`)?.toISOString().slice(0, 10) !== raw) return undefined;
    return raw;
  };
  const from = read("from");
  const to = read("to");
  const fleetRaw = params.get("fleet")?.trim() || "managed";
  const bad =
    from === undefined ? "from" : to === undefined ? "to" : fleetRaw !== "managed" && fleetRaw !== "all" ? "fleet" : null;
  if (bad) {
    return {
      ok: false,
      response: withCors(
        { error: "VALIDATION_ERROR", field: bad, expected: bad === "fleet" ? "managed | all" : "YYYY-MM-DD" },
        { status: 400 },
      ),
    };
  }
  const period: ReportPeriod = { from: from ?? null, to: to ?? null };
  if (period.from && period.to && period.from > period.to) {
    return { ok: false, response: withCors({ error: "VALIDATION_ERROR", field: "from", expected: "from <= to" }, { status: 400 }) };
  }
  return { ok: true, period, fleet: fleetRaw as "managed" | "all", params };
}

/** Anything but GET on these paths: the scope is read-only, so say so
 *  rather than 405, which reads as "try another method". */
export function marketingMethodNotAllowed() {
  return withCors({ error: "FORBIDDEN", detail: "marketing:read is GET only" }, { status: 403 });
}
