import { authenticateAgent } from "@/lib/agent-auth";
import { corsPreflight, withCors } from "@/lib/agent-cors";
import { parseLimit } from "@/lib/agent-read";
import { agentListContracts, agentSendContract } from "@/lib/contract-agent";
import { logActivity } from "@/lib/orders";

import { parseSendBody } from "./send-schema";

export const runtime = "nodejs";

/** Contracts, newest first: out for signature, signed, voided, expired. */
export async function GET(request: Request) {
  const agent = await authenticateAgent(request, "read");
  if (!agent) return withCors({ error: "UNAUTHORIZED" }, { status: 401 });

  const url = new URL(request.url);
  const data = await agentListContracts(agent.workspaceId, {
    status: url.searchParams.get("status")?.trim() || null,
    orderId: url.searchParams.get("orderId")?.trim() || null,
    // The contracts code caps a list at 100; past that, filter rather
    // than page.
    limit: Math.min(parseLimit(url.searchParams.get("limit")), 100),
  });
  return withCors({ data, nextCursor: null });
}

/**
 * Send a contract from a template. The contracts page's own send: the
 * document is frozen as it is now and the first signer is emailed at once.
 * There is no undo -- a sent contract can only be voided on the contracts
 * page -- so this needs its own scope, and every send is in the activity
 * log under the token's name.
 */
export async function POST(request: Request) {
  const agent = await authenticateAgent(request, "contracts:send");
  if (!agent) return withCors({ error: "UNAUTHORIZED" }, { status: 401 });

  const parsed = await parseSendBody(request);
  if (!parsed.success) {
    return withCors({ error: "VALIDATION_ERROR", issues: parsed.error.issues.slice(0, 5) }, { status: 400 });
  }

  const result = await agentSendContract(agent.workspaceId, parsed.data, { name: agent.name });
  if (!result.ok) return withCors(result.body, { status: result.status });

  await logActivity({
    workspaceId: agent.workspaceId,
    actor: `agent:${agent.name}`,
    action: "contract_sent",
    entityType: "ContractEnvelope",
    entityId: result.contract?.id ?? "",
    metadata: {
      title: parsed.data.title,
      templateId: parsed.data.templateId,
      orderId: parsed.data.orderId ?? null,
      recipients: result.contract?.recipients.map((r) => r.email) ?? [],
    },
  }).catch(() => null);

  return withCors({ contract: result.contract, emailFailures: result.emailFailures }, { status: 201 });
}

export function OPTIONS() {
  return corsPreflight();
}
