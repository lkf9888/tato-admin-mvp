// Ported from HostHub (v1.94.0).
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { PDFDocument } from "pdf-lib";
import {
  checkPageMove,
  checkPageRemoval,
  pageOrderAfterMove,
  remapFieldPages,
  remapFieldPagesForOrder,
  PAGE_EDIT_BLOCKING_STATUSES,
} from "../lib/contract-pages";

/**
 * Deleting a page out of a contract template.
 *
 * The tests worth having are not about the PDF — pdf-lib removes a page
 * reliably. They are about the things that point AT pages, because a field
 * left on its old number lands on the wrong page of a document somebody then
 * signs.
 */

describe("whether a page may go at all", () => {
  test("the last page cannot, because a template needs one", () => {
    assert.deepEqual(checkPageRemoval({ page: 1, pageCount: 1, inFlightEnvelopes: 0 }), {
      ok: false,
      reason: "last_page",
    });
  });

  test("a page number outside the document is refused, not clamped", () => {
    for (const page of [0, -1, 4, 1.5]) {
      const out = checkPageRemoval({ page, pageCount: 3, inFlightEnvelopes: 0 });
      assert.equal(out.ok, false, `page ${page} was allowed`);
      if (!out.ok) assert.equal(out.reason, "out_of_range");
    }
  });

  test("a template someone is part-way through signing is frozen", () => {
    // THE safety rule. A sent envelope reads the template's PDF live, so
    // deleting a page changes the document under a signer — possibly one who
    // has already signed a page that would no longer exist.
    const out = checkPageRemoval({ page: 2, pageCount: 3, inFlightEnvelopes: 2 });
    assert.equal(out.ok, false);
    if (!out.ok && out.reason === "envelopes_in_flight") assert.equal(out.count, 2);
    else assert.fail("wrong refusal");
  });

  test("completed and draft envelopes do not freeze it", () => {
    // Completed ones carry their own signed PDF and hash, so they cannot be
    // altered by anything done here; drafts have been sent to nobody.
    assert.ok(!PAGE_EDIT_BLOCKING_STATUSES.includes("COMPLETED" as never));
    assert.ok(!PAGE_EDIT_BLOCKING_STATUSES.includes("DRAFT" as never));
    assert.deepEqual(checkPageRemoval({ page: 2, pageCount: 3, inFlightEnvelopes: 0 }), {
      ok: true,
    });
  });
});

describe("where the fields end up", () => {
  const fields = [
    { id: "a", page: 1 },
    { id: "b", page: 2 },
    { id: "c", page: 2 },
    { id: "d", page: 3 },
    { id: "e", page: 5 },
  ];

  test("fields on the page go with it", () => {
    const { deletedIds } = remapFieldPages(fields, 2);
    assert.deepEqual(deletedIds.sort(), ["b", "c"]);
  });

  test("everything after it shifts down exactly one", () => {
    const { moved } = remapFieldPages(fields, 2);
    assert.deepEqual(moved, [
      { id: "d", page: 2 },
      { id: "e", page: 4 },
    ]);
  });

  test("everything before it is left alone, and not rewritten", () => {
    // Absent from `moved` on purpose: the caller writes only what changed, so
    // a field that did not move must not appear as an update.
    const { moved, deletedIds } = remapFieldPages(fields, 3);
    assert.ok(!moved.some((m) => m.id === "a"));
    assert.ok(!moved.some((m) => m.id === "b"));
    assert.deepEqual(deletedIds, ["d"]);
  });

  test("removing the first page renumbers every survivor", () => {
    const { deletedIds, moved } = remapFieldPages(fields, 1);
    assert.deepEqual(deletedIds, ["a"]);
    assert.deepEqual(moved, [
      { id: "b", page: 1 },
      { id: "c", page: 1 },
      { id: "d", page: 2 },
      { id: "e", page: 4 },
    ]);
  });
});

describe("measuring the document after a page comes out", () => {
  async function threePages() {
    const doc = await PDFDocument.create();
    doc.addPage([612, 792]);
    doc.addPage([842, 595]); // landscape, so a wrong survivor is obvious
    doc.addPage([612, 792]);
    return Buffer.from(await doc.save());
  }

  test("pdf-lib's getPages() is STALE after removePage — do not measure it", () => {
    // The trap, pinned rather than described. getPageCount() updates and
    // getPages() does not, so measuring the live document wrote a phantom
    // extra page into the template: one the editor drew, and nobody could
    // delete because the PDF behind it had no such page.
    return threePages().then(async (bytes) => {
      const pdf = await PDFDocument.load(bytes);
      pdf.removePage(0);
      assert.equal(pdf.getPageCount(), 2, "count should update");
      assert.equal(pdf.getPages().length, 3, "if this is 2, pdf-lib fixed it — simplify the route");
    });
  });

  test("reloading the saved bytes gives the real pages, in the real order", () => {
    return threePages().then(async (bytes) => {
      const pdf = await PDFDocument.load(bytes);
      pdf.removePage(0);
      const saved = await PDFDocument.load(Buffer.from(await pdf.save()));
      const sizes = saved.getPages().map((p, index) => {
        const size = p.getSize();
        return {
          page: index + 1,
          width: Math.round(size.width),
          height: Math.round(size.height),
        };
      });
      assert.equal(sizes.length, 2);
      // The landscape page was second; removing the first makes it first, and
      // it must still be landscape — renumbering is not resizing.
      assert.deepEqual(sizes[0], { page: 1, width: 842, height: 595 });
      assert.deepEqual(sizes[1], { page: 2, width: 612, height: 792 });
    });
  });
});

/**
 * Dragging a page to a new position.
 *
 * Same shape of risk as deleting one, minus the deletion: nothing is lost, but
 * every field has to travel with the page it was drawn on. The subtle part is
 * what `to` means — see checkPageMove.
 */

describe("whether a page may be moved", () => {
  test("a drag that lands where it started is allowed, and flagged as nothing to do", () => {
    assert.deepEqual(checkPageMove({ from: 2, to: 2, pageCount: 4, inFlightEnvelopes: 0 }), {
      ok: true,
      noop: true,
    });
  });

  test("positions outside the document are refused, not clamped", () => {
    for (const [from, to] of [[0, 2], [1, 5], [2.5, 1], [-1, 1], [1, 0]]) {
      const out = checkPageMove({ from, to, pageCount: 4, inFlightEnvelopes: 0 });
      assert.equal(out.ok, false, `${from}→${to} was allowed`);
    }
  });

  test("a signature already out for signing stops the move", () => {
    assert.deepEqual(checkPageMove({ from: 1, to: 3, pageCount: 4, inFlightEnvelopes: 2 }), {
      ok: false,
      reason: "envelopes_in_flight",
      count: 2,
    });
  });

  // Otherwise the same drag would be refused or accepted depending only on
  // where the mouse happened to stop, while a contract is out for signature.
  test("an in-flight envelope outranks the drag having gone nowhere", () => {
    const out = checkPageMove({ from: 2, to: 2, pageCount: 4, inFlightEnvelopes: 1 });
    assert.equal(out.ok, false);
  });
});

describe("the order a move produces", () => {
  test("`to` is the finished position, not an index into the old list", () => {
    // Dragging page 1 to position 3 of four leaves it third — counted in the
    // document you end up with.
    assert.deepEqual(pageOrderAfterMove(4, 1, 3), [2, 3, 1, 4]);
    assert.deepEqual(pageOrderAfterMove(4, 2, 4), [1, 3, 4, 2]);
    assert.deepEqual(pageOrderAfterMove(4, 4, 1), [4, 1, 2, 3]);
  });

  test("moving a page onto itself changes nothing", () => {
    assert.deepEqual(pageOrderAfterMove(3, 2, 2), [1, 2, 3]);
  });
});

describe("where the fields end up after a reorder", () => {
  const fields = [
    { id: "a", page: 1 },
    { id: "b", page: 2 },
    { id: "c", page: 3 },
    { id: "d", page: 3 },
  ];

  test("every field travels with the page it was drawn on", () => {
    // Page 1 goes to the back: 1→3, 2→1, 3→2.
    const moved = remapFieldPagesForOrder(fields, [2, 3, 1]);
    assert.deepEqual(moved.sort((x, y) => x.id.localeCompare(y.id)), [
      { id: "a", page: 3 },
      { id: "b", page: 1 },
      { id: "c", page: 2 },
      { id: "d", page: 2 },
    ]);
  });

  test("fields that did not change page are left out of the write", () => {
    // Swapping 2 and 3 leaves page 1 alone.
    const moved = remapFieldPagesForOrder(fields, [1, 3, 2]);
    assert.deepEqual(moved.map((m) => m.id).sort(), ["b", "c", "d"]);
  });

  test("nothing is ever deleted by a reorder", () => {
    const moved = remapFieldPagesForOrder(fields, [3, 2, 1]);
    for (const item of moved) assert.ok(item.page >= 1);
  });

  test("a field on a page the order never mentions stays where it is", () => {
    // pageCount and the document have disagreed before; losing the box is the
    // worse of the two answers.
    const moved = remapFieldPagesForOrder([{ id: "x", page: 9 }], [1, 2, 3]);
    assert.deepEqual(moved, []);
  });
});

describe("moving a page in a real document", () => {
  async function fourPages() {
    const pdf = await PDFDocument.create();
    // Height carries the page's identity through the rewrite.
    for (let i = 1; i <= 4; i += 1) pdf.addPage([400, 300 + i]);
    return Buffer.from(await pdf.save());
  }

  test("removePage then insertPage produces exactly pageOrderAfterMove's order", async () => {
    for (const [from, to] of [[1, 3], [4, 1], [2, 4], [3, 2]]) {
      const pdf = await PDFDocument.load(await fourPages());
      const moving = pdf.getPages()[from - 1];
      pdf.removePage(from - 1);
      pdf.insertPage(to - 1, moving);
      const saved = await PDFDocument.load(Buffer.from(await pdf.save()));
      const got = saved.getPages().map((p) => Math.round(p.getSize().height) - 300);
      assert.deepEqual(got, pageOrderAfterMove(4, from, to), `${from}→${to}`);
    }
  });
});

// TATO addition: send-time choices follow their pages.
import { remapChoicePages } from "../lib/contract-pages";
describe("choice pages follow a page change", () => {
  const choices = [{ key: "home", label: "Home", options: [{ key: "a", label: "A", pages: [2, 3] }, { key: "b", label: "B", pages: [4] }] }];
  test("removing page 3 drops it from the option and shifts later pages", () => {
    const next = remapChoicePages(choices, (p) => (p === 3 ? null : p > 3 ? p - 1 : p)) as typeof choices;
    assert.deepEqual(next[0].options.map((o) => o.pages), [[2], [3]]);
  });
  test("moving page 4 to the front renumbers through the new order", () => {
    const order = pageOrderAfterMove(4, 4, 1);
    const at = new Map(order.map((old, i) => [old, i + 1]));
    const next = remapChoicePages(choices, (p) => at.get(p) ?? p) as typeof choices;
    assert.deepEqual(next[0].options.map((o) => o.pages), [[3, 4], [1]]);
  });
});
