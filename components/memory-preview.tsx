"use client";

import { useMemo, useState } from "react";

import { callMemory, errorText, PLAIN_BUTTON, type MemoryCopy } from "@/components/memory-parts";
import { InlineSpinner } from "@/components/turo-task-progress";
import type { Decision } from "@/lib/auto-reply";
import type { getMessages } from "@/lib/i18n";
import {
  buildKnowledgeBlock,
  isExpired,
  notYetValid,
  TRIP_STAGES,
  type KnowledgeEntry,
  type TripStage,
} from "@/lib/message-knowledge";

type Copy = ReturnType<typeof getMessages>["messageLibrary"];
export type TrialCopy = ReturnType<typeof getMessages>["autoReply"];

/**
 * The exact library text the AI receives for a car, a trip stage and a
 * guest message -- the same function the server uses, run here. What
 * the operator sees is what the AI reads, so a misfiled entry shows up
 * before a guest gets it.
 */
export function AiPreview({
  entries,
  vehicles,
  vehicleLabel,
  t,
  ask,
}: {
  entries: KnowledgeEntry[];
  vehicles: Array<{ id: string; label: string }>;
  vehicleLabel: Record<string, string>;
  t: Copy;
  /** Given where the AI can be asked for its actual answer. */
  ask?: { page: MemoryCopy; trial: TrialCopy };
}) {
  const [vehicleId, setVehicleId] = useState<string>(vehicles[0]?.id ?? "");
  const [stage, setStage] = useState<TripStage | "">("before_pickup");
  const [question, setQuestion] = useState("");
  const [pickupLocation, setPickupLocation] = useState("");
  const [returnLocation, setReturnLocation] = useState("");
  const [open, setOpen] = useState(false);

  const block = useMemo(
    () =>
      buildKnowledgeBlock({
        entries,
        scope: { vehicleId: vehicleId || null, stage: stage || null, pickupLocation: pickupLocation.trim() || null, returnLocation: returnLocation.trim() || null },
        question,
        context: null,
        vehicleLabels: vehicleLabel,
      }),
    [entries, vehicleId, stage, question, pickupLocation, returnLocation, vehicleLabel],
  );
  const usable = entries.filter((entry) => entry.aiEnabled && entry.audience !== "internal" && !isExpired(entry) && !notYetValid(entry)).length;

  return (
    <aside className="h-fit rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3 lg:sticky lg:top-3">
      <h3 className="text-[14px] font-bold text-[var(--ink)]">{t.previewTitle}</h3>
      <p className="mt-1 text-[11.5px] leading-4 text-[var(--ink-soft)]">{t.previewIntro}</p>
      <div className="mt-2 grid gap-2">
        <label className="grid gap-1 text-[11.5px] font-semibold text-[var(--ink-mid)]">
          {t.previewCar}
          <select
            value={vehicleId}
            onChange={(event) => setVehicleId(event.target.value)}
            className="h-9 rounded-md border border-[var(--line)] bg-[var(--surface)] px-2 text-[13px] font-normal text-[var(--ink)]"
          >
            <option value="">{t.previewUnknownCar}</option>
            {vehicles.map((vehicle) => (
              <option key={vehicle.id} value={vehicle.id}>
                {vehicle.label}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 text-[11.5px] font-semibold text-[var(--ink-mid)]">
          {t.previewStage}
          <select
            value={stage}
            onChange={(event) => setStage(event.target.value as TripStage | "")}
            className="h-9 rounded-md border border-[var(--line)] bg-[var(--surface)] px-2 text-[13px] font-normal text-[var(--ink)]"
          >
            <option value="">{t.previewNoTrip}</option>
            {TRIP_STAGES.map((value) => (
              <option key={value} value={value}>
                {t.stages[value]}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 text-[11.5px] font-semibold text-[var(--ink-mid)]">
          {t.previewLocation}
          <input
            value={pickupLocation}
            onChange={(event) => setPickupLocation(event.target.value)}
            placeholder="3211 Grant McConachie Way, Richmond"
            className="h-9 rounded-md border border-[var(--line)] bg-[var(--surface)] px-2 text-[13px] font-normal text-[var(--ink)]"
          />
        </label>
        <label className="grid gap-1 text-[11.5px] font-semibold text-[var(--ink-mid)]">
          {t.previewReturnLocation}
          <input
            value={returnLocation}
            onChange={(event) => setReturnLocation(event.target.value)}
            className="h-9 rounded-md border border-[var(--line)] bg-[var(--surface)] px-2 text-[13px] font-normal text-[var(--ink)]"
          />
        </label>
        <label className="grid gap-1 text-[11.5px] font-semibold text-[var(--ink-mid)]">
          {t.previewQuestion}
          <input
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            placeholder="Where do I pick up the car?"
            className="h-9 rounded-md border border-[var(--line)] bg-[var(--surface)] px-2 text-[13px] font-normal text-[var(--ink)]"
          />
        </label>
      </div>
      <div className="mt-3 border-t border-[var(--line)] pt-2">
        {block.text ? (
          <>
            <p className="text-[12px] font-semibold text-[var(--ink)]">{t.previewUsed(block.used.length, usable - block.used.length)}</p>
            <ol className="mt-1 space-y-0.5 text-[12px] text-[var(--ink-mid)]">
              {block.used.map((item, index) => (
                <li key={item.id}>
                  K{index + 1} · {t.kinds[item.kind]} · {item.label}
                </li>
              ))}
            </ol>
            <button type="button" onClick={() => setOpen((value) => !value)} className="tap-press mt-2 text-[12px] font-semibold text-[var(--brand)] underline underline-offset-2">
              {open ? t.previewHide : t.previewShow}
            </button>
            {open ? (
              <pre className="mt-2 max-h-80 overflow-auto whitespace-pre-wrap rounded-md bg-[var(--surface-muted)] p-2 text-[11px] leading-4 text-[var(--ink-mid)]">
                {block.text}
              </pre>
            ) : null}
          </>
        ) : (
          <p className="text-[12px] text-[var(--ink-soft)]">{t.previewNothing}</p>
        )}
      </div>
      {ask ? (
        <AiAnswer
          input={{ question: question.trim(), vehicleId: vehicleId || null, stage: stage || null, pickupLocation: pickupLocation.trim() || null, returnLocation: returnLocation.trim() || null }}
          t={ask.page}
          trial={ask.trial}
        />
      ) : null}
    </aside>
  );
}

/** Why an answer was held back, in the owner's words: the first word of
 *  each code says what, the rest is what it found. */
export function problemText(problem: string, trial: TrialCopy) {
  return problem
    .split(", ")
    .map((item) => {
      const [code, ...found] = item.split(":");
      const label = trial.problems[code];
      return label ? `${label}${found.length ? ` (${found.join(":")})` : ""}` : item;
    })
    .join("、");
}

/** What the AI would really answer: the words, what they rest on, and
 *  whether it would leave it to a person. */
function AiAnswer({ input, t, trial }: { input: { question: string } & Record<string, string | null>; t: MemoryCopy; trial: TrialCopy }) {
  const [trip, setTrip] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [answer, setAnswer] = useState<Decision | null>(null);

  async function run() {
    setBusy(true);
    setError("");
    setAnswer(null);
    const result = await callMemory<Decision>("/api/messages/memory/try", { method: "POST", body: { ...input, reservationId: trip.trim() || null } });
    if ("error" in result) setError(errorText(result.error, t));
    else setAnswer(result.data);
    setBusy(false);
  }

  return (
    <div className="mt-3 border-t border-[var(--line)] pt-2">
      <label className="grid gap-1 text-[11.5px] font-semibold text-[var(--ink-mid)]">
        {t.tryTrip}
        <input
          value={trip}
          inputMode="numeric"
          onChange={(event) => setTrip(event.target.value.replace(/\D/g, "").slice(0, 20))}
          className="h-9 rounded-md border border-[var(--line)] bg-[var(--surface)] px-2 text-[13px] font-normal text-[var(--ink)]"
        />
        <span className="font-normal text-[var(--ink-soft)]">{t.tryTripHint}</span>
      </label>
      <div className="mt-2 flex items-center gap-2">
        <button type="button" disabled={busy || !input.question} onClick={() => void run()} className={PLAIN_BUTTON}>
          {busy ? <InlineSpinner /> : null}
          {busy ? t.tryAsking : t.tryAsk}
        </button>
        <span className="text-[11.5px] text-[var(--ink-soft)]">{t.tryNothingSent}</span>
      </div>
      <div aria-live="polite">
        {error ? <p className="mt-2 text-[12px] text-[var(--bad-fg)]">{error}</p> : null}
        {answer ? (
          <div className="mt-2 text-[12.5px] leading-5 text-[var(--ink)]">
            <p className={`font-bold ${answer.outcome === "would_send" ? "text-[var(--ok-fg)]" : "text-[var(--ink)]"}`}>
              {trial.stats[answer.outcome === "would_send" ? "wouldSend" : answer.outcome === "handoff" ? "handoff" : "noReply"]}
              {answer.reasons.length > 0 ? `：${answer.reasons.map((reason) => trial.reasons[reason]).join("、")}` : ""}
            </p>
            {answer.draft ? <p className="mt-1 whitespace-pre-wrap break-words rounded-md bg-[var(--surface-muted)] p-2">{answer.draft}</p> : null}
            {answer.problem ? (
              <p className="mt-1 text-[12px] text-[var(--ink-mid)]">
                {trial.problem}：{problemText(answer.problem, trial)}
              </p>
            ) : null}
            {answer.missing ? (
              <p className="mt-1 text-[12px] text-[var(--ink-mid)]">
                {trial.missing}：{answer.missing}
              </p>
            ) : null}
            {answer.outcome === "would_send" || answer.sources.length > 0 ? (
              <p className="mt-1 text-[12px] text-[var(--ink-mid)]">
                {trial.from}：{answer.sources.map((source) => source.title).join("、") || trial.fromTrip}
              </p>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
