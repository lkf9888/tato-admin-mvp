/**
 * A first library out of what the host keeps sending: the same passage,
 * sent on trip after trip, is something worth keeping once.
 *
 * Code decides everything that could be wrong about it -- which cars, which
 * stage, what is missing, what has to be checked -- and the words are the
 * host's own, never written anew. The AI only gives it a title and says how
 * guests ask for it (lib/memory-base-server.ts). What belonged to one trip
 * is taken out here first, so it reaches neither the AI nor the library.
 *
 * Pure: no database, so it can be tried on any history.
 */

import { bareLink, NAMED_SECRET, NAMED_SECRET_HAN, sentencesOf, WAY_IN } from "@/lib/access-words";
import { ACCESS_CODE, knownCodesPattern } from "@/lib/guest-reply-rules";
import { ENTRY_WORDS } from "@/lib/guest-reply-retrieval";
import { isSensitiveText, MEMORY_LIMITS, TO_CHECK, TO_FILL } from "@/lib/memory";
import { TRIP_STAGES, tripStageAt, type LocationRole, type TripStage } from "@/lib/message-knowledge";

export const BASE_DAYS = 60;
/** Sent on this many trips before it counts as something the host says. */
const MIN_TRIPS = 5;
/** Fewer different words than this is a thank-you, not an instruction. */
const MIN_WORDS = 8;
/** Two texts sharing this much are one passage, reworded. */
const SAME_PASSAGE = 0.8;
/** ...and this much says the library already has it. */
const ALREADY_KEPT = 0.6;
/** "Nearly always": a limit is taken from the history only when it held
 *  for this share of the trips. */
const NEARLY_ALL = 0.9;
/** A stage, once this share of the trips had it. */
const SOMETIMES = 0.1;

export type SentTrip = {
  pickup: Date;
  return: Date;
  guest: string;
  codes: Array<string | null | undefined>;
  vehicle: { id: string; plateNumber: string; brand: string; model: string } | null;
  pickupLocation: string | null;
  returnLocation: string | null;
};

export type SentMessage = {
  reservationId: string;
  body: string;
  sentAt: Date;
  /** Whether the guest had written since the host's last message. Not what:
   *  a guest's own words go nowhere from here. */
  asked: boolean;
  trip: SentTrip | null;
};

export type Passage = {
  content: string;
  /** An answer, or something the host sends without being asked. */
  kind: "reply" | "message";
  stages: TripStage[];
  /** Null is every car. */
  vehicleIds: string[] | null;
  locations: string[];
  locationRole: LocationRole | null;
  /** What the owner has to look at before it can be relied on. */
  review: string[];
  trips: number;
  last: Date;
  models: string[];
  /** Models it would cover that it was never sent about. */
  unseen: string[];
};

const fill = (what: string) => `${TO_FILL}：${what}]`;
const SLOT = String.raw`\{\{[^{}]*\}\}|\[待填[^\]]*\]`;
const NUMBER = String.raw`\p{Nd}+(?:[:.,/]\p{Nd}+)*(?:\s?(?:am|pm)\b|\s?%)?`;
const STREET = String.raw`(?:(?:[A-Z][\w'.-]*|\d{1,3}(?:st|nd|rd|th)?)\s+){1,3}(?:Street|St|Avenue|Ave|Road|Rd|Drive|Dr|Way|Boulevard|Blvd|Lane|Ln|Crescent|Cres|Place|Pl|Court|Ct|Highway|Hwy)\b`;

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const GREETED = /^(\s*(?:[Hh]i|HI|[Hh]ello|[Hh]ey|[Dd]ear|[Gg]ood\s(?:[Mm]orning|[Aa]fternoon|[Ee]vening))[\s,]+)(\p{Lu}[\p{L}'’-]+)(?=\s*[,!.，！\n]|\s*$)/mu;
const NOBODY = /^(?:there|again|everyone|guys|all|friend|sir|madam)$/i;

const LATIN = String.raw`[\p{Script=Latin}\p{Nd}]`;

/** What the AI that titles a passage is shown of it: nothing about getting
 *  in, nor what comes right after, since a password can be an ordinary
 *  word no pattern knows, on a line of its own. */
export function withoutWayIn(text: string) {
  let after = false;
  return sentencesOf(text)
    .map((sentence) => {
      // A stray mark or an empty line is not yet what comes after.
      if (!/[\p{L}\p{Nd}]/u.test(sentence)) return after ? "" : sentence;
      const about = WAY_IN.test(sentence);
      const hide = about || after;
      after = about;
      return hide ? (about ? " [about getting in]" : "") : sentence;
    })
    .join("");
}

/** A message without what belonged to its own trip. */
export function maskSent(body: string, trip: SentTrip | null) {
  // Inside a link that goes nowhere private, digits are neither a phone nor
  // a code.
  const links: string[] = [];
  const codes = (trip?.codes ?? []).filter((code): code is string => Boolean(code));
  let text = body
    .normalize("NFC")
    .replace(/[\uE000\uE001]/g, "")
    .replace(/https?:\/\/[^\s]+/gi, (link) => {
      const bare = bareLink(link, codes);
      return bare === "[phone]" ? fill("电话") : `\uE000${String.fromCharCode(0xe100 + links.push(bare) - 1)}\uE001`;
    })
    .replace(/[^\S\n]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .trim();
  // Never inside a placeholder already put in: a guest can be called Guest.
  const swap = (source: string, placeholder: string) => {
    text = text.replace(new RegExp(`${SLOT}|(?:${source})`, "giu"), (found) => (/^(?:\{\{|\[待填)/.test(found) ? found : placeholder));
  };
  const word = (source: string) => `(?<!${LATIN})${source}(?!${LATIN})`;
  const known = knownCodesPattern(codes);
  if (known) text = text.replace(known, "{{pickup_code}}");
  // Taken out already by the phone that read the conversation.
  text = text.replace(/(?<!#)#{3,8}(?![#\w])/g, "{{pickup_code}}").replace(/<phone>/gi, fill("电话")).replace(/<e-?mail>/gi, fill("邮箱"));
  text = text.replace(ACCESS_CODE, "$1{{pickup_code}}").replace(NAMED_SECRET, `$1${fill("密码")}`).replace(NAMED_SECRET_HAN, `$1${fill("密码")}`);
  if (trip) {
    const plate = trip.vehicle?.plateNumber.replace(/[\s-]+/g, "") ?? "";
    if (plate.length > 2) swap(word([...plate].map(escape).join("[\\s-]?")), "{{plate}}");
    if (trip.vehicle) {
      const { brand, model } = trip.vehicle;
      swap(word(`(?:20\\d\\d\\s+)?${escape(brand)}\\s+${escape(model)}(?:\\s+20\\d\\d)?`), "{{car}}");
    }
    // In any case and with either apostrophe. Taking out a word that only
    // looks like the name costs nothing: that copy is then not the one kept.
    const guest = trip.guest.trim();
    const name = (words: string) => {
      const source = escape(words).replace(/\s+/g, "\\s*").replace(/['’]/g, "['’]?");
      return /\p{Script=Han}/u.test(words) ? source : word(source);
    };
    const [first, ...others] = guest.split(/\s+/);
    if (guest.length > 1) swap(name(guest), "{{guest}}");
    if (first.length > 1) swap(name(first), "{{guest_first_name}}");
    for (const other of others) if (other.length > 1) swap(name(other), "{{guest}}");
    if (/^\p{Script=Han}/u.test(guest)) swap(`${guest[0]}(?=先生|女士|小姐|太太|老师|总)`, "{{guest}}");
  }
  // A nickname, or whoever is travelling: still a person's name.
  text = text
    .replace(GREETED, (match, hello: string, name: string) => (NOBODY.test(name) ? match : `${hello}{{guest_first_name}}`))
    .replace(/(\b(?:[Tt]his is|[Mm]y name is|[Nn]ame's)\s)\p{Lu}[\p{L}'’-]+(?:\s\p{Lu}[\p{L}'’-]+)?/gu, "$1{{guest}}")
    .replace(/[^\s@]{1,64}@[^\s@]{1,190}/g, fill("邮箱"))
    .replace(/\+?\d[\d\s()./-]{8,}\d/g, fill("电话"))
    .replace(/(?:CA|US|C)?\$\s?\d[\d,.]*\d|(?:CA|US|C)?\$\s?\d|\d[\d,.]*\s?(?:dollars?\b|bucks\b|cad\b|usd\b|刀|元|块)/gi, fill("金额"));
  const wayIn = new RegExp(
    `${SLOT}|\\p{Nd}+\\s+${STREET}|\\b[A-Z]\\d[A-Z] ?\\d[A-Z]\\d\\b|(?<!${LATIN})(?:\\p{Nd}{1,4}(?:[ ._–-]\\p{Nd}{1,4}){1,5}|(?=[A-Za-z]*\\p{Nd})[A-Za-z\\p{Nd}]{3,12})(?!${LATIN}|:)`,
    "gu",
  );
  const masked = (sentence: string) =>
    sentence.replace(wayIn, (found) => {
      if (/^(?:\{\{|\[)/.test(found) || /\s\p{L}/u.test(found) || /^[A-Z]\d[A-Z] ?\d[A-Z]\d$/.test(found) || /^\d+(?:am|pm|km|min|hrs?)$/i.test(found)) return found;
      return found.replace(/[^\p{L}\p{Nd}]/gu, "").length > 2 ? fill("密码") : found;
    });
  return sentencesOf(text)
    .map((sentence) => (WAY_IN.test(sentence) ? masked(sentence) : sentence))
    .join("")
    .replace(/\uE000([\uE100-\uF8FF])\uE001/g, (_, at: string) => links[at.charCodeAt(0) - 0xe100]);
}

/** The text with its numbers and blanks levelled, so that two trips' copies
 *  of one passage are the same string. */
export function skeleton(text: string) {
  return text
    .replace(/#/g, " ")
    .replace(new RegExp(SLOT, "g"), " _ ")
    .toLowerCase()
    .replace(new RegExp(NUMBER, "gu"), " # ")
    .replace(/[^\p{L}#_]+/gu, " ")
    .trim();
}

/** The words of a skeleton; Chinese, which has no spaces, by twos. */
export function passageWords(shape: string) {
  const found = new Set<string>();
  for (const word of shape.split(" ")) {
    if (/^\p{Script=Han}{2,}$/u.test(word)) {
      for (let at = 0; at + 2 <= word.length; at += 1) found.add(word.slice(at, at + 2));
    } else if (word) found.add(word);
  }
  return found;
}

function overlap(a: Set<string>, b: Set<string>) {
  const [small, large] = a.size < b.size ? [a, b] : [b, a];
  if (small.size < large.size * ALREADY_KEPT) return 0;
  let shared = 0;
  for (const word of small) if (large.has(word)) shared += 1;
  return shared / (a.size + b.size - shared || 1);
}

/** The words that turn an instruction round. Two texts that differ in one
 *  are not the same passage, however alike the rest is. */
const turns = (shape: string) =>
  (shape.match(/\b(?:not|no|never|t|dont|wont|cant|cannot|without|unless|except|left|right|front|rear|before|after|open|closed?|off|lock(?:ed)?|unlock(?:ed)?|full|empty|inside|outside|north|south|east|west|up|down|least|most|more|less)\b|[不别勿没左右前后东南西北上下]/g) ?? []).join(" ");

type Shape = { words: Set<string>; turns: string };
const shapeOf = (shape: string): Shape => ({ words: passageWords(shape), turns: turns(shape) });
const samePassage = (a: Shape, b: Shape) => a.turns === b.turns && overlap(a.words, b.words) >= SAME_PASSAGE;

/** What the library holds: entries, which cover anything much like them,
 *  and passages suggested before, which cover only themselves -- the
 *  airport's instructions are not the office's. */
export type Kept = { content: string; suggested: boolean };

export function keptAlready(kept: Kept[]) {
  const shapes = kept.map((item) => ({ ...shapeOf(skeleton(item.content)), suggested: item.suggested }));
  return (content: string) => {
    const shape = shapeOf(skeleton(content));
    return shapes.some((item) => (item.suggested ? samePassage(item, shape) : overlap(item.words, shape.words) >= ALREADY_KEPT));
  };
}

type Copy = SentMessage & { text: string };

/** The commonest of these, and the share it has. */
function commonest<T>(items: T[]) {
  const count = new Map<T, number>();
  for (const item of items) count.set(item, (count.get(item) ?? 0) + 1);
  const [top] = [...count].sort((a, b) => b[1] - a[1]);
  return top ? { value: top[0], share: top[1] / items.length } : null;
}

const sameNumber = (value: string) => value.toLowerCase().replace(/\s/g, "");

/** One copy's own words. A number that changed from trip to trip is left
 *  open; one that nearly never did is kept, from a copy that has it, never
 *  put into another's sentence. */
function settledText(copies: Copy[]) {
  const tokens = () => new RegExp(`${SLOT}|(${NUMBER})`, "giu");
  const rows = copies.map((copy) => ({ copy, numbers: [...copy.text.matchAll(tokens())].flatMap((match) => (match[1] ? [sameNumber(match[1])] : [])) }));
  const usual = rows[0].numbers.map((_, at) => commonest(rows.map((row) => row.numbers[at]))!);
  const settled = usual.map((top) => (top.share >= NEARLY_ALL ? top.value : null));
  const fitting = rows.filter((row) => row.numbers.every((value, at) => settled[at] === null || settled[at] === value));
  const { copy } = (fitting.length > 0 ? fitting : rows).reduce((a, b) => (b.copy.sentAt > a.copy.sentAt ? b : a));
  let at = -1;
  const content = copy.text.replace(tokens(), (found, number?: string) => {
    if (!number) return found;
    at += 1;
    if (settled[at] === sameNumber(number)) return found;
    return fill(/:|am|pm/i.test(number) ? "时间" : number.includes("%") ? "百分比" : "数字");
  });
  return { content, varied: usual.some((top) => top.share < 1 && top.share >= NEARLY_ALL) };
}

const firstPart = (address: string | null) => address?.split(",")[0].trim().slice(0, 60) || null;

const modelOf = (car: { brand: string; model: string }) => `${car.brand} ${car.model}`;

/** The addresses nearly all of these trips went to -- an airport is written
 *  in several ways -- if that sets them apart from the rest; when it does
 *  not, whether it might still be the limit. Of a passage for some cars,
 *  the rest are those cars' trips: where they stand is not its limit. */
function sharedPlaces(trips: SentTrip[], everyTrip: SentTrip[], side: "pickupLocation" | "returnLocation") {
  const places = (list: SentTrip[]) => list.flatMap((trip) => firstPart(trip[side]) ?? []);
  const [here, all] = [places(trips), places(everyTrip)];
  if (here.length < MIN_TRIPS) return { places: [], unsure: false };
  const count = new Map<string, number>();
  for (const place of here) count.set(place, (count.get(place) ?? 0) + 1);
  const chosen: string[] = [];
  const covered = (list: string[]) => list.filter((place) => chosen.some((part) => place.toLowerCase().includes(part.toLowerCase()))).length / list.length;
  for (const [place] of [...count].sort((a, b) => b[1] - a[1] || a[0].length - b[0].length)) {
    if (chosen.length >= 5 || covered(here) >= NEARLY_ALL) break;
    if (!chosen.some((part) => place.toLowerCase().includes(part.toLowerCase()))) chosen.push(place);
  }
  if (covered(here) < NEARLY_ALL) return { places: [], unsure: false };
  const usual = covered(all);
  const short = chosen.filter((place) => !chosen.some((part) => part !== place && place.toLowerCase().includes(part.toLowerCase())));
  // Few trips that happen to share an address say little.
  return usual < 0.6 && usual ** here.length < 0.01 ? { places: short, unsure: false } : { places: [], unsure: usual < 1 };
}

/** Of the models these trips were on, the cars -- when they are far fewer
 *  models than as many trips would have by chance. "Premium gas only" goes
 *  to six models and says "this vehicle". */
function fewModels(trips: SentTrip[], everyTrip: SentTrip[], fleet: FleetCar[], ownCar: boolean) {
  const models = (list: SentTrip[]) => list.flatMap((trip) => (trip.vehicle ? [modelOf(trip.vehicle).toLowerCase()] : []));
  const [here, all] = [models(trips), models(everyTrip)];
  const seen = new Set(here);
  const share = new Map<string, number>();
  for (const model of all) share.set(model, (share.get(model) ?? 0) + 1 / all.length);
  const expected = [...share.values()].reduce((sum, one) => sum + 1 - (1 - one) ** here.length, 0);
  if (!ownCar && (here.length < MIN_TRIPS || seen.size > expected * 0.4)) return null;
  const ids = fleet.filter((car) => seen.has(modelOf(car).toLowerCase())).map((car) => car.id);
  return ids.length > 0 && ids.length < fleet.length ? ids : null;
}

function carsFor(trips: SentTrip[], fleet: FleetCar[]) {
  const cars = trips.flatMap((trip) => (trip.vehicle ? [trip.vehicle] : []));
  if (cars.length < MIN_TRIPS) return null;
  const nearly = (key: (car: { id: string; brand: string; model: string }) => string) => {
    const top = commonest(cars.map(key));
    if (!top || top.share < NEARLY_ALL) return null;
    const ids = fleet.filter((car) => key(car) === top.value).map((car) => car.id);
    return ids.length > 0 && ids.length < fleet.length ? ids : null;
  };
  return (
    nearly((car) => car.id) ??
    nearly((car) => `${car.brand}|${car.model}`.toLowerCase()) ??
    nearly((car) => car.brand.toLowerCase())
  );
}

export type FleetCar = { id: string; brand: string; model: string };

const RETURNING = /\b(?:return(?:ing|ed)?|(?<!\bwe(?:['’]ll| will) )drop(?:ping)?[ -]?off|bring (?:it|the car) back)\b|还车/i;
const FETCHING = /\bpick(?:ing)?[ -]?up\b|\b(?:I|we)(?:['’]ve| have)? parked\b|\bwe(?:['’]ll| will) (?:park|drop)\b|\bcheck[ -]?in\b|取车/i;
/** Says what one car is, has or takes: never for cars it was not said of. */
const OWN_CAR = /\b(?:this|the|your) (?:car|vehicle|truck|suv|van) (?:is with|is (?:equipped|fitted)|has|comes|does|requires|needs|takes|uses|only)\b|\b(?:87|89|91|93|94)\b.{0,24}\b(?:gas|fuel|octane|grade|premium|regular)\b|\b(?:premium|regular) (?:gas|fuel)\b/i;
const REVIEWS: Array<[string, RegExp]> = [
  ["时间", /\b\d{1,2}(?::\d{2})?\s?(?:am|pm)\b|\b\d{1,2}:\d{2}\b|\b\d+\s?(?:hours?|hrs?|minutes?|mins?|days?)\b|\d\s*(?:点|小时|分钟|天)/i],
  ["地址", new RegExp(`\\b\\d+\\s+${STREET}|\\b(?:YVR|parkade|parking lot|level|stall|spot|floor)\\b|停车场|车位|层`)],
  ["链接", /https?:\/\/|www\./i],
  ["钥匙和开锁", ENTRY_WORDS],
];

/**
 * The passages this history shows the host sending again and again, most
 * sent first. The same history gives the same list, so a caller can take it
 * a few at a time.
 */
export function findPassages(messages: SentMessage[], fleet: FleetCar[]): Passage[] {
  // The two ways messages arrive can each record one: the same words on the
  // same trip count once.
  const shapes = new Map<string, Map<string, Copy>>();
  for (const message of messages) {
    if (message.body.length > MEMORY_LIMITS.content) continue;
    const text = maskSent(message.body, message.trip);
    const shape = skeleton(text);
    const copies = shapes.get(shape) ?? new Map<string, Copy>();
    if (!copies.has(message.reservationId)) copies.set(message.reservationId, { ...message, text });
    shapes.set(shape, copies);
  }

  const clusters: Array<{ shape: Shape; lead: Copy[]; reworded: boolean; copies: Map<string, Copy> }> = [];
  // What a link is made of is not something said.
  const said = (copies: Map<string, Copy>) => passageWords(skeleton([...copies.values()][0].text.replace(/https?:\/\/\S+/gi, " "))).size;
  const bySize = [...shapes]
    .map(([text, copies]) => ({ text, copies, shape: shapeOf(text) }))
    .filter((item) => said(item.copies) >= MIN_WORDS)
    .sort((a, b) => b.copies.size - a.copies.size || (a.text < b.text ? -1 : 1));
  for (const { copies, shape } of bySize) {
    const home = clusters.find((cluster) => samePassage(cluster.shape, shape));
    if (home) {
      home.reworded = true;
      for (const [id, copy] of copies) if (!home.copies.has(id)) home.copies.set(id, copy);
    } else clusters.push({ shape, lead: [...copies.values()], reworded: false, copies: new Map(copies) });
  }

  const everyTrip = [...new Map(messages.flatMap((message) => (message.trip ? [[message.reservationId, message.trip] as const] : []))).values()];
  const names = new Set(fleet.flatMap((car) => [car.brand, car.model]).map((name) => name.toLowerCase()));
  return clusters
    // Words only ever sent to one guest are theirs, however many trips they
    // took: the copy shown has to have gone to more than one.
    .filter((cluster) => cluster.copies.size >= MIN_TRIPS && new Set(cluster.lead.map((copy) => copy.trip?.guest.trim().toLowerCase() || copy.reservationId)).size > 1)
    .map((cluster) => {
      const copies = [...cluster.copies.values()];
      const { content, varied } = settledText(cluster.lead);
      const trips = copies.flatMap((copy) => (copy.trip ? [copy.trip] : []));
      const at = copies.flatMap((copy) => {
        const stage = tripStageAt(copy.trip, copy.sentAt);
        return stage ? [stage] : [];
      });
      const stages = TRIP_STAGES.filter((stage) => at.filter((item) => item === stage).length >= Math.max(1, at.length * SOMETIMES));
      const same = carsFor(trips, fleet);
      const few = same ? null : fewModels(trips, everyTrip, fleet, OWN_CAR.test(content));
      const vehicleIds = same ?? few;
      const side = RETURNING.test(content) || (!FETCHING.test(content) && !stages.includes("before_pickup")) ? "return" : "pickup";
      const { places, unsure } = sharedPlaces(trips, vehicleIds ? everyTrip.filter((trip) => trip.vehicle && vehicleIds.includes(trip.vehicle.id)) : everyTrip, `${side}Location`);
      const models = new Set(trips.flatMap((trip) => (trip.vehicle ? [modelOf(trip.vehicle)] : [])));
      const unseen = [...new Set(fleet.filter((car) => vehicleIds === null || vehicleIds.includes(car.id)).map(modelOf))].filter((model) => !models.has(model)).sort();
      const plain = content.replace(new RegExp(SLOT, "g"), " ");
      const words = plain.toLowerCase();
      const review = [
        ...(content.includes(TO_FILL) ? ["待填的内容"] : []),
        ...REVIEWS.filter(([, pattern]) => pattern.test(plain)).map(([name]) => name),
        ...(isSensitiveText(plain) || content.includes(fill("金额")) ? ["钱和规定"] : []),
        ...(vehicleIds === null && [...names].some((name) => name.length > 2 && new RegExp(`(?<![\\p{L}\\p{Nd}])${escape(name)}(?![\\p{L}\\p{Nd}])`, "u").test(words)) ? ["提到了车型"] : []),
        ...(unseen.length > 0 || few ? ["适用车辆"] : []),
        ...(unsure ? ["适用地点"] : []),
        ...(varied ? ["数字有过不同"] : []),
        ...(cluster.reworded ? ["说法有过变化"] : []),
      ];
      return {
        content,
        kind: copies.filter((copy) => copy.asked).length * 2 >= copies.length ? ("reply" as const) : ("message" as const),
        stages: stages.length === TRIP_STAGES.length ? [] : stages,
        vehicleIds,
        locations: places,
        locationRole: places.length > 0 ? (side as LocationRole) : null,
        review,
        trips: copies.length,
        last: new Date(Math.max(...copies.map((copy) => copy.sentAt.getTime()))),
        models: [...models].sort(),
        unseen,
      };
    })
    .sort((a, b) => b.trips - a.trips || (a.content < b.content ? -1 : 1));
}

/** Where a passage comes from, for the owner; starts with what to check. */
export function passageBasis(passage: Passage, day: (date: Date) => string) {
  return [
    passage.review.length > 0 ? `${TO_CHECK}（${passage.review.join("、")}）。` : "",
    `依据：近 ${BASE_DAYS} 天 ${passage.trips} 个行程发过，最近 ${day(passage.last)}。`,
    passage.models.length > 0 && passage.models.length <= 4 ? `发过的车型：${passage.models.join("、")}。` : "",
    passage.unseen.length > 0 ? `没发给过：${passage.unseen.slice(0, 6).join("、")}${passage.unseen.length > 6 ? ` 等 ${passage.unseen.length} 种` : ""}。` : "",
  ].join("");
}
