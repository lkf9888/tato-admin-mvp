import { logoutAction } from "@/app/actions";
import { BottomTabBar } from "@/components/bottom-tab-bar";
import { ContactButton } from "@/components/contact-button";
import { ContactLauncher } from "@/components/contact-launcher";
import { DisplayPreferences } from "@/components/display-preferences";
import { MobileNav } from "@/components/mobile-nav";
import { NavBadgeProvider } from "@/components/nav-badges";
import { ActivityIndicator } from "@/components/activity-indicator";
import { NavigationOptimizer } from "@/components/navigation-optimizer";
import { SessionExpiryRedirect } from "@/components/session-expiry-redirect";
import { SidebarNav } from "@/components/sidebar-nav";
import type { NavIconName } from "@/components/nav-icons";
import { canOpenPath, type AccessUser } from "@/lib/access";
import { BrandMark } from "@/components/brand-mark";
import { getMessages, type Locale } from "@/lib/i18n";
import { APP_VERSION_LABEL } from "@/lib/version";

export function AppShell({
  locale,
  localePreference,
  currentUserName,
  currentUserEmail,
  access,
  children,
}: {
  locale: Locale;
  localePreference: Locale | "auto";
  /** Used by the floating ContactButton to prefill the From row of the
   *  feedback modal. AppShell already requires an authenticated session
   *  upstream, so these are always present. */
  currentUserName: string;
  currentUserEmail: string;
  /** The member's role and pages: the navigation shows only what they may open. */
  access?: AccessUser;
  children: React.ReactNode;
}) {
  const messages = getMessages(locale);

  // The i18n source-of-truth (`lib/i18n.ts`) uses `as const`, so every
  // `messages.shell.nav.*` value is typed as a string literal (e.g.
  // `"仪表盘"`, `"Dashboard"`). Without an explicit annotation here,
  // TypeScript would infer each group's `items` array as a heterogeneous
  // tuple of literal-typed objects, and `navGroups.flatMap(...)` further
  // down would fail to unify the four groups (the labels are different
  // literal types per group). Annotate as `NavItem`/`NavGroup` so the
  // labels widen to `string` and flatMap composes cleanly.
  // Icons are components, not glyphs. The previous set was typographic
  // characters (◐ ✦ ▦ ◈), which render at whatever weight the font
  // decides, sit off the optical centre, and have no relationship to
  // what they label. Turo's console uses a line-icon set and the
  // operator switches between the two all day, so this matches it:
  // a chat bubble for messages, a car for vehicles, a bar chart for
  // the money pages.
  // `also`: pages without their own entry that light this one up.
  type NavItem = { href: string; label: string; icon: NavIconName; also?: string[] };
  type NavGroup = { label: string; items: NavItem[] };

  const navGroups: NavGroup[] = [
    {
      label: messages.shell.nav.groupOperations,
      items: [
        { href: "/dashboard", label: messages.shell.nav.dashboard, icon: "dashboard" },
        { href: "/assistant", label: messages.shell.nav.assistant, icon: "assistant" },
        // What the phone assistant found undone on Turo trips, under the
        // assistant: both are "what needs doing", read before the rest.
        { href: "/turo-tasks", label: messages.shell.nav.turoTasks, icon: "turoTasks" },
        { href: "/messages", label: messages.shell.nav.guestMessages, icon: "messages" },
        { href: "/updates", label: messages.shell.nav.turoUpdates, icon: "turoUpdates" },
        { href: "/calendar", label: messages.shell.nav.calendar, icon: "calendar" },
        { href: "/orders", label: messages.shell.nav.orders, icon: "orders" },
        { href: "/imports", label: messages.shell.nav.imports, icon: "imports" },
      ],
    },
    {
      label: messages.shell.nav.groupFleet,
      items: [
        { href: "/vehicles", label: messages.shell.nav.vehicles, icon: "vehicles" },
        { href: "/vehicle-roi", label: messages.shell.nav.vehicleRoi, icon: "vehicleRoi" },
        { href: "/owners", label: messages.shell.nav.owners, icon: "owners" },
      ],
    },
    {
      label: messages.shell.nav.groupBookings,
      items: [
        { href: "/direct-booking", label: messages.shell.nav.directBooking, icon: "directBooking" },
      ],
    },
    {
      label: messages.shell.nav.groupTeam,
      items: [
        { href: "/staff-schedule", label: messages.shell.nav.staffSchedule, icon: "staffSchedule" },
      ],
    },
    {
      label: messages.shell.nav.groupFiles,
      items: [
        { href: "/contracts", label: messages.shell.nav.contracts, icon: "contracts" },
        { href: "/inspections", label: messages.shell.nav.inspections, icon: "photos" },
        { href: "/photos", label: messages.shell.nav.photos, icon: "photos" },
        { href: "/documents", label: messages.shell.nav.documents, icon: "documents" },
      ],
    },
    {
      label: messages.shell.nav.groupBilling,
      items: [
        { href: "/billing", label: messages.shell.nav.billing, icon: "billing" },
        { href: "/payouts", label: messages.shell.nav.payouts, icon: "payouts" },
        { href: "/invoices", label: messages.shell.nav.invoices, icon: "invoices" },
        // The activity log and the trash are opened from settings: looked
        // at when something has gone wrong, not every day.
        { href: "/account-settings", label: messages.shell.nav.accountSettings, icon: "accountSettings", also: ["/activity", "/trash"] },
        // Last, where people look for it: under the settings.
        { href: "/help", label: messages.shell.nav.help, icon: "help" },
      ],
    },
  ];

  // Items the BottomTabBar's "More" sheet should list. We intentionally
  // include the four primary destinations too — even though they're
  // already in the bar — so the More sheet works as a complete site
  // map and visitors who learn the app this way can find anything in
  // one place.
  // A team member sees the pages they were given and no others.
  const visibleGroups = access
    ? navGroups
        .map((group) => ({ ...group, items: group.items.filter((item) => canOpenPath(access, item.href)) }))
        .filter((group) => group.items.length > 0)
    : navGroups;
  const moreItems = visibleGroups.flatMap((group) => group.items);
  const navHrefs = moreItems.map((item) => item.href);

  // The phone's navigation (mobile design 2026-12, batch 0). Four tabs:
  // Today, Calendar (with Orders), Messages (with Updates and To-dos),
  // More. The pages a tab shares are switched between on the top bar's
  // second row; More lists the rest in four short groups. Anything the
  // member can open that has neither a tab nor a place in those groups
  // lands in a last "Other pages" group, so a page added to the sidebar
  // later never goes missing on a phone.
  const bottomNav = messages.shell.bottomNav;
  const visibleByHref = new Map(moreItems.map((item) => [item.href, item]));
  const pick = (href: string, overrides: Partial<NavItem> & { hint?: string } = {}): Array<NavItem & { hint?: string }> => {
    const item = visibleByHref.get(href);
    return item ? [{ ...item, ...overrides }] : [];
  };
  const mobileSegments = [
    [
      ...pick("/calendar"),
      ...pick("/orders", { label: bottomNav.segOrders }),
    ],
    [
      ...pick("/messages", { label: bottomNav.segGuests }),
      ...pick("/updates", { label: bottomNav.segUpdates }),
      ...pick("/turo-tasks", { label: bottomNav.segTodos }),
    ],
    // 车况与照片 (batch 4): three record pages, one entry in More.
    [
      ...pick("/inspections", { label: bottomNav.segInspections }),
      ...pick("/photos", { label: bottomNav.segPhotos }),
      ...pick("/documents", { label: bottomNav.segDocuments }),
    ],
  ].map((segments) => segments.map(({ href, label, also }) => ({ href, label, also })));
  const tabbedHrefs = new Set(["/dashboard", "/calendar", "/orders", "/messages", "/updates", "/turo-tasks"]);
  type MobileGroup = { label: string; items: Array<NavItem & { hint?: string }> };
  const mobileGroups: MobileGroup[] = [
    {
      label: bottomNav.groupFleet,
      items: [...pick("/vehicles"), ...pick("/owners"), ...pick("/staff-schedule"), ...pick("/vehicle-roi")],
    },
    {
      label: bottomNav.groupMoney,
      items: [...pick("/direct-booking"), ...pick("/invoices"), ...pick("/contracts"), ...pick("/imports")],
    },
    {
      label: bottomNav.groupFiles,
      // One row for the three record pages; the segment row switches.
      items: (() => {
        const first = pick("/inspections")[0] ?? pick("/photos")[0] ?? pick("/documents")[0];
        return first ? [{ ...first, label: bottomNav.filesEntry }] : [];
      })(),
    },
    {
      label: bottomNav.groupSettings,
      items: [
        ...pick("/account-settings", { hint: bottomNav.settingsHint }),
        ...pick("/help", { label: bottomNav.helpContact }),
      ],
    },
  ];
  const placed = new Set([
    ...tabbedHrefs,
    "/inspections",
    "/photos",
    "/documents",
    ...mobileGroups.flatMap((group) => group.items.map((item) => item.href)),
  ]);
  mobileGroups.push({
    label: bottomNav.groupOther,
    items: moreItems.filter((item) => !placed.has(item.href)),
  });
  const visibleMobileGroups = mobileGroups.filter((group) => group.items.length > 0);

  // The non-nav controls (language switcher, sign out, version chip)
  // need to live somewhere on mobile too. They get tucked into the
  // footer of the More sheet so the desktop sidebar's full surface is
  // reachable from a phone.
  // Language and appearance: two small buttons beside "Contact" at the
  // foot of the sidebar, and at the foot of the More sheet on a phone.
  const displayPreferences = (
    <DisplayPreferences
      locale={locale}
      preference={localePreference}
      labels={{
        language: messages.shell.languageLabel,
        auto: messages.shell.languageAutoLabel,
        theme: messages.shell.theme,
      }}
    />
  );

  const moreFooter = (
    <div className="space-y-3">
      <div className="flex items-center justify-center gap-1">
        <ContactLauncher label={messages.contact.trigger} />
        {displayPreferences}
      </div>
      <form action={logoutAction}>
        <button className="tap-press w-full rounded-md border border-[var(--line)] bg-white/72 px-3.5 py-2.5 text-[13px] font-medium text-[var(--ink-soft)] transition hover:border-[rgba(17,19,24,0.16)] hover:bg-white hover:text-[var(--ink)]">
          {messages.shell.signOut}
        </button>
      </form>
      <p className="text-center text-[11px] uppercase tracking-[0.24em] text-[var(--ink-soft)]/70">
        {messages.shell.versionLabel} · {APP_VERSION_LABEL}
      </p>
    </div>
  );

  const sidebarContent = (
    <>
      <div className="flex items-center gap-2.5 border-b border-[var(--line)] px-4 py-5">
        <BrandMark size={32} className="shrink-0 rounded" />
        <div className="min-w-0 flex-1">
          <div className="truncate text-lg font-semibold leading-tight text-[var(--ink)]">
            {messages.shell.brandTitle}
          </div>
          <div className="truncate text-xs text-[var(--ink-soft)]">
            {messages.shell.brandCopy}
          </div>
        </div>
      </div>

      <SidebarNav groups={visibleGroups} />

      <div className="border-t border-[var(--line)] p-3 pb-16">
        <div
          className="mt-2 truncate text-xs text-[var(--ink-soft)]"
          title={currentUserEmail}
        >
          {currentUserName || currentUserEmail}
        </div>
        <form action={logoutAction} className="mt-2">
        <button className="text-xs text-[var(--ink-soft)] transition hover:text-[var(--ink)]">
          {messages.shell.signOut}
        </button>
        </form>
        <div className="pt-2 text-[10px] text-[var(--ink-soft)]">
          {APP_VERSION_LABEL}
        </div>
        {/* Level with the floating "Contact" button, which sits at the
            bottom-left corner of the screen over this footer. */}
        <div className="absolute bottom-3 right-3">{displayPreferences}</div>
      </div>
    </>
  );

  return (
    <NavBadgeProvider>
    <div className="tato-admin min-h-dvh bg-[var(--surface-muted)] text-[var(--ink)]">
      <MobileNav
        brandTitle={messages.shell.brandTitle}
        items={[
          ...navGroups.flatMap((group) => group.items.map(({ href, label }) => ({ href, label }))),
          // Pages reached from settings rather than the sidebar still
          // name themselves on the phone's bar, instead of "TATO" or
          // the section they sit under (/agent used to read 客人消息).
          // Pairs, not nav items: scripts/check-help-guides.ts reads
          // every nav item here as a sidebar page needing a guide.
          ...([
            ["/activity", messages.shell.nav.activity],
            ["/trash", messages.shell.nav.trash],
            ["/agent", messages.shell.nav.agent],
          ] as const).map(([href, label]) => ({ href, label })),
        ]}
        segments={mobileSegments}
      />

      <div className="flex min-h-dvh w-full">
        <aside className="fixed inset-y-0 left-0 z-40 hidden w-56 shrink-0 flex-col border-r border-[var(--line)] bg-white lg:flex">
          {sidebarContent}
        </aside>

        {/* `min-w-0` is the load-bearing fix for mobile horizontal
         * overflow. Flex items default to `min-width: auto` (= the
         * child's `min-content` size). If any descendant of <main> has
         * a wide unbreakable token (long URLs, the sticky-header table
         * inside the calendar timeline, an overflow-x-auto strip's
         * inner flex, etc.), <main> grows past 100% and the page
         * scrolls horizontally. `min-w-0` overrides that to 0 so the
         * flex parent constrains <main> back to viewport width and
         * inner sections that NEED horizontal scroll (the metric
         * strip) keep doing it inside their own `overflow-x-auto`
         * container. */}
        <main className="min-w-0 flex-1 px-2.5 pb-[calc(env(safe-area-inset-bottom)+76px)] pt-3 sm:px-3 lg:ml-56 lg:px-4 lg:pb-4 lg:pt-4">
          {children}
        </main>
      </div>

      <BottomTabBar
        labels={messages.shell.bottomNav}
        moreItems={moreItems}
        moreGroups={visibleMobileGroups}
        moreFooter={moreFooter}
      />

      <ContactButton
        locale={locale}
        currentUserName={currentUserName}
        currentUserEmail={currentUserEmail}
      />
      <NavigationOptimizer hrefs={navHrefs} />
      <ActivityIndicator stillWorking={messages.shell.stillWorking} />
      <SessionExpiryRedirect />
    </div>
    </NavBadgeProvider>
  );
}
