"use client";

import { inferLabel, readDocusignExports, type PageText } from "@/lib/contract-docusign-import";

/**
 * Turn DocuSign export files into what the template API takes: one merged PDF
 * and the field list, in our coordinates. Runs in the browser — the exports are
 * large (a scanned lease is 8 MB of base64) and never need to reach the server.
 */
export type DocusignTemplateDraft = {
  name: string;
  pdf: Blob;
  pageCount: number;
  recipients: Array<{ name: string; email: string; optional: boolean }>;
  fields: Array<{
    type: string;
    label: string;
    required: boolean;
    recipientIndex: number;
    page: number;
    x: number;
    y: number;
    width: number;
    height: number;
    defaultValue: string | null;
    fontSize: number | null;
    groupName: string | null;
    optionValue: string | null;
  }>;
  /** DocuSign tab kinds left out (attachments, notes…), with counts. */
  skipped: Record<string, number>;
  /** How many fields still have only a generic name. */
  unnamed: number;
};

const TYPE_NAMES: Record<string, string> = {
  TEXT: "Text",
  DATE: "Date",
  CHECKBOX: "Checkbox",
  RADIO: "Option",
  SIGNATURE: "Signature",
  INITIALS: "Initials",
  DATE_SIGNED: "Date signed",
  FULL_NAME: "Full name",
};

function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export async function buildDocusignTemplate(files: File[], name?: string): Promise<DocusignTemplateDraft> {
  const parsed = await Promise.all(files.map(async (file) => JSON.parse(await file.text()) as unknown));
  const imported = readDocusignExports(parsed, name);
  if (imported.documents.length === 0) throw new Error("no_documents");

  const { PDFDocument, rgb } = await import("pdf-lib");
  const merged = await PDFDocument.create();
  const pageOffset: number[] = [];
  for (const doc of imported.documents) {
    const source = await PDFDocument.load(base64ToBytes(doc.base64), { ignoreEncryption: true });
    // A fillable form keeps its own boxes over the page and would sit on top of
    // ours on the signing page; its current values become part of the page.
    try {
      const form = source.getForm();
      if (form.getFields().length) form.flatten();
    } catch {
      /* leave it */
    }
    pageOffset.push(merged.getPageCount());
    const pages = await merged.copyPages(source, source.getPageIndices());
    for (const page of pages) merged.addPage(page);
  }

  // Read the merged pages' text once: to name fields DocuSign only called
  // "Text", and to find DocuSign's "Envelope ID" stamp, which its download
  // writes onto every page and which has no place on a TATO contract.
  const firstPass = await merged.save();
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.mjs", import.meta.url).toString();
  const reader = await pdfjs.getDocument({ data: firstPass.slice() }).promise;
  const pageTexts: PageText[] = [];
  const pdfPages = merged.getPages();
  for (let index = 0; index < reader.numPages; index++) {
    const page = await reader.getPage(index + 1);
    const viewport = page.getViewport({ scale: 1 });
    const content = await page.getTextContent();
    const items: PageText = [];
    for (const raw of content.items) {
      const item = raw as { str?: string; transform?: number[]; width?: number; height?: number };
      if (!item.str || !item.transform) continue;
      const height = item.height || Math.abs(item.transform[3]) || 8;
      const x = item.transform[4];
      const yTop = viewport.height - item.transform[5] - height;
      items.push({ str: item.str, x, y: yTop, width: item.width ?? 0, height });
      if (/docusign envelope id/i.test(item.str)) {
        pdfPages[index]?.drawRectangle({
          x: x - 2,
          y: item.transform[5] - 2,
          width: Math.max(item.width ?? 0, 260) + 4,
          height: height + 4,
          color: rgb(1, 1, 1),
        });
      }
    }
    pageTexts.push(items);
  }

  const counters: Record<string, number> = {};
  let unnamed = 0;
  const fields = imported.fields.map((field) => {
    const page = pageOffset[field.docIndex] + field.docPage;
    const pdfPage = pdfPages[page - 1];
    const size = pdfPage ? pdfPage.getSize() : { width: 612, height: 792 };
    // A checkbox's DocuSign name is the sentence beside its row ("D) At the end of
    // this time…"); a generic one ("Checkbox 59") is not, and the words to the
    // box's right are better.
    let label = field.hint;
    if (!label && field.type !== "SIGNATURE" && field.type !== "INITIALS" && field.type !== "DATE_SIGNED" && field.type !== "FULL_NAME") {
      label = inferLabel(field, pageTexts[page - 1] ?? [], {
        rightFirst: field.type === "CHECKBOX" || field.type === "RADIO",
      });
    }
    if (!label) {
      counters[field.type] = (counters[field.type] ?? 0) + 1;
      label = `${TYPE_NAMES[field.type] ?? field.type} ${counters[field.type]}`;
      if (field.type === "TEXT" || field.type === "CHECKBOX") unnamed++;
    }
    return {
      type: field.type,
      label,
      required: field.required,
      recipientIndex: field.roleIndex,
      page,
      x: clamp(field.x / size.width, 0, 0.98),
      y: clamp(field.y / size.height, 0, 0.98),
      width: clamp(field.width / size.width, 0.015, 1),
      height: clamp(field.height / size.height, 0.012, 1),
      // A box DocuSign had ticked, or an option it had chosen, is the default.
      defaultValue: field.type === "CHECKBOX" || field.type === "RADIO" ? (field.checked ? "true" : null) : field.defaultValue,
      fontSize: field.fontSize,
      groupName: field.groupName,
      optionValue: field.optionValue,
    };
  });

  const bytes = await merged.save();
  return {
    name: imported.name,
    pdf: new Blob([bytes.slice().buffer], { type: "application/pdf" }),
    pageCount: merged.getPageCount(),
    recipients: imported.roles.map((role) => ({ name: role.name, email: role.email, optional: false })),
    fields,
    skipped: imported.skipped,
    unnamed,
  };
}

function clamp(value: number, min: number, max: number) {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}
