import { z } from "zod";

import { authenticateAgent } from "@/lib/agent-auth";
import { corsPreflight, withCors } from "@/lib/agent-cors";
import { agentActor } from "@/lib/memory-agent";
import { memoryStatus } from "@/lib/memory-http";
import { memoryFieldsSchema, toFields } from "@/lib/memory-input";
import { loadVehicleFacts, memoryHistory, toItem, usesOf } from "@/lib/memory-items";
import { confirmMemory, deleteMemory, libraryReader, restoreMemory, updateMemory, withLibraryLock } from "@/lib/memory-server";
import { logActivity } from "@/lib/orders";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

/** One entry's versions, newest first, and what uses it. */
export async function GET(request: Request, { params }: Params) {
  const agent = await authenticateAgent(request, "read");
  if (!agent) return withCors({ error: "UNAUTHORIZED" }, { status: 401 });
  if ((await libraryReader(agent.workspaceId)) !== "memory") return withCors({ error: "NOT_ENABLED" }, { status: 409 });
  const { id } = await params;
  const [history, uses] = await Promise.all([memoryHistory(agent.workspaceId, id), usesOf(agent.workspaceId, id)]);
  if (history.length === 0) return withCors({ error: "NOT_FOUND" }, { status: 404 });
  return withCors({ history, uses });
}

// Every one of these changes what is already there, so every one carries
// the owner's words.
const ownerSaid = z.string().trim().min(2).max(1000);
const expectedVersion = z.number().int().positive();
const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("update"), expectedVersion, fields: memoryFieldsSchema, ownerSaid }),
  z.object({ action: z.literal("delete"), expectedVersion, ownerSaid }),
  z.object({ action: z.literal("confirm"), expectedVersion, ownerSaid }),
  z.object({ action: z.literal("restore"), expectedVersion, ownerSaid }),
]);

export async function POST(request: Request, { params }: Params) {
  const agent = await authenticateAgent(request, "memory:write");
  if (!agent) return withCors({ error: "UNAUTHORIZED" }, { status: 401 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    const words = parsed.error.issues.some((issue) => issue.path[0] === "ownerSaid");
    return withCors(
      { error: words ? "OWNER_WORDS_REQUIRED" : "VALIDATION_ERROR", issues: parsed.error.issues.slice(0, 5) },
      { status: words ? 403 : 400 },
    );
  }
  const { id } = await params;
  const { workspaceId } = agent;
  const body = parsed.data;
  const actor = agentActor(agent, body.ownerSaid);
  const done = await withLibraryLock(workspaceId, async (tx, reader) => {
    if (reader !== "memory") return { ok: false as const, error: "NOT_ENABLED" as const };
    switch (body.action) {
      case "update":
        return updateMemory(tx, workspaceId, id, toFields(body.fields), actor, { expectedVersion: body.expectedVersion });
      case "delete":
        return deleteMemory(tx, workspaceId, id, actor, { expectedVersion: body.expectedVersion });
      case "confirm":
        return confirmMemory(tx, workspaceId, id, actor, { expectedVersion: body.expectedVersion });
      case "restore":
        return restoreMemory(tx, workspaceId, id, actor, { expectedVersion: body.expectedVersion });
    }
  });
  if (!done.ok) return withCors({ error: done.error }, { status: memoryStatus(done.error) });
  await logActivity({
    workspaceId,
    actor: actor.name,
    action: `memory_${{ update: "updated", delete: "deleted", confirm: "confirmed", restore: "restored" }[body.action]}`,
    entityType: "Memory",
    entityId: done.memory.id,
    metadata: { label: done.memory.title },
  }).catch(() => null);
  return withCors({ item: toItem(done.memory, await loadVehicleFacts(workspaceId)) });
}

export function OPTIONS() {
  return corsPreflight();
}
