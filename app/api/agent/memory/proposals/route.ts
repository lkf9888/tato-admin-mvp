import { z } from "zod";

import { resolveAgentToken, touchAgentToken } from "@/lib/agent-auth";
import { corsPreflight, withCors } from "@/lib/agent-cors";
import { agentActor, mayPropose, ownerSaidSchema } from "@/lib/memory-agent";
import { memoryStatus } from "@/lib/memory-http";
import { memoryFieldsSchema, toFields } from "@/lib/memory-input";
import { loadVehicleFacts, toItem } from "@/lib/memory-items";
import { proposeMemory, withLibraryLock } from "@/lib/memory-server";

export const runtime = "nodejs";

const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("create"), fields: memoryFieldsSchema, ownerSaid: ownerSaidSchema }),
  z.object({ action: z.literal("update"), targetId: z.string().trim().min(1), fields: memoryFieldsSchema, ownerSaid: ownerSaidSchema }),
  z.object({ action: z.literal("delete"), targetId: z.string().trim().min(1), reason: z.string().trim().max(1000).nullish(), ownerSaid: ownerSaidSchema }),
]);

/**
 * Suggest a new entry, a change or a removal. It waits on the memory page
 * for the owner; until then no AI and no agent reads it as true.
 */
export async function POST(request: Request) {
  const agent = await resolveAgentToken(request);
  if (!agent || !mayPropose(agent)) return withCors({ error: "UNAUTHORIZED" }, { status: 401 });
  await touchAgentToken(agent);
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return withCors({ error: "VALIDATION_ERROR", issues: parsed.error.issues.slice(0, 5) }, { status: 400 });
  }
  const body = parsed.data;
  const saved = await withLibraryLock(agent.workspaceId, async (tx, reader) =>
    reader === "memory"
      ? proposeMemory(
          tx,
          agent.workspaceId,
          body.action === "delete"
            ? { action: "delete", targetId: body.targetId, reason: body.reason ?? null }
            : body.action === "update"
              ? { action: "update", targetId: body.targetId, fields: toFields(body.fields) }
              : { action: "create", fields: toFields(body.fields) },
          agentActor(agent, body.ownerSaid),
        )
      : { ok: false as const, error: "NOT_ENABLED" as const },
  );
  if (!saved.ok) return withCors({ error: saved.error }, { status: memoryStatus(saved.error) });
  // The entry as proposed quotes the one it is about, which only a token
  // that may read gets to see.
  if (!agent.scopes.includes("read")) return withCors({ item: { id: saved.memory.id, status: "pending" }, status: "pending" }, { status: 202 });
  return withCors({ item: toItem(saved.memory, await loadVehicleFacts(agent.workspaceId)), status: "pending" }, { status: 202 });
}

export function OPTIONS() {
  return corsPreflight();
}
