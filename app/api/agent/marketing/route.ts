import { corsPreflight, withCors } from "@/lib/agent-cors";
import { ADDON_KEYS, MIN_GROUP_SIZE, VEHICLE_SORTS } from "@/lib/agent-marketing-report";
import { gateMarketing, MARKETING_RATE_LIMIT, marketingMethodNotAllowed } from "@/lib/agent-marketing-gate";

export const runtime = "nodejs";

/**
 * What the marketing API answers, for the assistant holding a
 * `marketing:read` token. Such a token cannot reach `/api/agent`'s main
 * catalogue (that needs `read`), so this is its own.
 */
export async function GET(request: Request) {
  const gate = await gateMarketing(request);
  if (!gate.ok) return gate.response;
  const params = {
    from: "YYYY-MM-DD, by trip start date (Vancouver). Omit for all history.",
    to: "YYYY-MM-DD, inclusive.",
    fleet: "managed (default: cars with an owner) | all (includes company-owned cars)",
  };
  return withCors({
    version: 1,
    scope: "marketing:read",
    conventions: {
      method: "GET only; anything else is 403 (OPTIONS answers a browser's CORS preflight, with no data).",
      money: "CAD, two decimals.",
      vehicles: "Internal id, brand, model and year only. No plate, VIN, owner or guest data is ever returned.",
      rateLimit: `${MARKETING_RATE_LIMIT.maxAttempts} requests per minute per token; 429 with Retry-After past that.`,
      definitions: {
        gross_earnings: "Turo's Total earnings: after Turo's cut and tax.",
        trips: "Trips that were not cancelled and have started (upcoming bookings are left out). cancelled counts cancellations; deleted trips are excluded.",
        rental_days: "Turo's Trip days, or the trip's length when the CSV has none. Cancelled trips add none.",
        listed_on: "The car's first trip.",
        utilization: "Rental days / days on the books (from listed_on to today, or to the last return of an archived car), capped at 1.",
        avg_daily_rate: `(Trip price + Boost − discount amount, as paid out) / rental days. Only by model, in daily_rates_by_model on /vehicles: never for one car or one month, since beside gross it would give the earnings plan away. Counts cars rented in the period; models with fewer than ${MIN_GROUP_SIZE} are pooled into "other", withheld when it is itself under ${MIN_GROUP_SIZE}.`,
        owner_net: "Fleet-wide on /summary and /monthly, and by model on /owner-earnings; never for one car (it would give the commission away), so /vehicles/{id} has owner_costs but no owner_net. From the owner ledger where it has been written; otherwise estimated from the commission terms. The estimated part is reported separately in *_estimated. A managed car with no commission rate and no owner rule is not estimated: those trips are in no owner figure, and the cars are counted in owner_earnings_unestimated_vehicles (summary) and owner_unestimated_vehicles (monthly); /owner-earnings leaves such cars out and reports excluded_unestimated_vehicles.",
        owner_costs: "Each item is { amount, estimated } or null when there is no data. Estimates come from TATO's valuation model.",
      },
    },
    endpoints: [
      { method: "GET", path: "/api/agent/marketing/summary", params },
      {
        method: "GET",
        path: "/api/agent/marketing/vehicles",
        params: { ...params, sort: VEHICLE_SORTS.join(" | "), limit: "default 50, max 200", cursor: "next_cursor from the previous page" },
        addons: ADDON_KEYS,
      },
      { method: "GET", path: "/api/agent/marketing/vehicles/{vehicle_id}", params: { from: params.from, to: params.to } },
      { method: "GET", path: "/api/agent/marketing/monthly", params },
      {
        method: "GET",
        path: "/api/agent/marketing/owner-earnings",
        params: { from: params.from, to: params.to },
        note: `Owners' monthly net by model: p25, median, p75. Models with fewer than ${MIN_GROUP_SIZE} cars are pooled into "other", which is withheld when it is itself under ${MIN_GROUP_SIZE}.`,
      },
      { method: "GET", path: "/api/agent/marketing/ratings", note: "Placeholder; ratings are not collected yet." },
    ],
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
