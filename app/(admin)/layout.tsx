import { AppShell } from "@/components/app-shell";
import { CarManagerBar } from "@/components/car-manager-bar";
import { getCarManagerBarModules, requireCurrentAdminUser } from "@/lib/auth";
import { getI18n, getLocalePreference } from "@/lib/i18n-server";

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Switch from `requireAdminAuth` (cookie-only) to
  // `requireCurrentAdminUser` (cookie + DB lookup) because the new
  // ContactButton needs the user's name + email to prefill the
  // feedback modal's "From" row. The redirect-on-missing semantics
  // are identical, just one extra round-trip on each admin page —
  // which the dashboard already does anyway via the same helper.
  const user = await requireCurrentAdminUser();
  const [{ locale, messages }, localePreference, carManagerMods] = await Promise.all([
    getI18n(),
    getLocalePreference(),
    getCarManagerBarModules(),
  ]);

  return (
    <div data-car-manager-bar={carManagerMods ? "" : undefined}>
    {carManagerMods ? <CarManagerBar mods={carManagerMods} /> : null}
    <AppShell
      locale={locale}
      localePreference={localePreference}
      currentUserName={user.name}
      currentUserEmail={user.email}
      access={{ role: user.role, pageAccess: user.pageAccess, vehicleScope: user.vehicleScope }}
    >
      {children}
    </AppShell>
    </div>
  );
}
