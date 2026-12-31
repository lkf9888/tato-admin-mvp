import { NextResponse } from "next/server";
import { z } from "zod";

import { requireCurrentAdminContext } from "@/lib/auth";
import { decide, situationOf, tripOf, tryOut } from "@/lib/auto-reply";
import { isKimiConfigured } from "@/lib/kimi";
import { buildKnowledgeBlock, TRIP_STAGES } from "@/lib/message-knowledge";
import { loadKnowledge, loadVehicleLabels } from "@/lib/message-knowledge-server";
import { libraryReader } from "@/lib/memory-server";
import { prisma } from "@/lib/prisma";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const maxDuration = 130;

const schema = z.object({
  question: z.string().trim().min(1).max(1000),
  /** A real trip, whose own facts are used... */
  reservationId: z.string().trim().regex(/^\d{5,20}$/).nullish(),
  /** ...or a made-up one. */
  vehicleId: z.string().trim().min(1).max(60).nullish(),
  stage: z.enum(TRIP_STAGES).nullish(),
  pickupLocation: z.string().trim().max(300).nullish(),
  returnLocation: z.string().trim().max(300).nullish(),
});

/** What the AI would answer, from what, or why it would not. Sends
 *  nothing and keeps nothing. */
export async function POST(request: Request) {
  const context = await requireCurrentAdminContext().catch(() => null);
  if (!context) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "VALIDATION_ERROR" }, { status: 400 });
  if (!isKimiConfigured()) return NextResponse.json({ error: "ASSISTANT_NOT_CONFIGURED" }, { status: 503 });
  const allowed = await checkRateLimit({ scope: "memory_try", identifier: `${context.workspace.id}:${await getClientIp()}`, maxAttempts: 40, windowMs: 10 * 60 * 1000 });
  if (!allowed.allowed) return NextResponse.json({ error: "RATE_LIMITED" }, { status: 429 });

  const workspaceId = context.workspace.id;
  if ((await libraryReader(workspaceId)) !== "memory") return NextResponse.json({ error: "NOT_ENABLED" }, { status: 409 });
  const { question, reservationId, vehicleId, stage } = parsed.data;
  if (reservationId) {
    const trip = await tripOf(workspaceId, reservationId);
    if (!trip) return NextResponse.json({ error: "TRIP_NOT_FOUND" }, { status: 404 });
    const turn = [{ id: "try", key: reservationId, inbound: true, at: new Date(), body: question }];
    return NextResponse.json(await decide(await situationOf({ workspaceId, trip, turn, before: [] })));
  }
  const [entries, vehicles, vehicle] = await Promise.all([
    loadKnowledge(workspaceId),
    loadVehicleLabels(workspaceId),
    vehicleId ? prisma.vehicle.findFirst({ where: { id: vehicleId, workspaceId }, select: { id: true, plateNumber: true, brand: true, model: true, year: true, pickupPassword: true } }) : null,
  ]);
  if (vehicleId && !vehicle) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  const pickup = parsed.data.pickupLocation || null;
  const back = parsed.data.returnLocation || null;
  const library = buildKnowledgeBlock({
    entries,
    scope: { vehicleId: vehicle?.id ?? null, stage: stage ?? null, pickupLocation: pickup, returnLocation: back },
    question,
    context: null,
    vehicleLabels: Object.fromEntries(vehicles.map((item) => [item.id, item.label])),
  });
  return NextResponse.json(await tryOut({ workspaceId, question, vehicle, pickup, return: back, library, codes: vehicle?.pickupPassword ? [vehicle.pickupPassword] : [] }));
}
