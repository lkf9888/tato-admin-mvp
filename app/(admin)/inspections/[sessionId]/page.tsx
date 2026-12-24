import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";

import { requireCurrentWorkspace } from "@/lib/auth";
import type { Locale } from "@/lib/i18n";
import { getI18n } from "@/lib/i18n-server";
import { CAR_REGIONS } from "@/lib/inspection";
import { findCounterpart, sharpestByRegion, shotFlags, type ShotFlag } from "@/lib/inspection-review";
import { prisma } from "@/lib/prisma";
import { formatDateTime } from "@/lib/utils";

export const dynamic = "force-dynamic";

type Params = Promise<{ sessionId: string }>;

type ShotRow = {
  id: string;
  region: string;
  sequence: number;
  capturedAt: Date | null;
  latitude: number | null;
  longitude: number | null;
  cameraModel: string | null;
  sha256: string;
  metadataPath: string;
  evidenceGaps: unknown;
  acceptedDespite: unknown;
  clockSkewSeconds: number | null;
  reportedSharpness: number | null;
};

/**
 * One walk-around, beside the one from the other end of the trip.
 *
 * The pairing is the point. A photograph of a scratch proves a scratch exists;
 * only the same angle from the handover proves the guest put it there. So the
 * layout is per-slot rather than per-session: left is what the car looked like
 * going out, right is what came back, and the eye does the comparison.
 */
export default async function InspectionDetailPage({ params }: { params: Params }) {
  const { sessionId } = await params;
  const workspace = await requireCurrentWorkspace();

  const session = await prisma.inspectionSession.findFirst({
    where: { id: sessionId, workspaceId: workspace.id },
    include: {
      vehicle: { select: { plateNumber: true, nickname: true } },
      shots: { where: { accepted: true } },
    },
  });
  if (!session) notFound();

  const [{ messages, locale }, counterpart] = await Promise.all([getI18n(), findCounterpart(session)]);
  const t = messages.inspections;

  // One photograph per part of the car per side, chosen by sharpness. A
  // free-form walk-around produces several of the same corner, which is what
  // it should produce; a comparison needs one.
  const own = sharpestByRegion(session.shots);
  const other = sharpestByRegion(counterpart?.shots ?? []);
  // Only the parts somebody actually photographed, in a fixed order so the
  // page reads the same way every time.
  const regions = CAR_REGIONS.filter((region) => own.has(region) || other.has(region));

  // The handover always renders on the left, whichever session was opened, so
  // the pair reads the same way round every time: before, then after.
  const thisIsHandover = session.kind === "checkout";

  const flagLabel: Record<ShotFlag, string> = {
    missingMetadata: t.flagMissingMetadata,
    qualityOverridden: t.flagQualityOverridden,
    suspectClock: t.flagSuspectClock,
  };

  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <Link
          href="/inspections"
          className="-my-2 inline-flex min-h-[var(--tap-min)] items-center text-sm text-blue-600 hover:underline max-lg:font-medium max-lg:text-[var(--ink)] max-lg:no-underline"
        >
          ← {t.title}
        </Link>
        <h1 className="text-2xl font-semibold text-slate-900 max-lg:text-xl">
          {session.vehicle?.plateNumber ?? session.vehicleLabel}
          <span className="ml-3 text-base font-normal text-slate-500">
            {session.kind === "checkout" ? t.checkout : t.checkin}
          </span>
        </h1>
        <p className="text-sm text-slate-600">
          {formatDateTime(session.startedAt, locale)} · {session.staffLabel} · {session.deviceModel}
        </p>
        <p className="text-sm text-slate-600">
          {counterpart
            ? t.comparedWith
                .replace("{kind}", counterpart.kind === "checkout" ? t.checkout : t.checkin)
                .replace("{date}", formatDateTime(counterpart.startedAt, locale))
            : t.noCounterpart}
        </p>
        {regions.length > 0 ? <p className="text-[13px] text-[var(--ink-soft)] lg:hidden">{t.tapToCompare}</p> : null}
      </header>

      <div className="space-y-4">
        {regions.map((region) => {
          const mine = own.get(region) ?? null;
          const theirs = other.get(region) ?? null;
          const left = thisIsHandover ? mine : theirs;
          const right = thisIsHandover ? theirs : mine;

          return (
            <section
              key={region}
              id={`region-${region}`}
              className="scroll-mt-28 rounded-lg border border-slate-200 bg-white p-4 max-lg:p-3"
            >
              <h2 className="mb-3 text-sm font-medium text-slate-900">
                {t[`region_${region}` as keyof typeof t] ?? region}
              </h2>
              {/* Two columns on a phone too (mobile design 2026-12, batch 4):
                  the pair is the point, so it stays side by side. */}
              <div className="grid grid-cols-2 gap-4 max-lg:gap-2">
                <ShotPane
                  label={t.before}
                  shot={left}
                  t={t}
                  locale={locale}
                  flagLabel={flagLabel}
                  compareId={`compare-${region}`}
                />
                <ShotPane
                  label={t.after}
                  shot={right}
                  t={t}
                  locale={locale}
                  flagLabel={flagLabel}
                  compareId={`compare-${region}`}
                />
              </div>
              <CompareOverlay
                id={`compare-${region}`}
                backTo={`region-${region}`}
                title={t[`region_${region}` as keyof typeof t] ?? region}
                panes={[
                  { label: t.before, shot: left },
                  { label: t.after, shot: right },
                ]}
                t={t}
              />
            </section>
          );
        })}
      </div>
    </div>
  );
}

function ShotPane({
  label,
  shot,
  t,
  locale,
  flagLabel,
  compareId,
}: {
  label: string;
  shot: ShotRow | null;
  t: Record<string, string>;
  locale: Locale;
  flagLabel: Record<ShotFlag, string>;
  /** On a phone a tap on the photo opens this region's large comparison. */
  compareId: string;
}) {
  return (
    <div className="space-y-2">
      <div className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</div>
      {!shot ? (
        <div className="flex aspect-[4/3] items-center justify-center rounded-md border border-dashed border-slate-300 bg-slate-50 text-sm text-slate-400">
          {t.missingShot}
        </div>
      ) : (
        <>
          {/* Plain <img>, not next/image: the point of this archive is that the
              bytes are the camera's own, and an optimiser that re-encodes them
              would show the viewer something other than the evidence. */}
          <a
            href={`#${compareId}`}
            className="block max-lg:cursor-zoom-in lg:pointer-events-none"
            aria-label={`${label} · ${t.tapToCompare}`}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={`/api/inspection/shots/${shot.id}/file`}
              alt={shot.region}
              className="aspect-[4/3] w-full rounded-md border border-slate-200 object-cover"
              loading="lazy"
            />
          </a>
          {/* On a phone the two columns are narrow, so the details fold
              away under one line; on a desktop they stay open. */}
          <details className="group lg:hidden">
            <summary className="flex min-h-[var(--tap-min)] cursor-pointer list-none items-center text-[13px] text-[var(--ink-soft)] [&::-webkit-details-marker]:hidden">
              {t.shotDetails}{" "}
              <ChevronRight
                className="ml-1 size-4 shrink-0 opacity-70 transition-transform group-open:rotate-90"
                aria-hidden
              />
            </summary>
            <ShotFacts shot={shot} t={t} locale={locale} flagLabel={flagLabel} />
          </details>
          <div className="max-lg:hidden">
            <ShotFacts shot={shot} t={t} locale={locale} flagLabel={flagLabel} />
          </div>
        </>
      )}
    </div>
  );
}

function ShotFacts({
  shot,
  t,
  locale,
  flagLabel,
}: {
  shot: ShotRow;
  t: Record<string, string>;
  locale: Locale;
  flagLabel: Record<ShotFlag, string>;
}) {
  return (
    <div className="space-y-2">
      <dl className="space-y-1 text-xs text-slate-600 max-lg:text-[12px]">
        <div className="flex justify-between gap-2">
          <dt>{t.capturedAt}</dt>
          <dd>{shot.capturedAt ? formatDateTime(shot.capturedAt, locale) : "—"}</dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt>{t.location}</dt>
          <dd>
            {shot.latitude !== null && shot.longitude !== null
              ? `${shot.latitude.toFixed(5)}, ${shot.longitude.toFixed(5)}`
              : "—"}
          </dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt>{t.device}</dt>
          <dd>{shot.cameraModel ?? "—"}</dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt>{t.digest}</dt>
          <dd className="font-mono">{shot.sha256.slice(0, 16)}…</dd>
        </div>
      </dl>
      <div className="flex flex-wrap items-center gap-1.5">
        <Badge tone="slate">{t.shotNumber.replace("{n}", String(shot.sequence))}</Badge>
        {shotFlags(shot).map((flag) => (
          <Badge key={flag} tone="orange">
            {flagLabel[flag]}
          </Badge>
        ))}
        <a
          href={`/api/inspection/shots/${shot.id}/file`}
          download
          className="ml-auto text-xs font-medium text-blue-600 hover:underline max-lg:inline-flex max-lg:min-h-[var(--tap-min)] max-lg:items-center"
        >
          {t.downloadOriginal}
        </a>
      </div>
    </div>
  );
}

/**
 * The phone's large comparison: both photographs of one part of the car,
 * stacked full width, opened by a tap on either thumbnail. Pure CSS
 * (`:target`), so the page stays a server component and the evidence
 * bytes are the same files the thumbnails show.
 */
function CompareOverlay({
  id,
  backTo,
  title,
  panes,
  t,
}: {
  id: string;
  /** Where 关闭 returns to: this region's card, not the top of the page. */
  backTo: string;
  title: string;
  panes: Array<{ label: string; shot: ShotRow | null }>;
  t: Record<string, string>;
}) {
  return (
    <div
      id={id}
      role="dialog"
      aria-label={title}
      className="fixed inset-0 z-50 hidden flex-col overflow-y-auto bg-black text-white target:flex lg:target:hidden"
    >
      <div className="sticky top-0 flex items-center justify-between bg-black/80 px-3 pt-[env(safe-area-inset-top)]">
        <span className="text-[15px] font-semibold">{title}</span>
        <a
          href={`#${backTo}`}
          className="inline-flex min-h-[var(--tap-min)] min-w-[var(--tap-min)] items-center justify-end text-[15px] font-medium"
        >
          {t.closeCompare}
        </a>
      </div>
      <div className="space-y-4 px-3 pb-[max(env(safe-area-inset-bottom),16px)] pt-2">
        {panes.map(({ label, shot }) => (
          <figure key={label} className="space-y-1.5">
            <figcaption className="text-[13px] font-medium text-white/80">{label}</figcaption>
            {shot ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={`/api/inspection/shots/${shot.id}/file`}
                alt={`${title} · ${label}`}
                className="w-full rounded-md object-contain"
                loading="lazy"
              />
            ) : (
              <div className="flex aspect-[4/3] items-center justify-center rounded-md border border-dashed border-white/30 text-sm text-white/60">
                {t.missingShot}
              </div>
            )}
          </figure>
        ))}
      </div>
    </div>
  );
}

function Badge({ tone, children }: { tone: "slate" | "orange"; children: React.ReactNode }) {
  const styles =
    tone === "orange" ? "bg-orange-50 text-orange-800 ring-orange-200" : "bg-slate-50 text-slate-600 ring-slate-200";
  return <span className={`rounded-full px-2 py-0.5 text-xs ring-1 ring-inset ${styles}`}>{children}</span>;
}
