import { createHash } from "crypto";
import { mkdir, readFile, writeFile } from "fs/promises";
import path from "path";
import {
  PDFDocument,
  StandardFonts,
  rgb,
  type PDFPage,
} from "pdf-lib";
import {
  drawSegments,
  layoutLines,
  loadCjkFont,
  needsCjkFont,
  type PdfFontPair,
} from "@/lib/contract-pdf-text";
import { BOOKING_TIME_ZONE } from "@/lib/booking-time";
import { prisma } from "@/lib/prisma";
import {
  makeContractEnvelopeSignedPdfPath,
  resolveUploadPath,
} from "@/lib/uploads";

export type ContractPageSize = {
  page: number;
  width: number;
  height: number;
};

export type ContractPdfField = {
  id: string;
  type:
    | "SIGNATURE"
    | "TEXT"
    | "DATE"
    | "CHECKBOX"
    | "REDACTION"
    | "INITIALS"
    | "DATE_SIGNED"
    | "FULL_NAME"
    | "RADIO";
  label: string;
  page: number;
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize: number | null;
  defaultValue: string | null;
  /** 0 = filled by the sender before sending; signers are 1-based. */
  recipientIndex?: number | null;
};

export type ContractPdfFieldValue = {
  fieldId: string;
  value: string | null;
  signature: string | null;
  checked: boolean | null;
};

export async function getPdfPageSizesFromUrl(
  pdfUrl: string,
): Promise<ContractPageSize[]> {
  const bytes = await fetchPdfBytes(pdfUrl);
  const pdf = await PDFDocument.load(bytes, { ignoreEncryption: true });
  return pdf.getPages().map((page, index) => {
    const size = page.getSize();
    return {
      page: index + 1,
      width: Math.round(size.width),
      height: Math.round(size.height),
    };
  });
}

export type ContractCertificate = {
  title: string;
  envelopeId: string;
  /** Whose service the signing ran through: the operator's brand. */
  brandName: string;
  signers: Array<{
    name: string;
    email: string;
    role: string | null;
    viewedAt: Date | null;
    signedAt: Date | null;
    ip: string | null;
  }>;
  sentAt: Date | null;
  completedAt: Date;
  /** sha256 of the signed pages, before this certificate was added. */
  documentSha256?: string;
  choices?: string[];
};

export async function renderSignedContractPdf({
  templatePdfUrl,
  fields,
  values,
  timeZone = BOOKING_TIME_ZONE,
  certificate,
}: {
  templatePdfUrl: string;
  fields: ContractPdfField[];
  values: ContractPdfFieldValue[];
  /** The fleet's timezone, for a signer's date nobody filled in. */
  timeZone?: string;
  /** When given, a certificate of completion is appended as the last page. */
  certificate?: ContractCertificate;
}) {
  const bytes = await fetchPdfBytes(templatePdfUrl);
  // A document that arrived with an owner password set is still the
  // operator's own; refusing to read it failed the last signature.
  const pdf = await PDFDocument.load(bytes, { ignoreEncryption: true });
  // A fillable form keeps its own form fields on top of the page, and they
  // can cover what is stamped here or be edited afterwards in any PDF
  // reader. Flatten them into the page first; a form pdf-lib cannot
  // flatten is left as it is rather than failing the signature.
  try {
    const form = pdf.getForm();
    if (form.getFields().length) form.flatten();
  } catch {
    /* keep the form */
  }
  // Latin through Helvetica; the embedded CJK face only for the runs
  // Helvetica cannot encode, and only loaded when some value has one.
  const latin = await pdf.embedFont(StandardFonts.Helvetica);
  const cjk = needsCjkFont(
    ...values.map((value) => value.value),
    ...fields.map((field) => field.defaultValue),
    // The certificate's heading is bilingual, and titles and names often are.
    ...(certificate ? ["签", certificate.title, ...certificate.signers.map((s) => s.name)] : []),
  )
    ? await loadCjkFont(pdf)
    : latin;
  const regular: PdfFontPair = { latin, cjk };
  const bold: PdfFontPair = { latin: await pdf.embedFont(StandardFonts.HelveticaBold), cjk };
  const valuesByField = new Map(values.map((value) => [value.fieldId, value]));

  for (const field of fields) {
    const page = pdf.getPages()[field.page - 1];
    if (!page) continue;
    const value = valuesByField.get(field.id);
    const box = fieldBox(page, field);
    if (field.type === "REDACTION") {
      drawRedaction(page, box);
      continue;
    }
    // No frame around the value: the document has its own lines, and a
    // stroked box on top of each one doubled every frame (HostHub v2).

    if (field.type === "CHECKBOX" || field.type === "RADIO") {
      drawCheckbox(page, box, value?.checked === true || value?.value === "true");
      continue;
    }

    if (field.type === "SIGNATURE" || field.type === "INITIALS") {
      if (value?.signature) {
        await drawSignature(pdf, page, box, value.signature);
      } else if (value?.value) {
        drawText(page, value.value, box, bold, field.fontSize ?? 18);
      }
      continue;
    }

    const text =
      value?.value ||
      field.defaultValue ||
      // A signer's unfilled date falls back to today, in the fleet's
      // timezone. A date the sender left blank stays blank: it is a term
      // of the contract (a return date), and today is not its value.
      (field.type === "DATE" && field.recipientIndex !== 0 ? isoDateIn(new Date(), timeZone) : "");
    if (text) drawText(page, text, box, regular, field.fontSize ?? 10);
  }

  if (certificate) {
    const signedPages = Buffer.from(await pdf.save());
    appendCertificatePage(
      pdf,
      { ...certificate, documentSha256: createHash("sha256").update(signedPages).digest("hex") },
      regular,
      timeZone,
    );
  }

  const output = Buffer.from(await pdf.save());
  return {
    buffer: output,
    sha256: createHash("sha256").update(output).digest("hex"),
  };
}

function drawRedaction(
  page: PDFPage,
  box: { x: number; y: number; width: number; height: number },
) {
  page.drawRectangle({
    ...box,
    color: rgb(1, 1, 1),
    borderWidth: 0,
  });
}

export async function uploadSignedContractPdf({
  envelopeId,
  title,
  buffer,
  baseUrl,
}: {
  envelopeId: string;
  title: string;
  buffer: Buffer;
  baseUrl?: string;
}) {
  const safeTitle = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60) || "contract";
  const pathname = makeContractEnvelopeSignedPdfPath(envelopeId, `${safeTitle}-signed.pdf`);
  const absolutePath = resolveUploadPath(pathname);
  await mkdir(path.dirname(absolutePath), { recursive: true });
  await writeFile(absolutePath, buffer);

  return {
    url: baseUrl ? `${baseUrl}/api/contracts/envelopes/${envelopeId}/signed-pdf` : "",
    pathname,
    contentType: "application/pdf",
    size: buffer.length,
  };
}

export async function writeContractAuditLog({
  workspaceId,
  envelopeId,
  recipientId,
  event,
  req,
  client,
  metadata,
}: {
  workspaceId: string | null | undefined;
  envelopeId: string;
  recipientId?: string | null;
  event:
    | "CREATED"
    | "SENT"
    | "VIEWED"
    | "SIGNED"
    | "COMPLETED"
    | "VOIDED"
    | "PDF_GENERATED"
    | "PDF_FAILED"
    | "EMAIL_FAILED"
    | "DECLINED"
    | "REMINDER_SENT"
    | "EXPIRED"
    | "CONSENTED";
  req?: Request;
  /** Who signed, when there is no request to read it from -- a
   *  signature captured at booking and applied later by the webhook. */
  client?: { ip: string | null; userAgent: string | null };
  metadata?: unknown;
}) {
  await prisma.contractAuditLog.create({
    data: {
      workspaceId: workspaceId ?? null,
      envelopeId,
      recipientId: recipientId ?? null,
      event,
      ip: client ? client.ip : req ? clientIp(req) : null,
      userAgent: client ? client.userAgent : req?.headers.get("user-agent") || null,
      metadata: metadata == null ? undefined : metadata,
    },
  });
}

function fieldBox(page: PDFPage, field: ContractPdfField) {
  const size = page.getSize();
  const x = clamp(field.x, 0, 1) * size.width;
  const width = Math.max(8, clamp(field.width, 0.01, 1) * size.width);
  const height = Math.max(8, clamp(field.height, 0.01, 1) * size.height);
  const y = size.height - clamp(field.y, 0, 1) * size.height - height;
  return { x, y, width, height };
}

/**
 * The last page: who signed, when, from where, and a hash of the pages above
 * -- what DocuSign calls a certificate of completion, and what a dispute asks
 * for when someone says "that is not my signature".
 */
function appendCertificatePage(
  pdf: PDFDocument,
  cert: ContractCertificate,
  fonts: PdfFontPair,
  timeZone: string,
) {
  let page = pdf.addPage([612, 792]);
  const ink = rgb(0.07, 0.07, 0.09);
  const muted = rgb(0.4, 0.4, 0.45);
  let y = 740;
  const write = (text: string, size: number, color = ink, x = 54) => {
    for (const line of layoutLines(text, fonts, size, 504)) {
      // A long signer list continues on another page instead of running
      // off the bottom of this one.
      if (y < 54) {
        page = pdf.addPage([612, 792]);
        y = 740;
      }
      drawSegments(page, line, x, y, size, color);
      y -= size + 5;
    }
  };
  const when = (d: Date | null) =>
    d
      ? `${isoDateIn(d, timeZone)} ${d.toLocaleTimeString("en-CA", { timeZone, hour12: false })}`
      : "-";
  write("Certificate of Completion / 签署完成证书", 16);
  y -= 6;
  write(cert.title, 12);
  write(`Envelope ID: ${cert.envelopeId}`, 9, muted);
  write(`Sent: ${when(cert.sentAt)}    Completed: ${when(cert.completedAt)}  (${timeZone})`, 9, muted);
  if (cert.choices?.length) write(`Options: ${cert.choices.join(" · ")}`, 9, muted);
  y -= 10;
  for (const [index, signer] of cert.signers.entries()) {
    write(`${index + 1}. ${signer.name}${signer.role ? ` (${signer.role})` : ""} <${signer.email}>`, 11);
    write(
      `Viewed: ${when(signer.viewedAt)}    Signed: ${when(signer.signedAt)}    IP: ${signer.ip ?? "-"}`,
      9,
      muted,
      70,
    );
    y -= 6;
  }
  y -= 8;
  write(`SHA-256 of the signed pages: ${cert.documentSha256 ?? "-"}`, 8, muted);
  write(
    `Signed electronically through ${cert.brandName}. Each signer opened a link sent to their own email address and agreed to sign electronically.`,
    8,
    muted,
  );
}

/** YYYY-MM-DD for `value` as the calendar reads it in `timeZone`. */
export function isoDateIn(value: Date, timeZone: string = BOOKING_TIME_ZONE) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(value);
}

/**
 * A value stamped into its field box, shrunk until it fits.
 *
 * It used to lay out at one size and draw `lines.slice(0, 4)` -- so a
 * signer's answer longer than four lines was silently cut out of the
 * signed PDF. Now: step down to a floor until every line fits. Below that
 * the text really is too long for the box, and clipping is all that is left.
 */
const MIN_STAMP_FONT_SIZE = 5;

function drawText(
  page: PDFPage,
  text: string,
  box: { x: number; y: number; width: number; height: number },
  fonts: PdfFontPair,
  preferredSize: number,
) {
  const maxWidth = box.width - 8;
  const usableHeight = box.height - 6;
  let size = Math.max(MIN_STAMP_FONT_SIZE, Math.min(preferredSize, box.height * 0.65));
  let lines = layoutLines(text, fonts, size, maxWidth);
  while (size > MIN_STAMP_FONT_SIZE && lines.length * (size + 3) > usableHeight) {
    size = Math.max(MIN_STAMP_FONT_SIZE, size - 0.5);
    lines = layoutLines(text, fonts, size, maxWidth);
  }
  const fits = Math.max(1, Math.floor(usableHeight / (size + 3)));
  const startY = box.y + box.height - size - 4;
  for (const [index, segments] of lines.slice(0, fits).entries()) {
    drawSegments(page, segments, box.x + 4, startY - index * (size + 3), size, rgb(0.05, 0.05, 0.05));
  }
}

function drawCheckbox(
  page: PDFPage,
  box: { x: number; y: number; width: number; height: number },
  checked: boolean,
) {
  const size = Math.min(box.width, box.height, 16);
  // Centred on the field, which sits on the document's own printed box.
  const x = box.x + (box.width - size) / 2;
  const y = box.y + (box.height - size) / 2;
  page.drawRectangle({
    x,
    y,
    width: size,
    height: size,
    borderColor: rgb(0.05, 0.05, 0.05),
    borderWidth: 1,
  });
  if (checked) {
    // Two strokes, not a glyph: "✓" is outside WinAnsi, and drawing it
    // threw -- so any ticked box stopped the signed PDF being made.
    const tick = rgb(0, 0.45, 0.25);
    const thickness = Math.max(1, size * 0.12);
    page.drawLine({
      start: { x: x + size * 0.22, y: y + size * 0.52 },
      end: { x: x + size * 0.42, y: y + size * 0.28 },
      thickness,
      color: tick,
    });
    page.drawLine({
      start: { x: x + size * 0.42, y: y + size * 0.28 },
      end: { x: x + size * 0.8, y: y + size * 0.75 },
      thickness,
      color: tick,
    });
  }
}

async function drawSignature(
  pdf: PDFDocument,
  page: PDFPage,
  box: { x: number; y: number; width: number; height: number },
  dataUrl: string,
) {
  const base64 = dataUrl.split(",")[1];
  if (!base64) return;
  const imageBytes = Buffer.from(base64, "base64");
  const image = dataUrl.startsWith("data:image/jpeg") || dataUrl.startsWith("data:image/jpg")
    ? await pdf.embedJpg(imageBytes)
    : await pdf.embedPng(imageBytes);
  const fitted = image.scaleToFit(box.width - 8, box.height - 8);
  page.drawImage(image, {
    x: box.x + (box.width - fitted.width) / 2,
    y: box.y + (box.height - fitted.height) / 2,
    width: fitted.width,
    height: fitted.height,
  });
}

async function fetchPdfBytes(url: string) {
  if (!/^https?:\/\//i.test(url) && !url.startsWith("/")) {
    return readFile(resolveUploadPath(url));
  }
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to fetch PDF: ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

export function clientIp(req: Request) {
  return (
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") ||
    null
  );
}

function clamp(value: number, min: number, max: number) {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}
