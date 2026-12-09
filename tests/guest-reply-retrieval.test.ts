import assert from "node:assert/strict";
import test from "node:test";

import { detectThreadTopics, detectTopics } from "../lib/guest-intent";
import { examplesPrompt, exampleText, pairConversations, rankPastReplies } from "../lib/guest-reply-retrieval";

const at = (minutes: number) => new Date(Date.UTC(2026, 10, 1, 12, minutes));

test("topics by rule, English and Chinese", () => {
  assert.deepEqual(detectTopics("How many km are included?"), ["mileage"]);
  assert.deepEqual(detectTopics("里程有限制吗"), ["mileage"]);
  assert.ok(detectTopics("Can I return it 2 hours late? traffic is bad").includes("late_return"));
  assert.ok(!detectTopics("Can I return it 2 hours late?").includes("return"));
  assert.ok(detectTopics("where is the lockbox").includes("access"));
  assert.deepEqual(detectTopics("sounds good thanks"), []);
});

test("a follow-up without a topic inherits the one before it", () => {
  assert.deepEqual(detectThreadTopics(["ok and what about tomorrow?", "is there a mileage limit"]), ["mileage"]);
});

test("pairs are a run of guest messages and the host reply after it", () => {
  const pairs = pairConversations([
    { reservationId: "1", direction: "inbound", body: "hi", sentAt: at(0) },
    { reservationId: "1", direction: "inbound", body: "how many km?", sentAt: at(1) },
    { reservationId: "1", direction: "outbound", body: "200 km a day", sentAt: at(2) },
    { reservationId: "2", direction: "outbound", body: "welcome", sentAt: at(3) },
  ]);
  assert.equal(pairs.length, 1);
  assert.deepEqual(pairs[0].guest, ["how many km?", "hi"]);
  assert.equal(pairs[0].host, "200 km a day");
});

test("on-topic beats word overlap, same car beats another car, own trip left out", () => {
  const pairs = pairConversations([
    // Shares words ("car", "tomorrow") but is about delivery.
    { reservationId: "a", direction: "inbound", body: "can you bring the car tomorrow to the airport", sentAt: at(0) },
    { reservationId: "a", direction: "outbound", body: "Delivery to YVR is $60", sentAt: at(1) },
    // Mileage, another car.
    { reservationId: "b", direction: "inbound", body: "is there a km limit", sentAt: at(2) },
    { reservationId: "b", direction: "outbound", body: "250 km per day, extra is 30c", sentAt: at(3) },
    // Mileage, this car.
    { reservationId: "c", direction: "inbound", body: "mileage limit?", sentAt: at(4) },
    { reservationId: "c", direction: "outbound", body: "300 km a day on this one", sentAt: at(5) },
    // Mileage, this very trip.
    { reservationId: "d", direction: "inbound", body: "km?", sentAt: at(6) },
    { reservationId: "d", direction: "outbound", body: "same as before", sentAt: at(7) },
  ]);
  const examples = rankPastReplies({
    pairs,
    question: ["how many kilometers can I drive the car tomorrow"],
    vehicleId: "car-1",
    vehicleByReservation: new Map([
      ["a", "car-1"],
      ["b", "car-2"],
      ["c", "car-1"],
      ["d", "car-1"],
    ]),
    excludeReservationId: "d",
  });
  assert.deepEqual(
    examples.map((example) => example.reservationId),
    ["c", "b"],
  );
  assert.equal(examples[0].sameCar, true);
  assert.equal(examples[1].sameCar, false);
});

test("examples hide numbers and the prompt says manner only", () => {
  assert.equal(exampleText("Lockbox 4821, level P2, $60"), "Lockbox #, level P#, $#");
  const prompt = examplesPrompt([
    { asked: "km?", answered: "# km a day", sameCar: true, topics: ["mileage"], reservationId: "c" },
  ]);
  assert.match(prompt, /MANNER ONLY/);
  assert.match(prompt, /Never take a fact/);
  assert.match(prompt, /same car; topic: mileage/);
  assert.equal(examplesPrompt([]), "");
});

test("examples hide codes in letters, full-width digits, spelled amounts and streets", () => {
  const text = exampleText("PIN １２３４. Access code is BLUEBIRD, it's sixty dollars, car is at 88 Example Street near YVR");
  assert.doesNotMatch(text, /1234|１２３４|BLUEBIRD|sixty|Example Street/);
  assert.match(text, /YVR/);
});

test("promo codes are not car access, and 'charge extra' is not EV charging", () => {
  assert.ok(!detectTopics("Can I use my promo code?").includes("access"));
  assert.deepEqual(detectTopics("Do you charge extra for mileage?"), ["mileage"]);
});

test("access answers never become examples; emails are masked", () => {
  const pairs = [
    { reservationId: "a", guest: ["how do I unlock it"], host: "Use bluebird to unlock.", at: new Date(1), askedAt: new Date(0) },
  ];
  assert.deepEqual(
    rankPastReplies({ pairs, question: ["how do I unlock the car"], vehicleId: null, vehicleByReservation: new Map() }),
    [],
  );
  assert.doesNotMatch(exampleText("Text Jane.Doe@example.com"), /example\.com/);
});

test("'where do I return the car' is a return question only", () => {
  assert.deepEqual(detectTopics("Where do I return the car?"), ["return"]);
});

test("round 4: any answer about opening is left out; airport drop-off is a return", () => {
  const pairs = [
    { reservationId: "a", guest: ["where is the car at the airport"], host: "At the airport. Use bluebird to open it.", at: new Date(1), askedAt: new Date(0) },
  ];
  assert.deepEqual(
    rankPastReplies({ pairs, question: ["where is the car at the airport"], vehicleId: null, vehicleByReservation: new Map() }),
    [],
  );
  assert.deepEqual(detectTopics("Where should I drop it off at the airport?"), ["return"]);
});

test("round 5: drop-off at my hotel is a delivery", () => {
  assert.deepEqual(detectTopics("Could you drop the car off at my hotel?"), ["delivery"]);
});
