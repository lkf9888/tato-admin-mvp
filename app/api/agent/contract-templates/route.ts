import { authenticateAgent } from "@/lib/agent-auth";
import { corsPreflight, withCors } from "@/lib/agent-cors";
import { agentListContractTemplates } from "@/lib/contract-agent";

export const runtime = "nodejs";

/**
 * The contract templates this workspace sends from: their signing roles,
 * the choices a send can make, and the fields the sender fills in. What an
 * agent needs to assemble a send body for POST /api/agent/contracts.
 *
 * Behind `read`: a template is the operator's own document, not a
 * customer's data, and reading it sends nothing.
 */
export async function GET(request: Request) {
  const agent = await authenticateAgent(request, "read");
  if (!agent) return withCors({ error: "UNAUTHORIZED" }, { status: 401 });

  const data = await agentListContractTemplates(agent.workspaceId);
  // Every active template at once: a workspace has a handful, and one
  // page is easier for a model than a cursor it has to follow.
  return withCors({ data, nextCursor: null });
}

export function OPTIONS() {
  return corsPreflight();
}
