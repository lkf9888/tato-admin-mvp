/**
 * How people write about getting into a car or a building, and what in it
 * is the secret. Used two ways: wide, to hide it from a model, where a
 * mistake costs a blank; and narrow, to refuse to store it, where a mistake
 * stops somebody from writing down something harmless.
 *
 * Pure: patterns and strings only.
 */

import { ENTRY_WORDS } from "@/lib/guest-reply-retrieval";
import { ACCESS_CODE, knownCodesPattern } from "@/lib/guest-reply-rules";

/** Sentences about getting in: a number there may be the way in, whatever
 *  it is called. */
export const WAY_IN = new RegExp(String.raw`${ENTRY_WORDS.source}|\b(?:opens|opening|keypad|enter(?! (?:the |your )?(?:airport|city|parkade|parking))|press(?! (?:on )?(?:the )?(?:foot |parking |hand )?(?:brake|pedal))|dial|box|garage|pass ?words?|pass ?codes?|pass ?phrases?|secret|magic)\b|输入|按|口令|暗号`, "i");
export const sentencesOf = (text: string) => text.split(/(?<=[.!?。！？\n])/);

export const NAMED_SECRET =
  /((?:\bpass ?words?|\bpass ?codes?|\bpass ?phrases?|\b(?:the|code|secret|magic)\s+word|口令|暗号|密码)\s{0,3}(?:is|are|=|是|为)?\s{0,3}[:：]?\s{0,3}["“'‘]?)(?!(?:is|on|for|to|in|at|will|and|or|that|you|we|from|the|your|which|sent|below|above|again|if|when)\b)[\p{Script=Latin}\p{Nd}]{3,20}/giu;
export const NAMED_SECRET_HAN = /((?:口令|暗号)\s{0,3}(?:是|为)?\s{0,3}[:：]?\s{0,3}["“‘]?)[\p{Script=Han}\p{Nd}]{2,20}/gu;

const SECRET_DIGITS = /((?:\bpass ?(?:words?|codes?|phrases?)|\bkey ?pad|口令|暗号|暗號|密码|密碼)[^\p{Nd}\n]{0,20})\p{Nd}(?:[ ._/–—-]{0,3}\p{Nd}){2,11}/giu;
const SECRET_HAN = /((?:密码|密碼|口令|暗号|暗號)\s{0,3}(?:是|为|為|[:：])\s{0,3}["“‘「]?)(?!什么|什麼|多少|哪|几|幾)[\p{L}\p{Nd}]{2,20}/gu;
const PUNCHED = /((?:\b(?:[Ee]nter|[Pp]ress|[Pp]unch in|[Kk]ey in|[Tt]ype(?: in)?|[Dd]ial|[Uu]se)|输入|輸入|按)\s{0,3}#?)\p{Nd}(?:[ ._/–—-]{0,3}\p{Nd}){2,9}#?(?![\p{Nd}]|\s+\p{Lu}\p{Ll}|\s?(?:km|%))/gu;

/** A code that is a word. "The code is required" loses nothing by it. */
const WORD_CODE = /((?<!\b(?:postal|zip|area|promo|country) )\bcodes?\s{0,3}(?:is|are|=|:)\s{0,3}["“'‘]?)(?!(?:on|in|at|the|your|not|sent|for|under|inside|below|above|here|there)\b)[\p{Script=Latin}\p{Nd}]{3,20}/giu;

/** Passwords told in words that name no code -- "gate password is ...",
 *  "enter 1234 at the gate" -- in a text on its way to a model. */
export const maskPasswords = (text: string) =>
  text
    .replace(SECRET_DIGITS, "$1[hidden]")
    .replace(NAMED_SECRET, "$1[hidden]")
    .replace(NAMED_SECRET_HAN, "$1[hidden]")
    .replace(SECRET_HAN, "$1[hidden]")
    .replace(WORD_CODE, "$1[hidden]")
    .replace(PUNCHED, "$1[hidden]");

const LABEL = String.raw`(?:(?:\b[Pp]ass ?(?:[Ww]ords?|[Cc]odes?|[Pp]hrases?)|\bPASS ?(?:WORDS?|CODES?|PHRASES?)|(?<!\b(?:postal|zip|area|promo|country|discount|coupon|error|fault|trouble|engine|qr) )\b[Cc]odes?|密码|密碼|口令|暗号|暗號)["”'’]?)`;
const TELLS = String.raw`\s{0,3}(?:(?:is|are|=|是|为|為)\s{0,3}[:：]?|[:：])\s{0,3}`;
/** What is said of a password without telling it. */
const NOT_TOLD = String.raw`(?!(?:required|needed|necessary|optional|private|secret|confidential|different|unique|correct|incorrect|wrong|invalid|valid|expired|temporary|changed|sent|shared|shown|provided|included|attached|printed|written|below|above|here|there|inside|important|ready|automatic|random|the same|same|yours|none|unknown|hidden|yes|no|not|see|ask|check|in|on)\b)`;
const TOLD = [
  /(?:\bpass ?(?:words?|codes?|phrases?)|\bkey ?pad|口令|暗号|暗號|密码|密碼)[^\p{Nd}\n，,。；;.…]{0,20}\p{Nd}(?:[ ._/–—-]{0,3}\p{Nd}){2,11}/iu,
  // "The password is GREEN", "code: BLUE7".
  new RegExp(String.raw`${LABEL}${TELLS}["“'‘「]?(?:\p{Lu}[\p{Lu}\p{Nd}]{2,19}|(?=[\p{Script=Latin}\p{Nd}]*\p{Nd})[\p{Script=Latin}\p{Nd}]{3,20})(?![\p{Script=Latin}\p{Nd}])`, "u"),
  // In quotes, whatever it is.
  new RegExp(String.raw`${LABEL}${TELLS}["“'‘「][^"”'’」\n]{2,30}["”'’」]`, "u"),
  // One word and the sentence is over.
  new RegExp(String.raw`${LABEL}${TELLS}${NOT_TOLD}[\p{Script=Latin}\p{Nd}]{3,20}\s{0,3}(?=[.!。！，,;；\n]|$)`, "u"),
  /(?:口令|暗号|暗號)\s{0,3}(?:是|为|為|[:：])\s{0,3}[\p{Script=Han}]{2,8}(?=[。！，,.!；;\n]|$)/u,
];
const AT_A_LOCK = new RegExp(String.raw`${ENTRY_WORDS.source}|\b(?:key ?pad|garage|box|panel|elevator|parkade|building|lobby)\b|电梯|電梯|车库|車庫|大门|大門`, "i");
const PUNCHED_CODE = /(?:\b(?:[Ee]nter|[Pp]ress|[Pp]unch in|[Kk]ey in|[Tt]ype(?: in)?|[Dd]ial|[Uu]se)|输入|輸入|按)\s{0,3}#?\p{Nd}(?:[ ._/–—-]{0,3}\p{Nd}){2,7}(#?)(?![\p{Nd}]|[ ._/–—-]{1,3}\p{Nd}|\s+\p{Lu}\p{Ll}|\s?(?:km|%))/u;

/**
 * Whether a text tells how to get in: a labelled code, a password in any of
 * the forms above, a number to key in at a lock, or one of `codes` -- the
 * ones on file -- in a sentence about getting in or alone on its line. One
 * of those anywhere else is a house number that happens to be the same.
 */
export function tellsSecret(text: string, codes: string[] = []) {
  if (text.search(ACCESS_CODE) >= 0 || TOLD.some((pattern) => pattern.test(text))) return true;
  const known = knownCodesPattern(codes.filter(isCode));
  return sentencesOf(text).some((sentence) => {
    const punched = PUNCHED_CODE.exec(sentence);
    if (punched && (punched[1] || AT_A_LOCK.test(sentence))) return true;
    if (!known) return false;
    const rest = sentence.replace(known, "");
    return rest !== sentence && (WAY_IN.test(sentence) || !/[\p{L}\p{Nd}]/u.test(rest));
  });
}

/** What a car's pickup password field holds is free text: "4471" and "GREEN"
 *  are codes, "key in the glovebox" is a sentence. */
const isCode = (value: string) => value.trim().length <= 16 && (/\d/.test(value) || /^\p{Lu}{3,}$/u.test(value.trim())) && !/\p{Script=Han}{2}|[a-z]{3,}\s+[a-z]{2,}/iu.test(value);

/** Between the digits of one phone number, however it is typed. */
const GAP = String.raw`[\s()./+\-\u2010-\u2015\u2212·•]{0,4}`;
/** Seven digits or more in a row, whatever stands between them. */
export const DIGIT_RUN = new RegExp(String.raw`\d(?:${GAP}\d){6,}`, "g");

const MESSENGER = /^https?:\/\/(?:[\w-]+\.)?(?:wa\.me|whatsapp\.com|t\.me|telegram\.me|line\.me|m\.me)(?=[/?#]|$)/i;
const TELLING_PARAMETER = /[?&#;](?:\w*(?:pin|code|pass|pwd|token|otp|secret|phone|tel|mobile|email|mail)\w*)=/i;

/**
 * A link without what belongs to a person: a messenger link is a phone
 * number, and what follows "?" may be a code or one. A link that carries
 * neither is left whole, so that it still works.
 */
export function bareLink(link: string, codes: string[] = []) {
  if (MESSENGER.test(link)) return "[phone]";
  const at = link.search(/[?#]/);
  if (at < 0) return link;
  const rest = link.slice(at);
  const known = knownCodesPattern(codes);
  const telling = TELLING_PARAMETER.test(rest) || (known?.test(rest) ?? false) || /[=/]\+?1?\d{10}(?=[&#]|$)|=%2B\d/i.test(rest);
  return telling ? link.slice(0, at) : link;
}
export const LINK = /https?:\/\/[^\s<>"'“”，。）)]+/gi;
export const bareLinks = (text: string, codes: string[] = []) => text.replace(LINK, (link) => bareLink(link, codes));
