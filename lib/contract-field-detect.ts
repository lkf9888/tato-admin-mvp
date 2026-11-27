/**
 * Suggest field positions by reading the document's own layout.
 *
 * Placing fields by hand is the slowest part of preparing a contract: every
 * field is created at a fixed spot and dragged into place, and a form-style
 * agreement has dozens. But such a document already says where its blanks are
 * — a label ending in ":" followed by empty space IS a blank. Reading that off
 * the text layer turns "add, drag, resize" × 25 into one click plus tweaks.
 *
 * Deliberately conservative: it proposes, the host disposes. Anything it gets
 * wrong is one drag away from right, and anything it misses can still be
 * placed by clicking the page.
 */

export type DetectedTextItem = {
  /** Text with surrounding whitespace already trimmed. */
  text: string;
  /** PDF user space: x from the left, y of the BASELINE from the bottom. */
  x: number;
  y: number;
  width: number;
  height: number;
};

export type SuggestedField = {
  type: "TEXT" | "DATE" | "SIGNATURE";
  label: string;
  /** Fractions of the page, y measured from the TOP — the storage convention. */
  x: number;
  y: number;
  width: number;
  height: number;
};

/** A label needs at least this much clear space to be worth filling. */
const MIN_GAP_PT = 55;
/** Beyond this, the "blank" is almost certainly just page margin. */
const MAX_WIDTH_PT = 320;
/** Breathing room between the label and the field box. */
const PAD_PT = 3;
/** Same-line tolerance, in points. */
const LINE_TOLERANCE_PT = 4;

const LABEL_RE = /[:：]\s*$/;
/** Form labels are terse; a longer phrase is body copy introducing a list. */
const MAX_LABEL_WORDS = 3;
const MAX_CJK_LABEL_CHARS = 8;
const CJK_RE = /[\u3400-\u9fff\uf900-\ufaff]/;

/**
 * "NAME:" is a blank to fill. "The Operator does NOT:" introduces a paragraph
 * and must not become a field. Word count separates them cleanly — every real
 * label in a form-style agreement is one to three words, while prose lead-ins
 * run four or more. CJK writes no spaces, so those are judged by length.
 */
function looksLikeFormLabel(label: string): boolean {
  if (!label) return false;
  if (CJK_RE.test(label)) return [...label].length <= MAX_CJK_LABEL_CHARS;
  return label.split(/\s+/).filter(Boolean).length <= MAX_LABEL_WORDS;
}

/** Field type guessed from the label's wording. */
function typeFor(label: string): SuggestedField["type"] {
  const l = label.toLowerCase();
  if (/sign|signature|签名|簽名|盖章|蓋章/.test(l)) return "SIGNATURE";
  if (/date|日期|effective/.test(l)) return "DATE";
  return "TEXT";
}

/**
 * @param items   text runs from the page, in PDF user space
 * @param pageWidth  page width in points
 * @param pageHeight page height in points
 */
export function suggestFieldsForPage(
  items: DetectedTextItem[],
  pageWidth: number,
  pageHeight: number,
): SuggestedField[] {
  if (pageWidth <= 0 || pageHeight <= 0) return [];
  const usable = items.filter((item) => item.text.length > 0);
  const labels = usable.filter((item) => {
    if (!LABEL_RE.test(item.text)) return false;
    // A bare ":" is punctuation from the body copy, not a prompt.
    const text = item.text.replace(LABEL_RE, "").trim();
    return text.length > 0 && looksLikeFormLabel(text);
  });

  const out: SuggestedField[] = [];
  for (const label of labels) {
    const labelRight = label.x + label.width;
    // The nearest thing to the right on the same line bounds the blank; with
    // nothing there it runs to the page margin.
    const rightNeighbour = usable
      .filter(
        (item) =>
          item !== label &&
          Math.abs(item.y - label.y) < LINE_TOLERANCE_PT &&
          item.x > labelRight - 1,
      )
      .sort((a, b) => a.x - b.x)[0];
    const blankEnd = rightNeighbour ? rightNeighbour.x : pageWidth - 40;
    const gap = blankEnd - labelRight;
    // Too tight means the value is already printed on the page (a fixed
    // address, say), not a blank waiting to be filled.
    if (gap < MIN_GAP_PT) continue;

    const boxWidth = Math.min(gap - PAD_PT * 2, MAX_WIDTH_PT);
    if (boxWidth <= 0) continue;
    const boxHeight = Math.max(label.height * 1.7, 14);
    // PDF y is the baseline from the bottom; storage wants the box top as a
    // fraction from the top.
    const topPt = pageHeight - (label.y + label.height) - (boxHeight - label.height) / 2;

    out.push({
      type: typeFor(label.text),
      label: label.text.replace(LABEL_RE, "").trim().slice(0, 40),
      x: clamp01((labelRight + PAD_PT) / pageWidth),
      y: clamp01(topPt / pageHeight),
      width: clamp01(boxWidth / pageWidth),
      height: clamp01(boxHeight / pageHeight),
    });
  }

  return dedupe(out);
}

/** Drop boxes that land on top of one another (repeated headers, artefacts). */
function dedupe(fields: SuggestedField[]): SuggestedField[] {
  const kept: SuggestedField[] = [];
  for (const field of fields) {
    const clash = kept.some(
      (other) =>
        Math.abs(other.x - field.x) < 0.02 && Math.abs(other.y - field.y) < 0.012,
    );
    if (!clash) kept.push(field);
  }
  return kept;
}

function clamp01(value: number) {
  return Math.max(0, Math.min(1, value));
}
