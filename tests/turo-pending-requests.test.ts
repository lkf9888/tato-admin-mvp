import assert from "node:assert/strict";
import test from "node:test";

import {
  readTuroEmailFactsReservation,
  readTuroRequestBody,
  requestThreadKey,
  readTuroRequestSubject,
  requestExpiresAt,
  settlesTuroRequest,
} from "../lib/turo-pending-requests";

const BOOKING_BODY = `Rachel Wong wants to book your car!

Rachel wants to book your Dodge Journey from Friday, July 22, 2022 10:00 AM to Monday, August 1, 2022 3:00 PM
.

You’ll earn $671.72

Rachel Wong

Verifications:

Approved to drive
Phone number verified
Email verified

    Hi, do I still need Turo insurance if I have my own?

Is drop-off extra?

            Reply https://turo.com/reservation/16345584/message

To confirm or decline, go to https://turo.com/reservation/16345584

    You have until Thursday, July 21, 2022 10:00 AM to respond to this request.

            Reservation ID #16345584`;

const CHANGE_BODY = `Ann has requested a change to their trip

Here’s what Ann would like to change:
– New trip end on Thursday, October 22, 2026 7:00 a.m. – Your earnings will increase by $40.00. we fly out later

            Reply https://turo.com/reservation/30123456/message

To confirm or decline, go to https://turo.com/reservation/30123456

    You have until Wednesday, October 21, 2026, 11:48 a.m. to respond to this change request.

    Booked trip Trip start 2026-10-19 9:00 a.m. Trip end 2026-10-22 7:00 a.m. 2026-10-21 11:00 a.m.
    You earn $210.00 $170.00
    Reservation ID #30123456`;

test("reads both request subjects, with the co-host prefix", () => {
  assert.deepEqual(readTuroRequestSubject("Rachel wants to book your Dodge Journey. Earn $671.72."), {
    kind: "booking",
    guestName: "Rachel",
    vehicleText: "Dodge Journey",
    coHostAccount: null,
  });
  const change = readTuroRequestSubject("(SPEEDX's vehicle) - Ann has requested a change to their trip with your Honda Odyssey");
  assert.equal(change?.kind, "change");
  assert.equal(change?.guestName, "Ann");
  assert.equal(change?.vehicleText, "Honda Odyssey");
  assert.equal(readTuroRequestSubject("Ann has sent you a message about your Honda Odyssey"), null);
  assert.equal(readTuroRequestSubject("Ann has changed their trip with your Honda Odyssey"), null);
});

test("a booking request: deadline, reservation and the guest's own note", () => {
  const facts = readTuroRequestBody("booking", BOOKING_BODY);
  assert.equal(facts.reservationId, "16345584");
  assert.ok(facts.respondByAt, "uppercase AM deadline parses");
  // 10:00 AM in Vancouver in July is 17:00 UTC.
  assert.equal(facts.respondByAt, "2022-07-21T17:00:00.000Z");
  assert.equal(facts.earnings, "$671.72");
  assert.match(facts.guestNote ?? "", /Turo insurance[\s\S]*drop-off extra/);
  assert.doesNotMatch(facts.guestNote ?? "", /verified/);
});

test("a change request: new and old trip end, earnings, note", () => {
  const facts = readTuroRequestBody("change", CHANGE_BODY);
  assert.equal(facts.reservationId, "30123456");
  assert.equal(facts.respondByAt, "2026-10-21T18:48:00.000Z");
  assert.equal(facts.tripEnd, "2026-10-22 7:00 a.m.");
  assert.equal(facts.tripEndWas, "2026-10-21 11:00 a.m.");
  assert.equal(facts.earningsWas, "$170.00");
});

test("Turo's follow-ups settle a request; guest messages and drivers do not", () => {
  assert.equal(settlesTuroRequest("Rachel's trip with your Dodge Journey is booked!"), true);
  assert.equal(settlesTuroRequest("Ann has changed their trip with your Honda Odyssey"), true);
  assert.equal(settlesTuroRequest("Ann cancelled their request to change their trip"), true);
  assert.equal(settlesTuroRequest("Change request confirmed"), true);
  assert.equal(settlesTuroRequest("Ann's trip with your Honda Odyssey has been cancelled"), true);
  assert.equal(settlesTuroRequest("Ann has sent you a message about your Honda Odyssey"), false);
  assert.equal(settlesTuroRequest("Ann has added another driver to their trip with your Honda Odyssey"), false);
  assert.equal(settlesTuroRequest("Ann has requested a change to their trip with your Honda Odyssey"), false);
});

test("no readable deadline falls back to the three-day window, never a guessed 24 hours", () => {
  const received = new Date("2026-10-20T12:00:00Z");
  assert.equal(requestExpiresAt(received, null).toISOString(), "2026-10-23T12:00:00.000Z");
  assert.equal(requestExpiresAt(received, "2026-10-21T00:00:00.000Z").toISOString(), "2026-10-21T00:00:00.000Z");
});

test("the guest's note after a money change keeps none of the amount", () => {
  const facts = readTuroRequestBody(
    "change",
    "Here’s what Priya would like to change: – New trip end on Friday, December 11, 2026, 8:03 p.m. – Your earnings will increase by $55.00. flight got moved Reply https://turo.com/reservation/40000002/message",
  );
  assert.equal(facts.guestNote, "flight got moved");
});

test("support replies and Turo's outcome notices are not requests", () => {
  assert.equal(readTuroRequestSubject("Re: Ann wants to book your Honda Odyssey"), null);
  assert.equal(readTuroRequestSubject("RE: Ann has requested a change to their trip with your Honda Odyssey"), null);
  assert.equal(readTuroRequestSubject("Your booking request expired"), null);
  assert.equal(readTuroRequestSubject("(kevin's vehicles) - Re: Ann wants to book your Honda Odyssey"), null);
  assert.equal(readTuroRequestSubject("(Kevin's vehicles) - Ann wants to book your Honda Odyssey. Earn $100.00.")?.coHostAccount, "kevin");
});

test("money and support mail never settle a request; request outcomes do", () => {
  assert.equal(settlesTuroRequest("Reimbursement declined"), false);
  assert.equal(settlesTuroRequest("Re: Your trip change was declined"), false);
  assert.equal(settlesTuroRequest("Your booking request expired"), true);
  assert.equal(settlesTuroRequest("Ann's request to change the trip was declined"), true);
});

test("a reservation id in the subject counts", () => {
  assert.equal(readTuroEmailFactsReservation("no id here", "Change request confirmed (60478224)"), "60478224");
  assert.equal(readTuroEmailFactsReservation("", "Following up on your vehicle swap Reservation - 60123362"), "60123362");
});

test("the request's conversation: reservation first, then guest and car, then a unique name", () => {
  const threads = [
    { key: "ann::car-1", guestName: "Ann", vehicleId: "car-1", reservationId: null },
    { key: "ann::car-2", guestName: "Ann", vehicleId: "car-2", reservationId: "777" },
    { key: "bo::-", guestName: "Bo", vehicleId: null, reservationId: null },
  ];
  assert.equal(requestThreadKey({ guestName: "Ann", vehicleId: "car-1", reservationId: "777" }, threads), "ann::car-2");
  assert.equal(requestThreadKey({ guestName: "ann", vehicleId: "car-1", reservationId: null }, threads), "ann::car-1");
  assert.equal(requestThreadKey({ guestName: "Ann", vehicleId: null, reservationId: null }, threads), null);
  assert.equal(requestThreadKey({ guestName: "Bo", vehicleId: "car-9", reservationId: null }, threads), "bo::-");
});

test("reminders and outcomes: only a past-tense outcome settles, none is a request", () => {
  assert.equal(settlesTuroRequest("Your booking request expires soon"), false);
  assert.equal(readTuroRequestSubject("Your booking request has been confirmed"), null);
  assert.equal(settlesTuroRequest("Your booking request has been confirmed"), true);
  assert.equal(settlesTuroRequest("Your change request was withdrawn"), true);
  assert.equal(readTuroRequestSubject("Reminder: Ann wants to book your Honda Odyssey"), null);
});

test("a unique name is not used when its thread is tied to another reservation", () => {
  const threads = [{ key: "ann::-", guestName: "Ann", vehicleId: null, reservationId: "111" }];
  assert.equal(requestThreadKey({ guestName: "Ann", vehicleId: null, reservationId: "222" }, threads), null);
  assert.equal(requestThreadKey({ guestName: "Ann", vehicleId: null, reservationId: null }, threads), "ann::-");
});

test("an added driver and a booked copy do not settle a change request", () => {
  assert.equal(settlesTuroRequest("A driver was added to your confirmed trip", "change"), false);
  assert.equal(settlesTuroRequest("Ann's trip with your Honda Odyssey is booked!", "change"), false);
  assert.equal(settlesTuroRequest("Ann has changed their trip with your Honda Odyssey", "change"), true);
  assert.equal(settlesTuroRequest("Ann's trip with your Honda Odyssey is booked!", "booking"), true);
});

test("same name and car is not used when the thread is another reservation", () => {
  const threads = [{ key: "ann::car", guestName: "Ann", vehicleId: "car", reservationId: "12345679" }];
  assert.equal(requestThreadKey({ guestName: "Ann", vehicleId: "car", reservationId: "12345678" }, threads), null);
});

test("round 4: confirmed trip and driver approval leave a change request; subject ids", () => {
  assert.equal(settlesTuroRequest("Your trip with your Honda Odyssey is confirmed!", "change"), false);
  assert.equal(settlesTuroRequest("Your trip's additional driver was approved", "change"), false);
  assert.equal(settlesTuroRequest("Your change request was declined", "change"), true);
  assert.equal(settlesTuroRequest("Ann has cancelled their trip with your Honda Odyssey", "change"), true);
  assert.equal(readTuroEmailFactsReservation("", "Reservation ID #12345678"), "12345678");
  assert.equal(readTuroEmailFactsReservation("", "Reservation - 12345679"), "12345679");
});
