import "server-only";

import { pairConversations, rankPastReplies, type ReplyExample } from "@/lib/guest-reply-retrieval";
import { libraryReader, withLibraryLock } from "@/lib/memory-server";
import { prisma } from "@/lib/prisma";

/**
 * What a guest-reply draft can learn from besides the thread itself.
 *
 * - How this host has answered the same kind of question before: (guest
 *   asked, host answered) pairs from recorded conversations, picked by
 *   topic first, then same car, then shared words (see
 *   lib/guest-reply-retrieval). They teach tone and what is usually
 *   said -- not facts: an old answer's code, address or time may no
 *   longer hold, so numbers are hidden and the prompt says so.
 * - What the operator has written down about this car for guests.
 */

/** Newest recorded messages read for examples. The host's side exists
 *  only where the reader or an agent recorded a conversation -- mail
 *  never carries it -- so this is the whole corpus for most workspaces. */
const PAIR_SCAN_LIMIT = 3000;
const PAIR_TEXT_CHARS = 300;

/** The recorded conversations, newest first, with each reservation's car. */
export async function loadReplyCorpus(workspaceId: string) {
  const rows = await prisma.turoConversationMessage.findMany({
    where: { workspaceId },
    // Newest first to take the newest, with a tie-breaker: the reader
    // records to the minute, and two messages in one minute must keep
    // the order they were recorded in.
    orderBy: [{ sentAt: "desc" }, { createdAt: "desc" }, { id: "desc" }],
    take: PAIR_SCAN_LIMIT,
    select: { reservationId: true, direction: true, body: true, sentAt: true },
  });
  rows.reverse();
  const reservationIds = [...new Set(rows.map((row) => row.reservationId))];
  const orders = reservationIds.length
    ? await prisma.order.findMany({
        where: { workspaceId, externalOrderId: { in: reservationIds } },
        select: { externalOrderId: true, vehicleId: true },
      })
    : [];
  return {
    rows,
    pairs: pairConversations(rows),
    vehicleByReservation: new Map(orders.map((order) => [order.externalOrderId as string, order.vehicleId])),
  };
}

/**
 * The host's past answers to show as examples for this question. Empty
 * when nothing on the topic has been recorded.
 */
export async function findSimilarPastReplies(input: {
  workspaceId: string;
  /** The guest's side of this conversation, newest first. */
  question: string[];
  vehicleId: string | null;
  /** This conversation's own reservation, left out: its answers are
   *  already in the transcript. */
  excludeReservationId?: string | null;
}): Promise<ReplyExample[]> {
  const corpus = await loadReplyCorpus(input.workspaceId);
  return rankPastReplies({
    pairs: corpus.pairs,
    question: input.question,
    vehicleId: input.vehicleId,
    vehicleByReservation: corpus.vehicleByReservation,
    excludeReservationId: input.excludeReservationId,
  });
}

export async function getVehicleReplyKnowledge(workspaceId: string, vehicleId: string | null) {
  // Once a workspace reads Memory these notes are facts about the car
  // there, and arrive with the rest of the library.
  if (!vehicleId || (await libraryReader(workspaceId)) === "memory") return null;
  const row = await prisma.vehicleReplyKnowledge.findFirst({
    where: { workspaceId, vehicleId },
    select: { content: true },
  });
  return row?.content.trim() || null;
}

export const VEHICLE_KNOWLEDGE_MAX_CHARS = 1500;

export async function saveVehicleReplyKnowledge(input: { workspaceId: string; vehicleId: string; content: string }) {
  const vehicle = await prisma.vehicle.findFirst({
    where: { id: input.vehicleId, workspaceId: input.workspaceId },
    select: { id: true },
  });
  if (!vehicle) return { ok: false as const, error: "NOT_FOUND" };
  const content = input.content.trim().slice(0, VEHICLE_KNOWLEDGE_MAX_CHARS);
  return withLibraryLock(input.workspaceId, async (tx, reader) => {
    if (reader === "memory") return { ok: false as const, error: "MOVED_TO_MEMORY" };
    if (!content) {
      await tx.vehicleReplyKnowledge.deleteMany({ where: { workspaceId: input.workspaceId, vehicleId: vehicle.id } });
      return { ok: true as const };
    }
    await tx.vehicleReplyKnowledge.upsert({
      where: { vehicleId: vehicle.id },
      create: { workspaceId: input.workspaceId, vehicleId: vehicle.id, content },
      update: { content },
    });
    return { ok: true as const };
  });
}

/**
 * Recent exchanges for the message library's suggestions: each guest
 * message with the host's reply when there was one, newest first. The
 * mail's guest messages fill in where nothing has been recorded -- they
 * carry the question, never the answer.
 */
export async function recentGuestExchanges(workspaceId: string, limit = 120) {
  const rows = await prisma.turoConversationMessage.findMany({
    where: { workspaceId },
    orderBy: { sentAt: "desc" },
    take: PAIR_SCAN_LIMIT,
    select: { reservationId: true, direction: true, body: true, sentAt: true },
  });
  const chronological = [...rows].sort(
    (a, b) => a.reservationId.localeCompare(b.reservationId) || a.sentAt.getTime() - b.sentAt.getTime(),
  );
  const out: Array<{ guest: string; host: string | null; at: Date }> = [];
  for (let i = 0; i < chronological.length; i += 1) {
    const guest = chronological[i];
    if (guest.direction !== "inbound") continue;
    const next = chronological[i + 1];
    const host =
      next && next.direction === "outbound" && next.reservationId === guest.reservationId ? next.body : null;
    out.push({ guest: guest.body.slice(0, PAIR_TEXT_CHARS), host: host?.slice(0, PAIR_TEXT_CHARS) ?? null, at: guest.sentAt });
  }

  if (out.length < 40) {
    const mail = await prisma.inboundEmail.findMany({
      where: { workspaceId, kind: "GUEST_MESSAGE", guestText: { not: null } },
      orderBy: { receivedAt: "desc" },
      take: 80,
      select: { guestText: true, receivedAt: true },
    });
    for (const email of mail) {
      if (email.guestText) out.push({ guest: email.guestText.slice(0, PAIR_TEXT_CHARS), host: null, at: email.receivedAt });
    }
  }

  return out.sort((a, b) => b.at.getTime() - a.at.getTime()).slice(0, limit);
}
