/**
 * Removing one page from a contract template.
 *
 * The page itself is the easy part — pdf-lib drops it in a line. What has to be
 * right is everything anchored TO a page: a signature box on page 5 becomes a
 * box on page 4 the moment page 3 goes, and a template whose fields do not move
 * with it puts the signature line in the middle of a paragraph.
 *
 * All of it is pure so the renumbering can be checked without a PDF or a
 * database; the route does the fetching, the upload and the writes.
 */

export type PageSize = { page: number; width: number; height: number };

/**
 * Envelope states that forbid editing the template's pages.
 *
 * A sent envelope reads the template's PDF LIVE — nothing is snapshotted until
 * it completes — so deleting a page would change the document under someone who
 * is part-way through signing it, or has already signed a page that no longer
 * exists. COMPLETED is absent on purpose: those carry their own signed copy and
 * a hash, so they are already beyond reach. DRAFT is absent too — nobody has
 * been sent anything yet.
 */
export const PAGE_EDIT_BLOCKING_STATUSES = ["SENT", "PARTIALLY_SIGNED"] as const;

export type PageRemovalRefusal =
  | { ok: false; reason: "last_page" }
  | { ok: false; reason: "out_of_range" }
  | { ok: false; reason: "envelopes_in_flight"; count: number };

export type PageRemovalCheck = { ok: true } | PageRemovalRefusal;

/** Whether this page may be removed at all, and if not, precisely why. */
export function checkPageRemoval(input: {
  page: number;
  pageCount: number;
  inFlightEnvelopes: number;
}): PageRemovalCheck {
  // A template with no pages is not a template. The way to get rid of the last
  // page is to delete the template.
  if (input.pageCount <= 1) return { ok: false, reason: "last_page" };
  if (!Number.isInteger(input.page) || input.page < 1 || input.page > input.pageCount) {
    return { ok: false, reason: "out_of_range" };
  }
  if (input.inFlightEnvelopes > 0) {
    return { ok: false, reason: "envelopes_in_flight", count: input.inFlightEnvelopes };
  }
  return { ok: true };
}

/**
 * What happens to each field when `removedPage` goes.
 *
 * Fields ON the page die with it — there is nowhere for them to be. Fields
 * AFTER it shift down one. Fields before it do not move, and are deliberately
 * absent from `moved` so the caller writes only what changed.
 */
export function remapFieldPages<T extends { id: string; page: number }>(
  fields: T[],
  removedPage: number,
): { deletedIds: string[]; moved: Array<{ id: string; page: number }> } {
  const deletedIds: string[] = [];
  const moved: Array<{ id: string; page: number }> = [];
  for (const field of fields) {
    if (field.page === removedPage) {
      deletedIds.push(field.id);
    } else if (field.page > removedPage) {
      moved.push({ id: field.id, page: field.page - 1 });
    }
  }
  return { deletedIds, moved };
}

export type PageMoveRefusal =
  | { ok: false; reason: "out_of_range" }
  | { ok: false; reason: "envelopes_in_flight"; count: number };

export type PageMoveCheck = { ok: true; noop: boolean } | PageMoveRefusal;

/**
 * Whether a page may be dragged from one position to another.
 *
 * `to` is where the page ends up, counted in the FINISHED document — not an
 * index into the list with the page still in it. Dragging page 2 to position 4
 * of four leaves it last, and that is the only reading a person dragging a
 * thumbnail has in mind.
 *
 * A move onto its own position is allowed and reported as `noop`: a drag that
 * lands where it started is a normal thing to do with a mouse, and refusing it
 * would put an error in front of someone who did nothing wrong. The caller
 * skips the rewrite instead.
 */
export function checkPageMove(input: {
  from: number;
  to: number;
  pageCount: number;
  inFlightEnvelopes: number;
}): PageMoveCheck {
  const valid = (value: number) =>
    Number.isInteger(value) && value >= 1 && value <= input.pageCount;
  if (!valid(input.from) || !valid(input.to)) return { ok: false, reason: "out_of_range" };
  // Checked before the no-op: an in-flight envelope means the answer is "not
  // now" whatever the positions were, and reporting "fine, nothing happened"
  // for a drag that landed home would be a different answer to the same
  // question depending on where the mouse stopped.
  if (input.inFlightEnvelopes > 0) {
    return { ok: false, reason: "envelopes_in_flight", count: input.inFlightEnvelopes };
  }
  return { ok: true, noop: input.from === input.to };
}

/**
 * The new page order, as old 1-based page numbers in their new sequence.
 *
 * `order[i]` is the page that used to be numbered `order[i]` and now sits at
 * position `i + 1`. Matches pdf-lib's removePage/insertPage exactly: take the
 * page out, then put it back at `to`.
 */
export function pageOrderAfterMove(pageCount: number, from: number, to: number): number[] {
  const order = Array.from({ length: pageCount }, (_, index) => index + 1);
  const [moving] = order.splice(from - 1, 1);
  order.splice(to - 1, 0, moving);
  return order;
}

/**
 * Where each field lands once the pages are resequenced.
 *
 * Nothing is deleted — reordering loses no page, so every field still has one.
 * Fields whose page number is unchanged are left out, so the caller writes only
 * the rows that actually moved.
 */
export function remapFieldPagesForOrder<T extends { id: string; page: number }>(
  fields: T[],
  order: number[],
): Array<{ id: string; page: number }> {
  const positionOf = new Map<number, number>();
  order.forEach((oldPage, index) => positionOf.set(oldPage, index + 1));
  const moved: Array<{ id: string; page: number }> = [];
  for (const field of fields) {
    const next = positionOf.get(field.page);
    // A field on a page the order does not mention is left alone rather than
    // dropped: pageCount and the document have disagreed before, and losing a
    // signature box is a worse answer to that than leaving it where it was.
    if (next === undefined || next === field.page) continue;
    moved.push({ id: field.id, page: next });
  }
  return moved;
}

/**
 * Send-time choices name template pages ("公寓 → pages 7, 8"), so they have
 * to follow a page through a delete or a move too -- HostHub's version left
 * them pointing at the old numbers. `newPageOf` maps an old page number to
 * its new one, or null when the page is gone.
 */
export function remapChoicePages(raw: unknown, newPageOf: (page: number) => number | null): unknown {
  if (!Array.isArray(raw)) return raw;
  return raw.map((choice) => {
    if (!choice || typeof choice !== "object") return choice;
    const record = choice as { options?: unknown };
    if (!Array.isArray(record.options)) return choice;
    return {
      ...record,
      options: record.options.map((option) => {
        if (!option || typeof option !== "object") return option;
        const o = option as { pages?: unknown };
        if (!Array.isArray(o.pages)) return option;
        const pages = o.pages
          .map((page) => (typeof page === "number" ? newPageOf(page) : null))
          .filter((page): page is number => page !== null)
          .sort((a, b) => a - b);
        return { ...o, pages };
      }),
    };
  });
}
