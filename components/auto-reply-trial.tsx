"use client";

import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";

import { callMemory, Chip, chipToggle, PLAIN_BUTTON, PRIMARY_BUTTON } from "@/components/memory-parts";
import { problemText, type TrialCopy } from "@/components/memory-preview";
import { MobilePageHeader } from "@/components/mobile-chrome";
import { InlineSpinner } from "@/components/turo-task-progress";
import type { TrialFilter, TrialReport, TrialRun } from "@/lib/auto-reply-trial";
import type { HandoffReason } from "@/lib/auto-reply-rules";
import { getMessages, type Locale } from "@/lib/i18n";

type Batch = "replay" | "live";
type Page = { report: TrialReport; total: number; runs: TrialRun[] };
/** As many as the plan reads, a hundred at a time. */
const STEP = 100;
const PAGE = 20;
/** Same as PASS in lib/auto-reply-trial, which only the server can load. */
const READ = 200;

const percent = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0);

/**
 * The AI's drafts, for the owner: how many messages it can write one for,
 * what it says beside what staff said, and the owner's word on each. The
 * only switch is for putting drafts before staff; nothing here sends.
 */
export function AutoReplyTrial({ locale, owner, aiReady, initialMode, initialBatch }: {
  locale: Locale;
  owner: boolean;
  aiReady: boolean;
  initialMode: "off" | "draft";
  initialBatch: Batch;
}) {
  const all = getMessages(locale);
  const t = all.autoReply;
  const [mode, setMode] = useState(initialMode);
  const [batch, setBatch] = useState<Batch>(initialBatch);
  const [filter, setFilter] = useState<TrialFilter>("would_send");
  const [reason, setReason] = useState<HandoffReason | null>(null);
  const [skip, setSkip] = useState(0);
  const [page, setPage] = useState<Page | null>(null);
  const [error, setError] = useState("");
  const [progress, setProgress] = useState<{ done: number; goal: number } | null>(null);
  const [ran, setRan] = useState<{ done: number; all: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const stop = useRef(false);
  const latest = useRef(0);
  const counted = useRef(0);

  const failure = useCallback((code: string) => setError(code === "OWNER_ONLY" ? t.ownerOnly : (all.memoryPage.errors[code] ?? t.failed)), [all, t]);

  const load = useCallback(async () => {
    const turn = ++latest.current;
    const query = new URLSearchParams({ batch, filter, skip: String(skip), ...(reason ? { reason } : {}) });
    const result = await callMemory<Page>(`/api/messages/auto-reply?${query}`);
    // An answer to what is no longer being looked at.
    if (turn !== latest.current) return;
    if ("error" in result) failure(result.error);
    else setPage(result.data);
  }, [batch, filter, reason, skip, failure]);
  // What is being looked at now: a run goes on while the filter changes.
  const reload = useRef(load);
  useEffect(() => {
    reload.current = load;
    void load();
  }, [load]);
  useEffect(() => () => void (stop.current = true), []);

  const post = (body: unknown) => callMemory<Record<string, never>>("/api/messages/auto-reply", { method: "POST", body });

  async function toggle() {
    setBusy(true);
    setError("");
    const next = mode === "draft" ? "off" : "draft";
    const result = await post({ action: "mode", mode: next });
    if ("error" in result) failure(result.error);
    else setMode(next);
    setBusy(false);
  }

  async function run() {
    stop.current = false;
    setError("");
    setRan(null);
    const target = Math.min(1000, (page?.report.turns ?? 0) + STEP);
    setProgress({ done: page?.report.turns ?? 0, goal: target });
    for (let left = 1; left > 0 && !stop.current; ) {
      const result = await callMemory<{ done: number; goal: number; left: number; failed: number }>("/api/messages/auto-reply", { method: "POST", body: { action: "replay", target } });
      if ("error" in result) {
        failure(result.error);
        break;
      }
      if (result.data.failed > 0) setError(t.failed);
      left = result.data.left;
      setProgress({ done: result.data.done, goal: result.data.goal });
      setRan({ done: result.data.done, all: left === 0 && result.data.failed === 0 && result.data.goal < target });
      await reload.current();
    }
    setProgress(null);
  }

  async function clear() {
    if (!window.confirm(t.replayClearConfirm)) return;
    setBusy(true);
    setError("");
    setRan(null);
    const result = await post({ action: "clear" });
    if ("error" in result) failure(result.error);
    setSkip(0);
    await reload.current();
    setBusy(false);
  }

  async function judge(item: TrialRun, verdict: TrialRun["verdict"]) {
    setError("");
    const turn = latest.current;
    const result = await post({ action: "verdict", id: item.id, verdict });
    if ("error" in result) return failure(result.error);
    // In place: the list does not move under the reader's finger.
    setPage((now) => now && { ...now, runs: now.runs.map((run) => (run.id === item.id ? { ...run, verdict } : run)) });
    if (turn !== latest.current) return;
    const count = ++counted.current;
    const fresh = await callMemory<Page>(`/api/messages/auto-reply?${new URLSearchParams({ batch, filter: "no_reply" })}`);
    // Not over the numbers of the other tab, nor over newer ones.
    if ("data" in fresh && turn === latest.current && count === counted.current) setPage((now) => now && { ...now, report: fresh.data.report });
  }

  const pick = (next: { batch?: Batch; filter?: TrialFilter; reason?: HandoffReason | null }) => {
    if (next.batch && next.batch !== batch) {
      setBatch(next.batch);
      // The other tab's numbers are not these.
      setPage(null);
    }
    if (next.filter) setFilter(next.filter);
    setReason(next.reason ?? null);
    setSkip(0);
  };

  const report = page?.report;
  const needing = report ? report.turns - report.noReply : 0;
  const minorShare = report && report.read > 0 ? `${(((report.verdicts.minor ?? 0) / report.read) * 100).toFixed(1)}%` : "0%";
  const reasons = report ? (Object.entries(report.reasons) as Array<[HandoffReason, number]>).sort((a, b) => b[1] - a[1]) : [];

  return (
    <div className="space-y-3">
      <MobilePageHeader title={t.title} />
      <section className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3 sm:p-4">
        <Link href="/messages/memory" className="tap-press inline-flex items-center gap-0.5 text-[12.5px] font-semibold text-[var(--ink-mid)]">
          <ChevronLeft className="h-4 w-4" aria-hidden />
          {t.back}
        </Link>
        <h1 className="mt-1 hidden text-[16px] font-bold text-[var(--ink)] lg:block">{t.title}</h1>
        <p className="mt-1 max-w-3xl text-[12.5px] leading-5 text-[var(--ink-soft)]">{t.intro}</p>

        <div role="tablist" aria-label={t.title} className="mt-3 flex gap-1 border-b border-[var(--line)]">
          {(["replay", "live"] as const).map((name) => (
            <button
              key={name}
              type="button"
              role="tab"
              aria-selected={batch === name}
              disabled={progress !== null}
              onClick={() => pick({ batch: name, filter })}
              className={`tap-press -mb-px border-b-2 px-3 py-2 text-[13px] font-semibold ${batch === name ? "border-[var(--ink)] text-[var(--ink)]" : "border-transparent text-[var(--ink-soft)]"}`}
            >
              {t.batches[name]}
            </button>
          ))}
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <p className="min-w-0 flex-1 basis-64 text-[12.5px] leading-5 text-[var(--ink-mid)]">{batch === "replay" ? t.replayIntro : mode === "draft" ? t.liveOn : t.liveOff}</p>
          {!owner ? null : batch === "live" ? (
            <button type="button" disabled={busy || (!aiReady && mode === "off")} onClick={() => void toggle()} className={mode === "draft" ? PLAIN_BUTTON : PRIMARY_BUTTON}>
              {mode === "draft" ? t.turnOff : t.turnOn}
            </button>
          ) : progress ? (
            <button type="button" onClick={() => (stop.current = true)} className={PLAIN_BUTTON}>
              <InlineSpinner />
              {t.replaying(progress.done, progress.goal)} · {t.replayStop}
            </button>
          ) : (
            <>
              {report && report.turns > 0 ? (
                <button type="button" disabled={busy} onClick={() => void clear()} className={PLAIN_BUTTON}>
                  {t.replayClear}
                </button>
              ) : null}
              <button type="button" disabled={busy || !aiReady || !report} onClick={() => void run()} className={PRIMARY_BUTTON}>
                {report && report.turns > 0 ? t.replayMore(STEP) : t.replayRun(STEP)}
              </button>
            </>
          )}
        </div>
        {!aiReady ? <p className="mt-2 text-[12.5px] text-[var(--warn-fg)]">{all.memoryPage.errors.ASSISTANT_NOT_CONFIGURED}</p> : null}
        {ran && !progress && batch === "replay" ? (
          <p role="status" className="mt-2 text-[12.5px] text-[var(--ink-mid)]">
            {t.replayDone(ran.done, ran.all)}
          </p>
        ) : null}
        {error ? (
          <p role="alert" className="mt-2 text-[12.5px] text-[var(--bad-fg)]">
            {error}
          </p>
        ) : null}
      </section>

      {report && report.turns > 0 ? (
        <section className="grid gap-4 rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3 sm:p-4 lg:grid-cols-3">
          <dl className="grid grid-cols-2 content-start gap-x-4 gap-y-2">
            {(["turns", "wouldSend", "handoff", "noReply"] as const).map((name) => (
              <div key={name}>
                <dt className="text-[12px] text-[var(--ink-soft)]">{t.stats[name]}</dt>
                <dd className="text-[20px] font-bold tabular-nums text-[var(--ink)]">{report[name]}</dd>
                {name === "wouldSend" ? <dd className="text-[12px] text-[var(--ink-mid)]">{t.share(percent(report.wouldSend, needing))}</dd> : null}
              </div>
            ))}
            {batch === "live" ? <dd className="col-span-2 text-[12.5px] tabular-nums text-[var(--ink-mid)]">{t.used(report.used.as_is ?? 0, report.used.edited ?? 0)}</dd> : null}
          </dl>
          <div>
            <h2 className="flex flex-wrap items-center gap-2 text-[13px] font-bold text-[var(--ink)]">
              {t.bar}
              <span className={`rounded-full px-2 py-0.5 text-[11px] ${report.passes ? "bg-[var(--ok-bg)] text-[var(--ok-fg)]" : "bg-[var(--warn-bg)] text-[var(--warn-fg)]"}`}>{report.passes ? t.barPass : t.barNot}</span>
            </h2>
            <ul className="mt-1.5 space-y-1 text-[12.5px] tabular-nums text-[var(--ink-mid)]">
              <li>{t.barRead(report.read, READ)}</li>
              <li className={report.verdicts.severe ? "font-semibold text-[var(--bad-fg)]" : ""}>{t.barSevere(report.verdicts.severe ?? 0)}</li>
              <li>{t.barMinor(minorShare)}</li>
            </ul>
            <p className="mt-1.5 text-[12px] leading-5 text-[var(--ink-soft)]">{t.verdictHint}</p>
          </div>
          <div>
            <h2 className="text-[13px] font-bold text-[var(--ink)]">{t.reasonsTitle}</h2>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {reasons.map(([name, count]) => (
                <button
                  key={name}
                  type="button"
                  aria-pressed={filter === "handoff" && reason === name}
                  onClick={() => pick({ filter: "handoff", reason: reason === name ? null : name })}
                  className={chipToggle(filter === "handoff" && reason === name)}
                >
                  {t.reasons[name]} <span className="tabular-nums">{count}</span>
                </button>
              ))}
            </div>
          </div>
        </section>
      ) : null}

      {report && report.turns > 0 ? (
        <div className="flex flex-wrap items-center gap-1.5">
          {(["would_send", "unread", "wrong", "handoff", "no_reply"] as const).map((name) => (
            <button key={name} type="button" aria-pressed={filter === name} onClick={() => pick({ filter: name })} className={chipToggle(filter === name)}>
              {t.filters[name]}
            </button>
          ))}
          <span className="ml-auto text-[12px] tabular-nums text-[var(--ink-soft)]">{page?.total}</span>
        </div>
      ) : null}

      <ul className="grid gap-2">
        {page?.runs.map((run) => <Run key={run.id} run={run} owner={owner} onJudge={(verdict) => void judge(run, verdict)} t={t} locale={locale} />)}
        {page && page.runs.length === 0 ? (
          <li className="rounded-xl border border-dashed border-[var(--line-strong)] p-6 text-center text-[13px] text-[var(--ink-soft)]">{batch === "live" || (report && report.turns > 0) ? t.empty : t.emptyReplay}</li>
        ) : null}
      </ul>
      {page && page.total > PAGE ? (
        <div className="flex items-center justify-center gap-2">
          <button type="button" disabled={skip === 0} onClick={() => setSkip(Math.max(0, skip - PAGE))} className={PLAIN_BUTTON}>
            {t.prev}
          </button>
          <span className="text-[12px] tabular-nums text-[var(--ink-soft)]">
            {skip + 1}–{Math.min(skip + PAGE, page.total)} / {page.total}
          </span>
          <button type="button" disabled={skip + PAGE >= page.total} onClick={() => setSkip(skip + PAGE)} className={PLAIN_BUTTON}>
            {t.next}
          </button>
        </div>
      ) : null}
    </div>
  );
}

function Run({ run, owner, onJudge, t, locale }: { run: TrialRun; owner: boolean; onJudge: (verdict: TrialRun["verdict"]) => void; t: TrialCopy; locale: Locale }) {
  const when = new Date(run.askedAt).toLocaleString(locale === "en" ? "en-CA" : locale === "zh-Hant" ? "zh-TW" : "zh-CN", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });
  const sent = run.outcome === "would_send";
  const words = (label: string, text: string, strong = false) => (
    <div>
      <p className="text-[11.5px] text-[var(--ink-soft)]">{label}</p>
      <p className={`mt-0.5 whitespace-pre-wrap break-words text-[13px] leading-5 ${strong ? "text-[var(--ink)]" : "text-[var(--ink-mid)]"}`}>{text}</p>
    </div>
  );
  return (
    <li className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-[var(--ink-soft)]">
        <span className="font-semibold text-[var(--ink)]">{run.guestName ?? "?"}</span>
        {run.vehicle ? <span>{run.vehicle}</span> : null}
        <span className="tabular-nums">{when}</span>
        <span className="ml-auto flex flex-wrap gap-1 text-[11px]">
          {run.topic ? <Chip>{run.topic}</Chip> : null}
          {run.compared ? <Chip tone={run.compared === "contradicts" ? "bad" : run.compared === "differs" ? "warn" : undefined}>{t.compared[run.compared]}</Chip> : null}
          {run.reasons.map((reason) => (
            <Chip key={reason} tone="warn">
              {t.reasons[reason]}
            </Chip>
          ))}
        </span>
      </div>
      <div className="mt-2 grid gap-2 md:grid-cols-3 md:gap-4">
        {words(t.guest, run.guest.map((text) => text || t.noWords).join("\n"), true)}
        {run.draft ? words(sent ? t.ai : t.aiDraft, run.draft, sent) : <div className="hidden md:block" />}
        {words(t.staff, run.staff ?? t.noStaff)}
      </div>
      {run.comparedNote || run.problem || run.missing || sent ? (
        <div className="mt-2 space-y-0.5 text-[12px] leading-5 text-[var(--ink-mid)]">
          {run.comparedNote ? <p>{run.comparedNote}</p> : null}
          {run.problem ? (
            <p>
              {t.problem}：{problemText(run.problem, t)}
            </p>
          ) : null}
          {run.missing ? (
            <p>
              {t.missing}：{run.missing}
            </p>
          ) : null}
          {sent ? (
            <p>
              {t.from}：{run.sources.length > 0 ? run.sources.map((source) => source.title).join("、") : t.fromTrip}
            </p>
          ) : null}
        </div>
      ) : null}
      {sent && owner ? (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {(["ok", "minor", "severe"] as const).map((verdict) => (
            <button key={verdict} type="button" aria-pressed={run.verdict === verdict} onClick={() => onJudge(run.verdict === verdict ? null : verdict)} className={chipToggle(run.verdict === verdict)}>
              {t.verdicts[verdict]}
            </button>
          ))}
        </div>
      ) : null}
    </li>
  );
}
