import { timingSafeEqual } from "crypto";
import { NextResponse } from "next/server";

import { runContractReminderScan } from "@/lib/contract-reminders";
import { runDirectBookingScan } from "@/lib/direct-booking-reminders";

export const runtime = "nodejs";

/** The same shared secret the other scheduled scans present. */
function hasValidSecret(request: Request) {
  const secret = process.env.ALERT_SCAN_SECRET?.trim() || process.env.GMAIL_SYNC_SECRET?.trim();
  if (!secret) return false;
  const bearer = (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  const header = (request.headers.get("x-tato-sync-secret") ?? "").trim();
  const expected = Buffer.from(secret, "utf8");
  return [bearer, header].some((candidate) => {
    const supplied = Buffer.from(candidate, "utf8");
    return supplied.length === expected.length && timingSafeEqual(supplied, expected);
  });
}

/**
 * Called every 15 minutes by `.github/workflows/booking-reminders.yml`:
 * pick-up and return reminders, the held-deposit reminder, and the
 * clean-up of unpaid checkouts' documents (`runDirectBookingScan`), and
 * contract expiry and signing reminders (`runContractReminderScan`).
 */
export async function POST(request: Request) {
  if (!hasValidSecret(request)) {
    return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  }
  const result = await runDirectBookingScan();
  // Contracts ride the same schedule: expiry and signing reminders (v1.93.0).
  const contracts = await runContractReminderScan().catch((error) => ({
    error: error instanceof Error ? error.message : String(error),
  }));
  return NextResponse.json({ ok: true, ...result, contracts });
}
