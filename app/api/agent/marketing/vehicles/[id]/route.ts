import { corsPreflight, withCors } from "@/lib/agent-cors";
import { loadMarketingInput } from "@/lib/agent-marketing";
import { gateMarketing, marketingMethodNotAllowed, parseMarketingQuery } from "@/lib/agent-marketing-gate";
import { buildVehicleDetail } from "@/lib/agent-marketing-report";

export const runtime = "nodejs";

/** One car: its totals, month by month, and year by year. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const gate = await gateMarketing(request);
  if (!gate.ok) return gate.response;
  const query = parseMarketingQuery(request);
  if (!query.ok) return query.response;
  const { id } = await params;

  // Loaded for the token's own workspace only, so another account's id
  // simply is not there.
  const input = await loadMarketingInput(gate.agent.workspaceId, query.period);
  const detail = buildVehicleDetail(input, id);
  if (!detail) return withCors({ error: "NOT_FOUND" }, { status: 404 });

  return withCors({ as_of: new Date().toISOString(), period: query.period, ...detail });
}

export function OPTIONS() {
  return corsPreflight();
}

export const HEAD = marketingMethodNotAllowed;
export const POST = marketingMethodNotAllowed;
export const PUT = marketingMethodNotAllowed;
export const PATCH = marketingMethodNotAllowed;
export const DELETE = marketingMethodNotAllowed;
