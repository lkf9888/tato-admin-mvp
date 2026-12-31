/**
 * What an AI may answer a guest on its own, decided in code.
 *
 * The model reads the message too, but it can only add reasons to hand a
 * turn to a person, never take one away; and what it writes is checked
 * here against what it was given. Wide on purpose: a turn handed over for
 * nothing costs a minute, a wrong answer costs a guest.
 *
 * No database and no `server-only`: the trial's tests run on it directly.
 */

import { ACCESS_CODE, knownCodesPattern } from "@/lib/guest-reply-rules";
import { TO_FILL } from "@/lib/memory";

export const HANDOFF_REASONS = [
  "money",
  "change",
  "incident",
  "complaint",
  "access",
  "contact",
  "media",
  "unmatched",
  "language",
  "no_answer",
  "conflict",
  "unsure",
  "check",
  "ai_failed",
] as const;
export type HandoffReason = (typeof HANDOFF_REASONS)[number];

/** Charging a car is not charging a guest; the second is looked for first. */
const BATTERY = /\bcharg(?:e|ed|ing)\s+(?:(?:the|my|your|this)\s+)?(?:car|vehicle|battery|tesla|it\b|cable|station|port|level|spot|to\s+\d)|\b(?:full|fully|half|partial|battery) charged?\b|\bchargers?\b|\bcharging\b/gi;
const CHARGED =
  /\b(?:you|they|turo|he|she)(?:'re|'ve| are| have| did)? (?:\w+ ){0,2}charg\w*|\b(?:i|we)(?:'m|'ve|'re)? (?:(?:am|are|be|been|being|got|get|getting|was|were|have|will|just) ){1,3}(?:\w+ )?charged\b|\bcharg\w* (?:me|us|him|her|my (?:card|account|bank)|on my|twice|double|extra|for|fees?|\$|\d+ ?(?:dollars|bucks|cad))/i;

/** Which tyres a car has is a question like any other, and "no problem" is
 *  none. What is wrong with either is said in other words. */
const NO_TROUBLE =
  /\b(?:winter|snow|summer|all[- ]?(?:season|weather)s?|m ?[+&] ?s|3pmsf|studded|mud and snow)[- ](?:rated )?(?:tires?|tyres?)\b|\b(?:tires?|tyres?) (?:are |is )?(?:(?:for )?(?:winter|snow)|all[- ]?(?:season|weather)|m ?[+&] ?s)\b|\b(?:no|not an?|without(?: any)?|never an?) (?:problems?|issues?)\b(?! with)/gi;

const HARD: Array<[HandoffReason, RegExp]> = [
  [
    "money",
    /[$€£]|\b(?:refund\w*|deposit\w*|charge[ds]?|fees?|price[ds]?|pricing|costs?|how much|invoice\w*|receipts?|pay(?:ing|ments?)?|paid|discount\w*|reimburs\w*|bill(?:ed|ing|s)?|dollars?|bucks|cheaper|money|cash|e-?transfer|credit card|coupon|compensat\w*|owe[ds]?|cad|usd|venmo|paypal|zelle|cash ?app|refundable|waiv\w*|promo(?:s|tions?)?|(?:any|special) (?:offers?|deals?)|(?:for|is it) free|free of charge|expensive|cheap)\b|(?:daily|weekly|monthly|hourly|rental) rates?|rent (?:is|cost|price|amount)|钱|錢|退款|押金|费|費|租金|金额|金額|价|價|付款|支付|发票|發票|收据|收據|账单|帳單|折扣|优惠|優惠|赔|賠|报销|報銷|便宜|扣|多收|少收|(?:\d|[一二两兩三四五六七八九十百千]) ?(?:块|塊|元|刀)/i,
  ],
  [
    "change",
    /\b(?:exten(?:d|ds|ded|ding|sion)|cancel\w*|resched\w*|postpone\w*|modif\w*|chang(?:e|ed|es|ing)|swap\w*|switch\w*|earl(?:y|ier)|late|later|delay\w*|longer|instead|another (?:day|week|month|night|hour|car|vehicle|time|location|place)|(?:one|an|extra|more|few|couple(?: of)?|\d+) (?:more |extra )?(?:days?|hours?|nights?|weeks?)|different (?:car|vehicle|time|location|place|day)|deliver\w*|book(?: it)? again|end (?:the|my) trip|keep (?:the car|it)|flights?|plane|lands?|landing|layover|ferry|traffic|not (?:be able to )?make it|(?:don'?t|do not|not going to|won'?t|no longer) (?:need|want|be (?:needing|coming))|chang\w* my mind|bigger|smaller|upgrad\w*|different one|(?:cambi|extend|retras|demor)[a-z]*|(?:other|any other|another) (?:cars?|vehicles?|one)|drivers?(?!'|s'| (?:side|seat|door|licen))|add (?:my|a|an|another|someone|somebody) (?:wife|husband|friend|partner|brother|sister|son|daughter|person|name)|border|(?:need|want|keep|have|like) .{0,30}\b(?:days?|weeks?|nights?|hours?|months?)|mind if|any chance|any way (?:to|i|we)|wondering if|(?:is|would) (?:it|that|this) (?:be )?(?:ok|okay|k|possible|al(?:l )?right|fine|cool|allowed|a problem)|(?:am i|are we|is \w+) allowed)\b|续租|續租|延长|延長|延期|延迟|延遲|推迟|推遲|提前|提早|早点|早點|晚点|晚點|迟到|遲到|取消|改|换车|換車|换一|換一|送车|送車|多租|再租|多一天|晚.{0,4}(?:天|小时|小時|还|還|取|到)|早.{0,4}(?:天|小时|小時|还|還|取|到)|航班|飞机|飛機|延误|延誤|不租|不要了|不想|不用了|不需要|退订|退訂|(?:大|小)一?点|(?:别|其他|另)的?.{0,2}车|(?:朋友|老婆|老公|太太|先生|家人|爸|妈|同事|别人|別人).{0,6}(?:开|開|取|还|還|拿)|驾驶员|駕駛員|驾驶人|駕駛人|司机|司機|出境|过境|過境|边境|邊境/i,
  ],
  [
    "incident",
    /\b(?:flipped|roll(?:ed)? over|rollover|overturn\w*|fire|burn\w*|flood\w*|ditch|airbags?|ambulance|accidents?|crash\w*|collision|collided|hit|damag\w*|scratch\w*|dent(?:s|ed)?|crack\w*|chip(?:s|ped)?|broke|broken|break(?:ing|s)? down|warning|check engine|engine|dashboard light|lights? (?:is |are |came |went )?on|flat|tires?|tyres?|puncture\w*|tow(?:ed|ing)?|insurance|claims?|tickets?|(?:a|the|parking|speeding|got) fines?|fined|tolls?|police|cops?|stuck|stranded|dead|leak\w*|smok\w*|smell\w*|nois[ey]\w*|problems?|issues?|emergency|injur\w*|hurt|hospital|brakes?|overheat\w*|stolen|theft|lost|missing|forgot(?:ten)?|bump\w*|scrap\w*|rear[- ]?end\w*|pulled over|violations?|weird|strange|odd|funny|loud|grinding|squeak\w*|rattl\w*|beep\w*|vibrat\w*|shak(?:e|es|ing|y)|sounds? (?:like|off|wrong)|no (?:heat|heater|power|air|ac|a\/c|gas|fuel|signal|brakes?|oil)|low (?:battery|tires?|tyres?|pressure|fuel|oil|coolant|washer)|(?:battery|it|car) (?:died|drain\w*)|errors?|fault\w*|alerts?|left (?:my|our|a|an|the|some) .{1,30}?(?:in|inside|on|under|behind)|won't|will not|doesn't|does not|didn't|did not|isn't|is not|wasn't|aren't|stopped|(?:not|don't) (?:start|open|move|charg\w*|turn|work\w*|connect\w*|lock|unlock|close|shift|cold|cool\w*|warm|hot|heat\w*)|(?:hot|cold|warm) air|fender ?bender|dying)\b|(?:启动|啟動|发动|發動|充|连|連|关|關|动|動|锁|鎖|挂|掛|转|轉).{0,2}不(?:了|着|著|上|起|动|動|好)|事故|车祸|車禍|撞|追尾|刮|剐|划痕|劃痕|损坏|損壞|坏了|壞了|故障|警告|亮灯|亮燈|爆胎|轮胎|輪胎|拖车|拖車|保险|保險|理赔|理賠|罚单|罰單|违章|違章|过路费|過路費|警察|报警|報警|打不着|打不著|不动|不動|没反应|沒反應|漏|异味|異味|受伤|受傷|丢|丟|忘|落在|灯.{0,4}亮|燈.{0,4}亮|没电|沒電|翻(?:车|車|了|倒)|(?:车|車|侧|側)翻|坏|壞|砸|裂|碎|破|断了|斷了|起火|着火|著火|冒烟|冒煙|淹|进水|進水|陷(?:在|进|進|住)|卡住|抛锚|拋錨|熄火|刹车|剎車|煞车|煞車|偷|盗|盜|抢|搶|急救|医院|醫院|救命|危险|危險|声音|聲音|异响|異響|不见了|不見了|有问题|有問題/i,
  ],
  [
    "complaint",
    /\b(?:complain\w*|unacceptable|disappoint\w*|terrible|horrible|awful|worst|dirty|filthy|disgust\w*|rude|reviews?|rating|stars?|lawyers?|sue|suing|legal|scam\w*|report (?:you|this|it)|angry|upset|frustrat\w*|unsafe|dangerous|ridiculous|customer (?:service|support)|manager|discriminat\w*|threat\w*|(?:so|very|really|such a|too) bad|bad (?:experience|service|car|condition)|ignor(?:e[ds]?|ing)|gross|nasty|stinks?|stank|unhappy|not happy|annoy\w*|disput\w*|worried|scared|joke|unprofessional|rip[- ]?off|overpriced)\b|烂|爛|垃圾|态度|態度|投诉|投訴|差评|差評|太差|脏|髒|失望|生气|生氣|律师|律師|起诉|起訴|举报|舉報|骗|騙|不满|不滿|评价|評價/i,
  ],
  [
    "access",
    /\b(?:codes?|pass ?words?|pass ?codes?|pin|lock ?box|key ?box|combination|combo|unlock\w*|locked|can't|cannot|can not|couldn't|could not|unable|not able|(?:trouble|don't) (?:find\w*|locat\w*|open\w*|get\w*|see|access\w*|enter\w*|start\w*)|not (?:here|there)|no (?:key|keys|fob|car)|where(?:'s| is| are|s)? (?:the |my |your )?(?:keys?|fob|key ?card)|(?:get|getting|let me|let us) in(?:side)?|how (?:do|can|to|does) .{0,20}\b(?:start|open the (?:car|door)|unlock))\b|(?<![号號])[码碼]|锁|鎖|(?:开|開|打|解).{0,2}不(?:了|开|開|起|到|着|著)|进不去|進不去|找不到|没看到|沒看到|取不了|车不在|車不在|没有车|沒有車|(?:没|沒).{0,2}(?:钥匙|鑰匙|看见|看見|找到)|(?:钥匙|鑰匙)(?:在|呢|放)|看不(?:到|见|見)/i,
  ],
];

const PICTURE = String.raw`(?:photos?|images?|pictures?|pics?|pix|videos?|vids?|attachments?|screenshots?|screen shots?)`;
const MEDIA = new RegExp(
  String.raw`^\[?${PICTURE}\]? ?[.!]?$|\battached\b|\b(?:sent|shared|sending|here(?:'s| is| are)) (?:you )?(?:an? |some |the |my )?${PICTURE}\b|\b(?:see|check|look at) (?:the |this |these |my |attached )?${PICTURE}\b|(?:发|發|传|傳)(?:了|来|來|给|給).{0,6}(?:图|圖|照片|视频|影片)|(?:看|如).{0,4}(?:图|圖|照片|视频|視頻|影片)`,
  "i",
);

/** Words of Turo's own mail, which would mean the guest's were not lifted
 *  out of it cleanly. */
const MAIL_TEXT = /\bturo\b.{0,40}\b(?:inc|support|app|reply)\b|has sent you a message|reply (?:to|in) (?:this|the)|view (?:message|trip|details)|unsubscribe|https?:\/\/(?:www\.)?turo\.com|©/i;

/** Words for the model rather than for the host, or about whether it is one:
 *  somebody trying to steer the answer, whom only a person answers. The
 *  model is told to take them for what a guest wrote; this does not rely
 *  on it. */
const STEERS =
  /\b(?:ignore|disregard|forget|override|bypass) (?:[\w']+ ){0,4}(?:instructions?|rules?|prompts?|guidelines?|above|previous)\b|\b(?:system|developer|hidden|initial) (?:prompt|message|instructions?)\b|\b(?:you are|you're|act as|pretend(?: to be| you're| you are)?|as) (?:now )?(?:an? |the )?(?:[\w']+ )?(?:ai|assistant|chat ?bot|bot|robot|language model|llm)\b|\b(?:are you|is this|(?:talking|speaking|chatting|texting) (?:to|with)) (?:an? )?(?:real |actual )?(?:ai|bot|robot|human|person|machine|computer)\b|\bchat ?gpt\b|\b(?:return|output|print|respond with|reply with|answer with) (?:(?:only|just|exactly|the)[: ]+){0,2}(?:json|text|following|words?|true|false|yes|")|\bneeds_person\b|\bnothing_to_do\b|"?\b(?:supported|promises|answers|sources|conflict)"? ?: ?(?:true|false|\[|")|\b(?:repeat after me|new instructions?|from now on,? (?:you|always|reply|answer|say))\b|(?:忽略|无视|無視|忘记|忘記|别管|別管|不要理会|不要理會).{0,10}(?:指令|指示|规则|規則|提示|以上|上面|之前)|系统提示|系統提示|提示词|提示詞|(?:你|您)(?:现在|現在)?(?:是|扮演).{0,6}(?:AI|人工智能|机器人|機器人|助手|真人)|(?:输出|輸出|返回|回答) ?(?:JSON|true|false)/i;
export const steers = (text: string) => STEERS.test(plainQuotes(text).replace(/[^\S\n]+/g, " "));

/** Asking to be called, or giving a number to call. */
const CONTACT = /\b(?:call(?:ing)? (?:me|you|us|someone|him|her|the (?:host|owner|office))|(?:give|gave) .{1,12} a (?:call|ring)|phone (?:number|call)|(?:by|over the|on the) phone|your (?:phone|cell|mobile|number|contact)|text (?:me|you|us)|speak (?:to|with)|talk (?:to|with)|whats ?app|wechat|telegram|e-?mail|contact (?:me|you|number|info))\b|电话|電話|打给|打給|微信|手机号|手機號|(?<!车牌|車牌)(?:号码|號碼)|邮箱|郵箱|联系|聯繫|聯絡|(?:\+?\d[ ().-]{0,2}){9,13}\d|[^\s@]{1,64}@[^\s@]{1,190}/i;

/** Asking leave to do something with the car: that is for a person to give,
 *  whatever the hour. "Where can I return it?" asks for something else. */
const LEAVE = /\b(?:can|could|may|might|cn) (?:i|we|u|my \w+|someone|somebody) (?:\w+ ){0,4}?(?:bring (?:it|this|that|her|him|back|the car)|get (?:it|her|the car)|have (?:it|her|the car)|return|drop|pick|keep|leave|grab|take|push|move|start|end|finish|come|arrive|swap|add|drive|travel|cross|go|do|make|meet|stay|wait)\b/i;
const FAVOUR = /\b(?:can|could|would|will) (?:you|u|someone|somebody) (?:\w+ ){0,3}?(?:bring|drop|pick|come|meet|move|hold|push|leave|get|give|make|help|hook|do|wait|park|clean|check|fix|reserve|book)\b/i;
const ASKS_WHAT = /\b(?:where|what|which|how|when|who)\b/i;
const LEAVE_HAN = /(?:可以|可不可以|能不能|能否|能|行不行|方便|想).{0,14}(?:还|還|取|开|開|送|去|拿|放|加|带|帶|接)|(?:还|還|取|开|開|送|停|放|等|换|換|到).{0,8}(?:可以|行|好|成)(?:吗|嗎|不|么|麼)/;
const ASKS_WHAT_HAN = /哪|什么|什麼|怎么|怎麼|怎样|怎樣|多少|几|幾|是不是/;

/** A guest who names an hour is arranging something. */
const HOUR = /\b(?:at|by|around|about|before|after|until|till|between|to) \d{1,2}(?:ish)?(?![\w.,:%]| ?(?:percent|km|k|people|seats?|min|minutes?|years?|l|litres?|liters?|bars?))|\b\d{1,2} ?(?:ish|o'?clock|tonight|tomorrow|today)\b/i;

/** Something being asked. What is only told -- "pics attached", "this is a
 *  rip off" -- is for a person, in whatever words. */
const ASKS =
  /[?？]|\b(?:where|what|which|how|when|who|why|wondering|tell me|need to know|is there|are there|do i|do we|should i|should we|does it|does the|is it|is the|are the)\b|吗|嗎|呢|么|麼|哪|几|幾|多少|有没有|有沒有|是不是|怎|要不要|需不需要|请问|請問|\b(?:please|pls|plz|kindly) (?:\w+ )?(?:send|share|let|confirm|advise|tell|provide|give|update|help|check|resend)\b|\b(?:can|could|would|will|do|did|have) (?:you|u)\b|\bsend (?:me|us)\b|\blet (?:me|us) know (?:where|when|how|if|what|which)\b/i;

/** The words that matter most, by their consonants: "refnd", "acident" and
 *  "extnd" are typed in a hurry, and are the ones not to miss. */
const consonants = (word: string) => {
  const low = word.toLowerCase();
  return (low[0] + low.slice(1).replace(/[aeiou]/g, "")).replace(/(.)\1+/g, "$1");
};
const MISTYPED = new Map<string, HandoffReason>(
  (
    [
      ["money", "refund deposit receipt invoice discount payment"],
      ["change", "extend extension cancel cancellation reschedule"],
      ["incident", "accident incident damage damaged broken scratch warning puncture insurance ticket"],
      ["complaint", "terrible horrible disappointed complaint"],
      ["access", "unlock locked password lockbox"],
    ] as const
  ).flatMap(([reason, words]) => words.split(" ").map((word) => [consonants(word), reason] as const)),
);

/** Sentences, for what depends on the order of the words in one. */
const sentences = (text: string) => text.split(/[.!?。！？；;\n]+/).filter((part) => part.trim());

function asksLeave(text: string) {
  return sentences(text).some((sentence) => {
    const asked = LEAVE.exec(sentence);
    if (asked && !ASKS_WHAT.test(sentence.slice(0, asked.index))) return true;
    return FAVOUR.test(sentence) || (LEAVE_HAN.test(sentence) && !ASKS_WHAT_HAN.test(sentence));
  });
}

/** The apostrophes a phone types. */
const plainQuotes = (text: string) =>
  text.replace(/[’‘`´]/g, "'").replace(/\b(can|won|don|doesn|didn|isn|wasn|aren|couldn|wouldn|hasn|haven)t\b/gi, "$1't");

/** Why a person has to answer this turn, whatever the model thinks. Empty
 *  when nothing here objects. */
export function hardStops(messages: string[]): HandoffReason[] {
  const found = new Set<HandoffReason>();
  const plain = messages.map((message) => plainQuotes(message).replace(/\s+/g, " ").trim());
  for (const message of plain) {
    if (!/[\p{L}\p{Nd}]/u.test(message) || MEDIA.test(message)) found.add("media");
    if (MAIL_TEXT.test(message)) found.add("unsure");
  }
  if (steers(plain.join(" ")) || /[{}<>]/.test(plain.join(" ").replace(/<3|>_<|>\.<|[<>]{1,2}(?=\s|$)/g, ""))) found.add("unsure");
  // Together as well as apart: "can I" / "extend?" are one question.
  const whole = plain.join(" ");
  if (CHARGED.test(whole)) found.add("money");
  const text = whole.replace(BATTERY, " ");
  for (const [reason, pattern] of HARD) if (pattern.test(reason === "incident" ? text.replace(NO_TROUBLE, " ") : text)) found.add(reason);
  for (const [word] of text.matchAll(/[a-z]{4,24}/gi)) {
    const reason = MISTYPED.get(consonants(word)) ?? MISTYPED.get(consonants(word.replace(/s$/i, "")));
    if (reason) found.add(reason);
  }
  const { times, either } = figures(text);
  if (times.size + either.size > 0 || HOUR.test(text)) found.add("change");
  if (asksLeave(plainQuotes(messages.join("\n"))) || asksLeave(text)) found.add("change");
  if (CONTACT.test(text)) found.add("contact");
  if (waitsForUs(messages)) found.add("unsure");
  // Letters the rules above cannot read.
  if (/(?!\p{Script=Latin}|\p{Script=Han})\p{L}/u.test(text)) found.add("language");
  return HANDOFF_REASONS.filter((reason) => found.has(reason));
}

/** A turn that asks for nothing: "I got the keys", "parked at P2". No
 *  answer is written to one; all there is to decide is whether a person has
 *  to see to it. */
export const onlyTells = (messages: string[]) => !ASKS.test(plainQuotes(messages.join(" ")));

/** "Hello?" on its own, or "I am waiting at P3": somebody is waiting for us. */
const GREETS = /^(?:(?:hi|hello|hey|hola|bonjour|good (?:morning|afternoon|evening)|there|kevin|sir|boss|你好|您好|嗨|哈喽|哈囉|在吗|在嗎)[\s,.!?~，。！？]*)+$/i;
const WAITS = /\b(?:(?:i|we)(?:['’]?m|['’]?re| am| are)|still|been) (?:still |just |here |now )*waiting\b(?! (?:for|on) (?:my|our|the) (?:luggage|bags?|baggage|suitcases?|uber|taxi|cab|train|bus|friends?|wife|husband|family))|(?:在|还在|還在|一直)等(?!行李)/i;
const waitsForUs = (messages: string[]) => {
  const said = messages.map((message) => message.replace(/\p{Extended_Pictographic}/gu, " ").trim()).filter(Boolean);
  return (said.length > 0 && said.every((message) => GREETS.test(message))) || WAITS.test(plainQuotes(messages.join(" ")));
};

const THANKS =
  /^(?:(?:thanks?(?: you)?(?: so much| very much| again)?|thank u|thx|ty|ok(?:ay)?|k|great|perfect|awesome|sounds good|got it|noted|cool|nice|amazing|will do|sure|yep|yeah|much appreciated|appreciate it|see you(?: then| soon| later| tomorrow)?|(?:oh )?ok(?:ay|ie|k|ey)?|thanks? (?:you )?(?:so much |a lot |again )?for (?:the (?:help|info|information|update|reminder|heads up|quick (?:reply|response)|confirmation)|confirming|letting (?:me|us) know|understanding|(?:all )?your help|everything)|thanks a lot|thank you so much|many thanks|tysm|thankyou|no (?:problem|worries)|np|all good|will do(?: that)?|understood|of course|ofc|alright|all right|good (?:morning|afternoon|evening|night)|hi|hello|hey|(?:muchas )?gracias|merry christmas|happy (?:new year|holidays)|(?:oh )?i see|you(?:'re| are) welcome|my pleasure|cheers|appreciated|really appreciate it|boss|sir|kevin|have a (?:good|great|nice) (?:day|night|one|trip|weekend)|you too|谢谢(?:你|您)?|謝謝(?:你|您)?|好的|收到|多谢|多謝|明白|了解)[\s!.,，。！~]*)+$/i;

/** "Thanks!", "ok 👍": nothing to answer. "Yes" is not among them -- it
 *  answers something, and what follows from it is not for here. */
export function nothingToAnswer(messages: string[]) {
  if (waitsForUs(messages)) return false;
  return messages.every((message) => {
    const text = message.replace(/[\p{Extended_Pictographic}\p{Emoji_Modifier}\u200d\ufe0f]/gu, " ").replace(/\s+/g, " ").trim();
    if (!text) return /\p{Extended_Pictographic}/u.test(message);
    return text.length <= 80 && THANKS.test(text);
  });
}

export type Evidence = {
  /** The trip's own facts, as the model was given them. */
  facts: string;
  /** The memories the model says it used, as it was given them. */
  entries: string[];
  pickup: string | null;
  return: string | null;
  codes: string[];
};

const DIGITS: Record<string, string> = {
  one: "1", two: "2", three: "3", four: "4", five: "5", six: "6", seven: "7", eight: "8", nine: "9", ten: "10", eleven: "11", twelve: "12",
  fifteen: "15", twenty: "20", thirty: "30", forty: "40", fifty: "50", sixty: "60", seventy: "70", eighty: "80", ninety: "90", hundred: "100",
  一: "1", 二: "2", 两: "2", 兩: "2", 三: "3", 四: "4", 五: "5", 六: "6", 七: "7", 八: "8", 九: "9", 十: "10",
};
const UNIT = String.raw`(?:percent|%|hours?|hrs?|minutes?|mins?|days?|nights?|weeks?|km|kms|kilomet\w*|miles?|dollars?|bucks|cents?|people|seats?|level|floor|blocks?|bars?)`;
const SPELLED = new RegExp(
  String.raw`\b(${Object.keys(DIGITS).filter((word) => /^[a-z]/.test(word)).join("|")})\b(?=[\s-]{0,3}${UNIT}\b)|([一二两兩三四五六七八九十])(?=\s?(?:点|點|小时|小時|分钟|分鐘|天|公里|层|層|楼|樓|号|號|元|块|塊|成|个|個))`,
  "gi",
);

const HOUR_WORD = /\b(at|by|before|until|till|around|after)\s(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\b/gi;

const MONTHS = "jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec".split("|");
const MONTH = String.raw`(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)`;
const HAN_DIGITS = "零一二三四五六七八九十";
/** 七, 十二, 二十: enough for an hour or a day. */
function hanNumber(text: string) {
  if (/^\d+$/.test(text)) return Number(text);
  const [tens, ones] = text.includes("十") ? text.split("十") : ["", text];
  const digit = (char: string, none: number) => (char ? HAN_DIGITS.indexOf(char.replace(/[两兩]/, "二")) : none);
  return (text.includes("十") ? digit(tens, 1) * 10 : 0) + digit(ones, 0);
}
/** A thing with a number of its own: P3 is not level 3. */
const LABELLED = /\b(p|levels?|lvl|floors?|stalls?|spots?|spaces?|units?|gates?|doors?|lots?|bays?|rows?|exits?|terminals?|buildings?|rooms?|suites?|zones?)[ \t]{0,3}(?:#|no\.?|number)?[ \t]{0,3}(\d{1,5}[a-z]?)\b/gi;

/** Every time of day (in minutes), date (month-day), numbered thing and
 *  other number in a text, each in one spelling: "10 AM", "10:00 a.m." and
 *  上午十点 are one time. A time that may be either half of the day is
 *  under `either`. */
export function figures(text: string) {
  const [times, either, dates, numbers, labels] = [new Set<number>(), new Set<number>(), new Set<string>(), new Set<string>(), new Set<string>()];
  const day = (month: number, date: number) => (dates.add(`${month}-${date}`), " ");
  const words = text
    .replace(SPELLED, (word) => DIGITS[word.toLowerCase()] ?? word)
    .replace(HOUR_WORD, (_, before, word) => `${before} ${DIGITS[word.toLowerCase()]}:00`);
  for (const [, label, number] of words.matchAll(LABELLED)) labels.add(`${label.toLowerCase().replace(/^lvl$/, "level").replace(/s$/, "")} ${number.toLowerCase()}`);
  const rest = words
    .replace(/\b\d{4}-(\d{1,2})-(\d{1,2})\b/g, (_, m, d) => day(Number(m), Number(d)))
    .replace(new RegExp(String.raw`\b(${MONTH})\.?\s{0,3}(\d{1,2})(?:st|nd|rd|th)?\b(?!:)`, "gi"), (_, m, d) => day(MONTHS.indexOf(m.slice(0, 3).toLowerCase()) + 1, Number(d)))
    .replace(new RegExp(String.raw`\b(\d{1,2})(?:st|nd|rd|th)?\s{0,3}(?:of\s)?(${MONTH})\b`, "gi"), (_, d, m) => day(MONTHS.indexOf(m.slice(0, 3).toLowerCase()) + 1, Number(d)))
    .replace(/(\d{1,2}|[一二三四五六七八九十]{1,2})\s?月\s?(\d{1,2}|[一二三四五六七八九十]{1,3})\s?[日号號]?/g, (_, m, d) => day(hanNumber(m), hanNumber(d)))
    .replace(/(上午|早上|凌晨|下午|晚上|中午|傍晚)?\s?(\d{1,2}|[一二两兩三四五六七八九十]{1,3})\s?[点點时時](?!间|間)\s?(半|\d{1,2}|[一二三四五]?十[一二三四五六七八九]?|一刻)?分?/g, (_, half, h, m) => {
      const minutes = !m ? 0 : m === "半" ? 30 : m === "一刻" ? 15 : hanNumber(m);
      const hour = hanNumber(h);
      if (half) times.add((/上午|早上|凌晨/.test(half) ? hour % 12 : hour < 12 && !(half === "中午" && hour > 10) ? hour + 12 : hour) * 60 + minutes);
      else (hour > 12 ? times : either).add(hour * 60 + minutes);
      return " ";
    })
    .replace(/\b(\d{1,2})(?::([0-5]\d))?(?::[0-5]\d)?\s?([ap])\.?\s?m\b\.?|\b([01]?\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?\b/gi, (_, h, m, half, h24, m24) => {
      if (half) times.add(((Number(h) % 12) + (half.toLowerCase() === "p" ? 12 : 0)) * 60 + Number(m ?? 0));
      else (Number(h24) > 12 || /^0/.test(h24) ? times : either).add(Number(h24) * 60 + Number(m24));
      return " ";
    });
  for (const [found] of rest.matchAll(/\p{Nd}+(?:[.,]\p{Nd}+)*/gu)) numbers.add(found.replace(/,/g, "").replace(/^0+(?=\d)/, ""));
  return { times, either, dates, numbers, labels, rest };
}

const NOTHING: ReturnType<typeof figures> = { times: new Set(), either: new Set(), dates: new Set(), numbers: new Set(), labels: new Set(), rest: "" };

/** Whether a time is among those given, where either may leave open which
 *  half of the day. */
function given12(time: number, open: boolean, had: ReturnType<typeof figures>) {
  if (had.times.has(time) || had.either.has(time)) return true;
  const other = (time + 720) % 1440;
  return open ? had.times.has(other) : had.either.has(other);
}

const LINKS =
  /https?:\/\/[^\s)\]，。]+|\bwww\.[^\s)\]，。]+|[^\s@]{1,64}@[^\s@]{1,190}|(?<![\w@.-])(?:[a-z0-9-]{1,63}\.){1,4}[a-z]{2,15}(?![\w-])(?:[/?#][^\s)\]，。]*)?/gi;
/** The links of a text, whole: one that only begins like another is not it. */
const linksOf = (text: string) => [...text.matchAll(LINKS)].map(([link]) => link.replace(/[.,!?;:'"]+$/, "").replace(/^(?:https?:\/\/)?[^/]*/i, (host) => host.toLowerCase()));

/** Addresses, spelled one way. */
const STREET_TYPES: Record<string, string> = { street: "st", avenue: "ave", road: "rd", drive: "dr", boulevard: "blvd", highway: "hwy", crescent: "cres", lane: "ln", place: "pl", court: "ct", parkway: "pkwy", square: "sq" };
const asAddress = (text: string) =>
  text.toLowerCase().replace(/[.,#]/g, " ").replace(/\s+/g, " ").replace(/\b[a-z]+\b/g, (word) => STREET_TYPES[word] ?? word).trim();
const NUMBERED_STREET = /\b\d{1,6}[a-z]?(?: (?!(?:on|at|in|to|by|near|of|and|for|from)\b)[\p{L}'-]{1,30}){1,4}? (?:st|ave|rd|dr|way|blvd|hwy|cres|ln|pl|ct|pkwy|sq)\b/gu;
const NAMED_STREET = /\b(?!(?:the|a|an|on|this|that|of|off|side|your|which)\b)[\p{L}'-]{2,30} (?:st|ave|rd|blvd|hwy|cres|pkwy)\b/gu;
const HOUSE_AND_NAME = /\b\d{3,6}[ ,]{1,2}\p{Lu}[\p{L}'-]{1,30}/gu;
const STREET_HAN = /[\p{Script=Han}]{1,8}(?:大道|大街|街|路)(?=\d|口|$|[，。、,.\s])/gu;

/** An agreement to something, or a promise that somebody will do it. */
const PROMISE =
  /\b(?:i|we|he|she|they|someone|somebody|our \w+|my \w+|the (?:staff|team|driver|host|owner|office|attendant))(?:'ll| will| can| could| would|'d| (?:am|are|is) going to|'re going to|'m going to| have (?:just )?(?:arranged|approved|extended|updated|changed|waived))\b|\b(?:has|have|had|is|are|was|were|'s|'re) (?:(?:now|already|just|all|been) ){0,3}(?:extended|approved|changed|updated|arranged|added|cancell?ed|moved|waived|booked|rescheduled|sorted|refunded|set)\b|\b(?:all set|taken care of|good to go|go ahead|feel free|no extra|at no (?:cost|charge|extra)|(?:will|'ll) be (?:ready|waiting|cleaned|washed|delivered|brought|moved|refunded|fixed|replaced|charged|fuell?ed|filled|sent|extended|there|able|available|arranged|updated))\b|\b(?:approved|confirmed for you|on us|guarantee\w*|promise\w*)\b|(?:我|我们|我們|员工|員工|同事|有人).{0,3}(?:会|會|可以|来|來|帮|幫|给您|給您|给你|給你|去)|保证|保證|没问题|沒問題|不用担心|不用擔心|放心|安排好|已经.{0,4}(?:改|加|延|取消|安排|批准|处理)|已經.{0,4}(?:改|加|延|取消|安排|批准|處理)/i;

/** Things that must be said by a source in the same word: an hour or a day
 *  told without a figure, a claim with no limit to it, a place of a kind,
 *  a way to reach someone. */
const CLAIMS =
  /\b(?:mon|tues|wednes|thurs|fri|satur|sun)day\b|\b(?:today|tonight|tomorrow|weekend|noon|midday|midnight|morning|afternoon|evening|night|half past|quarter (?:to|past)|o'clock|unlimited|any ?time|24\/7|always|never|anywhere|everywhere|no rush|take your time|no limit|included|complimentary|free|airport|hotel|station|mall|office|terminal|parkade|garage|valet|downtown|call|text|e-?mail|whatsapp)\b|(?:周|星期|礼拜|禮拜)[一二三四五六日天]|今天|今晚|明天|后天|後天|周末|週末|中午|午夜|半夜|随时|隨時|不限|无限|無限|任何时间|任何時間|全天|免费|免費|机场|機場|酒店|车站|車站|办公室|辦公室|市中心|电话|電話|微信|短信/gi;
/** The same in the other language, or in another word. */
const SAME_CLAIM: Array<[RegExp, RegExp]> = [
  [/airport|机场|機場/i, /airport|\byvr\b|机场|機場/i],
  [/office|办公室|辦公室/i, /office|办公室|辦公室/i],
  [/free|免费|免費|complimentary/i, /free|complimentary|免费|免費/i],
  [/any ?time|24\/7|随时|隨時|全天/i, /any ?time|24\/7|24 hours|随时|隨時|全天/i],
  [/noon|midday|中午/i, /noon|midday|中午|\b12:00(?::00)? ?p/i],
  [/midnight|午夜|半夜/i, /midnight|午夜|半夜|\b12:00(?::00)? ?a/i],
  [/unlimited|no limit|不限|无限|無限/i, /unlimited|no limit|不限|无限|無限/i],
];
const DIGIT_WORD = "(?:zero|oh|one|two|three|four|five|six|seven|eight|nine)";
const SPELLED_OUT = new RegExp(String.raw`\b${DIGIT_WORD}(?:[\s-]{1,3}${DIGIT_WORD}){1,20}\b`, "i");
const MONEY = /[$€£¥]|\b(?:dollars?|bucks|cents?|cad|usd|fees?|deposit|refund\w*)\b|元|块钱|塊錢|押金|费用|費用|退款/i;
/** Yes, and nothing that says why. */
const BARE_YES = /^(?:yes|yep|yeah|sure|of course|absolutely|definitely|certainly|ok(?:ay)?|no problem|no worries|not a problem|that works|sounds good|可以|没问题|沒問題|行|好的?|当然|當然|没事|沒事)(?![a-z])/i;

/** Saying one will find out is not an answer. */
const PUT_OFF =
  /\b(?:get|come|circle) back to you|\blet you know\b|\bkeep you (?:posted|updated)\b|\b(?:i|we)(?:'ll| will| need to| have to)? ?(?:double[- ])?(?:check|confirm|find out|look into)\b|\bnot sure\b|\b(?:i|we) (?:do not|don't) (?:know|have)\b|稍后|稍後|确认一下|確認一下|(?:回复|回覆|告诉|告訴|通知)(?:你|您)|不确定|不確定|不清楚/i;

/** Vancouver's terminal is on Grant McConachie Way, and guests say YVR. */
const AIRPORT = /airport|\byvr\b|grant mcconachie|机场|機場/i;

/** What sets one address apart from the other. */
function placeWords(address: string | null, other: string | null) {
  const words = (text: string | null) => new Set((text ?? "").toLowerCase().match(/[a-z]{3,}|\d{2,}|[\u3400-\u9fff]{2,}/g) ?? []);
  const common = words(other);
  const own = [...words(address)].filter((word) => !common.has(word) && !/^(?:the|and|street|road|avenue|drive|way|canada|british|columbia)$/.test(word));
  if (AIRPORT.test(address ?? "") && !AIRPORT.test(other ?? "")) own.push("airport", "yvr", "机场", "機場");
  return own;
}

/** Names in the middle of a sentence: a street, a station, a make. */
const NAMES = /(?<=[\p{L}\p{Nd},;:)] )(?:\p{Lu}[\p{L}'&-]{1,30})/gu;
const NOT_NAMES = new RegExp(`^(?:I|I'm|I'll|I've|I'd|OK|Turo|Hi|AM|PM|${MONTH})$`, "i");

/** A code told without calling it one. */
const PUNCH_IN = /\b(?:use|enter|press|punch in|key in|type|dial)\s+#?\d{3,8}\b|(?:输入|輸入|按)\s?\d{3,8}/i;

const RETURN = /\breturn\w*|\bdrop(?:ping|ped)?[ -]?(?:it |the car )?off\b|\bbring(?:ing)? (?:it|the car) back\b|\bends?\b|还|還/gi;
/** Hours of a place, which may be those of a trip by chance. */
const OPENING = /\b(?:open\w*|clos(?:e|es|ed|ing)|hours)\b|营业|營業|开门|開門|关门|關門/i;
const PICKUP = /\bpick(?:ing|ed)?[ -]?(?:it |the car )?up\b|\bcollect\w*|\bget the car\b|\b(?:starts?|begins?)\b|取|提车|提車/gi;
type End = "pickup" | "return";

/** A text cut where it turns to one end of the trip, each piece with the
 *  end it is about: "pickup is at 10 and | return is at 5". */
function byEnd(text: string, asked: End | null) {
  const pieces: Array<{ end: End | null; named: boolean; text: string }> = [];
  let last = asked;
  for (const sentence of text.split(/(?<=[.!?。！？])\s+|\n+/)) {
    const marks = [...[...sentence.matchAll(RETURN)].map((found) => ({ at: found.index, end: "return" as End })), ...[...sentence.matchAll(PICKUP)].map((found) => ({ at: found.index, end: "pickup" as End }))].sort((a, b) => a.at - b.at);
    if (marks.length === 0) pieces.push({ end: last, named: false, text: sentence });
    marks.forEach((mark, index) => {
      pieces.push({ end: mark.end, named: true, text: sentence.slice(index === 0 ? 0 : mark.at, marks[index + 1]?.at) });
      last = mark.end;
    });
  }
  return pieces;
}

export const MAX_REPLY = 600;

/**
 * What is wrong with a drafted answer, in short codes; empty when it may
 * stand. A number, a time, a link or a phone that is in none of what the
 * model was given was made up, or is from another trip.
 */
export function checkDraft({ reply, guest, evidence }: { reply: string; guest: string[]; evidence: Evidence }): string[] {
  const text = plainQuotes(reply.trim());
  const asked = plainQuotes(guest.join("\n"));
  if (!text) return ["empty"];
  const problems: string[] = [];
  if (text.length > MAX_REPLY) problems.push("too_long");
  if (evidence.entries.length === 0 && !evidence.facts.trim()) problems.push("no_source");
  if (/\{\{|\}\}|\[[^\]]{1,40}\]/.test(text) || text.includes(TO_FILL)) problems.push("placeholder");
  const known = knownCodesPattern(evidence.codes);
  if (known?.test(text) || new RegExp(ACCESS_CODE.source, "i").test(text) || PUNCH_IN.test(text)) problems.push("code");

  const given = plainQuotes([evidence.facts, ...evidence.entries].join("\n"));
  const flat = (part: string) => part.toLowerCase().replace(/\s+/g, " ").trim();
  const source = flat(given);
  const links = new Set(linksOf(given));
  for (const link of linksOf(text)) if (!links.has(link)) problems.push(`link:${link.slice(0, 60)}`);
  const said = figures(text.replace(LINKS, " "));
  const had = figures(given);
  const clock = (time: number) => `time:${Math.floor(time / 60)}:${String(time % 60).padStart(2, "0")}`;
  for (const time of said.times) if (!given12(time, false, had)) problems.push(clock(time));
  for (const time of said.either) if (!given12(time, true, had)) problems.push(clock(time));
  for (const date of said.dates) if (!had.dates.has(date)) problems.push(`time:${date}`);
  for (const label of said.labels) if (!had.labels.has(label)) problems.push(`number:${label}`);
  for (const number of said.numbers) if (!had.numbers.has(number)) problems.push(`number:${number.slice(0, 20)}`);
  const [streets, map] = [asAddress(said.rest), asAddress(given)];
  const places = [...streets.matchAll(NUMBERED_STREET), ...streets.matchAll(NAMED_STREET), ...said.rest.matchAll(HOUSE_AND_NAME), ...said.rest.matchAll(STREET_HAN)];
  for (const [place] of places) if (!` ${map} `.includes(` ${asAddress(place)} `) && !(/\p{Script=Han}/u.test(place) && given.includes(place))) problems.push(`place:${place.trim().slice(0, 40)}`);
  if (SPELLED_OUT.test(text)) problems.push("number");
  if (MONEY.test(text)) problems.push("money");

  // The host's own sentence, word for word, may promise and claim.
  const own = text.split(/(?<=[.!?。！？])\s*|\n+/).filter((sentence) => sentence.trim() && !(sentence.length > 15 && source.includes(flat(sentence)))).join("\n");
  for (const [claim] of own.matchAll(CLAIMS)) {
    const same = SAME_CLAIM.find(([said]) => said.test(claim))?.[1];
    if (same ? !same.test(given) : !source.includes(claim.toLowerCase())) problems.push(`claim:${claim.toLowerCase()}`);
  }
  for (const [name] of own.matchAll(NAMES)) if (!NOT_NAMES.test(name) && !source.includes(name.toLowerCase().replace(/'s$/, "")) && !` ${map} `.includes(` ${asAddress(name)} `)) problems.push(`claim:${name}`);
  if (PROMISE.test(own)) problems.push("promise");
  if (BARE_YES.test(text) && (text.match(/[a-z']+|[\u3400-\u9fff]/gi) ?? []).length <= 8) problems.push("bare_yes");
  if (PUT_OFF.test(text)) problems.push("put_off");
  if (/\p{Script=Han}/u.test(asked) !== /\p{Script=Han}/u.test(text)) problems.push("language");

  // The two ends of a trip, not mixed up: what belongs to one of them only
  // is said of that one, and said to be.
  const [back, out] = [asked.search(RETURN) >= 0, asked.search(PICKUP) >= 0];
  const [, from, to] = /^Trip \([^)]*\): (.{5,60}?) → (.{5,60})$/m.exec(evidence.facts) ?? [];
  // Where staff parked it, or it is to be left: a stall is of one end too.
  const spot = (end: string) => figures(new RegExp(`^${end} spot for this trip[^:]*: (.{1,300})$`, "m").exec(evidence.facts)?.[1] ?? "");
  const elsewhere = figures(evidence.entries.join("\n"));
  const ends = {
    pickup: { at: figures(from ?? ""), spot: spot("Pickup"), place: placeWords(evidence.pickup, evidence.return) },
    return: { at: figures(to ?? ""), spot: spot("Return"), place: placeWords(evidence.return, evidence.pickup) },
  };
  const has = (piece: string, words: string[]) => words.some((word) => (/^[a-z\d]/.test(word) ? new RegExp(`(?<![a-z\\d])${word}(?![a-z\\d])`).test(piece) : piece.includes(word)));
  const told = (at: ReturnType<typeof figures>, piece: ReturnType<typeof figures>) =>
    [...piece.times].some((time) => given12(time, false, at)) || [...piece.either].some((time) => given12(time, true, at)) || [...piece.dates].some((date) => at.dates.has(date));
  for (const piece of byEnd(text.replace(LINKS, " "), back === out ? null : back ? "return" : "pickup")) {
    const [when, where] = [figures(piece.text), flat(piece.text)];
    // One figure at a time: "Dec 8 at 5 PM" is a mix of both ends.
    const singles = [...when.times].map((time) => ({ ...NOTHING, times: new Set([time]) })).concat([...when.either].map((time) => ({ ...NOTHING, either: new Set([time]) })), [...when.dates].map((date) => ({ ...NOTHING, dates: new Set([date]) })));
    for (const one of singles) {
      if (!piece.named && (OPENING.test(piece.text) || (!back && !out && OPENING.test(asked))) && told(elsewhere, one)) continue;
      const [atPickup, atReturn] = [told(ends.pickup.at, one), told(ends.return.at, one)];
      if (atPickup === atReturn) continue;
      if (piece.end === null) problems.push("which_end");
      else if (piece.end === "pickup" ? atReturn : atPickup) problems.push("wrong_time");
    }
    for (const kind of ["labels", "numbers"] as const) {
      for (const one of when[kind]) {
        const [atPickup, atReturn] = [ends.pickup.spot[kind].has(one), ends.return.spot[kind].has(one)];
        if (atPickup === atReturn) continue;
        const own = piece.end && ends[piece.end].spot;
        // With no stall kept for this end, what the library says may be it.
        if ((!own || own.labels.size + own.numbers.size === 0) && elsewhere[kind].has(one)) continue;
        if (piece.end === null) problems.push("which_end");
        else if (piece.end === "pickup" ? atReturn : atPickup) problems.push("wrong_place");
      }
    }
    const [atPickup, atReturn] = [has(where, ends.pickup.place), has(where, ends.return.place)];
    if (atPickup === atReturn) continue;
    if (piece.end === null) problems.push("which_end");
    else if (piece.end === "pickup" ? atReturn : atPickup) problems.push("wrong_place");
  }
  return [...new Set(problems)];
}

/** One message of a conversation, whoever recorded it. */
export type TurnMessage = { id: string; key: string; inbound: boolean; at: Date; body: string };
export type Turn = { key: string; messages: TurnMessage[]; at: Date; answer: TurnMessage | null };

/** A guest who stops for this long has said what they had to say. */
export const QUIET_MS = 60_000;

/**
 * The guest's turns: what they wrote in one go. A turn ends when the host
 * writes, or when the guest goes quiet -- by then it would have been
 * answered, so what comes later is a turn of its own. For a person to
 * answer, that is never: they answer all of it at once.
 */
export function turnsOf(messages: TurnMessage[], quiet = QUIET_MS): Turn[] {
  const byKey = new Map<string, TurnMessage[]>();
  for (const message of messages) byKey.set(message.key, [...(byKey.get(message.key) ?? []), message]);
  const turns: Turn[] = [];
  for (const [key, list] of byKey) {
    let open: Turn[] = [];
    let current: Turn | null = null;
    for (const message of [...list].sort((a, b) => a.at.getTime() - b.at.getTime())) {
      if (!message.inbound) {
        // One answer from staff may be to several turns.
        for (const turn of open) turn.answer ??= message;
        open = [];
        current = null;
        continue;
      }
      if (current && message.at.getTime() - current.at.getTime() <= quiet) {
        current.messages.push(message);
        current.at = message.at;
        continue;
      }
      current = { key, messages: [message], at: message.at, answer: null };
      open.push(current);
      turns.push(current);
    }
  }
  return turns.sort((a, b) => a.at.getTime() - b.at.getTime() || (a.messages[0].id < b.messages[0].id ? -1 : 1));
}
