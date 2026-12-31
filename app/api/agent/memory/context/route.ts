import { authenticateAgent } from "@/lib/agent-auth";
import { corsPreflight, withCors } from "@/lib/agent-cors";
import { MEMORY_USAGE } from "@/lib/memory-agent";
import { contextQuery, knowledgeForAgent } from "@/lib/memory-context";
import { libraryReader } from "@/lib/memory-server";
import { TRIP_STAGES } from "@/lib/message-knowledge";

export const runtime = "nodejs";

/** What applies to one trip, or to one car at one stage: read this before
 *  answering a guest. */
export async function GET(request: Request) {
  const agent = await authenticateAgent(request, "read");
  if (!agent) return withCors({ error: "UNAUTHORIZED" }, { status: 401 });
  if ((await libraryReader(agent.workspaceId)) !== "memory") return withCors({ error: "NOT_ENABLED" }, { status: 409 });

  const query = contextQuery(new URL(request.url));
  if (query.stage && !TRIP_STAGES.includes(query.stage)) {
    return withCors({ error: "BAD_STAGE", allowed: TRIP_STAGES }, { status: 400 });
  }
  const found = await knowledgeForAgent(agent.workspaceId, query);
  if (!found) return withCors({ error: "RESERVATION_NOT_FOUND" }, { status: 404 });
  return withCors({
    conversation: found.conversation,
    data: found.entries.map(({ entry, rendered }) => ({
      id: entry.id,
      kind: entry.kind,
      title: entry.label,
      content: rendered,
      covers: entry.vehicleIds === null ? "fleet" : entry.groupName ? `group: ${entry.groupName}` : "this car",
      locked: entry.locked ?? false,
      updatedAt: entry.updatedAt,
    })),
    promptBlock: found.promptBlock,
    usage: MEMORY_USAGE,
  });
}

export function OPTIONS() {
  return corsPreflight();
}
