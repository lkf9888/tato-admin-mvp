import assert from "node:assert/strict";
import test from "node:test";
import { parseTuroOrderEmail } from "../lib/turo-email-order";

const body = "Reservation ID #12345678";

test("a withdrawn change request does not cancel the trip", () => {
  assert.equal(parseTuroOrderEmail({ subject: "Ann has cancelled their request to change their trip with your Honda Odyssey", bodyText: body }), null);
  assert.equal(parseTuroOrderEmail({ subject: "Ann cancelled their trip change request", bodyText: body }), null);
  assert.equal(parseTuroOrderEmail({ subject: "Ann has cancelled their trip with your Honda Odyssey", bodyText: body })?.intent, "cancelled");
});

test("a change request canceled in the passive voice leaves the trip", () => {
  assert.equal(parseTuroOrderEmail({ subject: "Your trip change request was canceled", bodyText: body }), null);
});

test("round 4: any wording of a cancelled change request leaves the trip", () => {
  assert.equal(parseTuroOrderEmail({ subject: "Your request for a trip change was canceled", bodyText: body }), null);
});
