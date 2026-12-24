import Link from "next/link";

import { VehicleMarginView } from "@/components/vehicle-margin-view";
import { requireAccessContext } from "@/lib/auth";
import { getI18n } from "@/lib/i18n-server";
import { FLEET_KEY } from "@/lib/vehicle-margin";
import { loadVehicleMargins } from "@/lib/vehicle-margin-server";
import { cn, formatCurrencyCompact } from "@/lib/utils";

/**
 * What each car leaves the operator, month by month, and the bills that
 * come off it. The arithmetic is lib/vehicle-margin.ts; this page only
 * lays it out.
 */
export default async function VehicleMarginPage({
  searchParams,
}: {
  searchParams: Promise<{ months?: string }>;
}) {
  const { months: monthsParam } = await searchParams;
  const monthCount = monthsParam === "12" ? 12 : 6;
  const [{ workspace, vehicleIds }, { locale, messages }] = await Promise.all([requireAccessContext(), getI18n()]);
  const copy = messages.vehicleMargin;
  const { months, vehicles, margins, bills, estimatedTrips } = await loadVehicleMargins(workspace.id, monthCount, vehicleIds);

  const thisMonth = months[months.length - 1];
  let monthMargin = 0;
  let periodMargin = 0;
  let monthBills = 0;
  for (const row of margins.values()) {
    for (const [month, cell] of row) {
      periodMargin += cell.margin;
      if (month === thisMonth) {
        monthMargin += cell.margin;
        monthBills += cell.payables;
      }
    }
  }

  const vehicleLabel = new Map(vehicles.map((v) => [v.id, v.plateNumber ? `${v.plateNumber} · ${v.nickname}` : v.nickname]));
  const rows = [...margins.entries()]
    .map(([key, cells]) => ({
      key,
      label: key === FLEET_KEY ? copy.fleetRow : (vehicleLabel.get(key) ?? key),
      fleet: key === FLEET_KEY,
      cells: months.map((month) => ({ month, ...cells.get(month)! })),
    }))
    .sort((a, b) => (a.fleet === b.fleet ? a.label.localeCompare(b.label) : a.fleet ? 1 : -1));

  const stats = [
    { label: copy.statThisMonth, value: formatCurrencyCompact(monthMargin, locale) },
    { label: copy.statPeriod(monthCount), value: formatCurrencyCompact(periodMargin, locale) },
    { label: copy.statBills, value: formatCurrencyCompact(monthBills, locale) },
  ];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="max-w-2xl text-[12.5px] text-[var(--ink-soft)] max-lg:text-[13px]">{copy.intro}</p>
        <div className="flex gap-1 text-[12px] max-lg:text-[14px]">
          {[6, 12].map((n) => (
            <Link
              key={n}
              href={n === 12 ? "/vehicle-roi/margin?months=12" : "/vehicle-roi/margin"}
              aria-current={monthCount === n ? "page" : undefined}
              className={cn(
                "rounded-md px-2.5 py-1 max-lg:flex max-lg:min-h-11 max-lg:items-center max-lg:px-3.5",
                monthCount === n ? "bg-[var(--accent-soft-strong)] font-semibold" : "text-[var(--ink-mid)]",
              )}
            >
              {n === 12 ? copy.months12 : copy.months6}
            </Link>
          ))}
        </div>
      </div>

      <dl className="grid grid-cols-2 gap-2.5 lg:hidden">
        {stats.slice(0, 2).map((stat) => (
          <div key={stat.label} className="min-w-0 rounded-[12px] border border-[var(--line)] bg-[var(--surface)] px-3.5 py-3">
            <dt className="truncate text-[13px] text-[var(--ink-soft)]">{stat.label}</dt>
            <dd className="mt-1 truncate text-[20px] font-semibold tabular-nums text-[var(--ink)]">{stat.value}</dd>
          </div>
        ))}
      </dl>
      <dl className="grid grid-cols-3 divide-x divide-[var(--line)] rounded-lg border border-[var(--line)] bg-[var(--surface)] max-lg:hidden">
        {stats.map((stat) => (
          <div key={stat.label} className="min-w-0 px-3 py-2">
            <dt className="truncate text-[10px] uppercase tracking-[0.14em] text-[var(--ink-soft)]">{stat.label}</dt>
            <dd className="mt-0.5 truncate text-[15px] font-semibold tabular-nums text-[var(--ink)]">{stat.value}</dd>
          </div>
        ))}
      </dl>

      {estimatedTrips > 0 ? <p className="text-[11.5px] text-[var(--ink-soft)]">{copy.estimated(estimatedTrips)}</p> : null}

      <VehicleMarginView
        locale={locale}
        months={months}
        rows={rows}
        bills={bills}
        vehicles={vehicles.filter((v) => !v.isArchived).map((v) => ({ id: v.id, label: vehicleLabel.get(v.id)! }))}
        vehicleLabels={Object.fromEntries(vehicleLabel)}
        canEditBills={vehicleIds == null}
      />
    </div>
  );
}
