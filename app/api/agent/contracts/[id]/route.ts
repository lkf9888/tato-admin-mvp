import { authenticateAgent } from "@/lib/agent-auth";
import { corsPreflight, withCors } from "@/lib/agent-cors";
import { agentGetContract } from "@/lib/contract-agent";

export const runtime = "nodejs";

type Params = Promise<{ id: string }>;

/** One contract: where each signer is, and the signed PDF once complete. */
export async function GET(request: Request, { params }: { params: Params }) {
  const agent = await authenticateAgent(request, "read");
  if (!agent) return withCors({ error: "UNAUTHORIZED" }, { status: 401 });

  const { id } = await params;
  const contract = await agentGetContract(agent.workspaceId, id);
  if (!contract) return withCors({ error: "NOT_FOUND" }, { status: 404 });
  return withCors(contract);
}

export function OPTIONS() {
  return corsPreflight();
}
