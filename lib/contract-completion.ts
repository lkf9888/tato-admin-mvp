import "server-only";

import { sendContractSigningEmail } from "@/lib/contract-email";
import { finalizeEnvelopeIfComplete, sendCompletionEmails } from "@/lib/contract-finalize";
import { writeContractAuditLog } from "@/lib/contract-signing";
import { prisma } from "@/lib/prisma";
import { getWorkspaceMailIdentity } from "@/lib/site-sender";

export type SubmittedFieldValue = {
  fieldId: string;
  value: string | null;
  signature: string | null;
  checked: boolean | null;
};

/**
 * Record one recipient's signature and, once every signer has signed,
 * finish the envelope: render the signed PDF, file it on the order, and
 * email it to the signers and the workspace.
 *
 * The one path for it, whether the renter signed on the signing page or
 * on the booking page before paying (v1.26.0) -- so a contract signed at
 * checkout is the same document, with the same audit trail, as one
 * signed from the emailed link.
 *
 * Since v1.92.0 the signature is claimed in its own transaction and the
 * document is made by `finalizeEnvelopeIfComplete`, which can fail and be
 * retried without losing the signature (see contract-finalize.ts).
 */
export async function completeRecipientSigning(input: {
  recipientId: string;
  values: SubmittedFieldValue[];
  /** Read from the request on the signing page; carried from checkout otherwise. */
  req?: Request;
  client?: { ip: string | null; userAgent: string | null };
  /** Where links in the emails point. */
  publicBase: string;
  auditMetadata?: Record<string, unknown>;
  /** The words the signer agreed to, when the page asked for consent. */
  consentText?: string | null;
  /**
   * Run the completion mail later (the signing page hands it to `after()`).
   * Without it the mail is sent before this returns, as checkout needs.
   */
  deferCompletionEmails?: (send: () => Promise<void>) => void;
}): Promise<
  | { completed: false; alreadySigned: true }
  | { completed: false; closed: true }
  | { completed: false; alreadySigned?: false; emailFailures: { email: string; error: string }[] }
  | { completed: false; alreadySigned?: false; pdfPending: true; error: string }
  | { completed: true; signedPdfUrl: string | null; sha256?: string }
> {
  const recipient = await prisma.contractRecipient.findUniqueOrThrow({
    where: { id: input.recipientId },
    include: { envelope: { select: { id: true, workspaceId: true } } },
  });
  const envelopeId = recipient.envelope.id;
  const audit = { req: input.req, client: input.client };

  // Claim the signature inside the transaction: two submits racing (a
  // double-tap) used to both pass the caller's "already signed" check, both
  // write, and both render the final PDF.
  // The envelope must still be out for signature when the claim lands: a
  // void between the caller's check and this write would otherwise take
  // the signature and email the next signer.
  const claimed = await prisma.$transaction(async (tx) => {
    const open = await tx.contractEnvelope.updateMany({
      where: { id: envelopeId, status: { in: ["SENT", "PARTIALLY_SIGNED"] } },
      data: { updatedAt: new Date() },
    });
    if (open.count === 0) return "closed" as const;
    const claim = await tx.contractRecipient.updateMany({
      where: { id: recipient.id, status: { notIn: ["SIGNED", "DECLINED"] } },
      data: { status: "SIGNED", signedAt: new Date() },
    });
    if (claim.count === 0) return "already" as const;
    for (const value of input.values) {
      await tx.contractFieldValue.upsert({
        where: { envelopeId_fieldId: { envelopeId, fieldId: value.fieldId } },
        create: {
          envelopeId,
          fieldId: value.fieldId,
          recipientId: recipient.id,
          value: value.value,
          signature: value.signature,
          checked: value.checked,
        },
        update: {
          recipientId: recipient.id,
          value: value.value,
          signature: value.signature,
          checked: value.checked,
        },
      });
    }
    return "claimed" as const;
  });
  if (claimed === "closed") return { completed: false, closed: true };
  if (claimed === "already") return { completed: false, alreadySigned: true };

  if (input.consentText !== undefined) {
    await writeContractAuditLog({
      workspaceId: recipient.envelope.workspaceId,
      envelopeId,
      recipientId: recipient.id,
      event: "CONSENTED",
      ...audit,
      metadata: { text: input.consentText ? input.consentText.slice(0, 500) : null },
    });
  }
  await writeContractAuditLog({
    workspaceId: recipient.envelope.workspaceId,
    envelopeId,
    recipientId: recipient.id,
    event: "SIGNED",
    ...audit,
    metadata: input.auditMetadata,
  });

  const fresh = await prisma.contractEnvelope.findUnique({
    where: { id: envelopeId },
    include: { recipients: { orderBy: { signingOrder: "asc" } } },
  });
  if (!fresh) return { completed: false, emailFailures: [] };

  const allSigned = fresh.recipients.every((item) => item.status === "SIGNED");
  if (!allSigned) {
    // Only an envelope still out for signature moves on; a void that landed
    // while this signer was on the page must not be undone by their submit.
    const moved = await prisma.contractEnvelope.updateMany({
      where: { id: fresh.id, status: { in: ["SENT", "PARTIALLY_SIGNED"] } },
      data: { status: "PARTIALLY_SIGNED" },
    });
    // Voided in the moment since the claim: nobody else is invited.
    if (moved.count === 0) return { completed: false, closed: true };
    const nextRecipient = fresh.recipients.find((item) => item.status !== "SIGNED");
    const emailFailures: { email: string; error: string }[] = [];
    if (nextRecipient) {
      const identity = await getWorkspaceMailIdentity(fresh.workspaceId);
      const result = await sendContractSigningEmail({
        to: nextRecipient.email,
        recipientName: nextRecipient.name,
        contractTitle: fresh.title,
        senderName: identity.brandName ?? "TATO",
        brandName: identity.brandName,
        from: identity.from,
        signingUrl: `${input.publicBase}/sign/${nextRecipient.token}`,
        message: fresh.message,
      });
      if (result.ok) {
        await writeContractAuditLog({
          workspaceId: fresh.workspaceId,
          envelopeId: fresh.id,
          recipientId: nextRecipient.id,
          event: "SENT",
          ...audit,
          metadata: { reason: "previous_signer_completed" },
        });
      } else {
        emailFailures.push({ email: nextRecipient.email, error: result.error || result.status });
        await writeContractAuditLog({
          workspaceId: fresh.workspaceId,
          envelopeId: fresh.id,
          recipientId: nextRecipient.id,
          event: "EMAIL_FAILED",
          ...audit,
          metadata: result,
        });
      }
    }
    return { completed: false, emailFailures };
  }

  const result = await finalizeEnvelopeIfComplete(fresh.id, {
    publicBase: input.publicBase,
    req: input.req,
  });
  if (result.status === "failed") {
    // The signature itself is safely stored; only the document is missing,
    // and the next load of the signing link or the contracts page retries.
    return { completed: false, pdfPending: true, error: result.error };
  }
  if (result.status === "not_ready") {
    // Voided (or declined) while this signer was signing.
    return { completed: false, emailFailures: [] };
  }
  if (result.status === "completed") {
    const send = () => sendCompletionEmails(fresh.id, input.req).catch(() => {});
    if (input.deferCompletionEmails) input.deferCompletionEmails(send);
    else await send();
    return { completed: true, signedPdfUrl: result.signedPdfUrl, sha256: result.sha256 };
  }
  return { completed: true, signedPdfUrl: result.signedPdfUrl };
}
