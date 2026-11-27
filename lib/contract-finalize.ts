import "server-only";

import { readFile } from "fs/promises";

import { BOOKING_TIME_ZONE } from "@/lib/booking-time";
import { parseChoices } from "@/lib/contract-choices";
import { sendContractCompletedEmail } from "@/lib/contract-email";
import { envelopeDocument, roleOf } from "@/lib/contract-envelope";
import {
  renderSignedContractPdf,
  uploadSignedContractPdf,
  writeContractAuditLog,
  type ContractPdfField,
  type ContractPdfFieldValue,
} from "@/lib/contract-signing";
import { prisma } from "@/lib/prisma";
import { canOpenPath } from "@/lib/access";
import { getWorkspaceMailIdentity } from "@/lib/site-sender";
import { resolveUploadPath } from "@/lib/uploads";

/**
 * Turn a fully-signed envelope into its signed PDF (ported from HostHub,
 * v1.92.0).
 *
 * Signing and finalising are separate steps on purpose, and this one is
 * idempotent so it can be retried. The signer's own status is committed in a
 * transaction first; generating the PDF then reads the document, embeds
 * fonts, writes the file and files it on the order -- none of which can join
 * that transaction. Before, all of it ran in the signer's request, so a
 * failure there left every recipient SIGNED and the envelope at
 * PARTIALLY_SIGNED with no document, and re-submitting was refused with "You
 * already signed this document": stuck for good.
 *
 * Callers re-run this whenever they notice an envelope in that state (the
 * signing link, the contracts page), so it heals on the next page load.
 */
export type FinalizeResult =
  | { status: "not_ready" }
  | { status: "already_completed"; signedPdfUrl: string | null }
  | { status: "completed"; signedPdfUrl: string; sha256: string }
  | { status: "failed"; error: string };

export async function finalizeEnvelopeIfComplete(
  envelopeId: string,
  options: {
    /** Where the signed-PDF link points. */
    publicBase: string;
    req?: Request;
  },
): Promise<FinalizeResult> {
  const envelope = await prisma.contractEnvelope.findUnique({
    where: { id: envelopeId },
    include: {
      order: { select: { id: true, vehicleId: true } },
      template: {
        include: {
          fields: { orderBy: [{ page: "asc" }, { sortOrder: "asc" }] },
          recipients: { orderBy: { signingOrder: "asc" } },
        },
      },
      recipients: { orderBy: { signingOrder: "asc" } },
      values: true,
      auditLogs: {
        where: { event: { in: ["SIGNED", "CREATED"] } },
        select: { event: true, recipientId: true, ip: true, metadata: true },
      },
    },
  });
  if (!envelope) return { status: "not_ready" };
  if (envelope.status === "COMPLETED") {
    return { status: "already_completed", signedPdfUrl: envelope.signedPdfUrl };
  }
  if (envelope.status !== "SENT" && envelope.status !== "PARTIALLY_SIGNED") {
    return { status: "not_ready" };
  }
  if (
    envelope.recipients.length === 0 ||
    !envelope.recipients.every((item) => item.status === "SIGNED")
  ) {
    return { status: "not_ready" };
  }

  try {
    const doc = envelopeDocument(envelope);
    const ipBySigner = new Map(
      envelope.auditLogs.filter((log) => log.event === "SIGNED").map((log) => [log.recipientId, log.ip]),
    );
    // Role names as they were when sent (v1.93.0 records them); the
    // template's current ones only for contracts sent before that.
    const sentRoles = envelope.auditLogs
      .filter((log) => log.event === "CREATED")
      .map((log) => (log.metadata as { roles?: unknown } | null)?.roles)
      .find((roles): roles is string[] => Array.isArray(roles) && roles.every((r) => typeof r === "string"));
    const roleNames = sentRoles ?? envelope.template.recipients.map((role) => role.name);
    const identity = await getWorkspaceMailIdentity(envelope.workspaceId);
    const workspaceName = envelope.workspaceId
      ? (await prisma.workspace.findUnique({ where: { id: envelope.workspaceId }, select: { name: true } }))?.name
      : null;
    const rendered = await renderSignedContractPdf({
      templatePdfUrl: doc.pdfPathname,
      fields: doc.fields.map(toPdfField),
      values: envelope.values.map(toPdfValue),
      timeZone: BOOKING_TIME_ZONE,
      certificate: {
        title: envelope.title,
        envelopeId: envelope.id,
        brandName: identity.brandName?.trim() || workspaceName?.trim() || "TATO",
        sentAt: envelope.sentAt,
        completedAt: new Date(),
        choices: choiceSummary(envelope.choiceSelections, envelope.template.choices),
        signers: envelope.recipients.map((recipient) => ({
          name: recipient.name,
          email: recipient.email,
          role: roleNames[roleOf(recipient) - 1] ?? null,
          viewedAt: recipient.viewedAt,
          signedAt: recipient.signedAt,
          ip: ipBySigner.get(recipient.id) ?? null,
        })),
      },
    });
    const blob = await uploadSignedContractPdf({
      envelopeId: envelope.id,
      title: envelope.title,
      buffer: rendered.buffer,
      baseUrl: options.publicBase,
    });

    // Claim the envelope only if it is still out for signature, so two
    // concurrent callers (a signing POST and a page load, say) cannot both
    // publish -- and a void that landed while the PDF was rendering wins
    // instead of being overwritten by COMPLETED.
    // The claim and the order's copy are one write: a COMPLETED envelope
    // is never retried, so a copy that failed after the claim would be
    // missing for good.
    const claimed = await prisma.$transaction(async (tx) => {
      const claim = await tx.contractEnvelope.updateMany({
        where: { id: envelope.id, status: { in: ["SENT", "PARTIALLY_SIGNED"] } },
        data: {
          status: "COMPLETED",
          completedAt: new Date(),
          signedPdfUrl: blob.url,
          signedPdfPathname: blob.pathname,
          signedPdfFilename: `${envelope.title} - signed.pdf`,
          signedPdfContentType: "application/pdf",
          signedPdfSize: rendered.buffer.length,
          signedPdfSha256: rendered.sha256,
        },
      });
      if (claim.count === 0) return false;
      if (envelope.orderId) {
        await tx.orderAttachment.create({
          data: {
            workspaceId: envelope.workspaceId,
            orderId: envelope.orderId,
            vehicleId: envelope.order?.vehicleId ?? null,
            kind: "document",
            url: blob.url,
            pathname: blob.pathname,
            filename: `${envelope.title} - signed.pdf`,
            contentType: "application/pdf",
            size: rendered.buffer.length,
          },
        });
      }
      return true;
    });
    if (!claimed) {
      // Someone else finished it -- or it was voided while the PDF was
      // being made, which must not read as completed.
      const current = await prisma.contractEnvelope.findUnique({
        where: { id: envelope.id },
        select: { status: true, signedPdfUrl: true },
      });
      return current?.status === "COMPLETED"
        ? { status: "already_completed", signedPdfUrl: current.signedPdfUrl }
        : { status: "not_ready" };
    }

    // The envelope is complete from here; the audit lines must not turn a
    // finished contract into a "failed" one.
    try {
      await writeContractAuditLog({
        workspaceId: envelope.workspaceId,
        envelopeId: envelope.id,
        event: "PDF_GENERATED",
        req: options.req,
        metadata: { sha256: rendered.sha256, size: rendered.buffer.length },
      });
      await writeContractAuditLog({
        workspaceId: envelope.workspaceId,
        envelopeId: envelope.id,
        event: "COMPLETED",
        req: options.req,
      });
    } catch {
      /* the contract is complete either way */
    }

    return { status: "completed", signedPdfUrl: blob.url, sha256: rendered.sha256 };
  } catch (err) {
    const error = err instanceof Error ? err.message : String(err);
    // Recorded rather than thrown: the signatures are safe either way, and the
    // next call to this function retries.
    await writeContractAuditLog({
      workspaceId: envelope.workspaceId,
      envelopeId: envelope.id,
      event: "PDF_FAILED",
      req: options.req,
      metadata: { error },
    }).catch(() => {});
    return { status: "failed", error };
  }
}

/**
 * Completion mail for every signer, everyone copied, and the workspace's
 * admins. Kept out of the request that finalises the envelope where it can be:
 * several SMTP sends each carrying the signed PDF are exactly the kind of work
 * that left a signer's browser spinning.
 */
export async function sendCompletionEmails(envelopeId: string, req?: Request) {
  const envelope = await prisma.contractEnvelope.findUnique({
    where: { id: envelopeId },
    include: {
      recipients: { orderBy: { signingOrder: "asc" } },
    },
  });
  if (!envelope?.signedPdfUrl || !envelope.signedPdfPathname) return;
  const admins = await contractTeamRecipients(envelope.workspaceId);

  let attachment: { filename: string; content: Buffer; contentType: string } | undefined;
  try {
    attachment = {
      filename: `${envelope.title} - signed.pdf`,
      content: await readFile(resolveUploadPath(envelope.signedPdfPathname)),
      contentType: "application/pdf",
    };
  } catch {
    // The mail still carries a download link if the attachment can't be read.
  }

  const identity = await getWorkspaceMailIdentity(envelope.workspaceId);
  const targets: Array<{ to: string; name: string; recipientId?: string; url: string }> = [
    // Signers have neither a session nor the bare URL's permission, so their
    // link carries their own token -- the secret that gated the signing page.
    ...envelope.recipients.map((item) => ({
      to: item.email,
      name: item.name,
      recipientId: item.id,
      url: `${envelope.signedPdfUrl}?token=${encodeURIComponent(item.token)}`,
    })),
    // Copied people were never asked to sign and hold no token: they get the
    // PDF as an attachment, and the link only opens for an admin.
    ...parseCcEmails(envelope.ccEmails).map((email) => ({
      to: email,
      name: email,
      url: envelope.signedPdfUrl!,
    })),
    ...admins.map((admin) => ({
      to: admin.email,
      name: admin.name || "Admin",
      url: envelope.signedPdfUrl!,
    })),
  ];

  for (const target of targets) {
    const result = await sendContractCompletedEmail({
      to: target.to,
      recipientName: target.name,
      contractTitle: envelope.title,
      signedPdfUrl: target.url,
      signedPdfAttachment: attachment,
      brandName: identity.brandName,
      from: identity.from,
    });
    if (!result.ok) {
      await writeContractAuditLog({
        workspaceId: envelope.workspaceId,
        envelopeId: envelope.id,
        recipientId: target.recipientId,
        event: "EMAIL_FAILED",
        req,
        metadata: { email: target.to, status: result.status, error: result.error },
      }).catch(() => {});
    }
  }
}

/** The stored copy list: a JSON array of addresses (SQLite has no text[]). */
export function parseCcEmails(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((item): item is string => typeof item === "string" && item.includes("@"));
}

/** "房屋类型: 公寓" lines for what the sender chose, for the audit trail. */
export function choiceSummary(selections: unknown, rawChoices: unknown): string[] {
  if (!selections || typeof selections !== "object") return [];
  const picked = selections as Record<string, string>;
  return parseChoices(rawChoices).flatMap((choice) => {
    const option = choice.options.find((o) => o.key === picked[choice.key]);
    return option ? [`${choice.label}: ${option.label}`] : [];
  });
}

function toPdfField(field: {
  id: string;
  type: string;
  label: string;
  page: number;
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize: number | null;
  defaultValue: string | null;
  recipientIndex?: number | null;
}): ContractPdfField {
  return {
    id: field.id,
    type: field.type as ContractPdfField["type"],
    label: field.label,
    page: field.page,
    x: field.x,
    y: field.y,
    width: field.width,
    height: field.height,
    fontSize: field.fontSize,
    defaultValue: field.defaultValue,
    recipientIndex: field.recipientIndex,
  };
}

function toPdfValue(value: {
  fieldId: string;
  value: string | null;
  signature: string | null;
  checked: boolean | null;
}): ContractPdfFieldValue {
  return {
    fieldId: value.fieldId,
    value: value.value,
    signature: value.signature,
    checked: value.checked,
  };
}

/**
 * Finish every envelope of a workspace whose signatures are all in but whose
 * document is missing. Run by the contracts page and its listing API, so
 * simply opening either repairs what an earlier failure left behind. The
 * completion mail goes through `defer` (the caller's `after()`).
 */
export async function healStuckEnvelopes(
  workspaceId: string,
  options: { publicBase: string; req?: Request; defer: (task: () => Promise<void>) => void },
) {
  const stuck = await prisma.contractEnvelope.findMany({
    where: {
      workspaceId,
      status: { in: ["SENT", "PARTIALLY_SIGNED"] },
      recipients: { some: {}, every: { status: "SIGNED" } },
    },
    select: { id: true },
    take: 20,
  });
  for (const envelope of stuck) {
    const outcome = await finalizeEnvelopeIfComplete(envelope.id, options);
    if (outcome.status === "completed") {
      options.defer(() => sendCompletionEmails(envelope.id, options.req).catch(() => {}));
    }
  }
  return stuck.length;
}

/**
 * The team members a contract's mail goes to: those who may open the
 * contracts page. A viewer, or a member limited to other pages, is not
 * sent a renter's name, signed agreement or reason for declining.
 */
export async function contractTeamRecipients(workspaceId: string | null) {
  if (!workspaceId) return [];
  const users = await prisma.user.findMany({
    where: { workspaceId },
    select: { email: true, name: true, role: true, pageAccess: true, vehicleScope: true },
  });
  return users
    .filter((user) => user.role !== "VIEWER" && canOpenPath(user, "/contracts"))
    .map((user) => ({ email: user.email, name: user.name }));
}
