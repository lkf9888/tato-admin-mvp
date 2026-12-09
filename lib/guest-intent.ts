/**
 * What a guest's message is asking about, by rule -- no model call.
 *
 * Drafting used to find past answers by shared words alone, which fails
 * where it matters: a short follow-up ("and the km?"), a paraphrase
 * ("where do I leave it" vs "return spot"), and any Chinese. Naming the
 * topic first, then matching on it, makes "mileage" find the host's
 * mileage answers however the guest put it. Rules, not a classifier:
 * this runs over every stored past question on every draft.
 *
 * Car-rental topics, after HostHub's lib/guest-intent.ts (stays). A
 * message can raise several; one that matches none is simply untopical
 * and retrieval falls back to shared words.
 */

export const GUEST_TOPICS = [
  "pickup_time",
  "early_pickup",
  "pickup_location",
  "access",
  "delivery",
  "return",
  "late_return",
  "extension",
  "mileage",
  "fuel_charging",
  "tolls_tickets",
  "deposit_payment",
  "cleaning_fees",
  "insurance",
  "extra_driver",
  "car_features",
  "issue",
  "cancellation",
  "price",
  "availability",
] as const;

export type GuestTopic = (typeof GUEST_TOPICS)[number];

const RULES: Array<{ topic: GuestTopic; pattern: RegExp }> = [
  {
    topic: "early_pickup",
    pattern: /(pick ?(it )?up|get the car|collect) (it )?(early|earlier|sooner|before)|early pick ?up|earlier (pick ?up|start)|start (the trip )?(early|earlier)|提前(取车|拿车|开始)|早(点)?(取车|拿车)/i,
  },
  {
    topic: "pickup_time",
    pattern: /what time.{0,25}(pick ?up|get the car|collect|start)|when (can|could|do|should) (i|we) (pick|get|collect)|pick ?up time|几点(可以)?(取车|拿车)|取车时间|什么时候(可以)?(取|拿)车/i,
  },
  {
    topic: "pickup_location",
    pattern: /where (is|are|do|can|should) (the car|it|i|we)|address|location|which (level|floor|parkade|garage|spot|stall)|parking (spot|stall|lot|level)|parkade|find the car|地址|在哪(里|儿)?|哪(一)?层|车位|停车场|找不到(车)?/i,
  },
  {
    topic: "access",
    pattern: /lock ?box|key ?(box|fob)?\b|keys\b|(?<!promo |discount |coupon |postal |zip |referral )\bcode\b|unlock|lock (the car|it)|remote unlock|turo go|connected car|can'?t (open|get in|start)|locked out|钥匙|密码|开锁|解锁|锁车|打不开|进不去/i,
  },
  {
    topic: "delivery",
    pattern: /deliver|delivery|drop (it )?off (at|to) (my|the|our)|bring (it|the car) to|airport|\byvr\b|terminal|hotel|送车|接机|机场|送到/i,
  },
  {
    topic: "late_return",
    pattern: /(return|bring (it )?back|drop (it )?off)[^.?!]{0,25}\b(late|later)\b|late return|be late|running late|traffic|delayed|晚(点)?还|迟(到|还)|晚到|堵车/i,
  },
  {
    topic: "return",
    pattern: /return (the car|it|location|spot)|where (do|should|can) (i|we) (return|leave|drop|park)|drop (it |the car )?off|bring (it |the car )?back|when (do|should) (i|we) return|还车|放(哪|在哪)|停(哪|在哪)/i,
  },
  {
    topic: "extension",
    pattern: /extend|extension|(one|another|an extra|a few|more) (day|days|night|hours?)|keep (the car|it) (longer|until|for)|延(长|期)|续(租|订)|多(租|用)(一|几)?(天|小时)/i,
  },
  {
    topic: "mileage",
    pattern: /mileage|\bkm\b|kilomet|\bmiles?\b|distance (limit|included|allowance)|odometer|里程|公里|超里程/i,
  },
  {
    topic: "fuel_charging",
    pattern: /\bgas\b|fuel|petrol|refuel|full tank|\btank\b|charging|charger|supercharg|recharge|charge (the car|it|the battery|up)|battery|\bev\b|plug|\brange\b|加油|油(箱|量)|充电|电量|续航/i,
  },
  {
    topic: "tolls_tickets",
    pattern: /toll|parking ticket|ticket|fine\b|speed(ing)? camera|red light|violation|过路费|罚单|罚款|超速|违章/i,
  },
  {
    topic: "deposit_payment",
    pattern: /deposit|hold\b|refund|charge(d)? (me|my card)|payment|pay\b|invoice|reimburse|receipt|押金|退款|扣款|付款|收据|报销/i,
  },
  {
    topic: "cleaning_fees",
    pattern: /clean(ing|ed)?\b|dirty|wash|vacuum|smok(e|ing)|smell|sand|pet hair|dog|cat|pets?\b|清洁|洗车|脏|吸烟|异味|宠物|狗|猫/i,
  },
  {
    topic: "insurance",
    pattern: /insurance|coverage|protection plan|icbc|liabilit|collision|保险|保障/i,
  },
  {
    topic: "extra_driver",
    pattern: /(add|another|second|extra|additional) driver|my (wife|husband|partner|friend|son|daughter) (drive|driving)|can (he|she|they|someone else) drive|加(一个)?(司机|驾驶员)|别人开|朋友开|换人开/i,
  },
  {
    topic: "car_features",
    pattern: /car ?seat|booster|child seat|bike rack|roof (box|rack)|ski|snow tire|winter tire|chains|apple carplay|android auto|bluetooth|usb|aux|trunk|cargo|seats? (fold|down)|how many (seats|people|passengers)|third row|儿童座椅|安全座椅|雪胎|冬胎|行李架|后备箱|座位|几座/i,
  },
  {
    topic: "issue",
    pattern: /warning light|check engine|flat|tire pressure|won'?t start|doesn'?t start|not working|broken|accident|crash|scratch|dent|damage|noise|leak|stuck|tow|emergency|problem|issue\b|故障|坏了|爆胎|胎压|亮灯|事故|撞|刮|凹|损坏|打不着|启动不了|问题|紧急/i,
  },
  {
    topic: "cancellation",
    pattern: /cancel(l?ation|led|ling)?\b|change (my|our|the) (date|dates|booking|trip|reservation)|modify (my|our|the)|reschedul|postpone|取消|改期|改(日期|时间)|退订/i,
  },
  {
    topic: "price",
    pattern: /discount|how much|price|cost|\brate\b|cheaper|deal|weekly|monthly|long[- ]?term|best price|优惠|折扣|便宜|多少钱|价格|月租|长租|周租|报价/i,
  },
  {
    topic: "availability",
    pattern: /availab|is it (still )?free|book(ing)? (for|from|the)|interested in (booking|renting)|can i book|有空|能(不能)?订|可以订|想(租|订)/i,
  },
];

/** The topics a message raises, in the order the rules are listed. */
export function detectTopics(text: string | null | undefined): GuestTopic[] {
  const source = (text ?? "").trim();
  if (!source) return [];
  const found = RULES.filter((rule) => rule.pattern.test(source)).map((rule) => rule.topic);
  // "Drop it off at my hotel" asks for a delivery; "drop it off at the
  // airport" is where to return it.
  const toGuest = /\b(?:my|our)\s+(?:hotel|home|place|house|address|apartment|condo|office)\b|\bhotel\b|酒店|送到家|到我家/i.test(source);
  // A late return is not also the general return question, nor an
  // early pickup the general pickup time: the answers differ.
  return found.filter(
    (topic) =>
      !(topic === "return" && found.includes("late_return")) &&
      !(topic === "pickup_time" && found.includes("early_pickup")) &&
      // "Where do I return it?" asks where to return, not where to pick up.
      !(topic === "pickup_location" && found.includes("return") && !/pick|collect|取车|拿车/i.test(source)) &&
      // Returning at the airport is a return, not a delivery.
      !(topic === "delivery" && found.includes("return") && !toGuest && !/deliver|送车|送到/i.test(source)) &&
      !(topic === "return" && found.includes("delivery") && toGuest),
  );
}

/**
 * The topics of the guest's side of an exchange, newest message first.
 * A short follow-up ("and the km?") carries its own topic; "ok what
 * about tomorrow?" carries none, so it inherits the one before it.
 */
export function detectThreadTopics(guestMessagesNewestFirst: string[]): GuestTopic[] {
  for (const message of guestMessagesNewestFirst.slice(0, 3)) {
    const topics = detectTopics(message);
    if (topics.length > 0) return topics;
  }
  return [];
}
