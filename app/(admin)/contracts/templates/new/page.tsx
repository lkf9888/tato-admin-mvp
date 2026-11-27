import { requireCurrentAdminContext } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getI18n } from "@/lib/i18n-server";
import ContractsClient from "../../ContractsClient";

export default async function NewContractTemplatePage() {
  const { workspace, user } = await requireCurrentAdminContext();
  const { locale } = await getI18n();

  const textPresets = await prisma.contractTextPreset.findMany({
    where: { workspaceId: workspace.id },
    orderBy: { createdAt: "desc" },
  });

  return (
    <ContractsClient
      locale={locale}
      mode="create"
      userId={workspace.id}
      userEmail={user.email}
      templates={[]}
      envelopes={[]}
      textPresets={JSON.parse(JSON.stringify(textPresets))}
      bookings={[]}
    />
  );
}
