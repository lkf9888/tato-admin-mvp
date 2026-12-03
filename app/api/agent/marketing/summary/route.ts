import { corsPreflight, withCors } from "@/lib/agent-cors";
import { loadMarketingInput } from "@/lib/agent-marketing";
import { gateMarketing, marketingMethodNotAllowed, parseMarketingQuery } from "@/lib/agent-marketing-gate";
import { buildSummary } from "@/lib/agent-marketing-report";

export const runtime = "nodejs";

/** Fleet totals for marketing copy: cars, rental days, trips, earnings. */
export async function GET(request: Request) {
  const gate = await gateMarketing(request);
  if (!gate.ok) return gate.response;
  const query = parseMarketingQuery(request);
  if (!query.ok) return query.response;

  const input = await loadMarketingInput(gate.agent.workspaceId, query.period);
  return withCors({
    as_of: new Date().toISOString(),
    fleet: query.fleet,
    period: query.period,
    ...buildSummary(input, query.fleet),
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
