import "server-only";

import { cleanGuestMessage as clean, mergeGuestConversation } from "@/lib/guest-conversation";
import { assistantMemoryPrompt } from "@/lib/assistant-memory";
import { findSimilarPastReplies, getVehicleReplyKnowledge } from "@/lib/guest-reply-context";
import { examplesPrompt } from "@/lib/guest-reply-retrieval";
import { ACCESS_CODE, knownCodesPattern } from "@/lib/guest-reply-rules";
import { readTuroEmailFactsReservation } from "@/lib/turo-pending-requests";
import { knowledgeForConversation } from "@/lib/message-knowledge-server";
import { prisma } from "@/lib/prisma";

/**
 * Everything a reply to a guest is written from, for the three ways one
 * gets written: drafted from the thread, rewritten from the host's
 * shorthand, translated. One place, so the three cannot disagree about
 * what the AI knows.
 */

export { ACCESS_CODE, createCodeMask, knownCodesPattern, REPLY_RULES } from "@/lib/guest-reply-rules";

export async function loadReplyContext(input: {
  workspaceId: string;
  emailIds: string[];
  guestName: string;
  vehicleId: string | null;
  /** The message being answered, when one was picked. */
  emailId?: string | null;
  /** Look up the host's past answers as examples. Only a fresh draft
   *  uses them, so a rewrite or translation skips the scan. */
  withExamples?: boolean;
}) {
  const emails = await prisma.inboundEmail.findMany({
    where: { workspaceId: input.workspaceId, id: { in: input.emailIds } },
    orderBy: { receivedAt: "desc" },
    // The API accepts at most 60 ids. Do not discard a specifically selected
    // older message before resolving it. Bound the prompt after selection.
    take: 60,
    select: {
      id: true,
      subject: true,
      bodyText: true,
      guestText: true,
      receivedAt: true,
      parsed: true,
      order: {
        include: {
          vehicle: { select: { plateNumber: true, brand: true, model: true, year: true, pickupPassword: true } },
          pickupInfo: { select: { lockboxCode: true } },
        },
      },
    },
  });
  if (emails.length === 0) return null;

  const target = input.emailId ? emails.find((email) => email.id === input.emailId) : null;
  if (input.emailId && !target) return null;
  const latest = target ?? emails[0];
  const order = latest.order ?? emails.find((email) => email.order)?.order ?? null;
  const vehicleId = order?.vehicleId ?? input.vehicleId ?? null;
  const vehicle =
    order?.vehicle ??
    (vehicleId
      ? await prisma.vehicle.findFirst({
          where: { id: vehicleId, workspaceId: input.workspaceId },
          select: { plateNumber: true, brand: true, model: true, year: true, pickupPassword: true },
        })
      : null);
  // Reader imports may contain only the host's side. They complement the
  // notification emails; they must never replace the guest's questions.
  const historicalTarget = latest.id !== emails[0].id;
  const recorded = order?.externalOrderId
    ? await prisma.turoConversationMessage.findMany({
        where: { workspaceId: input.workspaceId, reservationId: order.externalOrderId, ...(historicalTarget ? { sentAt: { lte: latest.receivedAt } } : {}) },
        orderBy: { sentAt: "desc" },
        take: 20,
        select: { direction: true, body: true, sentAt: true },
      })
    : [];

  const guestEmails = emails
    .filter((email) => email.receivedAt <= latest.receivedAt && (!order || !email.order || email.order.id === order.id))
    .slice(0, 12);
  const messages = mergeGuestConversation(
    recorded.map(message => ({ body: message.body, outbound: message.direction === "outbound", at: message.sentAt.toISOString() })),
    guestEmails.map(email => ({ body: email.guestText ?? email.bodyText, outbound: false, at: email.receivedAt.toISOString() })),
  );
  const transcript = transcriptText(messages);
  const lastGuestText = clean(latest.guestText ?? latest.bodyText).slice(0, 1200);
  const questionContext = [...guestEmails.slice(0, 3)].reverse()
    .map((email) => clean(email.guestText ?? email.bodyText).slice(0, 600)).join("\n");

  const [memory, carNotes, library, examples] = await Promise.all([
    assistantMemoryPrompt(input.workspaceId),
    getVehicleReplyKnowledge(input.workspaceId, vehicleId),
    knowledgeForConversation({
      workspaceId: input.workspaceId,
      vehicleId,
      trip: order,
      guestName: input.guestName,
      question: questionContext,
    }),
    // The host's past answers on the same topic, this car first: how
    // they usually say it. Facts never come from these.
    input.withExamples
      ? findSimilarPastReplies({
          workspaceId: input.workspaceId,
          question: guestEmails.slice(0, 3).map((email) => clean(email.guestText ?? email.bodyText).slice(0, 600)),
          vehicleId,
          // This conversation's own reservation, even before the mail is
          // matched to its order: its replies are the transcript, not
          // examples.
          excludeReservationId: order?.externalOrderId ?? thisReservation(emails),
        }).catch(() => [])
      : Promise.resolve([]),
  ]);

  const facts = tripFacts({ guestName: input.guestName, vehicle, order, carNotes });

  return {
    /** This trip's and this car's access codes: never shown to the model. */
    codes: [order?.pickupInfo?.lockboxCode, vehicle?.pickupPassword].filter((code): code is string => Boolean(code?.trim())),
    memory,
    facts,
    library: library.text,
    libraryUsed: library.used,
    /** Past answers on the same topic, for drafting only. */
    examples: examplesPrompt(examples),
    examplesUsed: examples.length,
    transcript,
    lastGuestText,
    /** Shown on its own when one message was picked to answer. */
    focus: lastGuestText,
  };
}

/** What is on file for the trip, one fact a line. */
export function tripFacts(input: {
  guestName: string;
  vehicle: { plateNumber: string; brand: string; model: string; year: number } | null;
  order: {
    pickupDatetime: Date;
    returnDatetime: Date;
    pickupLocation: string | null;
    returnLocation: string | null;
    pickupSpot: string | null;
    returnSpot: string | null;
    handoverNote: string | null;
  } | null;
  carNotes?: string | null;
}) {
  // One line a fact: what is typed under one cannot pass for another.
  const line = (words: string) => words.replace(/\s*\n\s*/g, "; ").trim();
  return [
    `Guest: ${input.guestName}`,
    input.vehicle ? `Vehicle: ${input.vehicle.year} ${input.vehicle.brand} ${input.vehicle.model} (${input.vehicle.plateNumber})` : "Vehicle: not identified -- do not name one.",
    input.order
      ? `Trip (Vancouver time): ${input.order.pickupDatetime.toLocaleString("en-CA", { timeZone: "America/Vancouver" })} → ${input.order.returnDatetime.toLocaleString("en-CA", { timeZone: "America/Vancouver" })}`
      : "No matching trip on file -- do not state any dates.",
    `Confirmed pickup: ${line(input.order?.pickupLocation ?? "") || "unknown -- do not substitute the return address"}`,
    `Confirmed return: ${line(input.order?.returnLocation ?? "") || "unknown -- do not substitute the pickup address"}`,
    // Recorded per trip by staff when they park the car (see
    // lib/order-handover). The answer to "where is the car?" -- the most
    // asked question in the history -- which the library cannot hold.
    input.order?.pickupSpot ? `Pickup spot for this trip (exact, recorded by staff): ${line(input.order.pickupSpot)}` : "",
    input.order?.returnSpot
      ? `Return spot for this trip: ${line(input.order.returnSpot)} (the agreed spot until the car is back; after that, where it was actually left)`
      : "",
    input.order?.handoverNote ? `Handover note for this trip (how to find the car and get in): ${line(input.order.handoverNote)}` : "",
    input.carNotes ? `Car notes from the host:\n${input.carNotes}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

/** A conversation as the model reads it, oldest first. */
export const transcriptText = (messages: Array<{ at: string; outbound: boolean; body: string }>) =>
  messages
    .map((message) => `[${message.at.slice(0, 16).replace("T", " ")} UTC] ${message.outbound ? "Host" : "Guest"}: ${message.body.slice(0, 1200)}`)
    .join("\n");

/** The reservation a thread's mail names, when no order is matched yet:
 *  the extractor's reading first, then the body's own id line or link. */
function thisReservation(emails: Array<{ parsed: string | null; bodyText: string; subject: string }>) {
  for (const email of emails) {
    try {
      const id = email.parsed ? (JSON.parse(email.parsed) as { reservationId?: unknown }).reservationId : null;
      if (typeof id === "string" && /^\d{6,}$/.test(id.trim())) return id.trim();
    } catch {
      // Unreadable extraction: fall through to the body.
    }
    const fromBody = readTuroEmailFactsReservation(email.bodyText, email.subject);
    if (fromBody) return fromBody;
  }
  return null;
}

/** The user part of a prompt: facts, library, examples, conversation.
 *  Examples go only into a fresh draft; a rewrite or translation works
 *  from the host's own words. */
export function replyContextText(
  context: NonNullable<Awaited<ReturnType<typeof loadReplyContext>>>,
  options: { examples?: boolean } = {},
) {
  return [
    `Trip facts:\n${context.facts}`,
    context.library ?? "",
    options.examples ? context.examples : "",
    `Conversation:\n${context.transcript}`,
    context.focus ? `Reply to this message specifically:\n${context.focus}` : "",
  ]
    .filter(Boolean)
    .join("\n\n")
    // Current-trip imports can carry access codes too. Only the browser may
    // fill a code from the matched order; never teach it to the model.
    // Known codes first, whole, so a code with a dash or space is not
    // half-caught by the pattern below.
    .replace(knownCodesPattern(context.codes) ?? /$^/, "{{pickup_code}}")
    .replace(ACCESS_CODE, "$1{{pickup_code}}");
}
