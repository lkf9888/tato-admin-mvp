import { redirect } from "next/navigation";

import { AutoReplyTrial } from "@/components/auto-reply-trial";
import { canManageTeam } from "@/lib/access";
import { requireCurrentAdminContext } from "@/lib/auth";
import { trialReport } from "@/lib/auto-reply-trial";
import { getI18n } from "@/lib/i18n-server";
import { isKimiConfigured } from "@/lib/kimi";
import { libraryReader } from "@/lib/memory-server";
import { prisma } from "@/lib/prisma";

/** The AI's drafts for guests: the switch, what staff made of them, and
 *  how it does on past messages. */
export default async function AutoReplyPage() {
  const [{ locale }, { workspace, user }] = await Promise.all([getI18n(), requireCurrentAdminContext()]);
  if ((await libraryReader(workspace.id)) !== "memory") redirect("/messages/ai-templates");
  const [setting, live] = await Promise.all([prisma.autoReplySetting.findUnique({ where: { workspaceId: workspace.id } }), trialReport(workspace.id, "live")]);
  return (
    <AutoReplyTrial
      locale={locale}
      owner={canManageTeam(user)}
      aiReady={isKimiConfigured()}
      initialMode={setting?.mode === "draft" ? "draft" : "off"}
      initialBatch={live.turns > 0 ? "live" : "replay"}
    />
  );
}
