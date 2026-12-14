import { InvestmentRankingTool } from "@/components/investment-ranking-tool";
import { getI18n } from "@/lib/i18n-server";

/**
 * Which car to buy, ranked. Revenue is the estimate page's, city by
 * city (our own history where we have enough, Turo × 1.17 elsewhere) —
 * this page just keeps subtracting until what is left is a return
 * rather than a revenue.
 *
 * Nothing here touches the database; the whole ranking is computed in
 * the browser from static model files.
 */
export default async function VehicleRoiRankingPage() {
  const { locale, messages } = await getI18n();

  return (
    <InvestmentRankingTool
      locale={locale}
      copy={messages.investmentRanking}
      cityNames={messages.rentalEstimate.cityNames}
      bodyNames={messages.rentalEstimate.bodyNames}
    />
  );
}
