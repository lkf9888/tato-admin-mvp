import { authenticateAgent } from "@/lib/agent-auth";
import { corsPreflight, withCors } from "@/lib/agent-cors";
import { agentPreviewContractSend } from "@/lib/contract-agent";

import { parseSendBody } from "../send-schema";

export const runtime = "nodejs";

/**
 * Every check a send makes, nothing written and nothing emailed: who would
 * receive it, which options, what the sender's fields would say. Behind
 * `contracts:send` with the send itself, because it is the send's dry run
 * and only a token that can send has a reason to ask.
 */
export async function POST(request: Request) {
  const agent = await authenticateAgent(request, "contracts:send");
  if (!agent) return withCors({ error: "UNAUTHORIZED" }, { status: 401 });

  const parsed = await parseSendBody(request);
  if (!parsed.success) {
    return withCors({ error: "VALIDATION_ERROR", issues: parsed.error.issues.slice(0, 5) }, { status: 400 });
  }

  const result = await agentPreviewContractSend(agent.workspaceId, parsed.data);
  if (!result.ok) return withCors(result.body, { status: result.status });
  return withCors(result.preview);
}

export function OPTIONS() {
  return corsPreflight();
}
