"use client";

import { useMemo, useState } from "react";

import { getLocaleTag, type Locale, type Messages } from "@/lib/i18n";
import { FIT_SUMMARY, oldestEligibleYear } from "@/lib/rental-estimate";
import {
  DEFAULT_MARKET,
  estimateForMarket,
  listAllMakes,
  listAllModels,
  listAllYears,
  MARKETS,
  MIN_OWN_MONTHS,
  TATO_UPLIFT,
  TURO_SOURCE,
  type MarketEstimate,
} from "@/lib/rental-estimate/market";
import { MAX_PARKING_FEE, ownerNet, parseParkingFee } from "@/lib/rental-estimate/owner-net";
import { cn, formatCurrencyCompact } from "@/lib/utils";

/**
 * Substitute `{token}` placeholders. The message block is deliberately
 * function-free so it can cross the RSC boundary, which means the
 * interpolation has to happen here instead of in the message itself.
 */
function fill(template: string, values: Record<string, string | number>) {
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    key in values ? String(values[key]) : match,
  );
}

/**
 * "$1.9k" — short enough to sit above a bar on a 375px screen.
 *
 * The prefix is lifted off `formatCurrencyCompact` rather than
 * hard-coded, because Intl renders CAD as "$" under en and "CA$" under
 * zh; writing "$" here put "CA$920" and "$1.2k" side by side in the
 * same row of bars.
 */
function abbreviate(value: number, locale: Locale) {
  if (value < 1000) return formatCurrencyCompact(Math.round(value / 10) * 10, locale);
  const sample = formatCurrencyCompact(1000, locale);
  const prefix = sample.slice(0, sample.search(/\d/));
  const thousands = value / 1000;
  return `${prefix}${thousands.toFixed(thousands < 10 ? 1 : 0)}k`;
}

const CHART_HEIGHT = 208;

type Copy = Messages["rentalEstimate"];

function cityName(copy: Copy, market: string) {
  return (copy.cityNames as Record<string, string>)[market] ?? market;
}

/**
 * Where an estimate's numbers came from, as a title and the sentences
 * under it. The page and the PDF both say it, so it is written once.
 */
function describeSource(
  estimate: MarketEstimate,
  copy: Copy,
  locale: Locale,
  accuracyWithin: string,
): { title: string; lines: string[]; warn?: string } {
  const source = estimate.source;
  const model = `${estimate.make} ${estimate.model}`;
  const city = cityName(copy, estimate.market);
  if (source.kind === "tato" || source.kind === "tato-segment") {
    const direct = source.kind === "tato" && source.ownMonths > 0;
    return {
      title: direct ? copy.evidenceDirectTitle : copy.evidenceSegmentTitle,
      lines: [
        direct
          ? fill(copy.evidenceDirect, { months: source.ownMonths, model })
          : fill(copy.evidenceSegment, { model, within: accuracyWithin }),
      ],
      warn: source.extrapolated ? copy.evidenceExtrapolated : undefined,
    };
  }
  const body = (copy.bodyNames as Record<string, string>)[source.body] ?? source.body;
  const perDay = formatCurrencyCompact(Math.round(source.perDay), locale);
  const lines =
    source.kind === "turo-model"
      ? [
          fill(copy.evidenceTuroModel, {
            city,
            model,
            years:
              source.fromYear === source.toYear
                ? source.fromYear
                : `${source.fromYear}–${source.toYear}`,
            perDay,
            body,
            days: source.daysPerMonth,
          }),
        ]
      : [
          fill(copy.evidenceTuroCategory, {
            city,
            model,
            year: source.turoYear,
            body,
            perDay,
            days: source.daysPerMonth,
          }),
        ];
  if (source.ownMonths > 0 && estimate.market === DEFAULT_MARKET) {
    lines.push(fill(copy.evidenceThinOwn, { months: source.ownMonths }));
  }
  lines.push(
    estimate.market === DEFAULT_MARKET
      ? copy.evidenceSeason
      : fill(copy.evidenceSeasonElsewhere, { city }),
  );
  lines.push(
    fill(copy.evidenceUplift, {
      uplift: TATO_UPLIFT,
      min: MIN_OWN_MONTHS,
      pct: Math.round((TATO_UPLIFT - 1) * 100),
    }),
  );
  if (estimate.value === null) lines.push(copy.evidenceNotCatalogued);
  return {
    title: fill(
      source.kind === "turo-model" ? copy.evidenceTuroModelTitle : copy.evidenceTuroCategoryTitle,
      { city },
    ),
    lines,
  };
}

export function RentalEstimateTool({
  locale,
  copy,
}: {
  locale: Locale;
  copy: Copy;
}) {
  const now = useMemo(() => new Date(), []);
  const thisYear = now.getFullYear();
  const makes = useMemo(() => listAllMakes(thisYear), [thisYear]);

  const [market, setMarket] = useState(DEFAULT_MARKET);
  const [make, setMake] = useState("");
  const [model, setModel] = useState("");
  const [year, setYear] = useState("");
  const [commission, setCommission] = useState(30);
  // Kept as the raw field text so the box can be cleared while typing;
  // parsed to a number (blank → 0) wherever it is used.
  const [parkingInput, setParkingInput] = useState("");
  const [methodOpen, setMethodOpen] = useState(false);
  // Phone only: once a car is picked the four pickers fold into one line,
  // so the result is the first screen (mobile design 2026-12: 结果优先).
  const [pickerOpen, setPickerOpen] = useState(false);
  const [hovered, setHovered] = useState<number | null>(null);
  const [building, setBuilding] = useState(false);
  const [downloadError, setDownloadError] = useState(false);

  const models = useMemo(() => (make ? listAllModels(make, thisYear) : []), [make, thisYear]);

  // Only years Turo Canada will accept, further clipped to the years the
  // chosen model was actually sold here. Offering a number for a car
  // that cannot be listed is worse than offering none.
  const years = useMemo(
    () => listAllYears(model ? make : "", model, thisYear),
    [make, model, thisYear],
  );

  const chosen = Boolean(make && model && year);
  const estimate: MarketEstimate | null = useMemo(() => {
    if (!make || !model || !year) return null;
    return estimateForMarket({
      market,
      make,
      model,
      year: Number(year),
      startYear: now.getFullYear(),
      startMonth: now.getMonth() + 1,
      now: now.getFullYear(),
    });
  }, [market, make, model, year, now]);

  const terms = { commission, parkingMonthly: parseParkingFee(parkingInput) };

  // Quoted straight off the fitted model rather than typed into the
  // copy, so re-running scripts/build-rental-estimate-model.ts cannot
  // leave the page claiming an accuracy it no longer has.
  const accuracy = {
    error: `${(FIT_SUMMARY.looAnnualMedianError * 100).toFixed(1)}%`,
    within: `${Math.round(FIT_SUMMARY.looAnnualWithin20 * 100)}%`,
  };

  // Intl already renders the Chinese month as "9月" under `numeric`, so
  // there is nothing to append — doing so produced "9月月".
  const monthLabel = useMemo(() => {
    const isChinese = locale === "zh" || locale === "zh-Hant";
    const formatter = new Intl.DateTimeFormat(getLocaleTag(locale), {
      month: isChinese ? "numeric" : "short",
    });
    return (m: number, y: number) => formatter.format(new Date(y, m - 1, 1));
  }, [locale]);

  const maxGross = estimate ? Math.max(...estimate.months.map((m) => m.gross)) : 1;
  const evidence = estimate ? describeSource(estimate, copy, locale, accuracy.within) : null;

  /**
   * Build the leave-behind PDF.
   *
   * Both the renderer and pdf-lib load on click rather than with the
   * page: pdf-lib is a few hundred kilobytes, and most visits here end
   * with reading a number off the screen, not exporting it.
   */
  async function downloadReport() {
    if (!estimate || building) return;
    setBuilding(true);
    setDownloadError(false);
    try {
      const [{ drawReport, PAGE_WIDTH, PAGE_HEIGHT }, { PDFDocument }] = await Promise.all([
        import("@/lib/rental-estimate/report-canvas"),
        import("pdf-lib"),
      ]);

      const canvas = await drawReport({
        estimate,
        place: cityName(copy, estimate.market),
        locale,
        terms,
        monthLabel,
        currency: (value) => formatCurrencyCompact(value, locale),
        copy: {
          reportTitle: copy.reportTitle,
          vehicleValueLabel: copy.reportVehicleValue,
          headlineLabel: copy.headlineLabel,
          headlineRange: copy.headlineRange,
          netLabel: copy.netLabel,
          grossLabel: copy.grossLabel,
          commissionLabel: copy.commissionLabel,
          parkingSummary: copy.parkingSummary,
          chartTitle: copy.chartTitle,
          statPeak: copy.statPeak,
          statTrough: copy.statTrough,
          statAverage: copy.statAverage,
          evidenceTitle: evidence?.title ?? "",
          evidenceBody:
            estimate.source.kind === "tato"
              ? estimate.source.ownMonths > 0
                ? fill(copy.reportEvidenceDirect, { months: estimate.source.ownMonths })
                : copy.reportEvidenceSegment
              : estimate.source.kind === "tato-segment"
                ? copy.reportEvidenceSegment
                : (evidence?.lines ?? []).join(" "),
          basis:
            estimate.source.kind === "tato" || estimate.source.kind === "tato-segment"
              ? fill(copy.reportBasis, {
                  trips: FIT_SUMMARY.trips.toLocaleString(getLocaleTag(locale)),
                  vehicles: FIT_SUMMARY.vehicles,
                  from: FIT_SUMMARY.from,
                  to: FIT_SUMMARY.to,
                  error: accuracy.error,
                })
              : fill(copy.reportBasisTuro, {
                  city: cityName(copy, estimate.market),
                  fetched: TURO_SOURCE.fetched,
                  uplift: TATO_UPLIFT,
                }),
          assumptionsTitle: copy.assumptionsTitle,
          assumptions: [copy.assumption1, copy.assumption2, copy.assumption3, copy.assumption4],
          generatedAt: fill(copy.reportGeneratedAt, {
            date: new Intl.DateTimeFormat(getLocaleTag(locale), {
              year: "numeric",
              month: "long",
              day: "numeric",
            }).format(now),
          }),
        },
      });

      const png = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (blob) => (blob ? resolve(blob) : reject(new Error("toBlob returned null"))),
          "image/png",
        );
      });

      const pdf = await PDFDocument.create();
      pdf.setTitle(`${copy.reportTitle} — ${estimate.year} ${estimate.make} ${estimate.model}`);
      const page = pdf.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
      const image = await pdf.embedPng(await png.arrayBuffer());
      page.drawImage(image, { x: 0, y: 0, width: PAGE_WIDTH, height: PAGE_HEIGHT });

      const bytes = await pdf.save();
      // `bytes` is a view onto a larger buffer; slice it so Blob gets
      // exactly the PDF and not whatever else shares the allocation.
      const url = URL.createObjectURL(
        new Blob([bytes.slice().buffer as ArrayBuffer], { type: "application/pdf" }),
      );
      const link = document.createElement("a");
      link.href = url;
      link.download = `TATO ${estimate.year} ${estimate.make} ${estimate.model}.pdf`;
      // Firefox ignores a click on an anchor that is not in the document,
      // and revoking the URL in the same tick can cancel the download
      // before it starts. Attach, click, then clean up on a later turn.
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch {
      setDownloadError(true);
    } finally {
      setBuilding(false);
    }
  }

  const selectClass =
    "h-11 w-full rounded-[var(--control-radius)] border border-[var(--line-strong)] bg-[var(--surface)] px-3 text-sm text-[var(--ink)] outline-none transition focus:border-[var(--brand)] focus:ring-2 focus:ring-[var(--brand-soft)] disabled:cursor-not-allowed disabled:bg-[var(--surface-muted)] disabled:text-[var(--ink-soft)]";
  const labelClass =
    "mb-1.5 block text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--ink-soft)]";

  return (
    <div className="space-y-5">
      {/* ---------- picker ---------- */}
      {estimate && !pickerOpen ? (
        <button
          type="button"
          onClick={() => setPickerOpen(true)}
          aria-expanded={false}
          aria-controls="re-picker"
          className="tap-press flex min-h-[52px] w-full items-center gap-3 rounded-[12px] border border-[var(--line)] bg-[var(--surface)] px-3.5 py-2.5 text-left lg:hidden"
        >
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[15px] font-medium text-[var(--ink)]">
              {estimate.year} {estimate.make} {estimate.model}
            </span>
            <span className="mt-0.5 block truncate text-[13px] text-[var(--ink-soft)]">
              {cityName(copy, estimate.market)}
            </span>
          </span>
          <span className="shrink-0 text-[14px] font-medium text-[var(--brand)]">{copy.changeCar}</span>
        </button>
      ) : null}
      <div
        id="re-picker"
        className={cn(
          "rounded-[var(--radius-card)] border",
          estimate && !pickerOpen && "max-lg:hidden",
        )}
      >
      <div className="rounded-[var(--radius-card)] border border-[var(--line)] bg-[var(--surface)] p-4 shadow-[0_1px_2px_rgba(17,19,24,0.04)] sm:p-5">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className={labelClass} htmlFor="re-city">
              {copy.cityLabel}
            </label>
            <select
              id="re-city"
              className={selectClass}
              value={market}
              onChange={(event) => setMarket(event.target.value)}
            >
              {MARKETS.map((item) => (
                <option key={item.id} value={item.id}>
                  {cityName(copy, item.id)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className={labelClass} htmlFor="re-make">
              {copy.makeLabel}
            </label>
            <select
              id="re-make"
              className={selectClass}
              value={make}
              onChange={(event) => {
                setMake(event.target.value);
                setModel("");
              }}
            >
              <option value="">{copy.makePlaceholder}</option>
              {makes.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className={labelClass} htmlFor="re-model">
              {copy.modelLabel}
            </label>
            <select
              id="re-model"
              className={selectClass}
              value={model}
              disabled={!make}
              onChange={(event) => {
                setModel(event.target.value);
                const next = listAllYears(make, event.target.value, thisYear);
                if (year && !next.includes(Number(year))) setYear("");
              }}
            >
              <option value="">{make ? copy.modelPlaceholder : copy.modelNeedsMake}</option>
              {models.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className={labelClass} htmlFor="re-year">
              {copy.yearLabel}
            </label>
            <select
              id="re-year"
              className={selectClass}
              value={year}
              onChange={(event) => {
                setYear(event.target.value);
                if (event.target.value) setPickerOpen(false);
              }}
            >
              <option value="">{copy.yearLabel}</option>
              {years.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
            <p className="mt-1.5 text-[11px] leading-4 text-[var(--ink-soft)]">
              {/* States the platform rule, so it must not move with the
                  model's own production span. */}
              {fill(copy.yearHint, { oldest: oldestEligibleYear(thisYear) })}
            </p>
          </div>
        </div>
      </div>
      </div>

      {!estimate ? (
        <div className="rounded-[var(--radius-card)] border border-dashed border-[var(--line-strong)] bg-[var(--surface-muted)] px-6 py-14 text-center">
          <p className="text-base font-semibold text-[var(--ink)]">
            {chosen
              ? fill(copy.noDataTitle, { city: cityName(copy, market) })
              : copy.emptyTitle}
          </p>
          <p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-[var(--ink-soft)]">
            {chosen
              ? fill(copy.noDataCopy, {
                  city: cityName(copy, market),
                  model: `${make} ${model}`,
                })
              : copy.emptyCopy}
          </p>
        </div>
      ) : (
        <>
          {/* ---------- headline ---------- */}
          <div className="rounded-[var(--radius-card)] border border-[var(--line)] bg-[var(--surface)] p-5 shadow-[0_1px_2px_rgba(17,19,24,0.04)] sm:p-6">
            <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--ink-soft)]">
                  {copy.headlineLabel}
                </p>
                <p className="mt-1.5 text-[2.5rem] font-semibold leading-none tracking-tight text-[var(--ink)] tabular-nums sm:text-[3rem]">
                  {formatCurrencyCompact(estimate.annualGross, locale)}
                </p>
                <p className="mt-2 text-[13px] text-[var(--ink-soft)] tabular-nums">
                  {fill(copy.headlineRange, {
                    low: formatCurrencyCompact(estimate.annualLow, locale),
                    high: formatCurrencyCompact(estimate.annualHigh, locale),
                  })}
                </p>
              </div>

              <div className="rounded-[var(--radius-card)] bg-[var(--brand-soft)] px-4 py-3">
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--brand)]">
                  {copy.netLabel}
                </p>
                <p className="mt-1 text-[1.75rem] font-semibold leading-none tracking-tight text-[var(--brand)] tabular-nums">
                  {formatCurrencyCompact(ownerNet(estimate.annualGross, terms, 12), locale)}
                </p>
              </div>
            </div>

            {/* commission slider */}
            <div className="mt-6 border-t border-[var(--line)] pt-5">
              <div className="flex items-center justify-between gap-4">
                <label
                  htmlFor="re-commission"
                  className="text-[13px] font-medium text-[var(--ink-mid)]"
                >
                  {copy.commissionLabel}
                </label>
                <span className="text-[15px] font-semibold text-[var(--ink)] tabular-nums">
                  {commission}%
                </span>
              </div>
              <input
                id="re-commission"
                type="range"
                min={0}
                max={50}
                step={1}
                value={commission}
                onChange={(event) => setCommission(Number(event.target.value))}
                className="mt-3 h-2 w-full cursor-pointer appearance-none rounded-full bg-[var(--accent-soft-strong)] accent-[var(--brand)] [@media(hover:none)]:appearance-auto [@media(hover:none)]:bg-transparent"
              />
              <p className="mt-2.5 text-xs leading-5 text-[var(--ink-soft)]">
                {copy.commissionHint}
              </p>

              <div className="mt-5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                <label
                  htmlFor="re-parking"
                  className="text-[13px] font-medium text-[var(--ink-mid)]"
                >
                  {copy.parkingLabel}
                </label>
                <div className="flex items-center gap-2">
                  <span className="text-[13px] text-[var(--ink-soft)]">$</span>
                  <input
                    id="re-parking"
                    type="number"
                    inputMode="decimal"
                    min={0}
                    max={MAX_PARKING_FEE}
                    step={10}
                    placeholder="0"
                    value={parkingInput}
                    onChange={(event) => setParkingInput(event.target.value)}
                    className="h-10 w-28 rounded-[var(--control-radius)] border border-[var(--line-strong)] bg-[var(--surface)] px-3 text-right text-[15px] font-semibold text-[var(--ink)] tabular-nums outline-none transition focus:border-[var(--brand)] focus:ring-2 focus:ring-[var(--brand-soft)]"
                  />
                  <span className="text-[13px] text-[var(--ink-soft)]">{copy.parkingPerMonth}</span>
                </div>
              </div>
              <p className="mt-2.5 text-xs leading-5 text-[var(--ink-soft)]">
                {copy.parkingHint}
              </p>
            </div>
          </div>

          {/* ---------- chart ---------- */}
          <div className="rounded-[var(--radius-card)] border border-[var(--line)] bg-[var(--surface)] p-4 shadow-[0_1px_2px_rgba(17,19,24,0.04)] sm:p-6">
            <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
              <h2 className="text-[15px] font-semibold text-[var(--ink)]">{copy.chartTitle}</h2>
              <div className="flex items-center gap-4 text-[11px] text-[var(--ink-soft)]">
                <span className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-[2px] bg-[var(--brand)]" />
                  {copy.netLabel}
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-[2px] bg-[var(--brand-soft)] ring-1 ring-inset ring-[var(--line-strong)]" />
                  {copy.grossLabel}
                </span>
              </div>
            </div>

            <div
              className="mt-6 flex items-end gap-[3px] sm:gap-2"
              style={{ height: CHART_HEIGHT }}
              onMouseLeave={() => setHovered(null)}
            >
              {estimate.months.map((month, index) => {
                const total = (month.gross / maxGross) * (CHART_HEIGHT - 26);
                // Clamped: a month where parking outweighs the share
                // has no dark section rather than one below the axis.
                const net = Math.min(
                  total,
                  Math.max(0, (ownerNet(month.gross, terms) / maxGross) * (CHART_HEIGHT - 26)),
                );
                const active = hovered === index;
                return (
                  <div
                    key={`${month.year}-${month.month}`}
                    className="group relative flex h-full flex-1 flex-col justify-end"
                    onMouseEnter={() => setHovered(index)}
                    onFocus={() => setHovered(index)}
                    onBlur={() => setHovered(null)}
                    // Touch has no hover, and on mobile the tooltip is the
                    // only way to read a single month's figure.
                    onClick={() => setHovered((current) => (current === index ? null : index))}
                    tabIndex={0}
                    role="img"
                    aria-label={`${monthLabel(month.month, month.year)}: ${formatCurrencyCompact(
                      month.gross,
                      locale,
                    )} ${copy.grossLabel}`}
                  >
                    {/* tooltip */}
                    {active ? (
                      <div className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 w-max -translate-x-1/2 rounded-[var(--radius-card)] border border-[var(--line-strong)] bg-[var(--panel-strong)] px-2.5 py-2 text-left shadow-[0_8px_24px_rgba(17,19,24,0.12)]">
                        <p className="text-[11px] font-semibold text-[var(--ink)] tabular-nums">
                          {formatCurrencyCompact(month.gross, locale)}
                        </p>
                        <p className="mt-0.5 text-[11px] text-[var(--brand)] tabular-nums">
                          {formatCurrencyCompact(ownerNet(month.gross, terms), locale)}
                        </p>
                      </div>
                    ) : null}

                    {/* Twelve bars across a 375px screen leaves ~26px a
                        column, which "CA$1.9k" overflows. Below `sm` the
                        per-bar figure gives way to tap-for-tooltip and
                        the stat cards underneath; the reserved space
                        stays, because the tooltip needs it. */}
                    <p
                      className={cn(
                        "mb-1 hidden text-center text-[10px] leading-none tabular-nums transition-colors sm:block",
                        active ? "text-[var(--ink)]" : "text-[var(--ink-soft)]",
                      )}
                    >
                      {abbreviate(month.gross, locale)}
                    </p>

                    {/* The bar is its own containing block so the filled
                        portion measures from the bar's baseline, not the
                        column's. */}
                    <div
                      className={cn(
                        "relative w-full rounded-t-[3px] bg-[var(--brand-soft)] ring-1 ring-inset transition-colors",
                        active ? "ring-[var(--brand)]" : "ring-[var(--line-strong)]",
                      )}
                      style={{ height: Math.max(total, 3) }}
                    >
                      <div
                        className="absolute inset-x-0 bottom-0 rounded-t-[3px] bg-[var(--brand)]"
                        style={{ height: net > 0 ? Math.max(net, 2) : 0 }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="mt-2 flex gap-[3px] border-t border-[var(--line)] pt-2 sm:gap-2">
              {estimate.months.map((month) => (
                <p
                  key={`label-${month.year}-${month.month}`}
                  // nowrap because a 23px column broke "10月" across two
                  // lines, leaving the label row ragged.
                  className="flex-1 whitespace-nowrap text-center text-[9px] leading-tight text-[var(--ink-soft)] sm:text-[11px]"
                >
                  {monthLabel(month.month, month.year)}
                </p>
              ))}
            </div>

            <p className="mt-4 text-xs leading-5 text-[var(--ink-soft)]">{copy.chartHint}</p>
          </div>

          {/* ---------- stats ---------- */}
          <div
            className={cn(
              "grid grid-cols-2 gap-2.5 sm:gap-3",
              estimate.value === null ? "lg:grid-cols-3" : "lg:grid-cols-4",
            )}
          >
            <Stat
              label={copy.statPeak}
              value={formatCurrencyCompact(estimate.peak.gross, locale)}
              foot={`${monthLabel(estimate.peak.month, estimate.peak.year)} · ${fill(
                copy.statPeakRatio,
                { ratio: (estimate.peak.gross / estimate.trough.gross).toFixed(1) },
              )}`}
              accent
            />
            <Stat
              label={copy.statTrough}
              value={formatCurrencyCompact(estimate.trough.gross, locale)}
              foot={monthLabel(estimate.trough.month, estimate.trough.year)}
            />
            <Stat
              label={copy.statAverage}
              value={formatCurrencyCompact(estimate.averageMonthlyGross, locale)}
              foot={`${formatCurrencyCompact(
                ownerNet(estimate.averageMonthlyGross, terms),
                locale,
              )} · ${copy.netLabel}`}
            />
            {estimate.value !== null ? (
              <Stat
                label={copy.statValue}
                value={formatCurrencyCompact(estimate.value, locale)}
                foot={`${estimate.year} ${estimate.make} ${estimate.model}`}
              />
            ) : null}
          </div>

          {/* ---------- evidence ---------- */}
          <div className="rounded-[var(--radius-card)] border border-[var(--line)] bg-[var(--surface-muted)] p-4 sm:p-5">
            <p className="text-[13px] font-semibold text-[var(--ink)]">{evidence?.title}</p>
            {evidence?.lines.map((line) => (
              <p key={line} className="mt-1.5 text-[13px] leading-6 text-[var(--ink-soft)]">
                {line}
              </p>
            ))}
            {evidence?.warn ? (
              <p className="mt-2 text-[13px] leading-6 text-[var(--warn-fg)]">{evidence.warn}</p>
            ) : null}
          </div>

          {/* ---------- download ---------- */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <button
              type="button"
              onClick={downloadReport}
              disabled={building}
              className="inline-flex min-h-[var(--tap-min)] items-center justify-center rounded-[var(--control-radius)] bg-[var(--brand)] px-5 text-sm font-semibold text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60 max-lg:w-full max-lg:bg-[var(--ink)] max-lg:text-[15px]"
            >
              {building ? copy.downloadingAction : copy.downloadAction}
            </button>
            {downloadError ? (
              <p className="text-[13px] text-[var(--bad-fg)]">{copy.downloadFailed}</p>
            ) : null}
          </div>
        </>
      )}

      {/* ---------- method ---------- */}
      <div className="rounded-[var(--radius-card)] border border-[var(--line)] bg-[var(--surface)]">
        <button
          type="button"
          onClick={() => setMethodOpen((open) => !open)}
          aria-expanded={methodOpen}
          className="flex min-h-[var(--tap-min)] w-full items-center justify-between gap-4 px-4 py-3.5 text-left sm:px-6"
        >
          <span className="text-[15px] font-semibold text-[var(--ink)]">{copy.methodTitle}</span>
          <span className="shrink-0 text-[13px] font-medium text-[var(--brand)]">
            {methodOpen ? copy.methodToggleClose : copy.methodToggleOpen}
          </span>
        </button>

        {methodOpen ? (
          <div className="space-y-5 border-t border-[var(--line)] px-4 py-5 sm:px-6">
            <p className="text-[13px] leading-6 text-[var(--ink-mid)]">
              {fill(copy.methodBasis, {
                trips: FIT_SUMMARY.trips.toLocaleString(getLocaleTag(locale)),
                vehicles: FIT_SUMMARY.vehicles,
                models: FIT_SUMMARY.models,
                from: FIT_SUMMARY.from,
                to: FIT_SUMMARY.to,
              })}
            </p>

            <dl className="space-y-4">
              {(
                [
                  [copy.methodPoint1Title, copy.methodPoint1],
                  [copy.methodPoint2Title, copy.methodPoint2],
                  [copy.methodPoint3Title, copy.methodPoint3],
                  [copy.methodPoint4Title, fill(copy.methodPoint4, accuracy)],
                  [
                    copy.methodPoint5Title,
                    fill(copy.methodPoint5, {
                      min: MIN_OWN_MONTHS,
                      fetched: TURO_SOURCE.fetched,
                      uplift: TATO_UPLIFT,
                    }),
                  ],
                ] as const
              ).map(([title, body]) => (
                <div key={title}>
                  <dt className="text-[13px] font-semibold text-[var(--ink)]">{title}</dt>
                  <dd className="mt-1 text-[13px] leading-6 text-[var(--ink-soft)]">{body}</dd>
                </div>
              ))}
            </dl>

            <div className="border-t border-[var(--line)] pt-4">
              <p className="text-[13px] font-semibold text-[var(--ink)]">
                {copy.assumptionsTitle}
              </p>
              <ul className="mt-2 space-y-1.5">
                {[copy.assumption1, copy.assumption2, copy.assumption3, copy.assumption4].map(
                  (item) => (
                    <li
                      key={item}
                      className="flex gap-2 text-[13px] leading-6 text-[var(--ink-soft)]"
                    >
                      <span aria-hidden className="mt-[9px] h-1 w-1 shrink-0 rounded-full bg-[var(--line-strong)]" />
                      {item}
                    </li>
                  ),
                )}
              </ul>
            </div>
          </div>
        ) : null}
      </div>

    </div>
  );
}

function Stat({
  label,
  value,
  foot,
  accent,
}: {
  label: string;
  value: string;
  foot: string;
  accent?: boolean;
}) {
  return (
    <div className="rounded-[var(--radius-card)] border border-[var(--line)] bg-[var(--surface)] p-4">
      <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--ink-soft)]">
        {label}
      </p>
      <p
        className={cn(
          "mt-1.5 text-[1.5rem] font-semibold leading-none tracking-tight tabular-nums",
          accent ? "text-[var(--brand)]" : "text-[var(--ink)]",
        )}
      >
        {value}
      </p>
      <p className="mt-1.5 text-xs leading-5 text-[var(--ink-soft)]">{foot}</p>
    </div>
  );
}
