// Ported from HostHub (v1.94.0).
import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanTabLabel, inferLabel, readDocusignExports } from "../lib/contract-docusign-import";

// The shape DocuSign's template "Download" gives, cut to what the import reads.
function lease(variant: "continue" | "vacate") {
  return {
    name: variant === "vacate" ? "(租约_到期不续) BC Rental Agreement" : "(租约_到期自动续租) BC Rental Agreement",
    emailSubject: "Complete with DocuSign:",
    documents: [
      { documentId: "1", name: "1-6.pdf", pages: "6", documentBase64: "UlRCLTE=" },
      ...(variant === "vacate" ? [{ documentId: "4", name: "rtb8.pdf", pages: "1", documentBase64: "UlRCLTg=" }] : []),
    ],
    recipients: {
      signers: [
        {
          roleName: "Landlord",
          email: "host@example.com",
          routingOrder: "1",
          tabs: {
            textTabs: [{ documentId: "1", pageNumber: "2", xPosition: "120", yPosition: "300", width: "200", height: "20", tabLabel: "Text 6623f0a4-fffc-464a-981c-6aabe3fe4d77", required: "true", value: "" }],
            checkboxTabs: [
              { documentId: "1", pageNumber: "2", xPosition: variant === "vacate" ? "90" : "91", yPosition: variant === "vacate" ? "360" : "337", name: variant === "vacate" ? "E) tenancy is ended" : "D) month-to-month", selected: "true", tabLabel: "x 9daba26b-cd8b-493c-a0ea-3355b4023563" },
            ],
            signHereTabs: [{ documentId: "1", pageNumber: "6", xPosition: "161", yPosition: "231", scaleValue: "0.92" }],
            ...(variant === "vacate"
              ? { radioGroupTabs: [{ documentId: "4", groupName: "time?", radios: [{ pageNumber: "1", xPosition: "154", yPosition: "554", value: "AM", selected: "false" }, { pageNumber: "1", xPosition: "243", yPosition: "554", value: "PM", selected: "true" }] }] }
              : {}),
            signerAttachmentTabs: [{ documentId: "1", pageNumber: "6", xPosition: "527", yPosition: "681" }],
          },
        },
        {
          roleName: "Tenant",
          email: "",
          routingOrder: "2",
          tabs: {
            signHereTabs: [{ documentId: "1", pageNumber: "6", xPosition: variant === "vacate" ? "112" : "111", yPosition: "366" }],
            dateSignedTabs: [{ documentId: "1", pageNumber: "6", xPosition: "428", yPosition: "374", width: "0", height: "0" }],
          },
        },
      ],
    },
  };
}

test("two variants of one lease read into one template", () => {
  const r = readDocusignExports([lease("continue"), lease("vacate")], "BC 租约");
  assert.equal(r.name, "BC 租约");
  // The shared RTB-1 is kept once; RTB-8 comes from the variant that has it.
  assert.deepEqual(r.documents.map((d) => d.name), ["1-6.pdf", "rtb8.pdf"]);
  assert.deepEqual(r.roles.map((role) => [role.name, role.isSender]), [["Landlord", true], ["Tenant", false]]);
  // The same signature box a point apart is one box; the two term boxes are two.
  assert.equal(r.fields.filter((f) => f.type === "SIGNATURE" && f.roleIndex === 2).length, 1);
  const boxes = r.fields.filter((f) => f.type === "CHECKBOX");
  assert.deepEqual(boxes.map((b) => [b.hint, b.checked, b.roleIndex]), [["D) month-to-month", true, 0], ["E) tenancy is ended", true, 0]]);
  // The host's text box is filled before sending; the host's signature stays theirs.
  assert.equal(r.fields.find((f) => f.type === "TEXT")?.roleIndex, 0);
  assert.equal(r.fields.find((f) => f.type === "SIGNATURE" && f.y === 231)?.roleIndex, 1);
  // A radio group becomes one RADIO per option, sharing the group.
  const radios = r.fields.filter((f) => f.type === "RADIO");
  assert.deepEqual(radios.map((f) => [f.groupName, f.optionValue, f.checked, f.docIndex]), [["time?", "AM", false, 1], ["time?", "PM", true, 1]]);
  assert.deepEqual(r.skipped, { signerAttachmentTabs: 2 });
});

test("DocuSign's generated labels are not names", () => {
  assert.equal(cleanTabLabel("Text 6623f0a4-fffc-464a-981c-6aabe3fe4d77"), null);
  assert.equal(cleanTabLabel("文本 7834dca9-12a4-4002-9bd4-fe20e6c801db"), null);
  assert.equal(cleanTabLabel("undefined_7"), null);
  assert.equal(cleanTabLabel("last name_4"), "last name");
  assert.equal(cleanTabLabel("租客电话 9daba26b-cd8b-493c-a0ea-3355b4023563"), "租客电话");
});

test("a field is named by the words to its left, else the line above", () => {
  const text = [
    { str: "Monthly rent $", x: 40, y: 300, width: 70, height: 10 },
    { str: "Tenant phone number", x: 300, y: 380, width: 100, height: 10 },
  ];
  assert.equal(inferLabel({ x: 120, y: 298, width: 80, height: 14 }, text), "Monthly rent $");
  assert.equal(inferLabel({ x: 300, y: 392, width: 120, height: 14 }, text), "Tenant phone number");
  assert.equal(inferLabel({ x: 500, y: 600, width: 50, height: 14 }, text), null);
});

test("a tick box is named by the words to its right", () => {
  const text = [
    { str: "Water", x: 120, y: 500, width: 30, height: 10 },
    { str: "Rent includes:", x: 20, y: 500, width: 80, height: 10 },
  ];
  assert.equal(inferLabel({ x: 104, y: 499, width: 12, height: 12 }, text, { rightFirst: true }), "Water");
  assert.equal(inferLabel({ x: 104, y: 499, width: 12, height: 12 }, text), "Rent includes");
});

test("the same blank drawn twice in two variants is one field", () => {
  const variant = (x: string, width: string) => ({
    name: "lease",
    documents: [{ documentId: "1", name: "1-6.pdf", pages: "6", documentBase64: "UlRC" }],
    recipients: {
      signers: [
        {
          roleName: "Landlord",
          email: "host@example.com",
          routingOrder: "1",
          tabs: { textTabs: [{ documentId: "1", pageNumber: "2", xPosition: x, yPosition: "300", width, height: "20", tabLabel: "Text" }] },
        },
      ],
    },
  });
  const r = readDocusignExports([variant("120", "200"), variant("131", "180")]);
  assert.equal(r.fields.length, 1);
});
