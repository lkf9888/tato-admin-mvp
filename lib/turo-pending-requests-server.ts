import "server-only";

import { prisma } from "@/lib/prisma";
import { shortTuroDateTime } from "@/lib/turo-email-facts";
import { matchVehicles, matchVehiclesForEmail } from "@/lib/turo-message-match";
import {
  readTuroEmailFactsReservation,
  readTuroRequestBody,
  readTuroRequestSubject,
  requestExpiresAt,
  settlesTuroRequest,
  type PendingTuroRequest,
} from "@/lib/turo-pending-requests";

/**
 * Every Turo request still waiting on this workspace, soonest deadline
 * first. See lib/turo-pending-requests.ts for when one counts as
 * settled. Never throws: the inbox must still load if this fails.
 */
/** The same, but a failure throws: for the poll, which must not read a
 *  failed query as "nothing pending" and clear the list. */
export function loadPendingTuroRequestsStrict(workspaceId: string, now = new Date()) {
  return load(workspaceId, now);
}

export async function loadPendingTuroRequests(workspaceId: string, now = new Date()): Promise<PendingTuroRequest[]> {
  try {
    return await load(workspaceId, now);
  } catch (error) {
    console.error("pending Turo requests failed", error);
    return [];
  }
}

/** How far back to look for a request. Turo's reply-by times run to
 *  about a day; a week leaves room for one that runs longer, and the
 *  body's own deadline (or the fallback window) decides the rest. */
const SCAN_BACK_MS = 7 * 24 * 3_600_000;
// The same mail in two inboxes, or fetched twice, lands minutes apart at
// most; a genuinely new request for the same trip comes with a new
// deadline, which the deadline check below tells apart.
const TWIN_WINDOW_MS = 30 * 60_000;

async function load(workspaceId: string, now: Date): Promise<PendingTuroRequest[]> {
  // Subjects first, no bodies: this runs on every badge poll, and most
  // of the time there is no request at all. The parser decides, not a
  // SQL filter, so a subject it can read is never filtered out early.
  const since = new Date(now.getTime() - SCAN_BACK_MS);
  const subjects = await prisma.inboundEmail.findMany({
    // Acknowledged ones too: a copy of a request already marked handled
    // must stay handled.
    where: { workspaceId, kind: { not: "GUEST_MESSAGE" }, receivedAt: { gte: since } },
    select: { id: true, subject: true },
  });
  const requestIds = subjects.filter((email) => readTuroRequestSubject(email.subject)).map((email) => email.id);
  if (requestIds.length === 0) return [];

  const parsed = (
    await prisma.inboundEmail.findMany({
      where: { workspaceId, id: { in: requestIds } },
      orderBy: [{ receivedAt: "asc" }, { id: "asc" }],
      select: {
        id: true,
        subject: true,
        bodyText: true,
        receivedAt: true,
        turoAccount: true,
        turoLink: true,
        vehicleId: true,
        acknowledgedAt: true,
        order: { select: { externalOrderId: true } },
      },
    })
  )
    .map((email) => {
      const request = readTuroRequestSubject(email.subject)!;
      const facts = readTuroRequestBody(request.kind, email.bodyText, email.subject);
      const expiresAt = requestExpiresAt(email.receivedAt, facts.respondByAt);
      return {
        email,
        request,
        facts: { ...facts, reservationId: facts.reservationId ?? email.order?.externalOrderId ?? null },
        expiresAt,
        copies: [email.id],
        handled: Boolean(email.acknowledgedAt),
      };
    })
    .filter((row) => row.expiresAt.getTime() > now.getTime());

  // Copies of one request (same reservation, kind and deadline, arriving
  // within a minute -- the same mail in two inboxes) become one card,
  // handled when any copy was. A later one with its own deadline is a
  // replacement and is handled below.
  const groups: typeof parsed = [];
  for (const row of parsed) {
    const twin = row.facts.reservationId
      ? groups.find(
          (other) =>
            other.facts.reservationId === row.facts.reservationId &&
            other.request.kind === row.request.kind &&
            (!other.facts.respondByAt || !row.facts.respondByAt || other.facts.respondByAt === row.facts.respondByAt) &&
            // A copy asks for the same thing; a second change request
            // with other dates is a new request.
            other.facts.tripStart === row.facts.tripStart &&
            other.facts.tripEnd === row.facts.tripEnd &&
            Math.abs(other.email.receivedAt.getTime() - row.email.receivedAt.getTime()) <= TWIN_WINDOW_MS,
        )
      : null;
    if (twin) {
      twin.copies.push(row.email.id);
      twin.handled ||= row.handled;
      // Whatever a copy knows that the first did not.
      if (!twin.facts.respondByAt && row.facts.respondByAt) {
        twin.facts.respondByAt = row.facts.respondByAt;
        twin.expiresAt = row.expiresAt;
      }
      twin.email.vehicleId ??= row.email.vehicleId;
    } else {
      groups.push(row);
    }
  }
  const candidates = groups.filter((row) => !row.handled);
  if (candidates.length === 0) return [];

  // Everything after the oldest live request, for the follow-up test.
  // Strictly after: two mails in the same second cannot be ordered, and
  // a request wrongly cleared is worse than one left up a little long.
  const from = candidates[0].email.receivedAt;
  const later = (
    await prisma.inboundEmail.findMany({
      where: { workspaceId, kind: { not: "GUEST_MESSAGE" }, receivedAt: { gt: from } },
      select: { id: true, subject: true, bodyText: true, receivedAt: true, order: { select: { externalOrderId: true } } },
    })
  ).map((email) => ({
    id: email.id,
    subject: email.subject,
    receivedAt: email.receivedAt,
    reservationId: readTuroEmailFactsReservation(email.bodyText, email.subject) ?? email.order?.externalOrderId ?? null,
    request: readTuroRequestSubject(email.subject),
  }));

  const fleet = await prisma.vehicle.findMany({
    where: { workspaceId },
    select: {
      id: true,
      brand: true,
      model: true,
      year: true,
      nickname: true,
      plateNumber: true,
      turoListingName: true,
      turoAccount: true,
    },
  });
  const fleetById = new Map(fleet.map((vehicle) => [vehicle.id, vehicle]));
  const short = (value: string | null) => (value ? shortTuroDateTime(value) : null);

  const pending: PendingTuroRequest[] = [];
  for (const { email, request, facts, expiresAt, copies } of candidates) {
    const reservationId = facts.reservationId;
    if (reservationId) {
      const after = later.filter(
        (other) => other.id !== email.id && other.reservationId === reservationId && other.receivedAt > email.receivedAt,
      );
      // Settled by Turo's follow-up, or replaced by a newer request of
      // the same kind for the same trip (the newer one is the one to
      // answer, and it is a candidate of its own).
      if (
        after.some(
          (other) =>
            !copies.includes(other.id) &&
            (settlesTuroRequest(other.subject, request.kind) || other.request?.kind === request.kind),
        )
      ) {
        continue;
      }
    }

    // The subject's co-host prefix names the account; the ingest
    // classifier does not read request subjects, so a request that
    // came through the main inbox carries the main account.
    const account = request.coHostAccount ?? email.turoAccount;
    const matchCar = () => {
      if (!request.vehicleText) return null;
      // A co-host prefix is a fact about the account: no falling back to
      // the main account's twin when that account's car is not on file.
      const matches = request.coHostAccount
        ? matchVehicles(request.vehicleText, fleet, request.coHostAccount)
        : matchVehiclesForEmail(request.vehicleText, fleet, account).matches;
      return matches.length === 1 ? matches[0].id : null;
    };
    // A car the email is already tied to wins, unless it sits on another
    // account than the subject's co-host prefix names.
    const linked = email.vehicleId ? fleetById.get(email.vehicleId) : null;
    const linkedFits =
      linked && (!request.coHostAccount || (linked.turoAccount ?? null) === request.coHostAccount);
    const vehicleId = linkedFits ? linked.id : matchCar();
    const vehicle = vehicleId ? fleetById.get(vehicleId) : null;

    pending.push({
      ...facts,
      tripStart: short(facts.tripStart),
      tripStartWas: short(facts.tripStartWas),
      tripEnd: short(facts.tripEnd),
      tripEndWas: short(facts.tripEndWas),
      emailId: email.id,
      emailIds: copies,
      kind: request.kind,
      guestName: request.guestName,
      vehicleId,
      vehicleLabel: vehicle ? `${vehicle.year} ${vehicle.brand} ${vehicle.model}` : request.vehicleText,
      vehiclePlate: vehicle?.plateNumber ?? null,
      receivedAt: email.receivedAt.toISOString(),
      expiresAt: expiresAt.toISOString(),
      turoUrl: reservationId ? `https://turo.com/us/en/reservation/${reservationId}` : email.turoLink,
    });
  }

  return pending.sort((a, b) => a.expiresAt.localeCompare(b.expiresAt));
}
