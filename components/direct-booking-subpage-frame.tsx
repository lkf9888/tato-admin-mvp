import {
  DirectBookingHeader,
  DirectBookingLinkTabs,
  DirectBookingPhoneBack,
  DirectBookingPhoneSegments,
  type DirectBookingSection,
} from "@/components/direct-booking-nav";
import { getDirectBookingSummary, getDirectBookingTabBadges } from "@/lib/direct-booking-summary";
import { getMessages, type Locale } from "@/lib/i18n";

/**
 * The page name and tab row on the direct-booking pages that are not
 * /direct-booking itself (the rental website, change requests), so each
 * looks like one more tab of the same page.
 */
export async function DirectBookingSubpageFrame({
  workspaceId,
  locale,
  active,
  phoneTitle,
}: {
  workspaceId: string;
  locale: Locale;
  active: DirectBookingSection;
  /** On a phone, the name shown beside the way back, where the section is not one of the three segments. */
  phoneTitle?: string;
}) {
  const messages = getMessages(locale);
  const directMessages = messages.directBookingPage;
  const [summary, badges] = await Promise.all([
    getDirectBookingSummary(workspaceId),
    getDirectBookingTabBadges(workspaceId),
  ]);

  return (
    <>
      <DirectBookingHeader
        pageName={directMessages.kicker}
        stripeReady={summary.stripeReady}
        stripeMissingLabel={directMessages.stripeMissing}
      />
      {active === "deposits" || active === "site" ? (
        <DirectBookingPhoneSegments
          label={messages.directBookingPhone.segmentsLabel}
          active={active}
          labels={{
            vehicles: directMessages.tabVehicles,
            deposits: messages.directBookingDeposits.tab,
            site: directMessages.tabSite,
          }}
        />
      ) : (
        <DirectBookingPhoneBack
          backLabel={messages.directBookingPhone.back}
          title={
            phoneTitle ??
            {
              vehicles: directMessages.tabVehicles,
              rules: directMessages.tabRules,
              locations: directMessages.tabLocations,
              email: directMessages.tabEmail,
              agreement: messages.directBookingAgreement.tab,
              requests: directMessages.tabRequests,
              deposits: messages.directBookingDeposits.tab,
              pricing: messages.directBookingPricing.tab,
              ads: messages.directBookingAds.tab,
              site: directMessages.tabSite,
            }[active]
          }
        />
      )}
      <DirectBookingLinkTabs
        label={directMessages.tabsLabel}
        active={active}
        items={[
          { key: "vehicles", label: directMessages.tabVehicles, badge: badges.vehicleCount },
          { key: "rules", label: directMessages.tabRules },
          { key: "locations", label: directMessages.tabLocations, badge: badges.locationCount },
          {
            key: "email",
            label: directMessages.tabEmail,
            badge: badges.emailEnabled ? directMessages.emailOn : directMessages.emailOff,
          },
          {
            key: "agreement",
            label: messages.directBookingAgreement.tab,
            badge: badges.agreementCustom
              ? messages.directBookingAgreement.tabCustom
              : messages.directBookingAgreement.tabDefault,
          },
          {
            key: "requests",
            label: directMessages.tabRequests,
            badge: badges.pendingRequests || null,
          },
          {
            key: "deposits",
            label: messages.directBookingDeposits.tab,
            badge: badges.heldDeposits || null,
          },
          { key: "pricing", label: messages.directBookingPricing.tab },
          { key: "ads", label: messages.directBookingAds.tab },
          {
            key: "site",
            label: directMessages.tabSite,
            badge: directMessages.siteStateLabels[badges.siteState],
          },
        ]}
      />
    </>
  );
}
