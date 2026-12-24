/**
 * Strings for /investment-ranking. Plain strings only — the whole block
 * crosses into a client component, and function values do not survive
 * that boundary. `{token}` placeholders are filled on the client.
 */
export const investmentRankingMessages = {
  en: {
    investmentRanking: {
      filtersToggle: "Filters and assumptions",
      cityLabel: "City",
      cityHintHome: "Our own history for models we have run 10+ months; Turo's figures for the rest.",
      cityHintAway: "Turo's figures for this city, raised for TATO management.",
      budgetLabel: "Budget",
      budgetHint: "Used for the “how many” and total-return columns.",
      perspectiveLabel: "Whose return",
      perspectiveTato: "TATO buys the car",
      perspectiveOwner: "An owner partners with us",
      commissionLabel: "Management share",
      sortLabel: "Rank by",
      sortTotalRoi: "Total ROI",
      sortCashYield: "Cash yield",
      sortNetCash: "Annual net cash",
      sortBudgetReturn: "Return on the whole budget",
      priceRangeLabel: "Price range",
      minPrice: "Min",
      maxPrice: "Max",

      assumptionsToggle: "Cost assumptions",
      insuranceLabel: "Insurance / year",
      parkingLabel: "Parking / year",
      licensingLabel: "Licensing / year",
      assumptionsNote:
        "Per-car costs, so they weigh on cheap cars hardest. They are the reason the ranking does not simply say “buy the cheapest thing that still lists” — set them to what you actually pay.",
      resetAssumptions: "Reset to defaults",

      colRank: "#",
      colVehicle: "Vehicle",
      colPrice: "Price",
      colRevenue: "Revenue",
      colCosts: "Running costs",
      colNet: "Net cash",
      colRoi: "Total ROI",
      colRange: "Worst – best",
      colUnits: "Cars",
      colBudgetReturn: "Budget return",

      detailTitle: "How this number is built",
      detailRevenue: "Gross Turo revenue",
      detailCommission: "Less management share",
      detailMaintenance: "Scheduled maintenance",
      detailRepairs: "Expected repairs",
      detailFixed: "Insurance, parking, licensing",
      detailNetCash: "Annual net cash",
      detailDepreciation: "Depreciation",
      detailTotal: "Total annual return",
      detailKm: "Expected distance",
      detailPayback: "Payback on purchase price",
      detailPaybackYears: "{years} years",
      detailPaybackNever: "Never at this rate",
      detailPriceLabel: "Purchase price",
      detailPriceHint:
        "Modelled from age, brand and original list price. Paste what the car actually costs — the ranking is more sensitive to this than to anything else on the page.",
      detailPriceReset: "Use modelled price",
      detailEvidenceDirect: "We have run this model: {months} months of history.",
      detailEvidenceSegment: "No history for this model; estimated from comparable cars.",
      detailEvidenceTuroModel:
        "Revenue from Turo's figures for this model ({years}): {perDay} a booked day, about {days} days a month for a {body}, raised ×{uplift} for TATO management.",
      detailEvidenceTuroCategory:
        "Turo has no figure for this model here, so revenue uses its average for a {years} {body}: {perDay} a booked day, about {days} days a month, raised ×{uplift} for TATO management.",
      detailEvidenceThinOwn: "We have run it only {months} months — not enough to outweigh Turo.",
      turoBadge: "Turo",
      turoBadgeTitle: "Revenue from Turo's city figures × the TATO uplift",

      summaryScored:
        "{city}: {scored} model-years scored. {positive} return a profit as expected; {robust} still do in the worst case.",
      emptyTitle: "Nothing matches those filters",
      emptyCopy: "Widen the price range or raise the budget.",
      searchPlaceholder: "Search make, model or year",
      searchCount: "{count} matches",
      searchTruncated: "Showing the top {shown} of {count}. Add a word to narrow it.",
      searchEmpty: "No model-year matches “{query}” within the current filters.",

      cautionTitle: "Read this before acting on the ranking",
      cautionSource:
        "Revenue follows the rent estimate: in Vancouver, a model we have run for {min}+ months uses our own history; every other model, and every other city, uses Turo's published figures (fetched {fetched}) × {uplift} — our cars earn that much more than Turo's city average. Annual revenue = earnings per booked day × the days Turo measured a car of that body type is booked in the city × 12.",
      cautionTuroOnly:
        "Models we have no purchase price for are not ranked — price and running costs come from our catalogue. The rent estimate still shows their income.",
      caution1:
        "Purchase prices are modelled, not quoted. They are the denominator of every number here — check a real price before buying.",
      caution2:
        "Repair costs come from published brand averages, not from our own invoices. They are the widest source of error, and the worst case is the one to plan against.",
      caution3:
        "Revenue assumes the car is managed by us and available essentially full-time, priced the way we price today.",
      caution4:
        "Buying several cheap cars beats one expensive one on paper. The page charges each car its own insurance and parking, but not your time.",
    },
  },
  zh: {
    investmentRanking: {
      filtersToggle: "筛选与假设",
      cityLabel: "城市",
      cityHintHome: "运营满 10 个「车-月」的车型用我们自己的数据，其余用 Turo 数据。",
      cityHintAway: "用 Turo 公布的当地数据，并按 TATO 托管加成。",
      budgetLabel: "预算",
      budgetHint: "用于计算「可买台数」和「预算总回报」。",
      perspectiveLabel: "算谁的回报",
      perspectiveTato: "TATO 自己买车",
      perspectiveOwner: "车主与我们合作",
      commissionLabel: "管理分成",
      sortLabel: "排序依据",
      sortTotalRoi: "总回报率",
      sortCashYield: "现金回报率",
      sortNetCash: "年净现金",
      sortBudgetReturn: "整个预算的总回报",
      priceRangeLabel: "车价区间",
      minPrice: "最低",
      maxPrice: "最高",

      assumptionsToggle: "成本假设",
      insuranceLabel: "保险 / 年",
      parkingLabel: "停车 / 年",
      licensingLabel: "牌照等 / 年",
      assumptionsNote:
        "这些是每台车的固定成本，对便宜车的压力最大。正因为有它们，排名才不会退化成「无脑买最便宜的车」——请改成你实际支付的金额。",
      resetAssumptions: "恢复默认值",

      colRank: "#",
      colVehicle: "车型",
      colPrice: "车价",
      colRevenue: "年收入",
      colCosts: "运营成本",
      colNet: "年净现金",
      colRoi: "总回报率",
      colRange: "最坏 – 最好",
      colUnits: "台数",
      colBudgetReturn: "预算总回报",

      detailTitle: "这个数字是怎么算出来的",
      detailRevenue: "Turo 总收入",
      detailCommission: "减去管理分成",
      detailMaintenance: "常规保养",
      detailRepairs: "预期维修",
      detailFixed: "保险、停车、牌照",
      detailNetCash: "年净现金",
      detailDepreciation: "折旧",
      detailTotal: "年度总回报",
      detailKm: "预计行驶里程",
      detailPayback: "回本周期",
      detailPaybackYears: "{years} 年",
      detailPaybackNever: "按此速度无法回本",
      detailPriceLabel: "购车价",
      detailPriceHint:
        "由车龄、品牌和原始厂商指导价推算。建议填入你实际看到的报价——整个排名对这个数字的敏感度高于页面上任何其他输入。",
      detailPriceReset: "改用模型估值",
      detailEvidenceDirect: "这款车我们在运营：{months} 个「车-月」实际数据。",
      detailEvidenceSegment: "我们没运营过这款车，由同类车型推算。",
      detailEvidenceTuroModel:
        "收入来自 Turo 公布的这款车（{years} 年款）数据：每个出租日 {perDay}，当地{body}每月约租出 {days} 天，并按 TATO 托管加成 ×{uplift}。",
      detailEvidenceTuroCategory:
        "Turo 没有这款车在当地的数据，收入用当地 {years} 年款{body}的平均值：每个出租日 {perDay}，每月约租出 {days} 天，并按 TATO 托管加成 ×{uplift}。",
      detailEvidenceThinOwn: "我们只运营过 {months} 个「车-月」，数据不够，以 Turo 为准。",
      turoBadge: "Turo",
      turoBadgeTitle: "收入来自 Turo 当地数据 × TATO 托管加成",

      summaryScored:
        "{city}：已评分 {scored} 个「车型+年份」组合。{positive} 个期望回报为正，其中 {robust} 个在最坏情况下仍为正。",
      emptyTitle: "没有符合筛选条件的车型",
      emptyCopy: "放宽车价区间或提高预算。",
      searchPlaceholder: "搜索品牌、车型或年份",
      searchCount: "{count} 个匹配",
      searchTruncated: "显示排名最靠前的 {shown} 个，共 {count} 个。再加一个词可以缩小范围。",
      searchEmpty: "当前筛选条件下没有匹配「{query}」的车型年份。",

      cautionTitle: "看排名之前，先看这几条",
      cautionSource:
        "收入和租金预估页同一套规则：温哥华运营满 {min} 个「车-月」的车型用我们自己的历史数据；其余车型和其他城市用 Turo 公布的数据（{fetched} 抓取）× {uplift}——我们托管的车比 Turo 城市平均多赚这么多。年收入 = 每个出租日收入 × Turo 实测的当地同类车身每月出租天数 × 12。",
      cautionTuroOnly:
        "没有车价数据的车型不参与排名——车价和运营成本都来自我们的车型目录。这些车型的收入仍可在「租金预估」里查看。",
      caution1:
        "车价是模型推算的，不是真实报价。它是所有数字的分母——买车前务必核对实际成交价。",
      caution2:
        "维修成本来自公开的品牌平均值，不是我们自己的维修单据。这是误差最大的一项，做决策请按「最坏情况」那一列考虑。",
      caution3: "收入假设车辆由我们托管、基本全时段可租，并采用我们目前的定价策略。",
      caution4:
        "账面上买几台便宜车一定胜过买一台贵车。页面已经给每台车计入了各自的保险和停车，但没有计入你的时间和精力。",
    },
  },
} as const;
