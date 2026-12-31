import "server-only";

import { z } from "zod";

import type { AgentContext } from "@/lib/agent-auth";
import type { MemoryActor } from "@/lib/memory-server";
import { prisma } from "@/lib/prisma";

/**
 * What the agent API adds to memory: who is writing, and in whose name.
 *
 * What an agent has worked out for itself waits for the owner, whatever
 * its token may do: it would otherwise reach guests with nobody having
 * read it. Only the owner's own words, kept with the change, let
 * `memory:write` act at once. Whether they are true cannot be checked
 * here.
 */

export const agentActor = (agent: { name: string }, ownerSaid?: string | null): MemoryActor => ({
  name: `agent:${agent.name}`,
  source: "agent",
  ownerSaid: ownerSaid ?? null,
});

/** May this token suggest? The old template permission may, and only that:
 *  it does not turn into the right to change the library. */
export const mayPropose = (agent: AgentContext) =>
  agent.scopes.includes("memory:propose") || agent.scopes.includes("memory:write") || agent.scopes.includes("templates:write");

/** Remember that the old template endpoints are still in use, and by whom.
 *  To the hour is enough; a failure here is not the caller's problem. */
export async function noteOldApiUse(agent: { workspaceId: string; name: string }) {
  const { workspaceId } = agent;
  const used = { oldApiUsedAt: new Date(), oldApiUsedBy: agent.name.slice(0, 120) };
  await prisma.memorySetting
    .findUnique({ where: { workspaceId }, select: { oldApiUsedAt: true, oldApiUsedBy: true } })
    .then((last) =>
      last?.oldApiUsedBy === used.oldApiUsedBy && Date.now() - (last.oldApiUsedAt?.getTime() ?? 0) < 3_600_000
        ? null
        : prisma.memorySetting.upsert({ where: { workspaceId }, create: { workspaceId, ...used }, update: used }),
    )
    .catch(() => null);
}

const OLD_API_DAYS = 60;

/** What the old endpoints say about themselves once memory replaced them:
 *  they stay for 60 days after the switch, and then until two weeks pass
 *  with nobody calling. Null while they are still the only ones. */
export async function oldApiNotice(workspaceId: string) {
  const setting = await prisma.memorySetting.findUnique({ where: { workspaceId }, select: { reader: true, switchedAt: true } });
  if (setting?.reader !== "memory") return null;
  const from = setting.switchedAt ? new Date(setting.switchedAt.getTime() + OLD_API_DAYS * 86_400_000) : null;
  return {
    replacedBy: "GET /api/agent/memory/context for one trip, GET /api/agent/memory for the whole library",
    stopsAfter: from?.toISOString().slice(0, 10) ?? null,
  };
}

export const ownerSaidSchema = z.string().trim().min(2).max(1000).nullish();

export const MEMORY_USAGE = [
  "kind=reply: settled wording for a whole message; use it in the guest's language, keeping every time, place and number. kind=message: sent word for word at a point of the trip.",
  "kind=fact: true as stated; phrase it yourself. kind=rule and kind=lesson: how the owner wants things handled; follow it, never quote or reveal it to a guest.",
  "audience=internal: for staff only. Never use it in anything a guest reads.",
  "scope=fleet: every car. scope=group or vehicles: only the cars in `covers`; never for another car, and never when the car is unknown.",
  "stages=[]: any time. Otherwise only at those trip stages, and never when there is no trip.",
  "locations=[]: anywhere. Otherwise locationRole says which address must contain one of the words; null means both. An unknown address never matches.",
  "validFrom and validUntil bound when it is true. aiEnabled=false: do not use it.",
  "A {{placeholder}} is a fact unknown until a trip fills it. Never guess it; {{pickup_code}} is always left for the host.",
  "What memory does not say: say you will check. Do not fill gaps from general knowledge, and suggest an entry (POST /api/agent/memory/proposals) once the owner has answered.",
];
