/**
 * Strings for the valuation pages under /vehicle-roi: the fleet table
 * (`valuation`), the income estimator (`rentalEstimate`), and — in its
 * own file — the purchase ranking.
 *
 * `valuation` lives here rather than in a file of its own so the merged
 * page needs nothing appended to `lib/i18n.ts`, which belongs to the
 * base session; this module is already spread into every locale.
 *
 * Every value here is a plain string — no getters — because the whole
 * block is handed to a client component, and function values do not
 * survive the RSC boundary (see the note in `contact.ts`). Anything
 * that needs a number substituted uses a `{token}` placeholder and is
 * filled in on the client by `fill()`.
 */
export const rentalEstimateMessages = {
  en: {
    valuation: {
      title: "Vehicle returns",
      tabFleet: "Fleet",
      tabEstimate: "Rental estimate",
      tabRanking: "Which car to buy",

      statMonth: "Fleet this month",
      statPerKm: "Fleet per km",
      statPerKmDistance: "{km} km tracked",
      statPerKmNoDistance: "No distance data yet",
      statPriced: "Purchase price entered",

      searchPlaceholder: "Search plate, nickname, make, model, year or owner",
      searchCount: "{shown} of {total}",
      searchEmpty: "No vehicle matches “{query}”.",
      empty: "No vehicles to analyse yet.",

      colVehicle: "Vehicle",
      colTrend: "Last 6 months",
      colMonth: "This month",
      colTtm: "12 mo",
      colPerKm: "Per km",
      colDistance: "Km",
      colRoi: "Return",
      colPrice: "Price",
      unassignedOwner: "Unassigned",
      phoneSixMonths: "last 6 mo",
      phoneSearch: "Search car or owner",
      phoneSortLabel: "Sort",
      phoneMonthly: "By month",
      pricePlaceholder: "Add price",
      priceSave: "Save",
      priceSaving: "Saving…",
      roiNeedsPrice: "Add a purchase price to see the annual return.",
      footnote:
        "Net of Turo's cut. Per-km uses only trips that carried an odometer reading; annual return is the last twelve months over purchase price.",
    },
    rentalEstimate: {
      changeCar: "Change",
      cityLabel: "City",
      cityNames: {
        vancouver: "Vancouver",
        calgary: "Calgary",
        edmonton: "Edmonton",
        toronto: "Toronto",
        mississauga: "Mississauga",
        markham: "Markham",
        ottawa: "Ottawa",
        "montr-al": "Montréal",
        laval: "Laval",
        "quebec-city": "Quebec City",
        halifax: "Halifax",
        "st-john-s": "St. John's",
      },
      bodyNames: {
        "Box truck": "box truck",
        "Cargo van": "cargo van",
        "Compact SUV": "compact SUV",
        Convertible: "convertible",
        Coupe: "coupe",
        Hatchback: "hatchback",
        "Large SUV": "large SUV",
        "Midsize SUV": "midsize SUV",
        Minivan: "minivan",
        "Passenger van": "passenger van",
        "Pickup truck": "pickup",
        Sedan: "sedan",
        "Sedan (Deluxe)": "premium sedan",
        "Sedan (Super Deluxe)": "luxury sedan",
      },
      makeLabel: "Make",
      modelLabel: "Model",
      yearLabel: "Year",
      makePlaceholder: "Select a make",
      modelPlaceholder: "Select a model",
      modelNeedsMake: "Pick a make first",
      yearHint: "Turo Canada lists cars up to 12 years old — {oldest} and newer.",

      emptyTitle: "Choose a car to see the numbers",
      emptyCopy:
        "Twelve Canadian cities. In Vancouver, models we run are priced from our own trips; everything else comes from Turo's own figures for the city.",
      noDataTitle: "No figures for this car in {city}",
      noDataCopy:
        "Turo publishes nothing for a {model} or its body type in {city} for this year, and we have not run one there. Try a nearby year or another city.",

      headlineLabel: "Projected first-year earnings",
      headlineRange: "Typically {low} – {high}",
      grossLabel: "Turo gross",
      netLabel: "You keep",
      commissionLabel: "TATO management share",
      commissionHint:
        "Drag to match the terms you're being offered. Your share is what lands with you before your own costs — insurance, financing, maintenance, depreciation.",
      parkingLabel: "Parking fee charged to the owner",
      parkingPerMonth: "/ month",
      parkingHint:
        "A flat monthly fee for parking the car, taken off what you keep every month. Leave it at 0 if there is none.",
      parkingSummary: "Parking {amount}/mo",

      chartTitle: "Projected monthly income",
      chartHint: "Bars are Turo gross. The darker section is your share.",

      statPeak: "Best month",
      statTrough: "Slowest month",
      statAverage: "Monthly average",
      statValue: "Estimated car value",
      statPeakRatio: "{ratio}× the slowest month",

      evidenceDirectTitle: "We run this model",
      evidenceDirect:
        "This estimate is anchored on {months} months of our own operating history for the {model}, on top of the fleet-wide pattern.",
      evidenceSegmentTitle: "Estimated from comparable cars",
      evidenceSegment:
        "We haven't run a {model} ourselves. The estimate comes from how cars of its value and body style perform across our fleet — the relationship that predicts held-out cars within 20% for {within} of them.",
      evidenceExtrapolated:
        "This car sits outside the value range we have operated, so treat the figure as a rough indication rather than a quote.",
      evidenceTuroModelTitle: "From Turo's figures for {city}",
      evidenceTuroModel:
        "Turo's own data for {city} puts a {model} ({years}) at {perDay} a booked day, and a {body} there is booked about {days} days a month.",
      evidenceTuroCategoryTitle: "From Turo's average for the body type",
      evidenceTuroCategory:
        "Turo publishes no figure for a {model} in {city}, so this uses its average for a {year} {body} there: {perDay} a booked day, about {days} days a month.",
      evidenceThinOwn:
        "We have run this model for only {months} months — not enough to outweigh Turo's figure.",
      evidenceSeason:
        "Turo has no month-by-month data, so the months follow the seasonal pattern of our own Vancouver trips.",
      evidenceSeasonElsewhere:
        "Turo has no month-by-month data, so the months follow the seasonal pattern of our own Vancouver trips; {city}'s season may differ.",
      evidenceNotCatalogued: "Not in our catalogue, so no value estimate is shown.",
      evidenceUplift:
        "Raised ×{uplift} for TATO management: on the models we have run for {min}+ months, our cars earn a median {pct}% more than Turo's city average.",

      methodTitle: "How this is calculated",
      methodToggleOpen: "Show the method",
      methodToggleClose: "Hide the method",
      methodBasis:
        "Built from {trips} completed Turo trips across {vehicles} cars and {models} models, {from} to {to}, every one of them rented in Metro Vancouver.",
      methodPoint1Title: "Value sets the level — but weakly",
      methodPoint1:
        "Monthly earnings rise with what a car is worth at an elasticity of 0.42: double the value and earnings rise about 34%, not 100%. This is why inexpensive vans and pickups return more per dollar invested than luxury SUVs.",
      methodPoint2Title: "Body style shifts it again",
      methodPoint2:
        "At equal value, minivans and pickups earn about 9% above the fleet line, while luxury sedans come in 11% below it and EVs 17% below.",
      methodPoint3Title: "Vancouver's season is the biggest single factor",
      methodPoint3:
        "July and August run about 1.9× an average month; November runs about half of one. The same shape repeated in 2024, 2025 and 2026, which is why a single annual figure misleads and this page draws twelve bars.",
      methodPoint4Title: "Accuracy",
      methodPoint4:
        "Holding out one car at a time and predicting it from the rest: median error on the first-year total is {error}, and {within} of cars land within 20%. Individual months swing wider — one booking moves one month a lot.",
      methodPoint5Title: "Turo's figures fill the gaps",
      methodPoint5:
        "Our own history decides only for models we have run for at least {min} months, and only in Vancouver. Everything else — models we have not run, and every other city — uses Turo's Carculator data (fetched {fetched}): what that model earns per booked day in that city, times the days a car of its body type is actually booked there each month, raised ×{uplift} because our managed cars earn that much more than Turo's city average on the models we run. Where Turo has nothing for a car in Vancouver, our own model still gives the figure, however few months it rests on.",

      assumptionsTitle: "What the estimate assumes",
      assumption1: "The car is listed and available essentially full-time, managed by TATO.",
      assumption2:
        "Pricing follows the dynamic rates we run today, including airport delivery where it applies.",
      assumption3:
        "Figures are in Canadian dollars. The gross is rental income before anything comes off; what you keep takes off only the management share and any parking fee set for this estimate — not insurance, financing, maintenance, cleaning, depreciation or tax.",
      assumption4:
        "Past performance is not a promise. Demand, competition and platform terms all move.",

      downloadAction: "Download PDF",
      downloadingAction: "Building PDF…",
      downloadFailed: "Could not build the PDF. Try again.",
      reportTitle: "Rental income estimate",
      reportVehicleValue: "Estimated value",
      reportGeneratedAt: "Prepared {date}",
      reportEvidenceDirect:
        "Anchored on {months} months of our own operating history for this model.",
      reportEvidenceSegment:
        "Estimated from how cars of this value and body style perform across our fleet.",
      reportBasis:
        "Built from {trips} completed Turo trips across {vehicles} cars, {from} to {to}, all rented in Metro Vancouver. Holding out one car at a time, the median error on the first-year total is {error}.",
      reportBasisTuro:
        "From Turo's Carculator data for {city}, fetched {fetched}: host earnings per booked day, August 2025 to August 2026, and days booked per month in 2025, raised ×{uplift} for TATO management.",
    },
  },
  zh: {
    valuation: {
      title: "车辆投资回报",
      tabFleet: "车队表现",
      tabEstimate: "租金预估",
      tabRanking: "买车排名",

      statMonth: "本月车队收益",
      statPerKm: "车队每公里收益",
      statPerKmDistance: "已统计 {km} 公里",
      statPerKmNoDistance: "暂无行驶距离数据",
      statPriced: "已填购车价",

      searchPlaceholder: "搜索车牌、昵称、品牌、车型、年份或车主",
      searchCount: "{shown} / {total}",
      searchEmpty: "没有匹配「{query}」的车辆。",
      empty: "目前还没有可分析的车辆。",

      colVehicle: "车辆",
      colTrend: "近 6 个月",
      colMonth: "本月",
      colTtm: "近 12 个月",
      colPerKm: "每公里",
      colDistance: "里程",
      colRoi: "年化回报",
      colPrice: "购车价",
      unassignedOwner: "未分配",
      phoneSixMonths: "近 6 个月",
      phoneSearch: "搜索车辆或车主",
      phoneSortLabel: "排序",
      phoneMonthly: "逐月收益",
      pricePlaceholder: "填写价格",
      priceSave: "保存",
      priceSaving: "保存中…",
      roiNeedsPrice: "填写购车价后才能计算年化回报。",
      footnote:
        "金额为扣除 Turo 分成后的净收益。每公里收益只计有里程表读数的订单；年化回报 = 近 12 个月净收益 ÷ 购车价。",
    },
    rentalEstimate: {
      changeCar: "更改",
      cityLabel: "城市",
      cityNames: {
        vancouver: "温哥华",
        calgary: "卡尔加里",
        edmonton: "埃德蒙顿",
        toronto: "多伦多",
        mississauga: "密西沙加",
        markham: "万锦",
        ottawa: "渥太华",
        "montr-al": "蒙特利尔",
        laval: "拉瓦尔",
        "quebec-city": "魁北克城",
        halifax: "哈利法克斯",
        "st-john-s": "圣约翰斯",
      },
      bodyNames: {
        "Box truck": "厢式货车",
        "Cargo van": "货运厢式车",
        "Compact SUV": "紧凑型 SUV",
        Convertible: "敞篷车",
        Coupe: "双门跑车",
        Hatchback: "两厢车",
        "Large SUV": "大型 SUV",
        "Midsize SUV": "中型 SUV",
        Minivan: "MPV",
        "Passenger van": "客运面包车",
        "Pickup truck": "皮卡",
        Sedan: "轿车",
        "Sedan (Deluxe)": "中高端轿车",
        "Sedan (Super Deluxe)": "豪华轿车",
      },
      makeLabel: "品牌",
      modelLabel: "车型",
      yearLabel: "年份",
      makePlaceholder: "选择品牌",
      modelPlaceholder: "选择车型",
      modelNeedsMake: "请先选择品牌",
      yearHint: "Turo 加拿大只接受车龄 12 年以内的车，即 {oldest} 年及以后。",

      emptyTitle: "选择车型后显示预估结果",
      emptyCopy:
        "覆盖加拿大 12 个城市。温哥华我们运营过的车型按自己的订单数据预估，其余按 Turo 公布的该城市数据。",
      noDataTitle: "{city}暂无这款车的数据",
      noDataCopy: "Turo 没有公布{city}这一年款 {model} 或同类车身的数据，我们在那里也没有运营过。可以换个相近年份或城市试试。",

      headlineLabel: "预计第一年收入",
      headlineRange: "通常在 {low} – {high} 之间",
      grossLabel: "Turo 平台总收入",
      netLabel: "车主到手",
      commissionLabel: "TATO 管理分成",
      commissionHint:
        "拖动以匹配你拿到的合作条件。「车主到手」是打给你的金额，尚未扣除你自己的成本——保险、贷款、保养、折旧。",
      parkingLabel: "向车主收取的停车费",
      parkingPerMonth: "/ 月",
      parkingHint: "每月固定收取的停车费，每个月从「车主到手」中扣除。没有就填 0。",
      parkingSummary: "停车费 {amount}/月",

      chartTitle: "未来 12 个月月度收入预估",
      chartHint: "柱高为 Turo 平台总收入，深色部分为车主到手。",

      statPeak: "旺季月份",
      statTrough: "淡季月份",
      statAverage: "月均收入",
      statValue: "车辆估值",
      statPeakRatio: "是淡季的 {ratio} 倍",

      evidenceDirectTitle: "这款车我们在运营",
      evidenceDirect:
        "该预估基于我们自己运营 {model} 的 {months} 个「车-月」实际数据，并结合全车队规律校准。",
      evidenceSegmentTitle: "由同类车型推算",
      evidenceSegment:
        "我们没有运营过 {model}。该预估来自同等价值、同类车身的车辆在我们车队中的表现规律——这套规律在留一验证中，{within} 的车年度误差在 20% 以内。",
      evidenceExtrapolated: "这款车的价值超出我们实际运营过的区间，结果仅供参考，不构成报价。",
      evidenceTuroModelTitle: "来自 Turo 的{city}数据",
      evidenceTuroModel:
        "Turo 公布的{city}数据：{model}（{years} 年款）每个出租日收入 {perDay}，当地{body}每月大约租出 {days} 天。",
      evidenceTuroCategoryTitle: "来自 Turo 的同类车身平均",
      evidenceTuroCategory:
        "Turo 没有公布{city}的 {model} 数据，这里用当地 {year} 年款{body}的平均值：每个出租日 {perDay}，每月大约租出 {days} 天。",
      evidenceThinOwn: "这款车我们只运营过 {months} 个「车-月」，数据不够，以 Turo 的数字为准。",
      evidenceSeason: "Turo 没有逐月数据，月度分布沿用我们自己温哥华订单的季节规律。",
      evidenceSeasonElsewhere:
        "Turo 没有逐月数据，月度分布沿用我们自己温哥华订单的季节规律；{city}的淡旺季可能不同。",
      evidenceNotCatalogued: "这款车不在我们的车型目录里，所以不显示车辆估值。",
      evidenceUplift:
        "已按 TATO 托管实测加成 ×{uplift}：在我们运营满 {min} 个「车-月」的车型上，我们的收入中位数比 Turo 城市平均高 {pct}%。",

      methodTitle: "预估方法",
      methodToggleOpen: "查看计算方法",
      methodToggleClose: "收起计算方法",
      methodBasis:
        "基于 {trips} 笔已完成的 Turo 订单，覆盖 {vehicles} 台车、{models} 款车型，时间跨度 {from} 至 {to}，全部为大温地区实际出租记录。",
      methodPoint1Title: "车辆价值决定基准，但影响远小于直觉",
      methodPoint1:
        "月收入随车辆价值上升的弹性系数为 0.42：车价翻倍，收入只增加约 34%，而不是翻倍。这就是为什么便宜的 MPV 和皮卡的投资回报率高于豪华 SUV。",
      methodPoint2Title: "车身类型再做一次修正",
      methodPoint2:
        "在同等价值下，MPV 和皮卡比车队基准线高约 9%，豪华轿车低 11%，电动车低 17%。",
      methodPoint3Title: "温哥华的季节性是最大的单一变量",
      methodPoint3:
        "7、8 月约为平均月份的 1.9 倍，11 月只有一半左右。这个形状在 2024、2025、2026 三年完全重复出现——所以只给一个年度数字会误导，这个页面画 12 根柱子。",
      methodPoint4Title: "准确度",
      methodPoint4:
        "采用留一交叉验证（每次剔除一台车，用其余车辆预测它）：第一年总收入的中位误差为 {error}，{within} 的车落在 20% 误差以内。单个月份波动更大——一笔长租就能显著改变某个月。",
      methodPoint5Title: "其余由 Turo 的数据补上",
      methodPoint5:
        "只有在温哥华、且我们运营满 {min} 个「车-月」的车型，才以自己的历史为准。其余——没运营过的车型，以及其他所有城市——用 Turo Carculator 的数据（{fetched} 获取）：该车型在该城市每个出租日的收入，乘以同类车身在当地每月实际租出的天数，再按 TATO 托管实测加成 ×{uplift}（我们运营的车型比 Turo 城市平均高这么多）。温哥华的车如果 Turo 没有任何数据，仍按我们自己的模型预估，不论运营月数多少。",

      assumptionsTitle: "预估的前提假设",
      assumption1: "车辆由 TATO 托管，基本全时段上架可租。",
      assumption2: "定价采用我们目前实际执行的动态价格策略，含适用情况下的机场送取车。",
      assumption3:
        "金额以加元计。总收入未扣除任何费用；「车主到手」只扣除本次预估设置的管理分成和停车费，未扣除保险、贷款、保养、清洁、折旧与税费。",
      assumption4: "历史表现不构成承诺。市场需求、同行竞争和平台政策都会变化。",

      downloadAction: "下载 PDF 报告",
      downloadingAction: "正在生成…",
      downloadFailed: "PDF 生成失败，请重试。",
      reportTitle: "车辆租金收入预估",
      reportVehicleValue: "车辆估值",
      reportGeneratedAt: "生成于 {date}",
      reportEvidenceDirect: "该预估基于我们自己运营这款车型的 {months} 个「车-月」实际数据。",
      reportEvidenceSegment: "该预估来自同等价值、同类车身的车辆在我们车队中的表现规律。",
      reportBasis:
        "基于 {trips} 笔已完成的 Turo 订单，覆盖 {vehicles} 台车，时间跨度 {from} 至 {to}，全部为大温地区实际出租记录。采用留一交叉验证，第一年总收入的中位误差为 {error}。",
      reportBasisTuro:
        "来自 Turo Carculator 的{city}数据（{fetched} 获取）：2025 年 8 月至 2026 年 8 月车主每个出租日的收入，以及 2025 年每月租出天数；已按 TATO 托管实测加成 ×{uplift}。",
    },
  },
} as const;
