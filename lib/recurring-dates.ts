/**
 * Date arithmetic for things that repeat -- no database, no server-only
 * import, so a browser component can share it (owner recurring charges in
 * lib/owner-ledger-recurring.ts, bills in lib/vehicle-margin.ts).
 */

function shiftDay(key: string, days: number) {
  const date = new Date(`${key}T12:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/**
 * The nth occurrence of a rule (0 is the start date).
 *
 * MONTHLY keeps the start date's day of the month and uses the month's
 * last day when the month is shorter: a rule started on the 31st charges
 * on Apr 30, then on May 31 again, rather than drifting to the 30th.
 */
export function occurrenceOn(startOn: string, interval: "WEEKLY" | "MONTHLY", n: number): string {
  if (interval === "WEEKLY") return shiftDay(startOn, 7 * n);
  const [year, month, day] = startOn.split("-").map(Number);
  const monthIndex = month - 1 + n;
  const targetYear = year + Math.floor(monthIndex / 12);
  const targetMonth = ((monthIndex % 12) + 12) % 12;
  const lastDay = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  return `${targetYear}-${String(targetMonth + 1).padStart(2, "0")}-${String(Math.min(day, lastDay)).padStart(2, "0")}`;
}

