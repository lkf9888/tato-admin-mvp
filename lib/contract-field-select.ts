/**
 * Selecting several field boxes at once, and copying them somewhere else.
 *
 * Fields are stored as fractions of the page (0–1) rather than points, so all
 * of this is plain arithmetic on unit rectangles and can be checked without a
 * PDF, a browser or a database. The editor supplies the pointer positions; the
 * decisions about what got caught and where a copy lands are here.
 */

export type Box = { x: number; y: number; width: number; height: number };

/** The nudge a paste gets when it lands on the page it was copied from. */
export const PASTE_NUDGE = 0.02;

function clamp01(value: number) {
  return Math.min(1, Math.max(0, value));
}

/**
 * The rectangle between two corners, whichever way round they were dragged.
 *
 * A lasso drawn up-and-left is the same lasso as one drawn down-and-right, and
 * the caller should not have to care which way the mouse went.
 */
export function normalizeMarquee(x1: number, y1: number, x2: number, y2: number): Box {
  const left = clamp01(Math.min(x1, x2));
  const top = clamp01(Math.min(y1, y2));
  return {
    x: left,
    y: top,
    width: clamp01(Math.max(x1, x2)) - left,
    height: clamp01(Math.max(y1, y2)) - top,
  };
}

/**
 * Whether two rectangles share any area.
 *
 * Touching edges do not count: a lasso dragged flush against the left edge of a
 * box should not take it, or a careful drag between two columns would pick up
 * the column it deliberately stopped at.
 */
export function boxesOverlap(a: Box, b: Box): boolean {
  return (
    a.x < b.x + b.width
    && b.x < a.x + a.width
    && a.y < b.y + b.height
    && b.y < a.y + a.height
  );
}

/**
 * Which fields a lasso caught.
 *
 * Touching is enough — a box only has to be under part of the lasso, not
 * wholly inside it. Requiring containment means a lasso thrown around a column
 * of signature boxes silently misses the one that stuck out a little, and the
 * host does not find out until the contract goes out short a signature.
 */
export function fieldsInMarquee<T extends Box & { id: string; page: number }>(
  fields: T[],
  page: number,
  marquee: Box,
): string[] {
  // A lasso with no area is a click that happened to move a pixel. Returning
  // everything it grazed would clear the selection on a twitch.
  if (marquee.width <= 0 || marquee.height <= 0) return [];
  return fields
    .filter((field) => field.page === page && boxesOverlap(field, marquee))
    .map((field) => field.id);
}

/**
 * How far to shift a pasted group.
 *
 * One shift for the whole group, not one per box: clamping each box to the page
 * on its own would squash the layout of anything pasted near an edge, and the
 * point of copying a block of fields is that it arrives still looking like the
 * block. If the group cannot take the full nudge without part of it leaving the
 * page, the nudge shrinks — to zero if it has to, which lands the copy exactly
 * on the original rather than off the edge where nobody can reach it.
 */
export function pasteShift(sources: Box[], nudge = PASTE_NUDGE): { dx: number; dy: number } {
  if (!sources.length) return { dx: 0, dy: 0 };
  const right = Math.max(...sources.map((box) => box.x + box.width));
  const bottom = Math.max(...sources.map((box) => box.y + box.height));
  const left = Math.min(...sources.map((box) => box.x));
  const top = Math.min(...sources.map((box) => box.y));
  return {
    dx: Math.max(-left, Math.min(nudge, 1 - right)),
    dy: Math.max(-top, Math.min(nudge, 1 - bottom)),
  };
}

/**
 * Where each copied box lands.
 *
 * `nudge` is false when the copy is going to a different page: there is nothing
 * underneath it to be confused with, so it should arrive in exactly the place
 * it occupied on the page it came from.
 */
export function pastePlacement<T extends Box>(sources: T[], nudge: boolean): Box[] {
  const { dx, dy } = nudge ? pasteShift(sources) : { dx: 0, dy: 0 };
  return sources.map((box) => ({
    x: clamp01(box.x + dx),
    y: clamp01(box.y + dy),
    width: box.width,
    height: box.height,
  }));
}
