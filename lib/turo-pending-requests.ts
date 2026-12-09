/**
 * Turo requests waiting on the operator: a request to book, and a
 * guest's request to change a trip already booked.
 *
 * Only the host can answer either, and only on Turo -- TATO cannot
 * write back (no API). What TATO can do is make sure they are not
 * missed: Turo emails each one, the email says how long the host has
 * ("You have until ... to respond"), and the reply-by time is short --
 * about half a day in the mail on record, earlier when the trip starts
 * soon. So the guest inbox pins them above every conversation with a
 * countdown read off that line, never a fixed rule.
 *
 * A request leaves the list when:
 *  - Turo sends the follow-up for the same reservation (booked,
 *    cancelled, change confirmed or withdrawn, trip changed, declined,
 *    expired);
 *  - its reply-by time passes; or
 *  - the operator marks it handled (`acknowledgedAt`).
 * Answering on Turo by itself does not remove it: Turo sends the host
 * no mail for their own reply, and declining may send none either.
 *
 * Split in two: the pure reading of one email (testable without a
 * database) and the loader, which is server-only.
 */

import { readTuroEmailFacts } from "@/lib/turo-email-facts";
import { turoMailRule } from "@/lib/turo-mail-rules";
import { classifyTuroSubject, splitCoHostPrefix } from "@/lib/turo-subjects";

export type TuroRequestKind = "booking" | "change";

/** How long a request with no readable reply-by line stays up: the
 *  same window the updates page keeps action mail open. */
export const REQUEST_FALLBACK_WINDOW_MS = 3 * 24 * 3_600_000;

function normalize(subject: string) {
  return subject.replace(/[‘’ʼ]/g, "'").replace(/\s+/g, " ").trim();
}

/** Mail-client prefixes only appear on support threads a person
 *  answered; Turo's own notifications never carry them. */
const REPLY_PREFIX = /^(?:re|fwd?|fw)\s*:/i;

/**
 * Which request a subject is, with the guest, car and co-host account
 * it names.
 *
 * "Rachel wants to book your Dodge Journey. Earn $671.72." and
 * "husain has requested a change to their trip with your Dodge Journey",
 * either one behind a "(Kevin's vehicles) - " prefix. Support replies
 * ("Re: ...") and Turo's own outcome notices ("Your booking request
 * expired") are not requests.
 */
export function readTuroRequestSubject(subject: string): {
  kind: TuroRequestKind;
  guestName: string | null;
  vehicleText: string | null;
  coHostAccount: string | null;
} | null {
  const { account, rest } = splitCoHostPrefix(normalize(subject));
  const text = rest.trim();
  if (!text || REPLY_PREFIX.test(text)) return null;
  // Outcome and reminder notices about a request are not requests.
  if (/expire|declin|cancel|withdr|no longer|confirm|accept|approv|remind/i.test(text)) return null;
  const booking = text.match(/^(.+?) wants to book your (.+?)(?:\.\s*Earn\b.*)?\.?$/i);
  if (booking) {
    return { kind: "booking", guestName: booking[1].trim() || null, vehicleText: booking[2].trim() || null, coHostAccount: account };
  }
  if (/requested to book|booking request/i.test(text)) {
    return { kind: "booking", guestName: null, vehicleText: null, coHostAccount: account };
  }
  if (/has requested a change to their trip/i.test(text)) {
    const parsed = classifyTuroSubject(subject);
    return { kind: "change", guestName: parsed?.guestName ?? null, vehicleText: parsed?.vehicleText ?? null, coHostAccount: account };
  }
  return null;
}

/**
 * Whether a later email about the same reservation settles a request:
 * the trip was booked, cancelled or changed, or the request was
 * confirmed, withdrawn, declined or lapsed. A guest message does not,
 * nor an added driver, nor a support reply or anything about money
 * ("Reimbursement declined" is not the request being declined).
 */
export function settlesTuroRequest(subject: string, kind: TuroRequestKind = "booking") {
  const { rest } = splitCoHostPrefix(normalize(subject));
  if (REPLY_PREFIX.test(rest) || /reimburse|invoice|payout|earnings|refund/i.test(rest)) return false;
  // An added driver settles nothing, whatever adjective the trip carries
  // ("…added to your confirmed trip").
  if (/driver/i.test(rest)) return false;
  // A change request is settled only by an answer to *the change* or by
  // the trip ending: "your trip is confirmed" is about the booking.
  if (kind === "change") {
    if (/\bchange|modif/i.test(rest) && /\b(?:declined|expired|confirmed|accepted|approved|withdrawn|withdrew|cancell?ed)\b/i.test(rest)) return true;
    if (/has changed their trip/i.test(rest)) return true;
    if (/\brequest/i.test(rest)) return false;
    return /\b(?:trip|booking|reservation)\b.{0,40}\bcancell?ed\b|\bcancell?ed\b.{0,40}\b(?:trip|booking|reservation)\b/i.test(rest);
  }
  // "expires soon" is a reminder, not an outcome: only the past tense
  // settles.
  const OUTCOME = String.raw`(?:declined|expired|confirmed|accepted|approved|withdrawn|withdrew|cancell?ed)`;
  const SUBJECT = String.raw`(?:request|trip|booking|reservation)`;
  // "confirmed" before the noun is an adjective ("your confirmed trip"),
  // so only the verbs of ending may come first.
  const ENDED = String.raw`(?:declined|expired|withdrawn|withdrew|cancell?ed)`;
  if (
    new RegExp(`${SUBJECT}.{0,40}\\b${OUTCOME}\\b|\\b${ENDED}\\b.{0,40}${SUBJECT}`, "i").test(rest) ||
    /no longer available/i.test(rest)
  ) {
    return true;
  }
  if (readTuroRequestSubject(subject)) return false;
  const rule = turoMailRule(subject);
  return rule.group === "booking" && rule.label !== "加了驾驶员";
}

/** What a request to book says in the guest's own words: the text
 *  between the verification list and Turo's "Reply" link. */
function bookingNote(body: string) {
  const text = body.replace(/\r\n/g, "\n");
  const cta = text.search(/\n\s*Reply\s+https?:\/\//i);
  if (cta < 0) return null;
  const head = text.slice(0, cta);
  const markers = [...head.matchAll(/(?:verified|Approved to drive)[^\n]*\n/gi)];
  const last = markers.at(-1);
  if (!last || last.index === undefined) return null;
  const note = head.slice(last.index + last[0].length).trim();
  return note ? note.slice(0, 800) : null;
}

export type TuroRequestFacts = {
  reservationId: string | null;
  /** The reply-by instant, when the email stated one we could read. */
  respondByAt: string | null;
  tripStart: string | null;
  tripStartWas: string | null;
  tripEnd: string | null;
  tripEndWas: string | null;
  earnings: string | null;
  earningsWas: string | null;
  /** What the guest wrote with the request. */
  guestNote: string | null;
};

/** The reservation an email is about: its "Reservation ID" line, the
 *  "(60478224)" or "Reservation - 60123362" a subject can carry, or the
 *  id in a turo.com/reservation/… link. */
export function readTuroEmailFactsReservation(body: string, subject = "") {
  return (
    readTuroEmailFacts(body).reservationId ??
    subject.match(/\((\d{6,})\)/)?.[1] ??
    subject.match(/Reservation(?:\s*ID)?\s*[-:#]\s*#?\s*(\d{6,})/i)?.[1] ??
    body.match(/turo\.com\/(?:[a-z]{2}\/[a-z]{2}\/)?reservation\/(\d{6,})/i)?.[1] ??
    null
  );
}

export function readTuroRequestBody(kind: TuroRequestKind, body: string, subject = ""): TuroRequestFacts {
  const facts = readTuroEmailFacts(body);
  return {
    reservationId: readTuroEmailFactsReservation(body, subject),
    respondByAt: facts.respondByAt ?? null,
    tripStart: facts.tripStart ?? null,
    tripStartWas: facts.tripStartWas ?? null,
    tripEnd: facts.tripEnd ?? null,
    tripEndWas: facts.tripEndWas ?? null,
    earnings: facts.earnings ?? null,
    earningsWas: facts.earningsWas ?? null,
    guestNote: kind === "booking" ? bookingNote(body) : (facts.guestNote ?? null),
  };
}

/** When a request stops being worth pinning. */
export function requestExpiresAt(receivedAt: Date, respondByAt: string | null) {
  if (respondByAt) {
    const at = new Date(respondByAt);
    if (!Number.isNaN(at.getTime())) return at;
  }
  return new Date(receivedAt.getTime() + REQUEST_FALLBACK_WINDOW_MS);
}

export type PendingTuroRequest = TuroRequestFacts & {
  emailId: string;
  /** Every copy of this request (the same mail can arrive twice, or in
   *  two inboxes): "Handled" marks them all. */
  emailIds: string[];
  kind: TuroRequestKind;
  guestName: string | null;
  vehicleId: string | null;
  vehicleLabel: string | null;
  vehiclePlate: string | null;
  receivedAt: string;
  /** respondByAt, or the fallback window when the email gave none. */
  expiresAt: string;
  /** Where the operator approves or declines it. */
  turoUrl: string | null;
};

/**
 * The conversation a request belongs to, one rule for the inbox link and
 * the nav badge so the two cannot disagree: the thread whose trip is
 * this reservation; else the same guest on the same car; else the only
 * thread with that guest's name (when the request named no car).
 */
export function requestThreadKey(
  request: Pick<PendingTuroRequest, "guestName" | "vehicleId" | "reservationId">,
  threads: Array<{ key: string; guestName: string; vehicleId: string | null; reservationId: string | null }>,
) {
  if (request.reservationId) {
    const byTrip = threads.find((thread) => thread.reservationId === request.reservationId);
    if (byTrip) return byTrip.key;
  }
  if (!request.guestName) return null;
  const name = request.guestName.toLowerCase();
  const sameName = threads.filter((thread) => thread.guestName.toLowerCase() === name);
  // Never a thread already tied to another reservation.
  const free = (thread: (typeof threads)[number]) =>
    !(request.reservationId && thread.reservationId && thread.reservationId !== request.reservationId);
  const sameCar = request.vehicleId
    ? sameName.find((thread) => thread.vehicleId === request.vehicleId && free(thread))
    : null;
  if (sameCar) return sameCar.key;
  const only = sameName.length === 1 ? sameName[0] : null;
  // A unique name is a guess; a thread already tied to another
  // reservation, or to another car, is not this request's.
  if (!only) return null;
  if (request.reservationId && only.reservationId && only.reservationId !== request.reservationId) return null;
  if (request.vehicleId && only.vehicleId) return null;
  return only.key;
}
