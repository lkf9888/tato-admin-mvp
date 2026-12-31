/**
 * The rules every guest reply is written under, and the masking that
 * keeps access codes away from the model. No database and no
 * `server-only`, so scripts (scripts/draft-eval.ts) use the very same
 * rules and masking the routes do.
 */

export const REPLY_RULES = [
  "Write in the language the guest writes in (look at their latest message). If you cannot tell, write English.",
  "Plain, warm, everyday wording -- like a quick text between two people, not a formal letter. No greeting, no sign-off, no restating their question.",
  "Never invent details: pickup addresses, codes, prices, times, policies. If something is not in the trip facts or the host's library, say you will check and get back to them.",
  "The latest relevant host reply in this same conversation may confirm facts for this trip only. Never generalize it to another trip, and never reuse a historical access code. Keep {{pickup_code}} for the host to fill, and keep every other {{placeholder}} (such as {{code_1}}) exactly as written.",
  "Read the latest guest message together with the preceding guest messages. Resolve words such as it, there and again from that exchange, not from an unrelated template or older topic. If the referent is unclear, ask what they mean.",
  "A confirmed option is not an exclusive policy: if the host said a guest can pay a parking ticket online, say that option without claiming tickets never go through Turo. Do not add always, never, must, or cannot unless the evidence explicitly supports it.",
  "Pickup and return are separate. Use only the confirmed address and instructions for the direction asked about; never borrow the other direction when an address is missing. A requested change is not confirmed until the trip is updated.",
  "When the trip facts give a pickup spot, return spot or handover note, use it exactly as written for that direction -- it is this trip's recorded truth and overrides a generic location entry. When none is recorded and the guest asks where the car is, give the confirmed address and say you will send the exact spot.",
  "Output only the message text -- no preamble, no quotes, no explanation.",
].join("\n");

/**
 * A code written after a word for one: any Chinese "…码" (but not 号码, 编码,
 * 故障码 or 优惠码), "code" (but not a postal or a fault code), "combo",
 * "lockbox" or "PIN"; then digits, together or set apart ("44-71"), or a word
 * with a digit in it. Wide on purpose: what is masked by mistake comes back,
 * a code that slips through does not. The gaps are bounded: open-ended ones
 * side by side take minutes on a text with thousands of spaces.
 */
export const ACCESS_CODE =
  /((?:(?<![号號编編障惠扣]|故障代)[码碼]|(?<!\b(?:postal|zip|area|promo|country|discount|coupon|error|fault|trouble|engine|qr)\s)\bcode|\bcombo(?:\s{0,9}lock)?|\bcombination|\blockbox|\bpin)\s{0,9}(?:is|=|为|是)?\s{0,9}[:：#]?\s{0,9})(?:\d(?:[ ._/–—-]{0,3}\d){2,11}|(?=[a-z0-9]*\d)[a-z0-9]{3,12})(?![a-z0-9])/gi;

function escapeRegExp(text: string) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** The given codes as whole words, however their characters are spaced,
 *  longest first; null when there are none long enough to be told apart
 *  from ordinary numbers. */
export function knownCodesPattern(codes: string[]) {
  const usable = [...new Set(codes.map((code) => code.replace(/[\s._/–—-]+/g, "")).filter((code) => code.length >= 3))].sort(
    (a, b) => b.length - a.length,
  );
  if (usable.length === 0) return null;
  const spaced = usable.map((code) => [...code].map(escapeRegExp).join("[ ._/–—-]{0,3}"));
  return new RegExp(`(?<![A-Za-z0-9])(?:${spaced.join("|")})(?![A-Za-z0-9])`, "gi");
}

/**
 * Text on its way to the model with access codes swapped for numbered
 * placeholders, and back again on the way out. Catches the trip's known
 * codes wherever they stand and anything typed after "lockbox code" or
 * 密码. Each distinct value gets its own {{code_N}}, so a code the host
 * typed by hand comes back as that code, not as the trip's.
 */
export function createCodeMask(known: string[] = []) {
  const values: string[] = [];
  const token = (value: string) => {
    let index = values.indexOf(value);
    if (index < 0) index = values.push(value) - 1;
    return `{{code_${index + 1}}}`;
  };
  const knownPattern = knownCodesPattern(known);
  return {
    mask(text: string) {
      const masked = knownPattern ? text.replace(knownPattern, (code) => token(code)) : text;
      return masked.replace(ACCESS_CODE, (match: string, label: string) => label + token(match.slice(label.length)));
    },
    restore(text: string) {
      return text.replace(/\{\{\s*code_(\d+)\s*\}\}/g, (match, n: string) => values[Number(n) - 1] ?? match);
    },
  };
}
