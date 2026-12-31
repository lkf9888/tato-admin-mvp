/**
 * Picking the host's past answers to show the draft model as examples.
 *
 * Pure, so the ranking can be tested and the eval script can run it
 * without a database. Order of preference:
 *  1. on the same topic as the guest's question (lib/guest-intent);
 *  2. about the same car -- its answers are the likeliest still true;
 *  3. sharing more words.
 * When the question names a topic, only examples on that topic count:
 * an off-topic example teaches the wrong answer. When it names none,
 * shared words decide, as before.
 *
 * Examples teach manner, never facts: numbers are hidden before they
 * reach the prompt (`exampleText`), and the prompt says so.
 */

import { detectThreadTopics, detectTopics, type GuestTopic } from "@/lib/guest-intent";

export type ConversationRow = {
  reservationId: string;
  direction: string;
  body: string;
  sentAt: Date;
};

export type ReplyExample = {
  asked: string;
  answered: string;
  sameCar: boolean;
  topics: GuestTopic[];
  reservationId: string;
};

export const EXAMPLES_RETURNED = 3;
const EXAMPLE_TEXT_CHARS = 300;

const STOPWORDS = new Set(
  "the a an and or to of in on at for is are was be it i you we my your our me us this that with can will do does have has just so if not no yes ok okay hi hello thanks thank please there here what when where how".split(
    " ",
  ),
);

export function words(value: string) {
  return new Set(
    value
      .toLowerCase()
      .split(/[^a-z0-9㐀-鿿]+/)
      .filter((word) => word.length > 2 && !STOPWORDS.has(word)),
  );
}

/**
 * Every (guest asked, host answered) pair in recorded conversations: a
 * run of guest messages followed by the host's reply. The guest side is
 * the run joined, newest first for topic detection, so "ok and the km?"
 * after "can I add a day" is read with both.
 */
export function pairConversations(rows: ConversationRow[]) {
  // Stable sort: rows that share a timestamp (the reader records to the
  // minute) keep the order they were given in, which callers make
  // oldest first.
  const chronological = [...rows].sort(
    (a, b) => a.reservationId.localeCompare(b.reservationId) || a.sentAt.getTime() - b.sentAt.getTime(),
  );
  // `askedAt` is the guest's last message: when a draft would be made.
  const pairs: Array<{ reservationId: string; guest: string[]; host: string; at: Date; askedAt: Date }> = [];
  let run: ConversationRow[] = [];
  for (const row of chronological) {
    if (run.length > 0 && run[0].reservationId !== row.reservationId) run = [];
    if (row.direction === "inbound") {
      run.push(row);
      continue;
    }
    if (row.direction === "outbound" && run.length > 0) {
      pairs.push({
        reservationId: row.reservationId,
        guest: run.map((message) => message.body).reverse(),
        host: row.body,
        at: row.sentAt,
        askedAt: run[run.length - 1].sentAt,
      });
      run = [];
    }
  }
  return pairs;
}

const NUMBER_WORDS = String.raw`(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand)`;

/**
 * An example as the prompt shows it: trimmed, with what must never be
 * copied into a new reply hidden. Old prices, codes, times, unit
 * numbers and addresses are exactly the facts that may have changed:
 *  - every digit, in any script (１２３４ as well as 1234);
 *  - whatever follows a code / PIN / password / lockbox label, letters
 *    included ("Access code is BLUEBIRD");
 *  - capitalised codes standing alone (BLUEBIRD, K7QX);
 *  - spelled-out amounts ("sixty dollars", "two hours");
 *  - street addresses ("12 Example Street", "Example St").
 */
export function exampleText(text: string) {
  return text
    .normalize("NFKC")
    .replace(/[^\s@]{1,64}@[^\s@]{1,190}/g, "[email]")
    .replace(/https?:\/\/\S+|www\.\S+/gi, "[link]")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, EXAMPLE_TEXT_CHARS)
    .replace(
      /((?:\bpin|\bpass ?code|\bpassword|\b(?:lock ?box|key ?box|key|access|door|pickup|pick-up|security|entry|gate)\s*code|\bcode|密码)\s*(?:(?:is|was|为|是)\s*)?[:：]?\s*)[^\s,.;!?]+/giu,
      "$1[code]",
    )
    .replace(/\b[A-Z][A-Z0-9]{3,}\b/g, (word) => (/^(?:TATO|TURO|YVR|ICBC)$/.test(word) ? word : "[code]"))
    .replace(/\p{Nd}+/gu, "#")
    .replace(new RegExp(String.raw`\b${NUMBER_WORDS}(?:[- ]${NUMBER_WORDS})*\b(?=\s*(?:dollars?|bucks|cents?|km|kms|kilomet\w*|miles?|hours?|hrs?|minutes?|mins?|days?|nights?|weeks?|percent|%|\$))`, "gi"), "#")
    .replace(/\b(?:#\s+)?(?:[A-Z][\w'.-]*\s+){1,3}(?:Street|St|Avenue|Ave|Road|Rd|Drive|Dr|Way|Boulevard|Blvd|Lane|Ln|Crescent|Cres|Place|Pl|Court|Ct|Highway|Hwy)\b\.?/g, "[address]");
}

/** Any answer that talks about getting in -- opening, locks, keys, codes,
 *  doors -- is left out whole, topic or not ("Use bluebird to open it"). */
export const ENTRY_WORDS = /\b(?:open|unlock|lock|locked|key|keys|keyless|code|codes|pin|password|passcode|lockbox|keybox|door|gate|entry|access|fob|combo|combination)\b|钥匙|密码|开锁|解锁|锁|门禁|开门/i;

export function rankPastReplies(input: {
  pairs: ReturnType<typeof pairConversations>;
  /** The guest's side of the conversation being answered, newest first. */
  question: string[];
  vehicleId: string | null;
  vehicleByReservation: Map<string, string | null>;
  excludeReservationId?: string | null;
  limit?: number;
}): ReplyExample[] {
  const topics = detectThreadTopics(input.question);
  const asked = words(input.question.slice(0, 3).join(" "));
  if (topics.length === 0 && asked.size === 0) return [];

  const scored = input.pairs
    .filter((pair) => pair.reservationId !== input.excludeReservationId)
    // Never an answer about getting into the car: those carry codes and
    // passwords in any form (a plain word like "bluebird"), which no
    // masking can tell from prose. Access questions go without examples.
    .filter(
      (pair) =>
        !ENTRY_WORDS.test(pair.host) &&
        !detectTopics(pair.host).includes("access") &&
        !detectThreadTopics(pair.guest).includes("access"),
    )
    .map((pair) => {
      const pairTopics = detectThreadTopics(pair.guest);
      const sharedTopics = pairTopics.filter((topic) => topics.includes(topic)).length;
      const sharedWords = [...words(pair.guest.join(" "))].filter((word) => asked.has(word)).length;
      const sameCar =
        Boolean(input.vehicleId) && input.vehicleByReservation.get(pair.reservationId) === input.vehicleId;
      return { pair, pairTopics, sharedTopics, sharedWords, sameCar };
    })
    .filter((row) => (topics.length > 0 ? row.sharedTopics > 0 : row.sharedWords > 0));

  // On topic at all, then same car, then how many topics and words it
  // shares: a same-car answer on the topic beats another car's answer
  // that happens to carry an extra label.
  scored.sort(
    (a, b) =>
      Number(b.sharedTopics > 0) - Number(a.sharedTopics > 0) ||
      Number(b.sameCar) - Number(a.sameCar) ||
      b.sharedTopics - a.sharedTopics ||
      b.sharedWords - a.sharedWords ||
      b.pair.at.getTime() - a.pair.at.getTime(),
  );

  return scored.slice(0, input.limit ?? EXAMPLES_RETURNED).map((row) => ({
    asked: exampleText(row.pair.guest[0] ?? ""),
    answered: exampleText(row.pair.host),
    sameCar: row.sameCar,
    topics: row.pairTopics,
    reservationId: row.pair.reservationId,
  }));
}

/** The examples block of the draft prompt; empty when there are none. */
export function examplesPrompt(examples: ReplyExample[]) {
  if (examples.length === 0) return "";
  return [
    "How this host has answered similar questions before (examples of MANNER ONLY):",
    "- Copy the tone, length and kind of wording. Never take a fact from them: prices, codes, addresses, spots, times and policies may have changed, and numbers are hidden (#) on purpose.",
    "- Every fact in your reply must come from the trip facts, the host's library or this conversation. If an example says something the facts do not, leave it out or say you will check.",
    ...examples.map(
      (example, index) =>
        `Example ${index + 1} (${example.sameCar ? "same car" : "another car"}${
          example.topics.length > 0 ? `; topic: ${example.topics.join(", ")}` : ""
        }):\nGuest: ${example.asked}\nHost: ${example.answered}`,
    ),
  ].join("\n");
}

export { detectTopics };
