import assert from "node:assert/strict";
import test from "node:test";

import { TO_FILL } from "../lib/memory";
import { findPassages, keptAlready, maskSent, passageBasis, withoutWayIn, type FleetCar, type SentMessage, type SentTrip } from "../lib/memory-base";

const fleet: FleetCar[] = [
  { id: "y1", brand: "Tesla", model: "Model Y" }, { id: "y2", brand: "Tesla", model: "Model Y" }, { id: "m3", brand: "Tesla", model: "Model 3" },
  { id: "s1", brand: "Toyota", model: "Sienna" }, { id: "c1", brand: "Honda", model: "Civic" }, { id: "c2", brand: "Honda", model: "Civic" },
];
const names = ["Sam Lee", "Maria Gomez", "Wei Chen", "John Park", "Aisha Khan", "Tom Ford", "Lena Roy", "Omar Aziz"];
const trip = (n: number, over: Partial<SentTrip> = {}): SentTrip => {
  const pickup = new Date(Date.UTC(2026, 11, 1 + n, 18));
  const car = fleet[n % fleet.length];
  return {
    pickup, return: new Date(pickup.getTime() + 3 * 86_400_000), guest: names[n % names.length], codes: [`88${10 + n}`],
    vehicle: { ...car, plateNumber: `SD10${n}B` }, pickupLocation: n % 2 ? "1200 Example St, Richmond" : "YVR Airport, Richmond", returnLocation: "1200 Example St, Richmond", ...over,
  };
};
/** One passage sent on `count` trips, `hours` from pickup. */
const sentOn = (count: number, body: (n: number, trip: SentTrip) => string, hours = -20, over: (n: number) => Partial<SentTrip> = () => ({}), asked = false): SentMessage[] =>
  Array.from({ length: count }, (_, n) => {
    const on = trip(n, over(n));
    return { reservationId: `r${n}`, body: body(n, on), sentAt: new Date(on.pickup.getTime() + hours * 3_600_000), asked, trip: on };
  });

test("nothing of one trip's is left in a passage", () => {
  const on = trip(1);
  const masked = maskSent(
    "Hi Maria, your Honda Civic 2021 (SD101B) is ready. Open the lockbox with 88-11, or the spare 5512. Call Maria Gomez at 604-555-0142 or m@x.com. Deposit is $250.",
    { ...on, vehicle: { id: "c1", plateNumber: "SD101B", brand: "Honda", model: "Civic" } },
  );
  for (const left of ["Maria", "Gomez", "Civic", "SD101B", "88-11", "5512", "0142", "m@x.com", "250"]) assert.ok(!masked.includes(left), `${left}: ${masked}`);
  assert.match(masked, /^Hi \{\{guest_first_name\}\}, your \{\{car\}\} \(\{\{plate\}\}\)/);
  // A nickname is a name too; "there" is nobody, and a sentence is not one.
  assert.match(maskSent("Hello Mikey! All good.", on), /^Hello \{\{guest_first_name\}\}!/);
  assert.equal(maskSent("Hi there, how are you", on), "Hi there, how are you");
  assert.equal(maskSent("hi thanks, see you", on), "hi thanks, see you");
});

test("what is sent again and again is one passage, in the host's words, with what changed left open", () => {
  const history = [
    ...sentOn(8, (n, on) => `Hi ${on.guest.split(" ")[0]}! Please return the car with 87 gas, park at P3, and send photos before ${1 + n}:30 PM. Take stall ${20 + n}.`, 60),
    // The second sync recorded some of them again.
    ...sentOn(4, (n, on) => `Hi ${on.guest.split(" ")[0]}! Please return the car with 87 gas, park at P3, and send photos before ${1 + n}:30 PM. Take stall ${20 + n}.`, 60),
    ...sentOn(8, () => "Thank you, have a great trip!"),
    ...sentOn(3, () => "The spare tire sits under the trunk floor next to the jack and the wrench, please look there."),
  ];
  const found = findPassages(history, fleet);
  assert.equal(found.length, 1);
  const [passage] = found;
  assert.equal(passage.content, `Hi {{guest_first_name}}! Please return the car with 87 gas, park at P3, and send photos before ${TO_FILL}：时间]. Take stall ${TO_FILL}：数字].`);
  assert.deepEqual([passage.trips, passage.kind, passage.stages, passage.vehicleIds], [8, "message", ["during"], null]);
  assert.ok(passage.review.includes("待填的内容"));
  assert.match(passageBasis(passage, () => "2026-12-08"), /^待核对（待填的内容.*）。依据：近 60 天 8 个行程发过，最近 2026-12-08。/);
});

test("a limit comes from the history only when nearly every trip had it", () => {
  const body = () => "Charge the car to eighty percent before you come back, the cable is in the front trunk under the mat.";
  const only = (ids: string[]) => (n: number) => ({ vehicle: { ...fleet.find((car) => car.id === ids[n % ids.length])!, plateNumber: "X" } });
  const [some] = findPassages([...sentOn(6, body, -5, only(["y1", "y2"])), ...sentOn(6, () => "x")], fleet);
  assert.deepEqual(some.vehicleIds, ["y1", "y2"]);
  assert.deepEqual(findPassages(sentOn(6, body, -5, only(["y1", "m3"])), fleet)[0].vehicleIds, ["y1", "y2", "m3"]);
  assert.deepEqual(findPassages(sentOn(8, body, -5, only(["y1"])), fleet)[0].vehicleIds, ["y1"]);
  assert.equal(findPassages(sentOn(6, body), fleet)[0].vehicleIds, null);

  const airport = () => "Your car waits at the airport parkade on the third level close to the elevator, follow the signs there.";
  const mixed = [
    ...sentOn(6, airport, -5, () => ({ pickupLocation: "YVR Airport, Richmond" })),
    ...sentOn(8, () => "x", -5, () => ({ pickupLocation: "1200 Example St" })).map((item) => ({ ...item, reservationId: `o${item.reservationId}` })),
  ];
  const [place] = findPassages(mixed, fleet);
  assert.deepEqual([place.locations, place.locationRole], [["YVR Airport"], "pickup"]);
  assert.deepEqual(findPassages(sentOn(6, airport), fleet)[0].locations, []);
});

test("an answer is told from what is sent unasked; words used once are never shown", () => {
  const answer = sentOn(6, () => "Yes, you can bring a child seat, we have one at the office, just tell us the age.", 5, undefined, true);
  const [passage] = findPassages(answer, fleet);
  assert.deepEqual([passage.kind, passage.stages], ["reply", ["during"]]);
  const friends = ["Ann", "Bob", "Cal", "Dee", "Eve", "Fay"];
  const personal = sentOn(6, (n) => `So good to meet your friend ${friends[n]} yesterday at the office, say hello and drive safe on the way home`);
  assert.deepEqual(findPassages(personal, fleet), []);
  // One guest who comes back every week is still one guest.
  const regular = () => "Please leave the car behind your sister's bakery next to the blue door, she will give me the papers for you.";
  assert.deepEqual(findPassages(sentOn(6, regular, 5, () => ({ guest: "Sam Lee" })), fleet), []);
  assert.equal(findPassages(sentOn(6, regular), fleet).length, 1);
});

test("what the library already says is not suggested again", () => {
  const kept = keptAlready([{ content: "Please return the car with a full tank of 87 gas and park at P3 near the office.", suggested: false }]);
  assert.equal(kept("Please return the car with a full tank of 91 gas, and park at P3 near the office!"), true);
  assert.equal(kept("Charge the car to eighty percent before you come back."), false);
  assert.equal(keptAlready([{ content: "还车请把油加满，停在办公室门口车位上", suggested: false }])("还车请把油加满，停在办公室门口的车位"), true);
  // One suggested before covers itself, not its opposite.
  const before = keptAlready([{ content: "Please use the left pedal to release the parking brake before driving away.", suggested: true }]);
  assert.equal(before("Please use the left pedal to release the parking brake before driving away!"), true);
  assert.equal(before("Please do not use the left pedal to release the parking brake before driving away."), false);
});

test("a long history takes seconds, not minutes", () => {
  const words = Array.from({ length: 400 }, (_, n) => `word${String.fromCharCode(97 + (n % 26))}${"abcdefghij"[n % 10]}${"klmnopqrst"[Math.floor(n / 26) % 10]}`);
  const many: SentMessage[] = Array.from({ length: 8000 }, (_, n) => ({
    ...sentOn(1, () => "")[0], reservationId: `r${n % 1500}`,
    body: Array.from({ length: 25 }, (_, at) => words[(n * 7 + at * (1 + (n % 13))) % 400]).join(" "),
  }));
  const started = performance.now();
  findPassages(many, fleet);
  assert.ok(performance.now() - started < 20_000);
});

test("a name, a plate or a code is found however it is written", () => {
  const on: SentTrip = { ...trip(0), guest: "Mary-Jane O'Neil", codes: ["4471", "A12B"], vehicle: { id: "x", plateNumber: "SD 101B", brand: "Mercedes-Benz", model: "C300" } };
  const cases: Array<[string, RegExp]> = [
    ["hi, this is mary-jane o’neil. Can I come early?", /mary|neil/i],
    ["MARY-JANE your car SD101B is here", /mary|101/i],
    ["密码是4 4 7 1，车牌SD-101B", /4 4|101/],
    ["Press 4-4-7-1 then #", /4-4/], ["use a12b to open", /a12b/i],
    ["The box opens with 9912", /9912/], ["enter 99-12 on the keypad", /99/], ["Unlock with 9 9 1 2", /9 9/],
    ["the password is bluebird", /bluebird/], ["Use the word bluebird to open the lockbox", /bluebird/], ["密码：bluebird", /bluebird/], ["The lockbox password is:\nbluebird.", /bluebird/], ["Your passphrase is: bluebird", /bluebird/], ["口令是蓝天白云。", /蓝天/],
    ["Hello, my name is Anna Maria and I will drive", /Anna|Maria/],
  ];
  for (const [text, left] of cases) assert.doesNotMatch(maskSent(text, on), left, text);
  assert.equal(maskSent("王伟您好，王先生的车好了", { ...on, guest: "王伟" }), "{{guest}}您好，{{guest}}先生的车好了");
  // Never inside a placeholder, and never what is nobody's.
  assert.equal(maskSent("Guest, your car is here", { ...on, guest: "Guest Car" }), "{{guest_first_name}}, your {{guest}} is here");
  for (const text of ["Gate is at 1200 Example Street", "Return by Jan 5, 2027 at 10:30 AM", "Highway 99 to exit 39, stall 12", "Fill 87 or 89, 20% min, 200 km a day", "The password is sent on the day"]) {
    assert.equal(maskSent(text, on), text);
  }
  assert.equal(withoutWayIn("Park at P3. Say bluebird to open the box. Thank you."), "Park at P3. [about getting in]");
  assert.equal(withoutWayIn("Park at P3. The word for the box:\nbluebird\nThank you."), "Park at P3. [about getting in]Thank you.");
  assert.equal(withoutWayIn("Your passphrase is:\n!\n\nBluebird99\nThank you."), " [about getting in]Thank you.");
});

test("two things that are not the same are never made into one", () => {
  // A number is not put into a sentence that had another.
  const fuel = sentOn(10, (n) => `Please bring the car back with at least ${n === 9 ? "50%" : "1/2"} of the fuel left in the tank, thank you so much.`);
  const [half] = findPassages(fuel, fleet);
  assert.match(half.content, /at least 1\/2 of the fuel/);
  assert.ok(half.review.includes("数字有过不同"));
  // Nor is an instruction counted for its opposite.
  const pedal = sentOn(5, (n) => `Please ${n > 2 ? "do not " : ""}use the left pedal to release the parking brake before driving away.`);
  assert.deepEqual(findPassages(pedal, fleet), []);
  const drive = sentOn(5, (n) => `Please drive ${n > 2 ? "west" : "east"} on the main road until you reach the airport parking lot.`);
  assert.deepEqual(findPassages(drive, fleet), []);
  // Said a little differently: one passage, and the owner is told.
  const words = sentOn(8, (n) => `Please bring your driver licence and the card you booked with to the office counter${n > 5 ? " today" : ""}, we have to see both of them.`);
  assert.deepEqual(findPassages(words, fleet).map((item) => [item.trips, item.review.includes("说法有过变化")]), [[8, true]]);
});

test("what the history cannot show is left for the owner to check", () => {
  const body = () => "Please bring the original licence to the airline counter inside the terminal when you land.";
  const abc = [fleet[0], fleet[3], fleet[4]];
  const airport = sentOn(6, body, -5, (n) => ({ vehicle: { ...abc[n % 2], plateNumber: "X" }, pickupLocation: "YVR Airport, Richmond" }));
  const elsewhere = sentOn(2, () => "x", -5, () => ({ pickupLocation: "1200 Example St" })).map((item) => ({ ...item, reservationId: `o${item.reservationId}` }));
  const [passage] = findPassages([...airport, ...elsewhere], abc);
  assert.equal(passage.vehicleIds, null);
  assert.ok(passage.review.includes("适用车辆") && passage.review.includes("适用地点"), passage.review.join());
  assert.match(passageBasis(passage, () => "x"), /没发给过：Honda Civic。/);
  assert.ok(!findPassages(sentOn(6, body), fleet)[0].review.includes("适用车辆"));
});

test("hostile text does not hold the server up", () => {
  const texts = { at: "a@", digits: "1", spaced: "1 ", caps: "12 Aa Aa ", commas: "1,", dollars: "$1,", slots: "[待填", braces: "{{", key: "key a1", codes: "code ", dots: "open 1.", hi: "Hi A'", colons: "1:", word: "x", names: "this is A" };
  for (const [name, unit] of Object.entries(texts)) {
    const body = unit.repeat(Math.floor(4000 / unit.length));
    const started = performance.now();
    findPassages(sentOn(6, () => body), fleet);
    const took = performance.now() - started;
    assert.ok(took < 5_000, `${name} took ${Math.round(took)} ms`);
  }
});

test("what is sent for a few models, or to one place written several ways, is kept to them", () => {
  const models = Array.from({ length: 20 }, (_, n) => ({ id: `v${n}`, brand: `Brand${n}`, model: "One" }));
  const airport = ["YVR Airport", "YVR Airport (delivery)", "3 Runway Way"];
  const history = (count: number, body: (n: number) => string, car: (n: number) => number, place: (n: number) => string, from: number): SentMessage[] =>
    Array.from({ length: count }, (_, n) => {
      const on = trip(n, { vehicle: { ...models[car(n)], plateNumber: `ZZ${from + n}T` }, pickupLocation: `${place(n)}, Richmond`, returnLocation: `${place(n)}, Richmond` });
      return { reservationId: `t${from + n}`, body: body(n), sentAt: new Date(on.pickup.getTime() - 20 * 3_600_000), asked: false, trip: on };
    });
  const found = findPassages(
    [
      ...history(40, () => "Thank you for booking with us, we look forward to meeting you soon.", (n) => n % 20, () => "1200 Example St", 0),
      ...history(12, () => "This vehicle requires premium gas only, please use it whenever you refuel.", (n) => n % 3, () => "1200 Example St", 100),
      ...history(12, () => "We will park the car at the parkade and send you the exact stall before pickup.", (n) => n % 20, (n) => airport[n % 3], 200),
    ],
    models,
  );
  const about = (word: string) => found.find((passage) => passage.content.includes(word))!;
  assert.deepEqual(about("premium").vehicleIds, ["v0", "v1", "v2"]);
  assert.ok(about("premium").review.includes("适用车辆"));
  assert.equal(about("Thank you").vehicleIds, null);
  assert.equal(about("parkade").vehicleIds, null);
  assert.deepEqual(about("parkade").locations, ["YVR Airport", "3 Runway Way"]);
  assert.equal(about("parkade").locationRole, "pickup");
});

test("links and addresses stay whole; blanks the phone left become ours", () => {
  const masked = maskSent("Pick up the key at 1200 Number 3 Rd, Richmond, BC V6X 2B3. The lockbox PIN: #### https://maps.example.com/a/1234567890123 or call <phone>.", trip(1));
  assert.ok(masked.includes("1200 Number 3 Rd, Richmond, BC V6X 2B3."), masked);
  assert.ok(masked.includes("PIN: {{pickup_code}} https://maps.example.com/a/1234567890123"), masked);
  assert.ok(masked.includes(`${TO_FILL}：电话]`) && !masked.includes("#"), masked);
});

test("a link keeps where it goes, not a number or a code it carries", () => {
  const on = { ...trip(1), codes: ["4471"] };
  assert.equal(maskSent("Open https://door.example/a?pin=9921 now", on), "Open https://door.example/a now");
  assert.equal(maskSent("Open https://door.example/a?c=4471 now", on), "Open https://door.example/a now");
  assert.doesNotMatch(maskSent("Text https://wa.me/16045550142 please", on), /555/);
  const map = "See https://maps.google.com/?q=49.19,-123.17&z=17 please";
  assert.equal(maskSent(map, on), map);
});
