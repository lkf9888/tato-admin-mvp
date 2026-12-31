import { redirect } from "next/navigation";

import { GuestMessagesTabs } from "@/components/guest-messages-tabs";
import { MemoryView } from "@/components/memory-view";
import { requireCurrentAdminContext } from "@/lib/auth";
import { getI18n } from "@/lib/i18n-server";
import { isKimiConfigured } from "@/lib/kimi";
import { listGroups, listMemoryItems } from "@/lib/memory-items";
import { libraryReader } from "@/lib/memory-server";
import { loadVehicleLabels } from "@/lib/message-knowledge-server";

/** What the AI and the staff know about this business. Replaces the
 *  message library, which still answers here for a workspace whose entries
 *  have not been moved. */
export default async function MemoryPage({ searchParams }: { searchParams: Promise<{ tab?: string; car?: string }> }) {
  const [{ locale, messages }, { workspace }, { tab, car }] = await Promise.all([getI18n(), requireCurrentAdminContext(), searchParams]);
  if ((await libraryReader(workspace.id)) !== "memory") redirect("/messages/ai-templates");
  const [active, pending, groups, vehicles] = await Promise.all([
    listMemoryItems(workspace.id, "active"),
    listMemoryItems(workspace.id, "pending"),
    listGroups(workspace.id),
    loadVehicleLabels(workspace.id),
  ]);

  return (
    <div className="space-y-3">
      <h1 className="sr-only">{messages.memoryPage.title}</h1>
      <div className="hidden lg:block">
        <GuestMessagesTabs active="library" labels={{ messages: messages.guestMessagesPage.tabMessages, library: messages.memoryPage.title }} />
      </div>
      <MemoryView
        locale={locale}
        initialActive={active}
        initialPending={pending}
        initialGroups={groups}
        vehicles={vehicles}
        aiReady={isKimiConfigured()}
        initialTab={tab === "pending" ? "pending" : "active"}
        initialCar={vehicles.some((vehicle) => vehicle.id === car) ? car! : null}
      />
    </div>
  );
}
