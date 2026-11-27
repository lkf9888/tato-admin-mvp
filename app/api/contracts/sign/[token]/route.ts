import { after, NextRequest, NextResponse } from "next/server";
import { PDFDocument } from "pdf-lib";

import { completeRecipientSigning } from "@/lib/contract-completion";
import {
  DRAWN_KINDS,
  SENDER_ROLE,
  enforceRadioExclusivity,
  envelopeDocument,
  fieldsForRole,
  firstMissingRequired,
  roleOf,
  type ContractFieldKind,
  type EnvelopeField,
  type SubmittedValue,
} from "@/lib/contract-envelope";
import { sendContractDeclinedEmail } from "@/lib/contract-email";
import {
  contractTeamRecipients,
  finalizeEnvelopeIfComplete,
  sendCompletionEmails,
} from "@/lib/contract-finalize";
import { isoDateIn, writeContractAuditLog } from "@/lib/contract-signing";
import { prisma } from "@/lib/prisma";
import { getWorkspaceMailIdentity } from "@/lib/site-sender";

// The last signer's submit reads the document, embeds fonts, stamps and
// writes the signed PDF; give it room rather than a platform default.
export const runtime = "nodejs";
export const maxDuration = 300;

type Params = Promise<{ token: string }>;

export async function GET(
  req: NextRequest,
  { params }: { params: Params },
) {
  const { token } = await params;
  const recipient = await findRecipient(token);
  if (!recipient) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const availabilityError = envelopeAvailabilityError(recipient.envelope);
  if (availabilityError) {
    return NextResponse.json({ error: availabilityError }, { status: 400 });
  }
  const sequenceError = signingSequenceError(recipient);
  if (sequenceError) {
    return NextResponse.json({ error: sequenceError }, { status: 400 });
  }

  if (recipient.status === "PENDING") {
    await prisma.contractRecipient.update({
      where: { id: recipient.id },
      data: { status: "VIEWED", viewedAt: new Date() },
    });
    await writeContractAuditLog({
      workspaceId: recipient.envelope.workspaceId,
      envelopeId: recipient.envelope.id,
      recipientId: recipient.id,
      event: "VIEWED",
      req,
    });
  }

  // Heal an envelope whose signatures are all in but whose PDF failed:
  // opening the link is enough to finish it.
  if (
    recipient.envelope.status !== "COMPLETED" &&
    recipient.envelope.recipients.every((item) => item.status === "SIGNED")
  ) {
    const envelopeId = recipient.envelope.id;
    const healed = await finalizeEnvelopeIfComplete(envelopeId, {
      publicBase: getPublicBase(req),
      req,
    });
    if (healed.status === "completed" || healed.status === "already_completed") {
      if (healed.status === "completed") {
        after(async () => {
          await sendCompletionEmails(envelopeId, req).catch(() => {});
        });
      }
      recipient.envelope.status = "COMPLETED";
      recipient.envelope.signedPdfUrl = healed.signedPdfUrl;
    }
  }

  // The renter signs with the operator, not with TATO: the site's brand,
  // else the workspace's name.
  const workspaceId = recipient.envelope.workspaceId;
  const [site, workspace] = workspaceId
    ? await Promise.all([
        prisma.rentalSite.findUnique({ where: { workspaceId }, select: { brandName: true } }),
        prisma.workspace.findUnique({ where: { id: workspaceId }, select: { name: true } }),
      ])
    : [null, null];

  const doc = envelopeDocument(recipient.envelope);
  const mine = fieldsForRole(doc.fields, roleOf(recipient));
  const mineIds = new Set(mine.map((field) => field.id));

  return NextResponse.json({
    brandName: site?.brandName?.trim() || workspace?.name?.trim() || null,
    recipient: {
      id: recipient.id,
      name: recipient.name,
      email: recipient.email,
      signingOrder: recipient.signingOrder,
      status: recipient.status,
    },
    envelope: {
      id: recipient.envelope.id,
      title: recipient.envelope.title,
      message: recipient.envelope.message,
      status: recipient.envelope.status,
      expiresAt: recipient.envelope.expiresAt,
      signedPdfUrl: withToken(recipient.envelope.signedPdfUrl, token),
    },
    template: {
      name: recipient.envelope.template.name,
      // An envelope's own document needs the signer's token to open; an
      // envelope sent before snapshots still reads the template's file.
      pdfUrl: doc.snapshot ? withToken(doc.pdfUrl, token) : doc.pdfUrl,
      pageCount: doc.pageCount,
      pageSizes: doc.pageSizes,
      fields: mine,
    },
    existingValues: recipient.envelope.values.filter(
      (value) => value.recipientId === recipient.id,
    ),
    // What the sender filled in and what earlier signers gave, to show on
    // the page but not to edit: a renter should see the terms they sign.
    context: contextValues(doc.fields, recipient.envelope.values, recipient.envelope.recipients, mineIds),
  });
}

export async function POST(
  req: NextRequest,
  { params }: { params: Params },
) {
  const { token } = await params;
  const recipient = await findRecipient(token);
  if (!recipient) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const availabilityError = envelopeAvailabilityError(recipient.envelope);
  if (availabilityError) {
    return NextResponse.json({ error: availabilityError }, { status: 400 });
  }
  const sequenceError = signingSequenceError(recipient);
  if (sequenceError) {
    return NextResponse.json({ error: sequenceError }, { status: 400 });
  }
  if (recipient.status === "SIGNED") {
    return NextResponse.json({ error: "You already signed this document." }, { status: 400 });
  }

  const body = await req.json().catch(() => null);
  if (body?.action === "decline") return decline(req, recipient, body?.reason);
  // The page has always asked for this tick; now the answer is recorded.
  if (body?.consent !== true) {
    return NextResponse.json({ error: "consent_required" }, { status: 400 });
  }
  const submitted = Array.isArray(body?.values) ? body.values : [];
  const doc = envelopeDocument(recipient.envelope);
  const allowedFields = fieldsForRole(doc.fields, roleOf(recipient));
  const values = withDerivedValues(
    enforceRadioExclusivity(allowedFields, await normalizeSubmittedValues(submitted, allowedFields)),
    allowedFields,
    recipient.name,
  );
  // A signature that arrived but did not survive parsing is a different
  // problem from one never drawn: without this the signer is told the field
  // is required while looking at their own signature on screen.
  const rejectedSignature = (submitted as unknown[]).find((item) => {
    const record = typeof item === "object" && item ? (item as Record<string, unknown>) : {};
    if (typeof record.signature !== "string" || !record.signature) return false;
    const stored = values.find((value) => value.fieldId === record.fieldId);
    return stored != null && stored.signature == null;
  });
  if (rejectedSignature) {
    return NextResponse.json(
      { error: "Your signature could not be read. Please clear it and sign again." },
      { status: 400 },
    );
  }
  const missing = firstMissingRequired(allowedFields, values);
  if (missing) {
    return NextResponse.json(
      { error: `${missing.label} is required.`, fieldId: missing.id },
      { status: 400 },
    );
  }

  const result = await completeRecipientSigning({
    recipientId: recipient.id,
    values,
    req,
    publicBase: getPublicBase(req),
    consentText: typeof body?.consentText === "string" ? body.consentText : null,
    deferCompletionEmails: (send) => after(send),
  });
  if ("alreadySigned" in result && result.alreadySigned) {
    return NextResponse.json({ error: "You already signed this document." }, { status: 400 });
  }
  if ("closed" in result && result.closed) {
    return NextResponse.json({ error: "This signing request is no longer open." }, { status: 400 });
  }
  if (result.completed) {
    return NextResponse.json({
      ok: true,
      completed: true,
      signedPdfUrl: withToken(result.signedPdfUrl, token),
      ...(result.sha256 ? { sha256: result.sha256 } : {}),
    });
  }
  if ("pdfPending" in result) {
    // The signature is stored; only the document is missing, and the next
    // load of this link or the contracts page retries.
    return NextResponse.json({ ok: true, completed: false, pdfPending: true });
  }
  return NextResponse.json({
    ok: true,
    completed: false,
    emailFailures: "emailFailures" in result ? result.emailFailures : [],
  });
}

async function findRecipient(token: string) {
  return prisma.contractRecipient.findUnique({
    where: { token },
    include: {
      envelope: {
        include: {
          template: {
            include: {
              fields: { orderBy: [{ page: "asc" }, { sortOrder: "asc" }] },
            },
          },
          values: true,
          recipients: { orderBy: { signingOrder: "asc" } },
        },
      },
    },
  });
}

function envelopeAvailabilityError(envelope: {
  status: string;
  expiresAt: Date | null;
}) {
  if (envelope.status === "VOIDED") return "This signing request has been voided.";
  if (envelope.status === "EXPIRED") return "This signing request has expired.";
  if (envelope.expiresAt && envelope.expiresAt.getTime() < Date.now()) {
    return "This signing request has expired.";
  }
  return null;
}

function signingSequenceError(recipient: {
  signingOrder: number;
  envelope: {
    recipients: Array<{ signingOrder: number; status: string }>;
  };
}) {
  const blockingSigner = recipient.envelope.recipients.find(
    (item) => item.signingOrder < recipient.signingOrder && item.status !== "SIGNED",
  );
  if (!blockingSigner) return null;
  return `This document is waiting for signer ${blockingSigner.signingOrder} to complete first.`;
}

/**
 * Limits on what one signer may submit.
 *
 * This endpoint is public -- the token is the whole of the authorisation --
 * and a "signature" used to be accepted on the strength of a `data:image/`
 * prefix alone. Bytes pdf-lib cannot decode throw while the signed PDF is
 * made, after the value is stored, so every retry fails the same way and the
 * contract can never complete. The door is the only place to refuse it.
 */
const MAX_VALUE_CHARS = 5_000;
/** ~1.5 MB of image once base64 is undone; a signature pad makes ~20 KB. */
const MAX_SIGNATURE_CHARS = 2_000_000;
const SIGNATURE_DATA_URL_RE = /^data:image\/(png|jpeg|jpg);base64,([A-Za-z0-9+/=\s]+)$/;

/**
 * A signature we can actually draw, or null: the header says what decoder
 * to use, and then the image must really decode -- eight bytes of PNG
 * header with nothing behind them pass the first check and fail while the
 * signed PDF is made, after the signature is stored.
 */
async function parseSignature(raw: unknown): Promise<string | null> {
  const candidate = parseSignatureHeader(raw);
  if (!candidate) return null;
  try {
    const bytes = Buffer.from(candidate.split(",")[1].replace(/\s+/g, ""), "base64");
    const probe = await PDFDocument.create();
    if (candidate.startsWith("data:image/png")) await probe.embedPng(bytes);
    else await probe.embedJpg(bytes);
    return candidate;
  } catch {
    return null;
  }
}

function parseSignatureHeader(raw: unknown): string | null {
  if (typeof raw !== "string" || raw.length > MAX_SIGNATURE_CHARS) return null;
  const match = SIGNATURE_DATA_URL_RE.exec(raw.trim());
  if (!match) return null;
  const bytes = Buffer.from(match[2].replace(/\s+/g, ""), "base64");
  if (bytes.length < 8) return null;
  // Check the magic number rather than the declared type: the declared type
  // picks the decoder, and a JPEG announced as a PNG throws where it cannot
  // be recovered from.
  const isPng =
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
  const isJpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (!isPng && !isJpeg) return null;
  const declaredPng = match[1] === "png";
  if (declaredPng !== isPng) return null;
  return raw.trim();
}

async function normalizeSubmittedValues(
  submitted: unknown[],
  fields: Array<{ id: string; type: string }>,
): Promise<SubmittedValue[]> {
  const allowed = new Map(fields.map((field) => [field.id, field]));
  const rows = await Promise.all(submitted
    .slice(0, 500)
    .map(async (item) => {
      const record = typeof item === "object" && item ? item as Record<string, unknown> : {};
      const fieldId = typeof record.fieldId === "string" ? record.fieldId : "";
      const field = allowed.get(fieldId);
      if (!field) return null;
      return {
        fieldId,
        value:
          typeof record.value === "string"
            ? record.value.slice(0, MAX_VALUE_CHARS).trim() || null
            : null,
        // Only a drawn field carries one; an image stored against a text box
        // is never rendered.
        signature: DRAWN_KINDS.has(field.type as ContractFieldKind) ? await parseSignature(record.signature) : null,
        checked: typeof record.checked === "boolean" ? record.checked : null,
      };
    }));
  return rows.filter((item): item is NonNullable<typeof item> => item !== null);
}

/**
 * Values nobody types: the signer's name and the date they signed, written by
 * the server so the document cannot be backdated from the browser.
 */
function withDerivedValues(
  values: SubmittedValue[],
  fields: EnvelopeField[],
  name: string,
): SubmittedValue[] {
  const byId = new Map(values.map((v) => [v.fieldId, v]));
  const today = isoDateIn(new Date());
  for (const field of fields) {
    if (field.type === "FULL_NAME") byId.set(field.id, { fieldId: field.id, value: name, signature: null, checked: null });
    if (field.type === "DATE_SIGNED") byId.set(field.id, { fieldId: field.id, value: today, signature: null, checked: null });
  }
  return [...byId.values()];
}

type ContextValue = {
  field: EnvelopeField;
  value: string | null;
  checked: boolean | null;
  signature: string | null;
  by: "sender" | "signer";
};

function contextValues(
  fields: EnvelopeField[],
  values: Array<{ fieldId: string; recipientId: string | null; value: string | null; checked: boolean | null; signature: string | null }>,
  recipients: Array<{ id: string; status: string }>,
  mine: Set<string>,
): ContextValue[] {
  const signed = new Set(recipients.filter((r) => r.status === "SIGNED").map((r) => r.id));
  const byField = new Map(values.map((v) => [v.fieldId, v]));
  const out: ContextValue[] = [];
  for (const field of fields) {
    if (mine.has(field.id) || field.type === "REDACTION") continue;
    const value = byField.get(field.id);
    // The sender's answers, and the facts a booking pre-filled (no
    // recipient attached), are terms of the document.
    if (field.recipientIndex === SENDER_ROLE || (value && value.recipientId == null)) {
      const shown = value?.value ?? field.defaultValue;
      if (shown == null && value?.checked == null) continue;
      out.push({ field, value: shown, checked: value?.checked ?? null, signature: null, by: "sender" });
      continue;
    }
    if (value?.recipientId && signed.has(value.recipientId)) {
      out.push({ field, value: value.value, checked: value.checked, signature: value.signature, by: "signer" });
    }
  }
  return out;
}

function withToken(url: string | null | undefined, token: string) {
  if (!url) return url ?? null;
  return `${url}${url.includes("?") ? "&" : "?"}token=${encodeURIComponent(token)}`;
}

function getPublicBase(req: NextRequest) {
  const origin = req.headers.get("origin") || new URL(req.url).origin;
  return (process.env.APP_URL || origin).replace(/\/$/, "");
}

/**
 * A signer says no. One person declining ends the envelope -- the others
 * cannot complete a contract without them -- and the workspace is told.
 */
async function decline(
  req: NextRequest,
  recipient: NonNullable<Awaited<ReturnType<typeof findRecipient>>>,
  rawReason: unknown,
) {
  const reason = typeof rawReason === "string" ? rawReason.trim().slice(0, 1000) : "";
  const now = new Date();
  const envelopeId = recipient.envelope.id;
  const workspaceId = recipient.envelope.workspaceId;
  const outcome = await prisma.$transaction(async (tx) => {
    const declined = await tx.contractRecipient.updateMany({
      where: { id: recipient.id, status: { in: ["PENDING", "VIEWED"] } },
      data: { status: "DECLINED", declinedAt: now, declineReason: reason || null },
    });
    if (declined.count === 0) return false;
    const voided = await tx.contractEnvelope.updateMany({
      where: { id: envelopeId, status: { in: ["SENT", "PARTIALLY_SIGNED"] } },
      data: { status: "VOIDED", voidedAt: now, voidReason: `declined: ${recipient.name}` },
    });
    // Completed or voided meanwhile: the decline does not land either.
    if (voided.count === 0) throw new Error("envelope_closed");
    return true;
  }).catch(() => false);
  if (!outcome) {
    return NextResponse.json({ error: "This signing request can no longer be declined." }, { status: 400 });
  }
  await writeContractAuditLog({
    workspaceId,
    envelopeId,
    recipientId: recipient.id,
    event: "DECLINED",
    req,
    metadata: { reason: reason || null },
  });
  after(async () => {
    const [identity, admins] = await Promise.all([
      getWorkspaceMailIdentity(workspaceId),
      contractTeamRecipients(workspaceId),
    ]);
    for (const admin of admins) {
      await sendContractDeclinedEmail({
        to: admin.email,
        hostName: admin.name,
        signerName: recipient.name,
        contractTitle: recipient.envelope.title,
        reason,
        brandName: identity.brandName,
        from: identity.from,
      }).catch(() => {});
    }
  });
  return NextResponse.json({ ok: true, declined: true });
}
