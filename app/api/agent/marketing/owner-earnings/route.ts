import { corsPreflight, withCors } from "@/lib/agent-cors";
import { loadMarketingInput } from "@/lib/agent-marketing";
import { gateMarketing, marketingMethodNotAllowed, parseMarketingQuery } from "@/lib/agent-marketing-gate";
import { buildOwnerEarnings } from "@/lib/agent-marketing-report";

export const runtime = "nodejs";

/**
 * What managed-car owners take home a month, by model: medians and
 * quartiles, never one owner. No commission rate is returned.
 */
export async function GET(request: Request) {
  const gate = await gateMarketing(request);
  if (!gate.ok) return gate.response;
  const query = parseMarketingQuery(request);
  if (!query.ok) return query.response;

  const input = await loadMarketingInput(gate.agent.workspaceId, query.period);
  return withCors({
    as_of: new Date().toISOString(),
    fleet: "managed",
    period: query.period,
    ...buildOwnerEarnings(input),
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
