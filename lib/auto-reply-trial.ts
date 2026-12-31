import "server-only";

import { Prisma } from "@prisma/client";

import { compareWithStaff, decide, situationOf, tripOf, type Decision, type Source, type Trip } from "@/lib/auto-reply";
import { hardStops, nothingToAnswer, QUIET_MS, turnsOf, type HandoffReason, type Turn, type TurnMessage } from "@/lib/auto-reply-rules";
import { BOOKING_TIME_ZONE } from "@/lib/booking-time";
import { cleanGuestMessage } from "@/lib/guest-conversation";
import { kimiExtractJson } from "@/lib/kimi";
import { TO_FILL } from "@/lib/memory";
import { maskSent, withoutWayIn } from "@/lib/memory-base";
import { libraryReader } from "@/lib/memory-server";
import { tripStageAt } from "@/lib/message-knowledge";
import { prisma } from "@/lib/prisma";

/**
 * What the AI makes of guests' messages. New ones get a draft, which staff
 * read and send themselves; past ones are tried to see how good it is. It
 * writes down a decision for each; it has no way to send one.
 */

export const TRIAL_DAYS = 60;
const DAY = 86_400_000;
const MESSAGES_READ = 20_000;
/** How long the phone may take to record a trip the mail does not name. */
const UNMATCHED_MS = 20 * 60_000;
/** Two copies of one message, recorded by two routes, are this close. */
const SAME_MS = 10 * 60_000;

type Ask = typeof kimiExtractJson;

const flat = (text: string) => cleanGuestMessage(text).replace(/\s+/g, " ").trim();

/** One copy of each message: two routes record the same conversation, and
 *  not always to the same minute. The same words after the other side has
 *  spoken are said again, not recorded again. */
export function onceEach(messages: TurnMessage[]) {
  const seen = new Map<string, number>();
  return [...messages]
    .sort((a, b) => a.at.getTime() - b.at.getTime())
    .filter((message) => {
      const [side, other] = [message.inbound, !message.inbound].map((inbound) => `${message.key}|${inbound}`);
      const key = `${side}|${flat(message.body)}`;
      const last = seen.get(key);
      const spoken = seen.get(other);
      if (last !== undefined && message.at.getTime() - last <= SAME_MS && (spoken === undefined || spoken < last)) return false;
      seen.set(key, message.at.getTime());
      seen.set(side, message.at.getTime());
      return true;
    });
}

async function recorded(where: Prisma.TuroConversationMessageWhereInput): Promise<TurnMessage[]> {
  const rows = await prisma.turoConversationMessage.findMany({
    where,
    orderBy: [{ sentAt: "desc" }, { createdAt: "desc" }, { id: "desc" }],
    take: MESSAGES_READ,
    select: { id: true, reservationId: true, direction: true, body: true, sentAt: true },
  });
  return rows.reverse().map((row) => ({ id: row.id, key: row.reservationId, inbound: row.direction === "inbound", at: row.sentAt, body: cleanGuestMessage(row.body) }));
}

/** A small, repeatable number for an id. */
function spread(id: string) {
  let hash = 2166136261;
  for (const char of id) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return hash >>> 0;
}

/**
 * The turns in the order they are tried: any first part of it is a fair
 * sample, each kind in its share. By when in the trip it was asked, and
 * whether the rules alone already settle it.
 */
export function inSampleOrder<T>(turns: T[], id: (turn: T) => string, kind: (turn: T) => string) {
  const kinds = new Map<string, T[]>();
  for (const turn of turns) kinds.set(kind(turn), [...(kinds.get(kind(turn)) ?? []), turn]);
  return [...kinds.values()]
    .flatMap((list) => list.sort((a, b) => spread(id(a)) - spread(id(b))).map((turn, index) => ({ turn, place: (index + 0.5) / list.length })))
    .sort((a, b) => a.place - b.place || spread(id(a.turn)) - spread(id(b.turn)))
    .map(({ turn }) => turn);
}

const lastOf = (turn: Turn) => turn.messages[turn.messages.length - 1];

const HANDOFF = (reason: HandoffReason): Decision => ({ outcome: "handoff", reasons: [reason], topic: null, draft: null, sources: [], problem: null, missing: null });

async function openSubjects(workspaceId: string) {
  const gaps = await prisma.memoryGap.findMany({ where: { workspaceId, closedAt: null }, orderBy: { lastAt: "desc" }, take: 60, select: { subject: true } });
  return gaps.map((gap) => gap.subject);
}

const codesOf = (trip: Trip) => [trip.pickupInfo?.lockboxCode, trip.vehicle?.pickupPassword].filter((code): code is string => Boolean(code?.trim()));

type ToRecord = { workspaceId: string; batch: "live" | "replay"; turn: Turn; before: TurnMessage[]; trip: Trip | null; now: Date; again?: boolean };
/** kept: nothing was written -- it was decided before, or drafts are off. */
type Recorded = "written" | "ai_failed" | "kept";

/** Turns being decided now. Two people opening one conversation, or one
 *  opening it while the scheduled run is at it, wait for the same answer. */
const deciding = new Map<string, Promise<Recorded>>();

function record(input: ToRecord, ask: Ask): Promise<Recorded> {
  const key = `${input.workspaceId}|${input.batch}|${lastOf(input.turn).id}`;
  const other = deciding.get(key);
  if (other) return other.then((): Recorded => "kept");
  const work = write(input, ask).finally(() => deciding.delete(key));
  deciding.set(key, work);
  return work;
}

/** The decisions this turn would take the place of, or null when they
 *  stay: all of it was decided already, or some of it was and that stands
 *  -- past, sent by staff or judged. */
async function replaceable(db: Prisma.TransactionClient, { workspaceId, batch, turn, now, again }: ToRecord) {
  const messageIds = turn.messages.map((message) => message.id);
  const earlier = await db.autoReplyRun.findMany({ where: { workspaceId, batch, messageIds: { hasSome: messageIds } }, select: { id: true, messageIds: true, used: true, verdict: true, createdAt: true } });
  if (earlier.length === 0) return [];
  const known = new Set(earlier.flatMap((run) => run.messageIds));
  const same = messageIds.every((id) => known.has(id));
  if (batch === "replay" || earlier.some(stands) || (same && !(again && earlier.every((run) => run.createdAt < now)))) return null;
  return earlier.map((run) => run.id);
}

/** Decide one turn and write it down. */
async function write(input: ToRecord, ask: Ask): Promise<Recorded> {
  const { workspaceId, batch, turn, trip } = input;
  // Asked before the model is, which costs, and again before writing.
  if ((await replaceable(prisma, input)) === null) return "kept";
  const decision = trip
    ? await decide(await situationOf({ workspaceId, trip, turn: turn.messages, before: input.before, subjects: await openSubjects(workspaceId), now: batch === "live" ? input.now : undefined }), ask)
    : HANDOFF("unmatched");
  const compared =
    decision.outcome === "would_send" && decision.draft && turn.answer && trip
      ? await compareWithStaff({ guest: turn.messages.map((message) => message.body), draft: decision.draft, staff: turn.answer.body, codes: codesOf(trip), guestName: trip.renterName }, ask)
      : null;
  const turnId = lastOf(turn).id;
  const messageIds = turn.messages.map((message) => message.id);
  // One writer at a time: the turn is claimed and the gap noted together,
  // or neither is.
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`auto-reply:${workspaceId}`}, 0))`;
    // Turned off, or back on the old library, while the model was writing.
    if ((await libraryReader(workspaceId, tx)) !== "memory") return "kept";
    if (batch === "live" && (await tx.autoReplySetting.findUnique({ where: { workspaceId }, select: { mode: true } }))?.mode !== "draft") return "kept";
    const earlier = await replaceable(tx, input);
    if (earlier === null) return "kept";
    // The guest wrote on, or something changed: the draft for part of it
    // is no answer any more.
    if (earlier.length > 0) await tx.autoReplyRun.deleteMany({ where: { id: { in: earlier } } });
    await tx.autoReplyRun.create({
      data: {
        workspaceId,
        batch,
        turnId,
        messageIds,
        answerId: turn.answer?.id ?? null,
        reservationId: trip ? turn.key : null,
        vehicleId: trip?.vehicleId ?? null,
        askedAt: turn.at,
        createdAt: input.now,
        outcome: decision.outcome,
        reasons: decision.reasons,
        topic: decision.topic,
        draft: decision.draft,
        sources: decision.sources,
        problem: decision.problem,
        missing: decision.missing,
        compared: compared?.relation ?? null,
        comparedNote: compared?.note ?? null,
      },
    });
    if (decision.missing) await noteGap(tx, workspaceId, decision.missing, { vehicleId: trip?.vehicleId ?? null, turnId, reservationId: trip ? turn.key : null, at: turn.at });
    return decision.reasons.includes("ai_failed") ? "ai_failed" : "written";
  });
}

/** Not to be written over: staff sent it, or the owner has judged it. */
const stands = (run: { used: string | null; verdict: string | null }) => run.used !== null || run.verdict !== null;

const localDay = (at: Date) => at.toLocaleDateString("en-CA", { timeZone: BOOKING_TIME_ZONE });

/** Keep what memory did not answer: the subject, not who asked or how. */
async function noteGap(tx: Prisma.TransactionClient, workspaceId: string, subject: string, asked: { vehicleId: string | null; turnId: string; reservationId: string | null; at: Date }) {
  const { vehicleId, turnId, at } = asked;
  await tx.memoryGap.createMany({ data: [{ workspaceId, subject, vehicleIds: [], turnIds: [], occasions: [], firstAt: at, lastAt: at }], skipDuplicates: true });
  const [gap] = await tx.$queryRaw<Array<{ id: string; vehicleIds: string[]; turnIds: string[]; occasions: string[]; firstAt: Date; lastAt: Date; closedAt: Date | null }>>`
    SELECT "id", "vehicleIds", "turnIds", "occasions", "firstAt", "lastAt", "closedAt" FROM "MemoryGap" WHERE "workspaceId" = ${workspaceId} AND "subject" = ${subject} FOR UPDATE`;
  // Asked again after it was answered: it was not.
  const again = gap.closedAt && at > gap.closedAt;
  await tx.memoryGap.update({
    where: { id: gap.id },
    data: {
      turnIds: [...new Set([...gap.turnIds, turnId])].slice(-200),
      occasions: [...new Set([...gap.occasions, `${localDay(at)} ${asked.reservationId ?? turnId}`])].slice(-2000),
      vehicleIds: [...new Set([...gap.vehicleIds, ...(vehicleId ? [vehicleId] : [])])].slice(-200),
      firstAt: at < gap.firstAt ? at : gap.firstAt,
      lastAt: at > gap.lastAt ? at : gap.lastAt,
      ...(again ? { closedAt: null, closedBy: null } : {}),
    },
  });
}

/**
 * Try the next `take` past turns, up to `target` in all. The page asks
 * again until `left` is 0.
 */
export async function replay(input: { workspaceId: string; target: number; take?: number; now?: Date }, ask: Ask = kimiExtractJson) {
  const { workspaceId, target, take = 6, now = new Date() } = input;
  if ((await libraryReader(workspaceId)) !== "memory") return { ok: false as const, error: "NOT_ENABLED" as const };
  const messages = onceEach(await recorded({ workspaceId, sentAt: { gte: new Date(now.getTime() - TRIAL_DAYS * DAY), lte: now } }));
  // One the guest may still be adding to is not a turn yet.
  const turns = turnsOf(messages).filter((turn) => now.getTime() - turn.at.getTime() > QUIET_MS);
  const orders = await prisma.order.findMany({
    where: { workspaceId, source: "turo", isArchived: false, externalOrderId: { in: [...new Set(turns.map((turn) => turn.key))] } },
    select: { externalOrderId: true, pickupDatetime: true, returnDatetime: true },
  });
  const trips = new Map(orders.map((order) => [order.externalOrderId, { pickup: order.pickupDatetime, return: order.returnDatetime }]));
  const settled = (turn: Turn) => {
    const said = turn.messages.map((message) => message.body);
    return nothingToAnswer(said) ? "none" : hardStops(said).length > 0 ? "person" : "ai";
  };
  const order = inSampleOrder(turns, (turn) => lastOf(turn).id, (turn) => `${settled(turn)}|${tripStageAt(trips.get(turn.key) ?? null, turn.at)}`);
  const done = await prisma.autoReplyRun.findMany({ where: { workspaceId, batch: "replay" }, select: { messageIds: true } });
  const tried = new Set(done.flatMap((run) => run.messageIds));
  // One that has since grown keeps the decision it has.
  const waiting = order.filter((turn) => !turn.messages.some((message) => tried.has(message.id)));
  const goal = Math.min(target, done.length + waiting.length);
  const next = waiting.slice(0, Math.max(0, Math.min(take, goal - done.length)));

  const byKey = new Map<string, TurnMessage[]>();
  for (const message of messages) byKey.set(message.key, [...(byKey.get(message.key) ?? []), message]);
  let failed = 0;
  await Promise.all(
    next.map(async (turn) => {
      const trip = trips.has(turn.key) ? await tripOf(workspaceId, turn.key) : null;
      const before = (byKey.get(turn.key) ?? []).filter((message) => message.at <= turn.at && !turn.messages.includes(message));
      await record({ workspaceId, batch: "replay", turn, before, trip, now }, ask).catch((error) => {
        failed += 1;
        // Not its message: that repeats what was to be written.
        console.error("[auto-reply] replay failed", error instanceof Error ? ((error as { code?: string }).code ?? error.name) : "unknown");
      });
    }),
  );
  const count = done.length + next.length - failed;
  return { ok: true as const, turns: turns.length, done: count, goal, left: failed > 0 && failed === next.length ? 0 : goal - count, failed };
}

/** Forget the replay, to try the same messages again with what memory says
 *  now. The gaps it found stay. */
export const clearReplay = (workspaceId: string) => prisma.autoReplyRun.deleteMany({ where: { workspaceId, batch: "replay" } });

const MAIL = { id: true, orderId: true, guestText: true, receivedAt: true, order: { select: { externalOrderId: true, isArchived: true, source: true } } } as const;
type Mail = Prisma.InboundEmailGetPayload<{ select: typeof MAIL }>;
/** Waiting: nobody has marked it handled. */
const WAITING = { kind: "GUEST_MESSAGE", acknowledgedAt: null } satisfies Prisma.InboundEmailWhereInput;
const tripKey = ({ order }: Mail) => (order?.source === "turo" && !order.isArchived ? order.externalOrderId : null);

/** New messages as the turns a person would answer: all a guest has
 *  written since staff last did. */
async function liveTurns(workspaceId: string, mail: Mail[], now: Date) {
  const keys = [...new Set(mail.flatMap((email) => tripKey(email) ?? []))];
  const recording = await recorded({ workspaceId, reservationId: { in: keys }, sentAt: { lte: now } });
  const history = onceEach(recording);
  // The guest's side comes from the mail, which is what a live answer
  // would go by; of the recording, only what we wrote parts the turns.
  const incoming = mail.map((email): TurnMessage => ({ id: email.id, key: tripKey(email) ?? `?${email.id}`, inbound: true, at: email.receivedAt, body: cleanGuestMessage(email.guestText ?? "") }));
  const turns = turnsOf(onceEach([...incoming, ...recording.filter((message) => !message.inbound)]), Infinity);
  const runs = await prisma.autoReplyRun.findMany({
    where: { workspaceId, batch: "live", messageIds: { hasSome: mail.map((email) => email.id) } },
    select: { id: true, messageIds: true, reasons: true, used: true, verdict: true, createdAt: true },
  });
  const standing = new Set(runs.filter(stands).flatMap((run) => run.messageIds));
  return {
    runs,
    turns: turns.flatMap((whole) => {
      // What came after a draft was sent is a turn of its own.
      const messages = whole.messages.filter((message) => !standing.has(message.id));
      return messages.length > 0 ? [{ ...whole, messages, at: messages[messages.length - 1].at } satisfies Turn] : [];
    }),
    /** Whether staff have written since, by what has been recorded. */
    answeredSince: (key: string, at: Date) => recording.some((message) => !message.inbound && message.key === key && message.at > at),
    before: (turn: Turn) => onceEach(history.filter((message) => message.key === turn.key && message.at <= turn.at)).filter((message) => !turn.messages.some((own) => flat(own.body) === flat(message.body))),
  };
}

const running = new Set<string>();

/** A message the AI failed on is tried again by the next runs for this
 *  long, and after that only when somebody opens it. */
const RETRY_MS = 2 * 60 * 60_000;
/** This many failures one after another: the AI is down, not unlucky. */
const GIVE_UP = 3;

/** Write drafts for what has come since drafts were turned on, so that
 *  they are there when staff open the conversation. Starts nothing after
 *  `until` (in milliseconds, by the clock); the next run goes on from there. */
export async function runLive(workspaceId: string, now = new Date(), ask: Ask = kimiExtractJson, until = Number.POSITIVE_INFINITY) {
  const nothing = { decided: 0, failed: 0, stuck: 0 };
  const setting = await prisma.autoReplySetting.findUnique({ where: { workspaceId } });
  if (setting?.mode !== "draft" || !setting.since || (await libraryReader(workspaceId)) !== "memory") return nothing;
  if (running.has(workspaceId)) return nothing;
  running.add(workspaceId);
  try {
    // A day at most: later than that a person has long answered.
    const since = new Date(Math.max(setting.since.getTime(), now.getTime() - DAY));
    // The newest, should there ever be more: earlier runs saw the rest.
    const mail = await prisma.inboundEmail.findMany({ where: { workspaceId, ...WAITING, receivedAt: { gte: since, lte: now } }, orderBy: { receivedAt: "desc" }, take: 1000, select: MAIL });
    let decided = 0;
    let failed = 0;
    /** Failed before, and again now. */
    let stuck = 0;
    let inARow = 0;
    if (mail.length > 0) {
      const { turns, runs, before } = await liveTurns(workspaceId, mail, now);
      const tried = new Set(runs.flatMap((run) => run.messageIds));
      for (const turn of turns) {
        if (inARow >= GIVE_UP || Date.now() >= until) break;
        const again = now.getTime() - turn.at.getTime() < RETRY_MS && runs.some((run) => run.reasons.includes("ai_failed") && run.messageIds.includes(lastOf(turn).id));
        if (!again && turn.messages.every((message) => tried.has(message.id))) continue;
        const matched = !turn.key.startsWith("?");
        if (now.getTime() - turn.at.getTime() < (matched ? QUIET_MS : UNMATCHED_MS)) continue;
        const trip = matched ? await tripOf(workspaceId, turn.key) : null;
        const done = await record({ workspaceId, batch: "live", turn, before: before(turn), trip, now, again }, ask);
        if (done === "written") decided += 1;
        if (done === "ai_failed") failed += 1;
        if (done === "ai_failed" && again) stuck += 1;
        inARow = done === "ai_failed" ? inARow + 1 : done === "written" ? 0 : inARow;
      }
    }
    if (inARow < GIVE_UP) await compareLate(workspaceId, now, ask, until);
    return { decided, failed, stuck };
  } finally {
    running.delete(workspaceId);
  }
}

/** What staff see beside a conversation nobody has answered. */
export type Draft = {
  /** Null when nothing was written down: no trip to write it for. */
  id: string | null;
  /** ready: put before staff to send. doubt: written, but something
   *  objected. person: theirs to answer. no_reply: nothing to answer. */
  state: "ready" | "doubt" | "person" | "no_reply";
  draft: string | null;
  reasons: HandoffReason[];
  problem: string | null;
  missing: string | null;
  sources: string[];
};

/** Older than this a draft is not worth an opened conversation's wait. */
const OPEN_DAYS = 3;

/**
 * The draft for a conversation staff have opened, written now if it is not
 * there yet, if the guest has written on, if the AI did not answer last
 * time, or if the trip, its stage or the memory has changed since. Null
 * when there is nothing to draft for.
 *
 * `orderId` is the trip the page shows. A guest who has rented the same
 * car twice is one conversation there: a draft for the other trip would be
 * read, and sent, as one for this.
 */
export async function draftFor(input: { workspaceId: string; emailIds: string[]; orderId?: string | null; now?: Date }, ask: Ask = kimiExtractJson): Promise<Draft | null> {
  const { workspaceId, emailIds, now = new Date() } = input;
  const setting = await prisma.autoReplySetting.findUnique({ where: { workspaceId } });
  if (setting?.mode !== "draft" || (await libraryReader(workspaceId)) !== "memory") return null;
  const recent = { workspaceId, ...WAITING, receivedAt: { gte: new Date(now.getTime() - OPEN_DAYS * DAY), lte: now } };
  const newest = await prisma.inboundEmail.findFirst({ where: { ...recent, id: { in: emailIds } }, orderBy: { receivedAt: "desc" }, select: MAIL });
  if (!newest || (input.orderId !== undefined && newest.orderId !== null && newest.orderId !== input.orderId)) return null;
  const key = tripKey(newest);
  if (!key) return { id: null, state: "person", draft: null, reasons: ["unmatched"], problem: null, missing: null, sources: [] };

  // The whole trip's, not only those the page has loaded.
  const mail = await prisma.inboundEmail.findMany({ where: { ...recent, order: { source: "turo", isArchived: false, externalOrderId: key } }, orderBy: { receivedAt: "desc" }, take: 200, select: MAIL });
  const { turns, runs, before, answeredSince } = await liveTurns(workspaceId, mail, now);
  const turn = turns[turns.length - 1];
  const known = async (messageId: string) => {
    const run = await prisma.autoReplyRun.findFirst({ where: { workspaceId, batch: "live", messageIds: { has: messageId } } });
    if (!run || run.used) return null;
    // One the owner has found fault with is not put forward again.
    const faulted = run.verdict === "minor" || run.verdict === "severe";
    const state = run.outcome === "no_reply" && !faulted ? "no_reply" : run.outcome === "would_send" && !faulted ? "ready" : run.draft ? "doubt" : "person";
    return { id: run.id, state, draft: run.draft, reasons: faulted ? ["check"] : (run.reasons as HandoffReason[]), problem: faulted ? "judged" : run.problem, missing: run.missing, sources: (run.sources as Source[]).map((source) => source.title) } satisfies Draft;
  };
  if (answeredSince(key, newest.receivedAt)) return null;
  // Sent, or judged, and nothing has come since.
  if (!turn || runs.some((run) => stands(run) && run.messageIds.includes(newest.id))) return known(newest.id);
  if (turn.answer) return null;
  const trip = await tripOf(workspaceId, key);
  const written = runs.filter((run) => run.messageIds.some((id) => turn.messages.some((message) => message.id === id)));
  const covered = turn.messages.every((message) => written.some((run) => run.messageIds.includes(message.id)));
  const stale = async () => {
    if (written.some((run) => run.reasons.includes("ai_failed"))) return true;
    const since = new Date(Math.min(...written.map((run) => run.createdAt.getTime())));
    const stageAt = (at: Date) => tripStageAt(trip && { pickup: trip.pickupDatetime, return: trip.returnDatetime }, at);
    if ((trip !== null && trip.updatedAt > since) || stageAt(since) !== stageAt(now)) return true;
    const [memories, groups] = await Promise.all([
      prisma.memory.count({
        where: {
          workspaceId,
          OR: [{ updatedAt: { gt: since } }, { deletedAt: { gt: since } }, { validFrom: { gt: since, lte: now } }, { validUntil: { gte: since, lt: now } }],
        },
      }),
      prisma.vehicleGroup.count({ where: { workspaceId, updatedAt: { gt: since } } }),
    ]);
    return memories + groups > 0;
  };
  if (!covered || (await stale())) await record({ workspaceId, batch: "live", turn, before: before(turn), trip, now, again: true }, ask);
  return known(lastOf(turn).id);
}

/** Staff took the draft to Turo, as it was or changed. */
export async function markUsed(input: { workspaceId: string; id: string; edited: boolean; by: string; now?: Date }) {
  const { count } = await prisma.autoReplyRun.updateMany({
    where: { id: input.id, workspaceId: input.workspaceId, batch: "live", draft: { not: null } },
    data: { used: input.edited ? "edited" : "as_is", usedBy: input.by, usedAt: input.now ?? new Date() },
  });
  return count > 0;
}

/** Staff's answer is often recorded after the turn was decided: put it
 *  beside the draft once it is there. */
async function compareLate(workspaceId: string, now: Date, ask: Ask, until: number) {
  const runs = await prisma.autoReplyRun.findMany({
    where: { workspaceId, batch: "live", outcome: "would_send", answerId: null, reservationId: { not: null }, askedAt: { gte: new Date(now.getTime() - 3 * DAY) } },
    orderBy: { askedAt: "asc" },
  });
  if (runs.length === 0) return;
  const answers = await prisma.turoConversationMessage.findMany({
    where: { workspaceId, reservationId: { in: [...new Set(runs.map((run) => run.reservationId!))] }, direction: "outbound", sentAt: { gt: runs[0].askedAt, lte: now } },
    orderBy: { sentAt: "asc" },
    select: { id: true, reservationId: true, body: true, sentAt: true },
  });
  const answered = runs.flatMap((run) => {
    const answer = answers.find((message) => message.reservationId === run.reservationId && message.sentAt > run.askedAt);
    return answer ? [{ run, answer }] : [];
  });
  for (const { run, answer } of answered.slice(0, 40)) {
    if (Date.now() >= until) return;
    const trip = await tripOf(workspaceId, run.reservationId!);
    const words = await prisma.inboundEmail.findMany({ where: { workspaceId, id: { in: run.messageIds } }, orderBy: { receivedAt: "asc" }, select: { guestText: true } });
    const compared = trip && run.draft ? await compareWithStaff({ guest: words.map((word) => word.guestText ?? ""), draft: run.draft, staff: answer.body, codes: codesOf(trip), guestName: trip.renterName }, ask) : null;
    await prisma.autoReplyRun.updateMany({ where: { id: run.id, answerId: null }, data: { answerId: answer.id, compared: compared?.relation ?? null, comparedNote: compared?.note ?? null } });
  }
}

export type TrialRun = {
  id: string;
  batch: "live" | "replay";
  askedAt: string;
  reservationId: string | null;
  guestName: string | null;
  vehicle: string | null;
  guest: string[];
  staff: string | null;
  outcome: "would_send" | "handoff" | "no_reply";
  reasons: HandoffReason[];
  topic: string | null;
  draft: string | null;
  sources: Source[];
  problem: string | null;
  missing: string | null;
  compared: "same" | "differs" | "contradicts" | null;
  comparedNote: string | null;
  verdict: "ok" | "minor" | "severe" | null;
};

export type TrialFilter = "would_send" | "wrong" | "unread" | "handoff" | "no_reply";

/** A page of runs, with the words they are about read back from where they
 *  are kept. */
export async function listRuns(workspaceId: string, query: { batch: "live" | "replay"; filter: TrialFilter; reason?: HandoffReason; skip?: number }) {
  const where: Prisma.AutoReplyRunWhereInput = {
    workspaceId,
    batch: query.batch,
    ...(query.filter === "wrong"
      ? { OR: [{ verdict: { in: ["minor", "severe"] } }, { outcome: "would_send", compared: "contradicts", verdict: null }] }
      : query.filter === "unread"
        ? { outcome: "would_send", verdict: null }
        : { outcome: query.filter }),
    ...(query.reason ? { reasons: { has: query.reason } } : {}),
  };
  const [total, runs] = await Promise.all([
    prisma.autoReplyRun.count({ where }),
    prisma.autoReplyRun.findMany({ where, orderBy: [{ askedAt: "desc" }, { id: "desc" }], skip: query.skip ?? 0, take: 20 }),
  ]);
  const ids = runs.flatMap((run) => run.messageIds);
  const [said, mail, orders] = await Promise.all([
    prisma.turoConversationMessage.findMany({ where: { workspaceId, id: { in: [...ids, ...runs.flatMap((run) => run.answerId ?? [])] } }, select: { id: true, body: true } }),
    prisma.inboundEmail.findMany({ where: { workspaceId, id: { in: ids } }, select: { id: true, guestText: true } }),
    prisma.order.findMany({
      where: { workspaceId, source: "turo", externalOrderId: { in: runs.flatMap((run) => run.reservationId ?? []) } },
      select: { externalOrderId: true, renterName: true, vehicle: { select: { plateNumber: true, brand: true, model: true, year: true } } },
    }),
  ]);
  const words = new Map([...said.map((row) => [row.id, cleanGuestMessage(row.body)] as const), ...mail.map((row) => [row.id, cleanGuestMessage(row.guestText ?? "")] as const)]);
  const trips = new Map(orders.map((order) => [order.externalOrderId, order]));
  return {
    total,
    runs: runs.map((run): TrialRun => {
      const trip = run.reservationId ? trips.get(run.reservationId) : null;
      return {
        id: run.id,
        batch: run.batch as TrialRun["batch"],
        askedAt: run.askedAt.toISOString(),
        reservationId: run.reservationId,
        guestName: trip?.renterName ?? null,
        vehicle: trip?.vehicle ? `${trip.vehicle.plateNumber} · ${trip.vehicle.brand} ${trip.vehicle.model} ${trip.vehicle.year}` : null,
        guest: run.messageIds.map((id) => words.get(id) ?? ""),
        staff: run.answerId ? (words.get(run.answerId) ?? null) : null,
        outcome: run.outcome as TrialRun["outcome"],
        reasons: run.reasons as HandoffReason[],
        topic: run.topic,
        draft: run.draft,
        sources: run.sources as Source[],
        problem: run.problem,
        missing: run.missing,
        compared: run.compared as TrialRun["compared"],
        comparedNote: run.comparedNote,
        verdict: run.verdict as TrialRun["verdict"],
      };
    }),
  };
}

/** What it takes to turn sending on: enough answers read, none badly
 *  wrong, few slightly. */
export const PASS = { read: 200, minorShare: 0.03 };

export async function trialReport(workspaceId: string, batch: "live" | "replay") {
  const rows = await prisma.autoReplyRun.findMany({ where: { workspaceId, batch }, select: { outcome: true, reasons: true, compared: true, verdict: true, used: true } });
  const sent = rows.filter((row) => row.outcome === "would_send");
  const tally = <K extends string>(list: Array<K | null>) => {
    const out: Partial<Record<K, number>> = {};
    for (const item of list) if (item) out[item] = (out[item] ?? 0) + 1;
    return out;
  };
  const verdicts = tally(sent.map((row) => row.verdict as "ok" | "minor" | "severe" | null));
  const read = (verdicts.ok ?? 0) + (verdicts.minor ?? 0) + (verdicts.severe ?? 0);
  return {
    turns: rows.length,
    noReply: rows.filter((row) => row.outcome === "no_reply").length,
    wouldSend: sent.length,
    handoff: rows.filter((row) => row.outcome === "handoff").length,
    reasons: tally(rows.filter((row) => row.outcome === "handoff").flatMap((row) => row.reasons as HandoffReason[])),
    compared: tally(sent.map((row) => row.compared as "same" | "differs" | "contradicts" | null)),
    verdicts,
    used: tally(rows.map((row) => row.used as "as_is" | "edited" | null)),
    read,
    passes: read >= PASS.read && !verdicts.severe && (verdicts.minor ?? 0) / read <= PASS.minorShare,
  };
}
export type TrialReport = Awaited<ReturnType<typeof trialReport>>;

export type Gap = { id: string; subject: string; times: number; recent: number; vehicleIds: string[]; lastAt: string; answers: string[] };

/** What guests asked that memory does not answer, most asked first, with
 *  how staff answered: masked as history is for suggestions, to start from
 *  and not to copy. */
export async function listGaps(workspaceId: string, now = new Date()): Promise<Gap[]> {
  const gaps = await prisma.memoryGap.findMany({ where: { workspaceId, closedAt: null }, orderBy: { lastAt: "desc" }, take: 200 });
  const runs = await prisma.autoReplyRun.findMany({
    where: { workspaceId, turnId: { in: gaps.flatMap((gap) => gap.turnIds) } },
    select: { turnId: true, answerId: true, reservationId: true },
  });
  const byTurn = new Map(runs.map((run) => [run.turnId, run]));
  const answers = new Map(
    (await prisma.turoConversationMessage.findMany({ where: { workspaceId, id: { in: runs.flatMap((run) => run.answerId ?? []) } }, select: { id: true, body: true } })).map((row) => [row.id, row.body]),
  );
  const orders = new Map(
    (
      await prisma.order.findMany({
        where: { workspaceId, source: "turo", externalOrderId: { in: runs.flatMap((run) => run.reservationId ?? []) } },
        include: { vehicle: { select: { id: true, plateNumber: true, brand: true, model: true, pickupPassword: true } }, pickupInfo: { select: { lockboxCode: true } } },
      })
    ).map((order) => [order.externalOrderId, order]),
  );
  return gaps
    .map((gap): Gap => {
      const asked = gap.turnIds.flatMap((id) => byTurn.get(id) ?? []);
      const said = asked.flatMap((run) => {
        const body = run.answerId ? answers.get(run.answerId) : null;
        const order = run.reservationId ? orders.get(run.reservationId) : null;
        if (!body || !order) return [];
        return withoutWayIn(
          maskSent(body.slice(0, 1500), {
            pickup: order.pickupDatetime,
            return: order.returnDatetime,
            guest: order.renterName,
            codes: [order.vehicle?.pickupPassword, order.pickupInfo?.lockboxCode],
            vehicle: order.vehicle,
            pickupLocation: order.pickupLocation,
            returnLocation: order.returnLocation,
          }),
          // A blank, so that it cannot be saved as it stands.
        ).replaceAll("[about getting in]", `${TO_FILL}：钥匙和开锁]`).trim();
      });
      return {
        id: gap.id,
        subject: gap.subject,
        times: gap.occasions.length,
        recent: gap.occasions.filter((one) => one.slice(0, 10) >= localDay(new Date(now.getTime() - 30 * DAY))).length,
        vehicleIds: gap.vehicleIds,
        lastAt: gap.lastAt.toISOString(),
        answers: [...new Set(said.filter(Boolean))].slice(0, 3),
      };
    })
    .sort((a, b) => b.recent - a.recent || b.times - a.times || b.lastAt.localeCompare(a.lastAt));
}
