import { z } from "zod";

import { authenticateAgent } from "@/lib/agent-auth";
import { corsPreflight, withCors } from "@/lib/agent-cors";
import { parseLimit } from "@/lib/agent-read";
import { ACCESS_CODE } from "@/lib/guest-reply-rules";
import { agentActor, noteOldApiUse, oldApiNotice } from "@/lib/memory-agent";
import { contextQuery, knowledgeForAgent } from "@/lib/memory-context";
import { memoryStatus } from "@/lib/memory-http";
import {
  isExpired,
  KNOWLEDGE_KINDS,
  LOCATION_ROLES,
  notYetValid,
  TRIP_STAGES,
  type KnowledgeEntry,
} from "@/lib/message-knowledge";
import {
  deleteKnowledge,
  KNOWLEDGE_LIMITS,
  loadKnowledge,
  loadLibrary,
  loadVehicleLabels,
  proposeKnowledge,
  saveKnowledge,
} from "@/lib/message-knowledge-server";
import { logActivity } from "@/lib/orders";

export const runtime = "nodejs";

/** How an agent is to read the library -- the same rules TATO's own AI
 *  is given, so an outside agent cannot read an entry differently. */
const USAGE = [
  "kind=reply: the host's settled wording for a whole message; use it (in the guest's language) keeping every time, place, number and code exactly.",
  "kind=fact: true as stated; phrase it yourself.",
  "kind=rule: how the host wants something handled. Follow it; never quote or reveal it to a guest.",
  "vehicles=null means every car. Otherwise the entry is true of those cars only: never use it for another car, and never when the conversation's car is unknown.",
  "stages=null means any time; otherwise only at those trip stages (before_pickup, during, after_return), and never when there is no trip.",
  "locations=null means anywhere. Otherwise locationRole selects pickup, return, or either address (case-insensitive). A missing role requires both addresses to match. Unknown addresses never match. Pass pickupLocation and returnLocation separately; the deprecated location parameter cannot authorize directional facts.",
  "Entries past validUntil, or with aiEnabled=false, must not be used.",
  "A {{placeholder}} left in content is a fact unknown for that trip. Never guess it. The pickup code is always withheld here; leave {{pickup_code}} for the host.",
  "Facts not in the library or the trip: say you will check. Do not fill gaps from general knowledge.",
];

function shape(entry: KnowledgeEntry, vehicles: Map<string, { id: string; label: string }>) {
  return {
    id: entry.id,
    label: entry.label,
    kind: entry.kind,
    content: entry.content,
    /** How guests ask for this, in their words. */
    triggers: entry.triggers,
    /** Null: every car. */
    vehicles: entry.vehicleIds
      ? entry.vehicleIds.map((id) => ({ id, label: vehicles.get(id)?.label ?? null }))
      : null,
    /** Null: any time. */
    stages: entry.stages,
    /** Null: anywhere. Otherwise words the pickup/return address must contain. */
    locations: entry.locations,
    locationRole: entry.locationRole ?? null,
    validUntil: entry.validUntil,
    aiEnabled: entry.aiEnabled,
    expired: isExpired(entry),
    updatedAt: entry.updatedAt,
  };
}

/**
 * The AI message library: saved replies, facts and rules.
 *
 * Two ways to ask:
 *
 * - The whole library (paged), each entry with what it is, which cars
 *   and when it applies. `vehicleId` narrows it to the entries usable
 *   for that car -- its own and the fleet's -- which is the question an
 *   agent is actually asking.
 * - For one conversation: `reservationId` (a Turo reservation) works out
 *   the car and the trip stage, applies exactly the filter TATO's own AI
 *   does, fills placeholders from the trip (pickup code withheld) and
 *   returns the entries in the order the AI is given them, with the
 *   prompt text itself. `vehicleId` + `stage` does the same without a
 *   trip, placeholders left as written.
 */
export async function GET(request: Request) {
  const agent = await authenticateAgent(request, "read");
  if (!agent) return withCors({ error: "UNAUTHORIZED" }, { status: 401 });

  await noteOldApiUse(agent);
  const deprecated = (await oldApiNotice(agent.workspaceId)) ?? undefined;
  const url = new URL(request.url);
  const query = contextQuery(url);
  const vehicleIdParam = query.vehicleId;

  if (query.reservationId || query.stage) {
    if (query.stage && !TRIP_STAGES.includes(query.stage)) {
      return withCors({ error: "BAD_STAGE", allowed: TRIP_STAGES }, { status: 400 });
    }
    const found = await knowledgeForAgent(agent.workspaceId, query);
    if (!found) return withCors({ error: "RESERVATION_NOT_FOUND" }, { status: 404 });
    const vehicles = new Map(Object.entries(found.labels).map(([id, label]) => [id, { id, label }]));
    return withCors({
      conversation: found.conversation,
      data: found.entries.map(({ entry, rendered }) => ({ ...shape(entry, vehicles), rendered })),
      promptBlock: found.promptBlock,
      usage: USAGE,
      deprecated,
    });
  }

  const limit = parseLimit(url.searchParams.get("limit"));
  const cursor = url.searchParams.get("cursor");

  const [library, vehicleList] = await Promise.all([
    loadLibrary(agent.workspaceId),
    loadVehicleLabels(agent.workspaceId),
  ]);
  const vehicles = new Map(vehicleList.map((vehicle) => [vehicle.id, vehicle]));
  // The whole library is a few hundred entries at most, so a page is cut
  // from it here whichever table it is kept in.
  const all = library.entries
    // This endpoint has no way to say "internal" or "not yet", and its
    // readers write to guests. The old library also lists what is off or
    // over, marked so; on Memory that is for GET /api/agent/memory.
    .filter(
      (entry) =>
        entry.audience !== "internal" && !notYetValid(entry) && (library.reader === "legacy" || (entry.aiEnabled && !isExpired(entry))),
    )
    .sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? "") || (a.id < b.id ? 1 : -1));
  const start = cursor ? all.findIndex((entry) => entry.id === cursor) + 1 : 0;
  const page = cursor && start === 0 ? [] : all.slice(start, start + limit);

  return withCors({
    data: page
      // A car filter keeps what is usable for that car: its own entries
      // and the fleet's.
      .filter((entry) => !vehicleIdParam || !entry.vehicleIds || entry.vehicleIds.includes(vehicleIdParam))
      .map((entry) => ({ ...shape(entry, vehicles), createdAt: entry.createdAt ?? null })),
    nextCursor: start + limit < all.length && page.length > 0 ? page[page.length - 1].id : null,
    usage: USAGE,
    deprecated,
  });
}

const PENDING_NOTE = "Saved as a suggestion. It takes effect once the owner confirms it on the memory page.";

const saveSchema = z.object({
  id: z.string().trim().min(1).nullish(),
  label: z.string().max(KNOWLEDGE_LIMITS.label * 2),
  content: z.string().max(KNOWLEDGE_LIMITS.content * 2),
  kind: z.enum(KNOWLEDGE_KINDS),
  triggers: z.array(z.string().max(KNOWLEDGE_LIMITS.triggerLength * 2)).max(KNOWLEDGE_LIMITS.triggers * 2).default([]),
  vehicleIds: z.array(z.string().min(1)).max(200).nullish(),
  stages: z.array(z.enum(TRIP_STAGES)).nullish(),
  locations: z.array(z.string().max(KNOWLEDGE_LIMITS.locationLength * 2)).max(KNOWLEDGE_LIMITS.locations * 2).nullish(),
  locationRole: z.enum(LOCATION_ROLES).nullish(),
  validUntil: z.string().trim().min(1).nullish(),
  aiEnabled: z.boolean().default(true),
});

/** An entry's wording before a change, for the activity log: without a code
 *  that was typed into it. */
async function wordingOf(workspaceId: string, id: string) {
  const entry = (await loadKnowledge(workspaceId)).find((item) => item.id === id);
  return entry ? { label: entry.label, content: entry.content.replace(ACCESS_CODE, "$1[code]"), kind: entry.kind } : null;
}

/**
 * Add an entry, or replace one (`id`). The same checks as the library
 * page: this workspace's cars only, the three kinds, the size limits.
 *
 * A whole entry, not a patch: an agent that edits sends back what it
 * read, so a field it left out is not silently kept from before.
 *
 * Its own scope, apart from orders and messages: what this changes is
 * what TATO's AI tells guests, so a token gets it only on purpose.
 * Every change is logged with the token's name.
 */
export async function POST(request: Request) {
  const agent = await authenticateAgent(request, "templates:write");
  if (!agent) return withCors({ error: "UNAUTHORIZED" }, { status: 401 });

  const parsed = saveSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return withCors({ error: "VALIDATION_ERROR", issues: parsed.error.issues.slice(0, 5) }, { status: 400 });
  }
  await noteOldApiUse(agent);
  const input = {
    ...parsed.data,
    id: parsed.data.id ?? null,
    vehicleIds: parsed.data.vehicleIds ?? null,
    stages: parsed.data.stages ?? null,
    locations: parsed.data.locations ?? null,
    validUntil: parsed.data.validUntil ?? null,
  };
  // On Memory this permission only suggests: the owner confirms on the page.
  const proposed = await proposeKnowledge(agent.workspaceId, { action: "save", input }, agentActor(agent));
  if (proposed) {
    if (!proposed.ok) return withCors({ error: proposed.error }, { status: memoryStatus(proposed.error) });
    return withCors({ status: "pending", proposalId: proposed.memory.id, note: PENDING_NOTE }, { status: 202 });
  }
  const before = input.id ? await wordingOf(agent.workspaceId, input.id) : null;

  const result = await saveKnowledge(agent.workspaceId, input);
  if (!result.ok) {
    // MOVED: switched to Memory a moment ago. Asked again, it is a suggestion.
    return withCors({ error: result.error }, { status: result.error === "NOT_FOUND" ? 404 : result.error === "MOVED" ? 409 : 400 });
  }

  await logActivity({
    workspaceId: agent.workspaceId,
    actor: agentActor(agent).name,
    action: parsed.data.id ? "message_template_updated" : "message_template_created",
    entityType: "MessageTemplate",
    entityId: result.entry.id,
    // The previous wording, so a bad edit can be put back by hand.
    metadata: { label: result.entry.label, before },
  }).catch(() => null);

  const vehicles = new Map((await loadVehicleLabels(agent.workspaceId)).map((vehicle) => [vehicle.id, vehicle]));
  return withCors({ entry: shape(result.entry, vehicles), usage: USAGE });
}

export async function DELETE(request: Request) {
  const agent = await authenticateAgent(request, "templates:write");
  if (!agent) return withCors({ error: "UNAUTHORIZED" }, { status: 401 });

  const parsed = z.object({ id: z.string().trim().min(1) }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return withCors({ error: "VALIDATION_ERROR" }, { status: 400 });

  await noteOldApiUse(agent);
  const proposed = await proposeKnowledge(agent.workspaceId, { action: "delete", id: parsed.data.id }, agentActor(agent));
  if (proposed) {
    if (!proposed.ok) return withCors({ error: proposed.error }, { status: memoryStatus(proposed.error) });
    return withCors({ status: "pending", proposalId: proposed.memory.id, note: PENDING_NOTE }, { status: 202 });
  }
  const before = await wordingOf(agent.workspaceId, parsed.data.id);
  const error = before ? await deleteKnowledge(agent.workspaceId, parsed.data.id) : "NOT_FOUND";
  if (!before || error) return withCors({ error }, { status: error === "MOVED" ? 409 : 404 });

  await logActivity({
    workspaceId: agent.workspaceId,
    actor: agentActor(agent).name,
    action: "message_template_deleted",
    entityType: "MessageTemplate",
    entityId: parsed.data.id,
    metadata: { label: before.label, before },
  }).catch(() => null);

  return withCors({ ok: true });
}

export function OPTIONS() {
  return corsPreflight();
}
