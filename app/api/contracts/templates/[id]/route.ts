import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";

import { requireCurrentAdminContext } from "@/lib/auth";
import {
  fetchDocumentBytes,
  mergeContractPdfBuffers,
  normalizeEditableContent,
  renderEditableContractPdf,
  renderUploadedContractDocumentPdf,
  uploadGeneratedTemplatePdf,
} from "@/lib/contract-documents";
import { parseChoices } from "@/lib/contract-choices";
import { SENDER_KINDS, SENDER_ROLE, type ContractFieldKind } from "@/lib/contract-envelope";
import { DOCUMENT_EDIT_BLOCKING_STATUSES, planFieldEdit } from "@/lib/contract-template-edit";
import { prisma } from "@/lib/prisma";
import { resolveUploadPathWithin } from "@/lib/uploads";

// Rendering a Word document or merging an appended PDF rewrites the whole
// file; a long agreement needs more than a platform default.
export const runtime = "nodejs";
export const maxDuration = 120;

type Params = Promise<{ id: string }>;

const FIELD_TYPES = new Set([
  "SIGNATURE",
  "TEXT",
  "DATE",
  "CHECKBOX",
  "REDACTION",
  "INITIALS",
  "DATE_SIGNED",
  "FULL_NAME",
  "RADIO",
]);

/**
 * Envelopes an edit can still reach: sent before v1.92.0 (no snapshot of
 * their own, so they read this template live) and not finished yet. Every
 * envelope sent since carries its own document and field list.
 */
function liveEnvelopeWhere(workspaceId: string, templateId: string) {
  return {
    workspaceId,
    templateId,
    pdfPathname: null,
    status: { in: [...DOCUMENT_EDIT_BLOCKING_STATUSES] },
  };
}

export async function GET(
  _req: NextRequest,
  { params }: { params: Params },
) {
  const { id } = await params;
  const { workspace } = await requireCurrentAdminContext();

  const template = await prisma.contractTemplate.findFirst({
    where: { id, workspaceId: workspace.id },
    include: {
      fields: { orderBy: [{ page: "asc" }, { sortOrder: "asc" }] },
      recipients: { orderBy: { signingOrder: "asc" } },
      envelopes: {
        orderBy: { createdAt: "desc" },
        take: 20,
        include: { recipients: { orderBy: { signingOrder: "asc" } } },
      },
    },
  });
  if (!template) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ template });
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Params },
) {
  const { id } = await params;
  const { workspace } = await requireCurrentAdminContext();

  const template = await prisma.contractTemplate.findFirst({
    where: { id, workspaceId: workspace.id },
    select: {
      id: true,
      pageCount: true,
      name: true,
      sourceType: true,
      workspaceId: true,
      pdfPathname: true,
      fields: { select: { id: true, type: true } },
    },
  });
  if (!template) return NextResponse.json({ error: "Not found" }, { status: 404 });

  // What each field holds for a contract still reading this template live.
  // Those are the only values an edit can still break; every other envelope
  // has its own copy of the fields it was signed on.
  const liveValueCounts = await prisma.contractFieldValue.groupBy({
    by: ["fieldId"],
    where: {
      fieldId: { in: template.fields.map((field) => field.id) },
      envelope: liveEnvelopeWhere(workspace.id, id),
    },
    _count: { _all: true },
  });
  const valueCountByField = new Map(liveValueCounts.map((row) => [row.fieldId, row._count._all]));

  const body = await req.json().catch(() => null);
  const fields = Array.isArray(body?.fields) ? (body.fields as Array<{ id?: unknown; type?: unknown }>) : null;
  const plan = fields
    ? planFieldEdit(
        template.fields.map((field) => ({
          id: field.id,
          type: field.type,
          valueCount: valueCountByField.get(field.id) ?? 0,
        })),
        fields,
      )
    : null;
  if (plan && !plan.ok) {
    return NextResponse.json(
      {
        error:
          plan.reason === "would_delete_signed_fields"
            ? `不能删除已经有人填写或签署的字段（共 ${plan.valueCount} 处内容）。可以移动、改大小、改名，或新增字段。`
            : `不能修改已经有人填写或签署的字段的类型（共 ${plan.valueCount} 处内容）。`,
        reason: plan.reason,
        valueCount: plan.valueCount,
        fieldIds: plan.fieldIds,
      },
      { status: 409 },
    );
  }
  const recipients = Array.isArray(body?.recipients) ? parseTemplateRecipients(body.recipients) : null;
  // Choices are validated against the document as it will be after this save.
  const choicesInput = body?.choices === null ? [] : Array.isArray(body?.choices) ? body.choices : undefined;
  const updateData: {
    name?: string;
    description?: string | null;
    active?: boolean;
    editableContent?: string | null;
    pdfUrl?: string;
    pdfPathname?: string;
    pdfFilename?: string;
    pdfContentType?: string;
    pdfSize?: number;
    pageCount?: number;
    pageSizes?: Prisma.InputJsonValue;
    sourceType?: string;
    sourceUrl?: string;
    sourcePathname?: string;
    sourceFilename?: string | null;
    sourceContentType?: string | null;
    sourceSize?: number | null;
    choices?: Prisma.InputJsonValue;
  } = {};
  const baseUrl = getPublicBase(req);

  if (typeof body?.name === "string" && body.name.trim()) {
    updateData.name = body.name.trim();
  }
  if (typeof body?.description === "string") {
    updateData.description = body.description.trim() || null;
  }
  if (typeof body?.active === "boolean") updateData.active = body.active;

  // Anything that replaces the document waits for envelopes out for
  // signature: they render onto this template's PDF when they complete.
  const replacesDocument =
    (template.sourceType === "WORD" && typeof body?.editableContent === "string") ||
    (body?.appendDocument != null && typeof body.appendDocument === "object");
  if (replacesDocument) {
    const inFlight = await prisma.contractEnvelope.count({
      where: liveEnvelopeWhere(workspace.id, id),
    });
    if (inFlight > 0) {
      return NextResponse.json(
        {
          error: `有 ${inFlight} 份用这个模板发出的合同还在等待签署，现在改正文会让签名落在对方没看过的文件上。请等签完或先作废，再修改。`,
          reason: "envelopes_in_flight",
          count: inFlight,
        },
        { status: 409 },
      );
    }
  }

  if (template.sourceType === "WORD" && typeof body?.editableContent === "string") {
    const nextName = updateData.name || template.name;
    const editableContent = normalizeEditableContent(body.editableContent);
    const rendered = await renderEditableContractPdf({
      title: nextName,
      content: editableContent || nextName,
    });
    const pdf = await uploadGeneratedTemplatePdf({
      templateId: template.id,
      title: nextName,
      buffer: rendered.buffer,
      baseUrl,
    });
    updateData.editableContent = editableContent;
    updateData.pdfUrl = pdf.url;
    updateData.pdfPathname = pdf.pathname;
    updateData.pdfFilename = `${nextName}.pdf`;
    updateData.pdfContentType = "application/pdf";
    updateData.pdfSize = rendered.buffer.length;
    updateData.pageCount = Math.max(1, rendered.pageSizes.length);
    updateData.pageSizes = rendered.pageSizes;
  }

  let appendDocument;
  try {
    appendDocument = parseAppendDocument(body?.appendDocument, workspace.id);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Invalid appended document." },
      { status: 400 },
    );
  }
  if (appendDocument) {
    const existingBytes = await fetchDocumentBytes(template.pdfPathname);
    const appended = await renderUploadedContractDocumentPdf({
      sourceType: appendDocument.sourceType,
      sourcePathname: appendDocument.sourcePathname,
      title: appendDocument.sourceFilename || `${template.name} attachment`,
    });
    const merged = await mergeContractPdfBuffers([existingBytes, appended.buffer]);
    const pdf = await uploadGeneratedTemplatePdf({
      templateId: template.id,
      title: `${template.name}-merged`,
      buffer: merged.buffer,
      baseUrl,
    });
    updateData.pdfUrl = pdf.url;
    updateData.pdfPathname = pdf.pathname;
    updateData.pdfFilename = `${template.name}.pdf`;
    updateData.pdfContentType = "application/pdf";
    updateData.pdfSize = merged.buffer.length;
    updateData.pageCount = Math.max(1, merged.pageSizes.length);
    updateData.pageSizes = merged.pageSizes;
    updateData.sourceType = "PDF";
    updateData.sourceUrl = pdf.url;
    updateData.sourcePathname = pdf.pathname;
    updateData.sourceFilename = `${template.name}.pdf`;
    updateData.sourceContentType = "application/pdf";
    updateData.sourceSize = merged.buffer.length;
  }

  let updated;
  try {
    updated = await prisma.$transaction(async (tx) => {
      // Take the template's row lock first, so two saves of one template
      // run one after the other. On Postgres (READ COMMITTED) two at once
      // would each delete the recipients they could see and both insert
      // theirs, leaving two sets; SQLite only ever had one writer.
      // A save that rewrote the PDF (Word regenerated, a document appended)
      // also checks the document it started from is still the template's:
      // a page deleted or moved meanwhile must not be undone.
      const locked = await tx.contractTemplate.updateMany({
        where: { id, ...(updateData.pdfPathname ? { pdfPathname: template.pdfPathname } : {}) },
        data: { updatedAt: new Date() },
      });
      if (locked.count === 0) throw new TemplateChangedError();
      if (fields && plan?.ok) {
        // In place, by id: a value follows its field through a move or a
        // resize. Only fields holding nothing are ever deleted.
        const pageCount = updateData.pageCount || template.pageCount;
        const updateIds = new Set(plan.updateIds);
        if (plan.deleteIds.length) {
          await tx.contractTemplateField.deleteMany({ where: { templateId: id, id: { in: plan.deleteIds } } });
        }
        // Only rows that changed are written, and new rows go in one
        // statement: an imported agreement can carry ~170 fields, and one
        // round trip each ran past the transaction's time limit.
        const current = new Map(
          (await tx.contractTemplateField.findMany({ where: { templateId: id } })).map((row) => [row.id, row]),
        );
        const creates: ReturnType<typeof normalizeField>[] = [];
        for (const [index, field] of fields.entries()) {
          const data = normalizeField(field, id, pageCount, index);
          if (typeof field.id === "string" && updateIds.has(field.id)) {
            const { templateId, ...rest } = data;
            void templateId;
            const before = current.get(field.id);
            const changed =
              !before ||
              (Object.keys(rest) as Array<keyof typeof rest>).some((key) => before[key] !== rest[key]);
            if (changed) await tx.contractTemplateField.update({ where: { id: field.id }, data: rest });
          } else {
            creates.push(data);
          }
        }
        if (creates.length) await tx.contractTemplateField.createMany({ data: creates });
      }
      if (recipients) {
        await tx.contractTemplateRecipient.deleteMany({ where: { templateId: id } });
        if (recipients.length) {
          await tx.contractTemplateRecipient.createMany({
            data: recipients.map((recipient, index) => ({
              templateId: id,
              name: recipient.name,
              email: recipient.email,
              signingOrder: index + 1,
              optional: recipient.optional,
            })),
          });
        }
      }
      if (choicesInput !== undefined) {
        const fieldIds = new Set(
          (await tx.contractTemplateField.findMany({ where: { templateId: id }, select: { id: true } })).map((f) => f.id),
        );
        updateData.choices = parseChoices(choicesInput, {
          pageCount: updateData.pageCount ?? template.pageCount,
          fieldIds,
        }) as unknown as Prisma.InputJsonValue;
      }
      return tx.contractTemplate.update({
        where: { id },
        data: updateData,
        include: {
          fields: { orderBy: [{ page: "asc" }, { sortOrder: "asc" }] },
          recipients: { orderBy: { signingOrder: "asc" } },
        },
      });
    }, { timeout: 60_000, maxWait: 10_000 });
  } catch (err) {
    if (err instanceof TemplateChangedError) {
      return NextResponse.json(
        { error: "The template's document changed in another window. Reload and try again." },
        { status: 409 },
      );
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save template." },
      { status: 500 },
    );
  }

  return NextResponse.json({ template: updated });
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Params },
) {
  const { id } = await params;
  const { workspace } = await requireCurrentAdminContext();

  const template = await prisma.contractTemplate.findFirst({
    where: { id, workspaceId: workspace.id },
    select: { id: true },
  });
  if (!template) return NextResponse.json({ error: "Not found" }, { status: 404 });

  await prisma.contractTemplate.update({
    where: { id },
    data: { active: false },
  });

  return NextResponse.json({ ok: true });
}

function getPublicBase(req: NextRequest) {
  const origin = req.headers.get("origin") || new URL(req.url).origin;
  return (process.env.APP_URL || origin).replace(/\/$/, "");
}

function normalizeField(
  value: unknown,
  templateId: string,
  pageCount: number,
  index: number,
) {
  const record = typeof value === "object" && value ? value as Record<string, unknown> : {};
  const type = typeof record.type === "string" && FIELD_TYPES.has(record.type)
    ? record.type
    : "TEXT";
  const label = typeof record.label === "string" && record.label.trim()
    ? record.label.trim()
    : `${type} ${index + 1}`;
  const page = clampInt(record.page, 1, pageCount);
  return {
    templateId,
    type: type as ContractFieldKind,
    label,
    // Derived values are always filled; a redaction is nobody's to fill.
    required:
      type === "REDACTION" || type === "DATE_SIGNED" || type === "FULL_NAME"
        ? false
        : type === "CHECKBOX"
          ? record.required === true
          : record.required !== false,
    recipientIndex: type === "REDACTION" ? null : recipientIndexFor(type, record.recipientIndex),
    page,
    x: clampNumber(record.x, 0, 0.98),
    y: clampNumber(record.y, 0, 0.98),
    width: clampNumber(record.width, 0.02, 1),
    height: clampNumber(record.height, 0.02, 1),
    placeholder: clean(record.placeholder),
    defaultValue: clean(record.defaultValue),
    fontSize: toOptionalNumber(record.fontSize),
    sortOrder: index,
    groupName: type === "RADIO" ? clean(record.groupName)?.slice(0, 60) ?? `group-${index + 1}` : null,
    optionValue: type === "RADIO" ? clean(record.optionValue)?.slice(0, 120) ?? label : null,
  };
}

/**
 * Which role fills a field. 0 is the sender (filled in the send dialog), and
 * only fields the sender can type or tick may be theirs: a signature box
 * belongs to someone who signs.
 */
function recipientIndexFor(type: string, raw: unknown) {
  // Only an explicit 0 is the sender: Number(null) is 0 too, and a field
  // with no role (the direct-booking agreement's renter boxes) is signer 1.
  const explicitSender = raw === SENDER_ROLE || raw === String(SENDER_ROLE);
  if (explicitSender && SENDER_KINDS.has(type as ContractFieldKind)) return SENDER_ROLE;
  return toOptionalPositiveInt(raw) ?? 1;
}

function clean(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function parseTemplateRecipients(value: unknown[]) {
  return value
    .map((item) => {
      const record = typeof item === "object" && item ? item as Record<string, unknown> : {};
      return {
        name: clean(record.name) || "",
        email: clean(record.email) || "",
        optional: record.optional === true,
      };
    })
    // A template row is a ROLE ("车主", "租客"), not a person: the name is
    // required, the email is an optional default filled in at send time. It
    // used to demand a valid address, which meant inventing a fake signer
    // just to define a slot for the field editor.
    .filter((item) => item.name && (!item.email || isEmail(item.email)))
    .slice(0, 20);
}

function parseAppendDocument(value: unknown, workspaceId: string) {
  const record = typeof value === "object" && value ? value as Record<string, unknown> : null;
  if (!record) return null;
  const sourceType = clean(record.sourceType) === "WORD" ? "WORD" : "PDF";
  const sourcePathname = clean(record.sourcePathname);
  if (!sourcePathname) return null;
  // Assert containment on the *resolved* path. The previous raw-string
  // prefix test could be satisfied by a pathname whose `../` segments
  // walk into another workspace's sources directory, which this route
  // would then merge into the caller's own template PDF.
  resolveUploadPathWithin(sourcePathname, `contracts/templates/${workspaceId}/sources`);
  return {
    sourceType: sourceType as "PDF" | "WORD",
    sourcePathname,
    sourceFilename: clean(record.sourceFilename),
    sourceContentType: clean(record.sourceContentType),
    sourceSize: toOptionalNumber(record.sourceSize),
  };
}

function isEmail(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function toOptionalPositiveInt(value: unknown) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

function toOptionalNumber(value: unknown) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function clampInt(value: unknown, min: number, max: number) {
  const parsed = Number(value);
  if (!Number.isInteger(parsed)) return min;
  return Math.max(min, Math.min(max, parsed));
}

function clampNumber(value: unknown, min: number, max: number) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return min;
  return Math.max(min, Math.min(max, parsed));
}

class TemplateChangedError extends Error {}
