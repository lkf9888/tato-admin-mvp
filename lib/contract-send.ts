import { mkdir, writeFile } from "fs/promises";
import path from "path";
import { PDFDocument } from "pdf-lib";

import { pageRemap, parseChoices, resolveChoices } from "@/lib/contract-choices";
import { fetchDocumentBytes } from "@/lib/contract-documents";
import { SENDER_ROLE, toEnvelopeField, type EnvelopeField } from "@/lib/contract-envelope";
import { resolveUploadPath } from "@/lib/uploads";

/**
 * Freeze what an envelope is signed on, at the moment it is sent (ported from
 * HostHub, v1.92.0).
 *
 * The choices decide which template pages go out; the omitted optional roles
 * take their fields with them. When every page goes, the envelope points at the
 * template's own file -- template PDFs are written once to a fresh, stamped
 * path and never overwritten (an edit writes a new file, see
 * makeContractTemplatePdfPath), so that pathname is as fixed as a copy. When
 * pages are left out, the kept ones become the envelope's own file.
 *
 * Unlike HostHub, files live on the upload volume rather than in a public blob
 * store, so the envelope's document is served by
 * /api/contracts/envelopes/[id]/document, gated by a signer's token or an
 * admin session -- never by the template's own file route, which only serves
 * the template's current PDF.
 */
export type TemplateForSend = {
  id: string;
  pdfPathname: string;
  pageCount: number;
  pageSizes: unknown;
  choices: unknown;
  fields: Parameters<typeof toEnvelopeField>[0][];
};

export type EnvelopeSnapshot = {
  pdfUrl: string;
  pdfPathname: string;
  pageCount: number;
  pageSizes: { page: number; width: number; height: number }[] | unknown;
  fields: EnvelopeField[];
  selections: Record<string, string>;
  summary: string[];
  /** Field ids the chosen options tick (sender values). */
  checkedFieldIds: Set<string>;
  /** Field ids any option names -- decided by the choice, not by the sender. */
  controlledFieldIds: Set<string>;
};

/** Where an envelope's own document is served from. */
export function envelopeDocumentUrl(envelopeId: string) {
  return `/api/contracts/envelopes/${envelopeId}/document`;
}

/** The pure half: which fields survive, renumbered onto the kept pages. */
export function planSnapshotFields(
  fields: EnvelopeField[],
  keptPages: number[],
  omittedRoles: Set<number>,
  droppedFieldIds: Set<string> = new Set(),
): EnvelopeField[] {
  const remap = pageRemap(keptPages);
  return fields
    .filter((field) => remap.has(field.page) && !droppedFieldIds.has(field.id))
    .filter(
      (field) =>
        field.recipientIndex == null ||
        field.recipientIndex === SENDER_ROLE ||
        !omittedRoles.has(field.recipientIndex),
    )
    .map((field) => ({ ...field, page: remap.get(field.page)! }));
}

/** A PDF holding only `keptPages` of `bytes`, in order. */
export async function extractPages(bytes: Buffer, keptPages: number[]) {
  const source = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const out = await PDFDocument.create();
  const copied = await out.copyPages(source, keptPages.map((page) => page - 1));
  for (const page of copied) out.addPage(page);
  const buffer = Buffer.from(await out.save());
  const pageSizes = out.getPages().map((page, index) => {
    const size = page.getSize();
    return { page: index + 1, width: Math.round(size.width), height: Math.round(size.height) };
  });
  return { buffer, pageSizes };
}

/**
 * What an envelope would hold, without making it: the choices resolved and the
 * fields that go out. Pure -- the send checks the sender's answers against these
 * fields before it writes anything, and the snapshot is built from the same.
 */
export function planEnvelope(
  template: Pick<TemplateForSend, "pageCount" | "choices" | "fields">,
  selections: unknown,
  omittedRoles: Set<number>,
) {
  const fieldIds = new Set(template.fields.map((f) => f.id));
  const choices = parseChoices(template.choices, { pageCount: template.pageCount, fieldIds });
  const resolved = resolveChoices(choices, selections, template.pageCount);
  const ordered = [...template.fields]
    .sort((a, b) => a.page - b.page || (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
    .map(toEnvelopeField);
  const fields = planSnapshotFields(ordered, resolved.keptPages, omittedRoles, resolved.droppedFieldIds);
  return { resolved, fields };
}

export async function buildEnvelopeSnapshot(input: {
  envelopeId: string;
  template: TemplateForSend;
  selections: unknown;
  omittedRoles: Set<number>;
}): Promise<EnvelopeSnapshot> {
  const { template } = input;
  const { resolved, fields } = planEnvelope(template, input.selections, input.omittedRoles);
  const pdfUrl = envelopeDocumentUrl(input.envelopeId);

  if (resolved.keptPages.length === template.pageCount) {
    return {
      pdfUrl,
      pdfPathname: template.pdfPathname,
      pageCount: template.pageCount,
      pageSizes: template.pageSizes,
      fields,
      selections: resolved.selections,
      summary: resolved.summary,
      checkedFieldIds: resolved.checkedFieldIds,
      controlledFieldIds: resolved.controlledFieldIds,
    };
  }

  const bytes = await fetchDocumentBytes(template.pdfPathname);
  const extracted = await extractPages(bytes, resolved.keptPages);
  const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  const pathname = path.posix.join("contracts", "envelopes", input.envelopeId, `document-${stamp}.pdf`);
  const absolutePath = resolveUploadPath(pathname);
  await mkdir(path.dirname(absolutePath), { recursive: true });
  await writeFile(absolutePath, extracted.buffer);
  return {
    pdfUrl,
    pdfPathname: pathname,
    pageCount: extracted.pageSizes.length,
    pageSizes: extracted.pageSizes,
    fields,
    selections: resolved.selections,
    summary: resolved.summary,
    checkedFieldIds: resolved.checkedFieldIds,
    controlledFieldIds: resolved.controlledFieldIds,
  };
}
