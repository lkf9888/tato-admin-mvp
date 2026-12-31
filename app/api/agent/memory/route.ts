import { z } from "zod";

import { authenticateAgent } from "@/lib/agent-auth";
import { corsPreflight, withCors } from "@/lib/agent-cors";
import { parseLimit } from "@/lib/agent-read";
import { agentActor, MEMORY_USAGE, ownerSaidSchema } from "@/lib/memory-agent";
import { MEMORY_KINDS } from "@/lib/memory";
import { memoryStatus } from "@/lib/memory-http";
import { memoryFieldsSchema, toFields } from "@/lib/memory-input";
import { listMemoryItems, loadVehicleFacts, toItem } from "@/lib/memory-items";
import { createMemory, libraryReader, proposeMemory, withLibraryLock } from "@/lib/memory-server";
import { logActivity } from "@/lib/orders";

export const runtime = "nodejs";

/** What this workspace remembers: search and page through it. For one trip
 *  or car, GET /api/agent/memory/context answers better. */
export async function GET(request: Request) {
  const agent = await authenticateAgent(request, "read");
  if (!agent) return withCors({ error: "UNAUTHORIZED" }, { status: 401 });
  if ((await libraryReader(agent.workspaceId)) !== "memory") return withCors({ error: "NOT_ENABLED" }, { status: 409 });

  const url = new URL(request.url);
  const query = z
    .object({ status: z.enum(["active", "pending"]).default("active"), kind: z.enum(MEMORY_KINDS).optional() })
    .safeParse({ status: url.searchParams.get("status") ?? undefined, kind: url.searchParams.get("kind") ?? undefined });
  if (!query.success) return withCors({ error: "VALIDATION_ERROR" }, { status: 400 });
  const vehicleId = url.searchParams.get("vehicleId")?.trim() || null;
  const words = (url.searchParams.get("q") ?? "").toLowerCase().split(/\s+/).filter(Boolean).slice(0, 10);

  const matching = (await listMemoryItems(agent.workspaceId, query.data.status)).filter((item) => {
    if (query.data.kind && item.kind !== query.data.kind) return false;
    if (vehicleId && item.covers && !item.covers.includes(vehicleId)) return false;
    const text = [item.title, item.content, ...item.triggers].join("\n").toLowerCase();
    return words.every((word) => text.includes(word));
  });
  const limit = parseLimit(url.searchParams.get("limit"));
  const cursor = url.searchParams.get("cursor");
  const start = cursor ? matching.findIndex((item) => item.id === cursor) + 1 : 0;
  const page = cursor && start === 0 ? [] : matching.slice(start, start + limit);
  return withCors({
    data: page,
    nextCursor: page.length > 0 && start + limit < matching.length ? page[page.length - 1].id : null,
    usage: MEMORY_USAGE,
  });
}

const createSchema = z.object({ fields: memoryFieldsSchema, ownerSaid: ownerSaidSchema });

/** Add an entry: at once with the owner's words for it, otherwise as a
 *  suggestion. */
export async function POST(request: Request) {
  const agent = await authenticateAgent(request, "memory:write");
  if (!agent) return withCors({ error: "UNAUTHORIZED" }, { status: 401 });
  const parsed = createSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return withCors({ error: "VALIDATION_ERROR", issues: parsed.error.issues.slice(0, 5) }, { status: 400 });
  }
  const fields = toFields(parsed.data.fields);
  const { ownerSaid } = parsed.data;
  const actor = agentActor(agent, ownerSaid);
  const saved = await withLibraryLock(agent.workspaceId, async (tx, reader) =>
    reader !== "memory"
      ? { ok: false as const, error: "NOT_ENABLED" as const }
      : ownerSaid
        ? createMemory(tx, agent.workspaceId, fields, actor)
        : proposeMemory(tx, agent.workspaceId, { action: "create", fields }, actor),
  );
  if (!saved.ok) return withCors({ error: saved.error }, { status: memoryStatus(saved.error) });
  const item = toItem(saved.memory, await loadVehicleFacts(agent.workspaceId));
  if (!ownerSaid) return withCors({ item, status: "pending" }, { status: 202 });
  await logActivity({
    workspaceId: agent.workspaceId,
    actor: `agent:${agent.name}`,
    action: "memory_created",
    entityType: "Memory",
    entityId: saved.memory.id,
    metadata: { label: saved.memory.title },
  }).catch(() => null);
  return withCors({ item });
}

export function OPTIONS() {
  return corsPreflight();
}
