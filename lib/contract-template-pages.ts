import "server-only";

import { PDFDocument } from "pdf-lib";
import type { Prisma } from "@prisma/client";

import { fetchDocumentBytes, uploadGeneratedTemplatePdf } from "@/lib/contract-documents";
import {
  checkPageMove,
  checkPageRemoval,
  pageOrderAfterMove,
  remapChoicePages,
  remapFieldPages,
  remapFieldPagesForOrder,
  type PageSize,
} from "@/lib/contract-pages";
import { DOCUMENT_EDIT_BLOCKING_STATUSES } from "@/lib/contract-template-edit";
import { prisma } from "@/lib/prisma";

/**
 * Deleting and moving a template's pages (ported from HostHub, v1.94.0).
 *
 * The PDF is rewritten to a new file rather than edited in place, and the
 * template is switched to it in one transaction with its fields' new page
 * numbers: a template pointing at the new PDF while its fields carried the old
 * numbers would put every signature after the change onto the wrong sheet.
 * The old file is left on disk -- an envelope frozen before the change may be
 * reading it (lib/contract-send.ts).
 *
 * Refused while a contract sent before v1.92.0 is out for signature: those
 * have no snapshot and read the template live.
 */

type Outcome =
  | { ok: true; template: Awaited<ReturnType<typeof loadTemplate>>; changedFields: number }
  | { ok: false; status: number; body: { error: string; count?: number; detail?: string } };

function loadTemplate(id: string, workspaceId: string) {
  return prisma.contractTemplate.findFirst({
    where: { id, workspaceId },
    include: {
      fields: { orderBy: [{ page: "asc" }, { sortOrder: "asc" }] },
      recipients: { orderBy: { signingOrder: "asc" } },
    },
  });
}

async function liveEnvelopeCount(workspaceId: string, templateId: string) {
  return prisma.contractEnvelope.count({
    where: {
      workspaceId,
      templateId,
      pdfPathname: null,
      status: { in: [...DOCUMENT_EDIT_BLOCKING_STATUSES] },
    },
  });
}

/** Rewrite the PDF with `mutate`, measured off a reload of the saved bytes. */
async function rewritePdf(
  template: { id: string; name: string; pdfPathname: string },
  baseUrl: string,
  mutate: (pdf: PDFDocument) => void | { error: string },
) {
  const bytes = await fetchDocumentBytes(template.pdfPathname);
  // Documents arrive with an owner password and no restriction that matters;
  // the operator uploaded this one to edit it.
  const pdf = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const refused = mutate(pdf);
  if (refused) return refused;
  const output = Buffer.from(await pdf.save());
  // Off a RELOAD, not `pdf`: pdf-lib's getPages() is stale after removePage
  // (getPageCount says 2 while getPages still returns 3), which once wrote a
  // phantom page into a template.
  const saved = await PDFDocument.load(output);
  const sizes: PageSize[] = saved.getPages().map((p, index) => {
    const size = p.getSize();
    return { page: index + 1, width: Math.round(size.width), height: Math.round(size.height) };
  });
  const uploaded = await uploadGeneratedTemplatePdf({
    templateId: template.id,
    title: template.name,
    buffer: output,
    baseUrl,
  });
  return { uploaded, sizes, size: output.length };
}

export async function removeTemplatePage(input: {
  workspaceId: string;
  templateId: string;
  page: number;
  baseUrl: string;
}): Promise<Outcome> {
  const template = await loadTemplate(input.templateId, input.workspaceId);
  if (!template) return { ok: false, status: 404, body: { error: "not_found" } };
  const check = checkPageRemoval({
    page: input.page,
    pageCount: template.pageCount,
    inFlightEnvelopes: await liveEnvelopeCount(input.workspaceId, template.id),
  });
  if (!check.ok) {
    return {
      ok: false,
      status: 409,
      body: { error: check.reason, ...(check.reason === "envelopes_in_flight" ? { count: check.count } : {}) },
    };
  }

  let rewritten;
  try {
    rewritten = await rewritePdf(template, input.baseUrl, (pdf) => {
      // The document is the authority on how many pages there are.
      if (input.page > pdf.getPageCount()) return { error: "out_of_range" };
      pdf.removePage(input.page - 1);
    });
  } catch (err) {
    return { ok: false, status: 502, body: { error: "pdf_failed", detail: err instanceof Error ? err.message : String(err) } };
  }
  if ("error" in rewritten) return { ok: false, status: 409, body: { error: rewritten.error } };

  let removed = 0;
  const committed = await prisma.$transaction(async (tx) => {
    if (!(await stillOn(tx, template.id, template.pdfPathname))) return false;
    // Fields and choices read again inside the transaction: a field saved
    // in another window while the PDF was being rewritten must move too.
    const fresh = await freshState(tx, template.id);
    const { deletedIds, moved } = remapFieldPages(fresh.fields, input.page);
    removed = deletedIds.length;
    const choices = remapChoicePages(fresh.choices, (page) =>
      page === input.page ? null : page > input.page ? page - 1 : page,
    );
    if (deletedIds.length) {
      await tx.contractTemplateField.deleteMany({ where: { templateId: template.id, id: { in: deletedIds } } });
    }
    for (const item of moved) {
      await tx.contractTemplateField.update({ where: { id: item.id }, data: { page: item.page } });
    }
    await tx.contractTemplate.update({
      where: { id: template.id },
      data: templatePdfData(rewritten, template.name, choices),
    });
    return true;
    // Waiting for a field save holding the template lock counts against
    // the time limit; the default 5 s is too short for a large save.
  }, { timeout: 60_000, maxWait: 10_000 });
  if (!committed) return { ok: false, status: 409, body: { error: "template_changed" } };
  return { ok: true, template: await loadTemplate(template.id, input.workspaceId), changedFields: removed };
}

export async function moveTemplatePage(input: {
  workspaceId: string;
  templateId: string;
  from: number;
  to: number;
  baseUrl: string;
}): Promise<Outcome> {
  const template = await loadTemplate(input.templateId, input.workspaceId);
  if (!template) return { ok: false, status: 404, body: { error: "not_found" } };
  const check = checkPageMove({
    from: input.from,
    to: input.to,
    pageCount: template.pageCount,
    inFlightEnvelopes: await liveEnvelopeCount(input.workspaceId, template.id),
  });
  if (!check.ok) {
    return {
      ok: false,
      status: 409,
      body: { error: check.reason, ...(check.reason === "envelopes_in_flight" ? { count: check.count } : {}) },
    };
  }
  // A drag that landed where it started: nothing to rewrite.
  if (check.noop) return { ok: true, template, changedFields: 0 };

  let rewritten;
  try {
    rewritten = await rewritePdf(template, input.baseUrl, (pdf) => {
      if (input.from > pdf.getPageCount() || input.to > pdf.getPageCount()) return { error: "out_of_range" };
      const moving = pdf.getPages()[input.from - 1];
      pdf.removePage(input.from - 1);
      // `to` counts positions in the finished document, which is what
      // insertPage means once the page has been taken out.
      pdf.insertPage(input.to - 1, moving);
    });
  } catch (err) {
    return { ok: false, status: 502, body: { error: "pdf_failed", detail: err instanceof Error ? err.message : String(err) } };
  }
  if ("error" in rewritten) return { ok: false, status: 409, body: { error: rewritten.error } };

  const order = pageOrderAfterMove(template.pageCount, input.from, input.to);
  const positionOf = new Map(order.map((oldPage, index) => [oldPage, index + 1]));
  let movedCount = 0;
  const committed = await prisma.$transaction(async (tx) => {
    if (!(await stillOn(tx, template.id, template.pdfPathname))) return false;
    const fresh = await freshState(tx, template.id);
    const moved = remapFieldPagesForOrder(fresh.fields, order);
    movedCount = moved.length;
    const choices = remapChoicePages(fresh.choices, (page) => positionOf.get(page) ?? page);
    for (const item of moved) {
      await tx.contractTemplateField.update({ where: { id: item.id }, data: { page: item.page } });
    }
    await tx.contractTemplate.update({
      where: { id: template.id },
      data: templatePdfData(rewritten, template.name, choices),
    });
    return true;
    // Waiting for a field save holding the template lock counts against
    // the time limit; the default 5 s is too short for a large save.
  }, { timeout: 60_000, maxWait: 10_000 });
  if (!committed) return { ok: false, status: 409, body: { error: "template_changed" } };
  return { ok: true, template: await loadTemplate(template.id, input.workspaceId), changedFields: movedCount };
}

/**
 * Whether the template still holds the document this edit was computed
 * from. Two page edits racing (two windows) would otherwise each apply
 * their field renumbering to the other's PDF. The touch also takes the
 * write lock, so the check and the writes after it are one step.
 */
async function stillOn(tx: Prisma.TransactionClient, templateId: string, pdfPathname: string) {
  const touched = await tx.contractTemplate.updateMany({
    where: { id: templateId, pdfPathname },
    data: { updatedAt: new Date() },
  });
  return touched.count === 1;
}

async function freshState(tx: Prisma.TransactionClient, templateId: string) {
  const [fields, row] = await Promise.all([
    tx.contractTemplateField.findMany({ where: { templateId }, select: { id: true, page: true } }),
    tx.contractTemplate.findUnique({ where: { id: templateId }, select: { choices: true } }),
  ]);
  return { fields, choices: row?.choices ?? null };
}

function templatePdfData(
  rewritten: { uploaded: { url: string; pathname: string }; sizes: PageSize[]; size: number },
  name: string,
  choices: unknown,
): Prisma.ContractTemplateUpdateInput {
  return {
    pdfUrl: rewritten.uploaded.url,
    pdfPathname: rewritten.uploaded.pathname,
    pdfFilename: `${name}.pdf`,
    pdfContentType: "application/pdf",
    pdfSize: rewritten.size,
    pageCount: Math.max(1, rewritten.sizes.length),
    pageSizes: rewritten.sizes,
    // The edited PDF is the document now. A Word template regenerating its
    // pages from the old text would undo the edit while the fields kept it.
    sourceType: "PDF",
    sourceUrl: rewritten.uploaded.url,
    sourcePathname: rewritten.uploaded.pathname,
    sourceFilename: `${name}.pdf`,
    sourceContentType: "application/pdf",
    sourceSize: rewritten.size,
    editableContent: null,
    ...(choices === undefined || choices === null ? {} : { choices: choices as Prisma.InputJsonValue }),
  };
}
