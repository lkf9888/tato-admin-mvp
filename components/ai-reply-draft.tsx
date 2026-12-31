"use client";

import { Sparkles } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { callMemory } from "@/components/memory-parts";
import { problemText, type TrialCopy } from "@/components/memory-preview";
import type { Draft } from "@/lib/auto-reply-trial";

type Shown = Draft | "writing" | "failed";
type Placed = { id: string; text: string };

/**
 * The AI's draft for the conversation that is open. One nothing objected to
 * goes in the reply box, if staff have typed nothing there; one the AI
 * doubts is only shown. Staff send either, or neither.
 */
export function useAiDraft(input: {
  /** Drafts are on, and the open conversation is waiting for an answer. */
  on: boolean;
  threadKey: string | null;
  /** The trip the page shows for it. */
  orderId: string | null;
  /** Newest first. */
  emailIds: string[];
  texts: Record<string, string>;
  setText: (key: string, text: string) => void;
  /** Fills in what the AI is not shown, such as the pickup code. */
  fillIn: (text: string) => string;
}) {
  const { on, threadKey, orderId, emailIds } = input;
  const [shown, setShown] = useState<Record<string, Shown | null>>({});
  /** The draft put in each conversation's box, as it was put there. */
  const [placed, setPlaced] = useState<Record<string, Placed>>({});
  // As they are when an answer arrives, not as they were when it was asked for.
  const latest = useRef({ ...input, placed });
  latest.current = { ...input, placed };
  const asking = useRef(new Set<string>());
  /** The message each conversation was last asked about. */
  const wanted = useRef<Record<string, string>>({});
  /** Put in the box once already: cleared by staff, it stays out. */
  const offered = useRef(new Set<string>());

  const place = (key: string, what: Placed | null) =>
    setPlaced(({ [key]: _, ...rest }) => (what === null ? rest : { ...rest, [key]: what }));

  const newest = emailIds[0];
  useEffect(() => {
    if (!on || !threadKey || !newest) return;
    const key = threadKey;
    const request = `${key} ${orderId} ${newest}`;
    const before = wanted.current[key];
    wanted.current[key] = request;
    const moved = before !== undefined && before !== request;
    if (moved) {
      // The guest has written on: a draft nobody has touched answers what
      // they said before, and is not to be sent while a new one is written
      // or when none comes. What staff have typed or changed stays.
      const { texts, placed: there, setText } = latest.current;
      const old = there[key];
      if (old) {
        if (texts[key] === old.text) setText(key, "");
        offered.current.delete(old.id);
        place(key, null);
      }
    }
    if (asking.current.has(request)) return;
    asking.current.add(request);
    const fillIn = latest.current.fillIn;
    setShown((all) => (!moved && all[key] && all[key] !== "failed" ? all : { ...all, [key]: "writing" }));
    void callMemory<{ draft: Draft | null }>("/api/messages/auto-reply/draft", { method: "POST", body: { orderId, emailIds: emailIds.slice(0, 60) } }).then((result) => {
      asking.current.delete(request);
      if (wanted.current[key] !== request) return;
      const { texts, placed: there, setText } = latest.current;
      const draft = "error" in result ? null : result.data.draft;
      const failed = "error" in result || draft?.reasons.includes("ai_failed");
      setShown((all) => ({ ...all, [key]: failed ? "failed" : draft }));
      if (failed) return;
      const put = there[key];
      if (put && put.id === draft?.id) return;
      // Only an empty box, or an earlier draft nobody has touched, is ours.
      const text = texts[key] ?? "";
      const next = draft?.state === "ready" && draft.id && draft.draft && !offered.current.has(draft.id) ? { id: draft.id, text: fillIn(draft.draft) } : null;
      if (text.trim() && text !== put?.text) return place(key, null);
      if (next) offered.current.add(next.id);
      if (next || text.trim()) setText(key, next?.text ?? "");
      place(key, next);
    });
    // Asked again when the conversation is opened or the guest writes on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on, threadKey, orderId, newest]);

  const now = on && threadKey ? (shown[threadKey] ?? null) : null;
  const draft = now === null || typeof now === "string" ? null : now;
  const text = threadKey ? (input.texts[threadKey] ?? "") : "";
  const put = threadKey ? placed[threadKey] : undefined;
  return {
    shown: now,
    /** The box holds the draft, changed or not. */
    inBox: put !== undefined && text.trim() !== "",
    /** The box holds the draft exactly as the AI wrote it. */
    untouched: put !== undefined && text === put.text,
    use() {
      if (!threadKey || !draft?.id || !draft.draft) return;
      const filled = input.fillIn(draft.draft);
      // After what they have typed, as a template goes.
      input.setText(threadKey, text.trim() ? `${text.trim()}\n\n${filled}` : filled);
      place(threadKey, { id: draft.id, text: filled });
    },
    clear() {
      if (!threadKey) return;
      input.setText(threadKey, "");
      place(threadKey, null);
    },
    /** Something else has been written over it. */
    replaced() {
      if (threadKey) place(threadKey, null);
    },
    /** Staff have copied the box's text to send it. */
    taken() {
      if (!threadKey || put === undefined || !text.trim()) return;
      void callMemory("/api/messages/auto-reply/draft", { method: "PATCH", body: { id: put.id, edited: text.trim() !== put.text.trim() } });
      place(threadKey, null);
      setShown((all) => ({ ...all, [threadKey]: null }));
    },
  };
}

const LINK = "tap-press hit-area shrink-0 font-semibold text-[var(--brand)] disabled:opacity-40";

/** One line above the reply box: what the AI made of the message. */
export function AiDraftNote({ ai, t, disabled }: { ai: ReturnType<typeof useAiDraft>; t: TrialCopy; disabled: boolean }) {
  const { shown } = ai;
  if (!shown) return null;
  if (shown === "writing" || shown === "failed") {
    return (
      <p role="status" className="flex items-center gap-1.5 text-[12px] text-[var(--ink-soft)]">
        <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden />
        {shown === "writing" ? t.draftWriting : t.draftFailed}
      </p>
    );
  }
  // What the check or the memory lacked says more than that one did.
  const why = [
    ...shown.reasons.filter((reason) => !(reason === "check" && shown.problem) && !(reason === "no_answer" && shown.missing)).map((reason) => t.reasons[reason]),
    ...(shown.problem ? [problemText(shown.problem, t)] : []),
    ...(shown.missing ? [`${t.missing}：${shown.missing}`] : []),
  ].join("、");
  const written = shown.state === "ready" || shown.state === "doubt";
  const doubt = shown.state === "doubt";
  return (
    <div role="status" className={`grid gap-1 text-[12px] leading-[1.45] ${doubt ? "rounded-xl bg-[var(--warn-bg)] px-2.5 py-2 text-[var(--warn-fg)]" : "text-[var(--ink-mid)]"}`}>
      <div className="flex items-start gap-1.5">
        <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
        <p className="min-w-0 flex-1 break-words">
          {shown.state === "ready" ? t.draftReady : doubt ? `${t.draftDoubt} ${why}` : shown.state === "person" ? `${t.draftPerson} ${why}` : t.draftNone}
        </p>
        {!written ? null : ai.inBox ? (
          <button type="button" className={LINK} disabled={disabled} onClick={ai.clear}>
            {t.draftClear}
          </button>
        ) : (
          <button type="button" className={LINK} disabled={disabled} onClick={ai.use}>
            {t.draftUse}
          </button>
        )}
      </div>
      {written && !ai.inBox ? <p className="max-h-24 overflow-y-auto whitespace-pre-wrap break-words pl-5 text-[13px] text-[var(--ink)]">{shown.draft}</p> : null}
      {shown.state === "ready" ? <p className="truncate pl-5 text-[11.5px] text-[var(--ink-soft)]">{`${t.from}：${shown.sources.join("、") || t.fromTrip}`}</p> : null}
    </div>
  );
}
