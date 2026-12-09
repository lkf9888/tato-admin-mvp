/**
 * How good are AI reply drafts, and did a change make them better?
 *
 * Read-only. Takes the most recent (guest asked, host answered) pairs
 * from recorded Turo conversations, holds each one out, and asks what
 * the drafter would have been shown for it:
 *
 *   - corpus: how much host-side history there is to learn from at all
 *     (Turo mail never carries the host's replies; only the browser
 *     reader and agents record them);
 *   - retrieval: old (shared words, any car) vs new (topic first, this
 *     car first) -- how often an example is on the guest's topic and
 *     about the same car;
 *   - with --draft: a Kimi draft without and with the examples, next to
 *     what the host actually wrote, and any number in a draft that
 *     neither the trip facts nor the guest gave (a fact copied from
 *     somewhere). Text goes through the same code masking as the app.
 *
 * Each case sees only pairs from before it, as a live draft would. "On
 * topic" is scored with the same rules that pick the examples, so it
 * measures consistency, not truth: read the --draft output to judge.
 *
 *   DATABASE_URL="file:./dev.db" npx tsx --conditions=react-server scripts/draft-eval.ts [--workspace ID] [--cases 24] [--draft]
 *
 * Prints customer text from your own database to the terminal; keep the
 * output on this machine.
 */

import { PrismaClient } from "@prisma/client";

import { detectThreadTopics, GUEST_TOPICS } from "../lib/guest-intent";
import { createCodeMask, REPLY_RULES } from "../lib/guest-reply-rules";
import {
  examplesPrompt,
  pairConversations,
  rankPastReplies,
  words,
  type ReplyExample,
} from "../lib/guest-reply-retrieval";

const prisma = new PrismaClient();
const args = process.argv.slice(2);
const flag = (name: string) => args.includes(`--${name}`);
const option = (name: string) => {
  const index = args.indexOf(`--${name}`);
  return index >= 0 ? args[index + 1] : undefined;
};
const CASES = Number(option("cases") ?? 24);

/** What drafting did before topics: shared words only, same car a
 *  tie-breaker worth 1.5 words. Kept here as the baseline. */
function oldRetrieval(
  pairs: ReturnType<typeof pairConversations>,
  question: string,
  vehicleId: string | null,
  vehicleByReservation: Map<string, string | null>,
  exclude: string,
): ReplyExample[] {
  const asked = words(question);
  return pairs
    .filter((pair) => pair.reservationId !== exclude)
    .map((pair) => {
      const shared = [...words(pair.guest[0] ?? "")].filter((word) => asked.has(word)).length;
      const sameCar = Boolean(vehicleId) && vehicleByReservation.get(pair.reservationId) === vehicleId;
      return { pair, shared, sameCar, score: shared + (sameCar ? 1.5 : 0) };
    })
    .filter((row) => row.shared > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map((row) => ({
      asked: row.pair.guest[0] ?? "",
      answered: row.pair.host,
      sameCar: row.sameCar,
      topics: detectThreadTopics(row.pair.guest),
      reservationId: row.pair.reservationId,
    }));
}

const pct = (part: number, whole: number) => (whole === 0 ? "—" : `${Math.round((100 * part) / whole)}%`);

async function main() {
  const workspace =
    option("workspace") ??
    (await prisma.turoConversationMessage.groupBy({ by: ["workspaceId"], _count: true, orderBy: { _count: { workspaceId: "desc" } }, take: 1 }))[0]
      ?.workspaceId;
  if (!workspace) {
    console.log("No recorded Turo conversations in this database: nothing to learn from yet.");
    return;
  }

  const rows = await prisma.turoConversationMessage.findMany({
    where: { workspaceId: workspace },
    // Same order and tie-breaker as the app (lib/guest-reply-context.ts).
    orderBy: [{ sentAt: "desc" }, { createdAt: "desc" }, { id: "desc" }],
    take: 3000,
    select: { reservationId: true, direction: true, body: true, sentAt: true },
  });
  rows.reverse();
  const pairs = pairConversations(rows);
  const reservationIds = [...new Set(rows.map((row) => row.reservationId))];
  const orders = await prisma.order.findMany({
    where: { workspaceId: workspace, externalOrderId: { in: reservationIds } },
    select: { externalOrderId: true, vehicleId: true, vehicle: { select: { year: true, brand: true, model: true } } },
  });
  const vehicleByReservation = new Map(orders.map((order) => [order.externalOrderId as string, order.vehicleId]));
  const carName = new Map(
    orders.map((order) => [
      order.externalOrderId as string,
      order.vehicle ? `${order.vehicle.year} ${order.vehicle.brand} ${order.vehicle.model}` : null,
    ]),
  );

  // ── Corpus ────────────────────────────────────────────────────────
  const outbound = rows.filter((row) => row.direction === "outbound").length;
  const byTopic = new Map<string, number>();
  for (const pair of pairs) for (const topic of detectThreadTopics(pair.guest)) byTopic.set(topic, (byTopic.get(topic) ?? 0) + 1);
  console.log(`Workspace ${workspace}`);
  console.log(
    `Corpus: ${rows.length} recorded messages (${outbound} host, ${rows.length - outbound} guest) over ${reservationIds.length} trips; ${pairs.length} question→answer pairs, ${pairs.filter((pair) => vehicleByReservation.get(pair.reservationId)).length} on a known car.`,
  );
  console.log(
    `Pairs by topic: ${GUEST_TOPICS.map((topic) => `${topic} ${byTopic.get(topic) ?? 0}`).join(", ")}; untopical ${pairs.filter((pair) => detectThreadTopics(pair.guest).length === 0).length}`,
  );

  // ── Retrieval, old vs new ─────────────────────────────────────────
  const held = [...pairs].sort((a, b) => b.at.getTime() - a.at.getTime()).slice(0, CASES);
  const tally = { old: { any: 0, shown: 0, onTopic: 0, sameCar: 0 }, new: { any: 0, shown: 0, onTopic: 0, sameCar: 0 } };
  const cases: Array<{ pair: (typeof held)[number]; examples: ReplyExample[] }> = [];
  for (const pair of held) {
    const vehicleId = vehicleByReservation.get(pair.reservationId) ?? null;
    const topics = detectThreadTopics(pair.guest);
    // Only what existed before this exchange, as a live draft would see.
    const before = pairs.filter((other) => other.at < pair.askedAt);
    const old = oldRetrieval(before, pair.guest[0] ?? "", vehicleId, vehicleByReservation, pair.reservationId);
    const next = rankPastReplies({ pairs: before, question: pair.guest, vehicleId, vehicleByReservation, excludeReservationId: pair.reservationId });
    for (const [key, list] of [["old", old], ["new", next]] as const) {
      if (list.length > 0) tally[key].any += 1;
      tally[key].shown += list.length;
      tally[key].onTopic += list.filter((example) => example.topics.some((topic) => topics.includes(topic))).length;
      tally[key].sameCar += list.filter((example) => example.sameCar).length;
    }
    cases.push({ pair, examples: next });
  }
  console.log(`\nRetrieval over the ${held.length} most recent pairs (each held out):`);
  for (const key of ["old", "new"] as const) {
    const row = tally[key];
    console.log(
      `  ${key}: examples for ${pct(row.any, held.length)} of questions; of ${row.shown} examples ${pct(row.onTopic, row.shown)} on topic, ${pct(row.sameCar, row.shown)} same car`,
    );
  }

  if (!flag("draft")) {
    console.log("\nAdd --draft to have Kimi write each reply with and without the examples.");
    return;
  }

  // ── Drafts ────────────────────────────────────────────────────────
  const { kimiChat, isKimiConfigured } = await import("../lib/kimi");
  if (!isKimiConfigured()) {
    console.log("\nKimi is not configured here (KIMI_API_KEY); skipping drafts.");
    return;
  }
  let leaksOld = 0;
  let leaksNew = 0;
  for (const [index, { pair, examples }] of cases.entries()) {
    const car = carName.get(pair.reservationId);
    const facts = `Trip facts:\nVehicle: ${car ?? "not identified -- do not name one."}`;
    const codes = createCodeMask();
    const conversation = codes.mask(
      `Conversation:\n${[...pair.guest].reverse().map((text) => `Guest: ${text.slice(0, 600)}`).join("\n")}`,
    );
    const draft = async (withExamples: boolean) => {
      const result = await kimiChat({
        messages: [
          {
            role: "system",
            content: `You draft replies for a Turo host answering a guest by message.\nWrite ONE short reply: 1-3 short sentences, answering only what the guest actually asked.\n${REPLY_RULES}`,
          },
          { role: "user", content: [facts, withExamples ? examplesPrompt(examples) : "", conversation].filter(Boolean).join("\n\n") },
        ],
        maxTokens: 1200,
        thinking: false,
      });
      return result.ok ? codes.restore(result.content.trim()) : `(failed: ${result.reason})`;
    };
    const [before, after] = [await draft(false), await draft(true)];
    // A number in a draft that neither the facts nor the guest gave came
    // from somewhere else -- an example, or thin air.
    const factNumbers = new Set([...(facts.match(/\d+/g) ?? []), ...(pair.guest.join(" ").match(/\d+/g) ?? [])]);
    const leaked = (text: string) => (text.match(/\d+/g) ?? []).filter((n) => !factNumbers.has(n));
    if (leaked(before).length) leaksOld += 1;
    if (leaked(after).length) leaksNew += 1;
    console.log(`\n── Case ${index + 1}/${cases.length} · ${car ?? "car unknown"} · topics: ${detectThreadTopics(pair.guest).join(", ") || "none"} · ${examples.length} example(s)`);
    console.log(`Guest:      ${pair.guest[0]?.slice(0, 300)}`);
    console.log(`Host wrote: ${pair.host.slice(0, 300)}`);
    console.log(`Draft old:  ${before}${leaked(before).length ? `   [numbers not in facts: ${leaked(before).join(", ")}]` : ""}`);
    console.log(`Draft new:  ${after}${leaked(after).length ? `   [numbers not in facts: ${leaked(after).join(", ")}]` : ""}`);
  }
  console.log(`\nDrafts with a number the facts do not hold: old ${leaksOld}/${cases.length}, new ${leaksNew}/${cases.length}.`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
