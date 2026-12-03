import { corsPreflight, withCors } from "@/lib/agent-cors";
import { loadMarketingInput } from "@/lib/agent-marketing";
import { gateMarketing, marketingMethodNotAllowed, parseMarketingQuery } from "@/lib/agent-marketing-gate";
import { buildModelDailyRates, buildVehicleRows, VEHICLE_SORTS, type VehicleSort } from "@/lib/agent-marketing-report";
import { parseLimit } from "@/lib/agent-read";

export const runtime = "nodejs";

/** One row per car: trips, rental days, utilisation, earnings, add-ons;
 *  daily rates only by model, beside them. */
export async function GET(request: Request) {
  const gate = await gateMarketing(request);
  if (!gate.ok) return gate.response;
  const query = parseMarketingQuery(request);
  if (!query.ok) return query.response;

  const sortRaw = query.params.get("sort")?.trim() || "earnings";
  if (!(VEHICLE_SORTS as readonly string[]).includes(sortRaw)) {
    return withCors({ error: "VALIDATION_ERROR", field: "sort", expected: VEHICLE_SORTS.join(" | ") }, { status: 400 });
  }
  const limit = parseLimit(query.params.get("limit"));
  const cursor = query.params.get("cursor")?.trim() || null;

  const input = await loadMarketingInput(gate.agent.workspaceId, query.period);
  const rows = buildVehicleRows(input, query.fleet, sortRaw as VehicleSort);
  // The cursor is the last vehicle id of the previous page, in this sort.
  let start = 0;
  if (cursor) {
    const index = rows.findIndex((row) => row.vehicle_id === cursor);
    if (index < 0) return withCors({ error: "VALIDATION_ERROR", field: "cursor" }, { status: 400 });
    start = index + 1;
  }
  const items = rows.slice(start, start + limit);
  const hasMore = start + limit < rows.length;

  return withCors({
    as_of: new Date().toISOString(),
    fleet: query.fleet,
    period: query.period,
    sort: sortRaw,
    items,
    next_cursor: hasMore ? (items[items.length - 1]?.vehicle_id ?? null) : null,
    daily_rates_by_model: buildModelDailyRates(input, query.fleet),
  });
}

export function OPTIONS() {
  return corsPreflight();
}

export const HEAD = marketingMethodNotAllowed;
export const POST = marketingMethodNotAllowed;
export const PUT = marketingMethodNotAllowed;
export const PATCH = marketingMethodNotAllowed;
export const DELETE = marketingMethodNotAllowed;
