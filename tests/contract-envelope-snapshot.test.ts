// Ported from HostHub (v1.94.0); TATO documents carry a pathname as well as a URL.
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { PDFDocument } from "pdf-lib";
import { parseChoices, resolveChoices } from "../lib/contract-choices";
import {
  SENDER_ROLE,
  enforceRadioExclusivity,
  envelopeDocument,
  fieldsForRole,
  firstMissingRequired,
  roleOf,
  type EnvelopeField,
} from "../lib/contract-envelope";
import { assignRecipients } from "../lib/contract-recipients";
import { extractPages, planSnapshotFields } from "../lib/contract-send";

function field(over: Partial<EnvelopeField> & { id: string }): EnvelopeField {
  return {
    type: "TEXT",
    label: over.id,
    required: true,
    recipientIndex: 1,
    page: 1,
    x: 0.1,
    y: 0.1,
    width: 0.2,
    height: 0.03,
    placeholder: null,
    defaultValue: null,
    fontSize: null,
    groupName: null,
    optionValue: null,
    ...over,
  };
}

// The BC lease: 6 pages of RTB-1, two pages each of the condo and house
// addenda, one page of RTB-8.
const LEASE_CHOICES = [
  {
    key: "home",
    label: "房屋类型",
    options: [
      { key: "condo", label: "公寓", pages: [7, 8] },
      { key: "house", label: "House", pages: [9, 10] },
    ],
  },
  {
    key: "term",
    label: "到期方式",
    options: [
      { key: "vacate", label: "到期搬离", pages: [11], check: ["box-vacate"] },
      { key: "continue", label: "到期转月租", check: ["box-continue"] },
    ],
    defaultOption: "continue",
  },
];

describe("send-time choices", () => {
  const fieldIds = new Set(["box-vacate", "box-continue"]);
  const choices = parseChoices(LEASE_CHOICES, { pageCount: 11, fieldIds });

  test("a house lease that ends at the term keeps RTB-1, the house addendum and RTB-8", () => {
    const r = resolveChoices(choices, { home: "house", term: "vacate" }, 11);
    assert.deepEqual(r.keptPages, [1, 2, 3, 4, 5, 6, 9, 10, 11]);
    assert.deepEqual([...r.checkedFieldIds], ["box-vacate"]);
    assert.deepEqual(r.summary, ["房屋类型: House", "到期方式: 到期搬离"]);
  });

  test("defaults apply when nothing is picked: first option, or the declared default", () => {
    const r = resolveChoices(choices, {}, 11);
    assert.deepEqual(r.selections, { home: "condo", term: "continue" });
    assert.deepEqual(r.keptPages, [1, 2, 3, 4, 5, 6, 7, 8]);
    assert.deepEqual([...r.checkedFieldIds], ["box-continue"]);
  });

  test("fields that belong to one option do not go out with the other", () => {
    const withInitials = parseChoices(
      [
        {
          key: "term",
          label: "到期方式",
          options: [
            { key: "continue", label: "到期转月租" },
            { key: "vacate", label: "到期搬离", fields: ["initials-landlord", "initials-tenant", "not-ours"] },
          ],
        },
      ],
      { pageCount: 11, fieldIds: new Set(["initials-landlord", "initials-tenant"]) },
    );
    assert.deepEqual(withInitials[0].options[1].fields, ["initials-landlord", "initials-tenant"]);
    const rolling = resolveChoices(withInitials, { term: "continue" }, 11);
    assert.deepEqual([...rolling.droppedFieldIds], ["initials-landlord", "initials-tenant"]);
    assert.equal(resolveChoices(withInitials, { term: "vacate" }, 11).droppedFieldIds.size, 0);
    const out = planSnapshotFields(
      [field({ id: "initials-tenant", page: 2, recipientIndex: 2 }), field({ id: "sign-tenant", page: 6, recipientIndex: 2 })],
      rolling.keptPages,
      new Set(),
      rolling.droppedFieldIds,
    );
    assert.deepEqual(out.map((f) => f.id), ["sign-tenant"]);
  });

  test("malformed choices are dropped, not fatal; unknown pages and fields too", () => {
    const parsed = parseChoices(
      [
        { key: "bad key!", label: "x", options: [] },
        { key: "one", label: "Only one option", options: [{ key: "a", label: "A" }] },
        { key: "ok", label: "OK", options: [{ key: "a", label: "A", pages: [2, 99], check: ["nope"] }, { key: "b", label: "B" }] },
      ],
      { pageCount: 3, fieldIds },
    );
    assert.equal(parsed.length, 1);
    assert.deepEqual(parsed[0].options[0], { key: "a", label: "A", pages: [2] });
  });
});

describe("the envelope snapshot", () => {
  test("fields on left-out pages and of left-out roles do not go out; the rest are renumbered", () => {
    const fields = [
      field({ id: "p1-tenant", page: 1, recipientIndex: 2 }),
      field({ id: "p7-condo", page: 7, recipientIndex: 2 }),
      field({ id: "p9-house", page: 9, recipientIndex: 2 }),
      field({ id: "p6-owner", page: 6, recipientIndex: 3 }),
      field({ id: "p2-sender", page: 2, recipientIndex: SENDER_ROLE }),
      field({ id: "p11-rtb8", page: 11, recipientIndex: 2 }),
    ];
    const kept = [1, 2, 3, 4, 5, 6, 9, 10, 11];
    const out = planSnapshotFields(fields, kept, new Set([3]));
    assert.deepEqual(
      out.map((f) => [f.id, f.page]),
      [["p1-tenant", 1], ["p9-house", 7], ["p2-sender", 2], ["p11-rtb8", 9]],
    );
  });

  test("extracting pages keeps exactly the kept pages, in order", async () => {
    const pdf = await PDFDocument.create();
    for (let i = 0; i < 4; i++) pdf.addPage([600 + i, 800]);
    const bytes = Buffer.from(await pdf.save());
    const out = await extractPages(bytes, [1, 3, 4]);
    assert.deepEqual(out.pageSizes.map((p) => p.width), [600, 602, 603]);
  });

  test("an envelope with a snapshot never reads its template; an old one still does", () => {
    const template = {
      pdfUrl: "/api/contracts/templates/t/file?kind=pdf",
      pdfPathname: "contracts/templates/t/template.pdf",
      pageCount: 3,
      pageSizes: null,
      fields: [{ ...field({ id: "live" }), sortOrder: 0 }],
    };
    const old = envelopeDocument({ template });
    assert.equal(old.snapshot, false);
    assert.equal(old.fields[0].id, "live");
    const sent = envelopeDocument({
      pdfUrl: "https://blob/envelope.pdf",
      pdfPathname: "contracts/envelopes/e/document.pdf",
      pageCount: 2,
      fieldsSnapshot: [field({ id: "frozen" })],
      template,
    });
    assert.equal(sent.snapshot, true);
    assert.equal(sent.pdfUrl, "https://blob/envelope.pdf");
    // TATO: the server stamps the envelope's own file, never the template's.
    assert.equal(sent.pdfPathname, "contracts/envelopes/e/document.pdf");
    assert.equal(old.pdfPathname, "contracts/templates/t/template.pdf");
    assert.deepEqual(sent.fields.map((f) => f.id), ["frozen"]);
  });
});

describe("roles", () => {
  const roles = [
    { name: "房东", email: "host@example.com", signingOrder: 1 },
    { name: "租客", email: "", signingOrder: 2 },
    { name: "屋主", email: "", signingOrder: 3, optional: true },
  ];

  test("a missing required person is refused, not silently renumbered", () => {
    const r = assignRecipients(roles, [
      { name: "Host", email: "host@example.com" },
      { name: "", email: "" },
      { name: "Owner", email: "owner@example.com" },
    ]);
    assert.deepEqual(r, { ok: false, error: "missing_recipient", role: "租客" });
  });

  test("an optional role left empty is omitted, and its people keep their roles", () => {
    const r = assignRecipients(roles, [
      { roleIndex: 1, name: "Host", email: "host@example.com" },
      { roleIndex: 2, name: "Tenant", email: "t@example.com" },
    ]);
    assert.ok(r.ok);
    if (!r.ok) return;
    assert.deepEqual(r.recipients.map((p) => p.roleIndex), [1, 2]);
    assert.deepEqual([...r.omittedRoles], [3]);
  });

  test("a bad address is reported as such", () => {
    const r = assignRecipients(roles, [
      { roleIndex: 1, name: "Host", email: "host@example.com" },
      { roleIndex: 2, name: "Tenant", email: "not-an-email" },
    ]);
    assert.deepEqual(r, { ok: false, error: "invalid_email", role: "租客" });
  });

  test("fields go to the role, not the position in the signing queue", () => {
    const fields = [field({ id: "a", recipientIndex: 1 }), field({ id: "b", recipientIndex: 3 }), field({ id: "s", recipientIndex: SENDER_ROLE })];
    // The owner (role 3) signs second when role 2 was left out.
    const owner = { roleIndex: 3, signingOrder: 2 };
    assert.equal(roleOf(owner), 3);
    assert.deepEqual(fieldsForRole(fields, roleOf(owner)).map((f) => f.id), ["b"]);
    // Old recipients have no roleIndex: their signing order stands in.
    assert.equal(roleOf({ roleIndex: null, signingOrder: 2 }), 2);
  });
});

describe("what counts as filled", () => {
  test("a required radio group needs exactly one answer; derived fields need none", () => {
    const fields = [
      field({ id: "fixed", type: "RADIO", groupName: "term", optionValue: "fixed" }),
      field({ id: "monthly", type: "RADIO", groupName: "term", optionValue: "monthly" }),
      field({ id: "date", type: "DATE_SIGNED" }),
      field({ id: "name", type: "FULL_NAME" }),
      field({ id: "init", type: "INITIALS" }),
    ];
    const none = firstMissingRequired(fields, []);
    assert.equal(none?.id, "fixed");
    const both = enforceRadioExclusivity(fields, [
      { fieldId: "fixed", value: null, signature: null, checked: true },
      { fieldId: "monthly", value: null, signature: null, checked: true },
    ]);
    assert.deepEqual(both.map((v) => [v.fieldId, v.checked, v.value]), [["fixed", false, null], ["monthly", true, "monthly"]]);
    const missingInitials = firstMissingRequired(fields, both);
    assert.equal(missingInitials?.id, "init");
    const done = firstMissingRequired(fields, [...both, { fieldId: "init", value: null, signature: "data:image/png;base64,xx", checked: null }]);
    assert.equal(done, null);
  });
});
