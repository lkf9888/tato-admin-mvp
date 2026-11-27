// Ported from HostHub (v1.94.0).
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import {
  boxesOverlap,
  fieldsInMarquee,
  normalizeMarquee,
  pastePlacement,
  pasteShift,
  PASTE_NUDGE,
} from "../lib/contract-field-select";

/**
 * Lassoing field boxes and copying them.
 *
 * The cases worth pinning are the ones a mouse produces and a careful reading
 * of the code does not: a lasso dragged backwards, one thrown at a box that
 * only half sticks out, and a paste of a block that sits against the edge of
 * the page.
 */

describe("the rectangle a drag describes", () => {
  test("a lasso dragged up-and-left is the same as one dragged down-and-right", () => {
    assert.deepEqual(
      normalizeMarquee(0.8, 0.9, 0.2, 0.3),
      normalizeMarquee(0.2, 0.3, 0.8, 0.9),
    );
  });

  test("it never leaves the page, however far the cursor went", () => {
    const box = normalizeMarquee(-0.5, -0.5, 1.8, 1.4);
    assert.deepEqual(box, { x: 0, y: 0, width: 1, height: 1 });
  });
});

describe("what the lasso catches", () => {
  const fields = [
    { id: "a", page: 1, x: 0.1, y: 0.1, width: 0.2, height: 0.1 },
    { id: "b", page: 1, x: 0.5, y: 0.5, width: 0.2, height: 0.1 },
    { id: "c", page: 2, x: 0.1, y: 0.1, width: 0.2, height: 0.1 },
  ];

  test("a box only half inside is still caught", () => {
    // Otherwise a lasso round a column of signatures quietly misses the one
    // that stuck out, and the contract goes out short a signature.
    const caught = fieldsInMarquee(fields, 1, { x: 0.2, y: 0.15, width: 0.2, height: 0.2 });
    assert.deepEqual(caught, ["a"]);
  });

  test("fields on other pages are never caught", () => {
    const caught = fieldsInMarquee(fields, 1, { x: 0, y: 0, width: 1, height: 1 });
    assert.deepEqual(caught, ["a", "b"]);
  });

  test("an edge that merely touches does not count", () => {
    // A lasso stopped flush against a box is a lasso that deliberately stopped.
    const caught = fieldsInMarquee(fields, 1, { x: 0, y: 0, width: 0.1, height: 1 });
    assert.deepEqual(caught, []);
  });

  test("a lasso with no area takes nothing", () => {
    // A click that moved one pixel must not clear the selection.
    assert.deepEqual(fieldsInMarquee(fields, 1, { x: 0.1, y: 0.1, width: 0, height: 0 }), []);
  });

  test("overlap is symmetric", () => {
    const a = { x: 0.1, y: 0.1, width: 0.3, height: 0.3 };
    const b = { x: 0.2, y: 0.2, width: 0.3, height: 0.3 };
    assert.equal(boxesOverlap(a, b), boxesOverlap(b, a));
  });
});

describe("where a copy lands", () => {
  test("onto another page it keeps its exact place", () => {
    const sources = [{ x: 0.1, y: 0.1, width: 0.2, height: 0.1 }];
    assert.deepEqual(pastePlacement(sources, false), sources);
  });

  test("onto the same page it shifts, so the copy is visible", () => {
    const [placed] = pastePlacement([{ x: 0.1, y: 0.1, width: 0.2, height: 0.1 }], true);
    assert.ok(placed.x > 0.1 && placed.y > 0.1);
  });

  test("a block keeps its shape — one shift for all of it, not one each", () => {
    const sources = [
      { x: 0.1, y: 0.1, width: 0.2, height: 0.1 },
      { x: 0.7, y: 0.85, width: 0.3, height: 0.15 },
    ];
    const placed = pastePlacement(sources, true);
    // The second box is flush against both far edges, so the group cannot move
    // at all — and the first must not move without it.
    assert.deepEqual(placed, sources);
  });

  test("the shift shrinks to fit rather than pushing a box off the page", () => {
    const sources = [{ x: 0.5, y: 0.5, width: 0.49, height: 0.49 }];
    const { dx, dy } = pasteShift(sources);
    assert.ok(dx > 0 && dx < PASTE_NUDGE, `dx was ${dx}`);
    assert.equal(dx, dy);
    const [placed] = pastePlacement(sources, true);
    assert.ok(placed.x + placed.width <= 1 + 1e-9);
  });

  test("nothing copied means nothing to shift", () => {
    assert.deepEqual(pasteShift([]), { dx: 0, dy: 0 });
  });
});
