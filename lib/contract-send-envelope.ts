import "server-only";

import { randomBytes, randomUUID } from "crypto";
import type { Prisma } from "@prisma/client";

import { sendContractSigningEmail } from "@/lib/contract-email";
import {
  enforceRadioExclusivity,
  firstMissingRequired,
  senderFields,
  type EnvelopeField,
  type SubmittedValue,
} from "@/lib/contract-envelope";
import { assignRecipients } from "@/lib/contract-recipients";
import { buildEnvelopeSnapshot, planEnvelope } from "@/lib/contract-send";
import { writeContractAuditLog } from "@/lib/contract-signing";
import { prisma } from "@/lib/prisma";
import { getWorkspaceSender } from "@/lib/site-sender";

/**
 * Sending a contract from a template for signature (ported from HostHub,
 * v1.92.0) -- the one implementation behind the contracts page's send.
 *
 * The body is the send dialog's JSON: templateId, title, message, recipients
 * ([{ roleIndex, name, email, skip }]), choices ({ choiceKey: optionKey }),
 * senderValues ([{ fieldId, value | checked }]), orderId, expiresInDays,
 * reminderEveryDays, ccEmails. The first signer is emailed at once; the rest
 * in signing order as each finishes.
 */

type Fail = { ok: false; status: number; body: { error: string } & Record<string, unknown> };
const fail = (status: number, body: { error: string } & Record<string, unknown>): Fail => ({
  ok: false,
  status,
  body,
});

const ENVELOPE_INCLUDE = {
  template: { select: { id: true, name: true } },
  recipients: { orderBy: { signingOrder: "asc" } },
  order: {
    select: {
      id: true,
      renterName: true,
      pickupDatetime: true,
      returnDatetime: true,
      vehicle: { select: { plateNumber: true, nickname: true } },
    },
  },
} satisfies Prisma.ContractEnvelopeInclude;

/**
 * Every check a send makes, without sending: the template, the people for its
 * roles, the order, and the sender's own answers against the fields that would
 * go out. Writes nothing.
 */
export async function prepareEnvelope(
  workspaceId: string,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  body: any,
) {
  const templateId = clean(body?.templateId);
  const title = clean(body?.title);
  if (!templateId || !title) {
    return fail(400, { error: "Template and title are required." });
  }

  const template = await prisma.contractTemplate.findFirst({
    where: { id: templateId, workspaceId, active: true },
    include: {
      fields: true,
      recipients: { orderBy: { signingOrder: "asc" } },
    },
  });
  if (!template) return fail(404, { error: "Template not found." });
  if (template.fields.length === 0) {
    return fail(400, { error: "Add at least one signing field before sending." });
  }

  // Who fills which role. Every role must have a person with a real address,
  // except a role marked optional, which may be left out (its fields go with
  // it). Filtering out rows without a valid email and numbering the rest
  // 1..n used to hand the third person the second role's fields.
  // No rows sent: the template's own defaults stand in, as they always did.
  const submittedRecipients =
    Array.isArray(body?.recipients) && body.recipients.length > 0
      ? body.recipients
      : template.recipients.map((role) => ({
          name: role.name,
          email: role.email,
          roleIndex: role.signingOrder,
        }));
  const assignment = assignRecipients(template.recipients, submittedRecipients);
  if (!assignment.ok) {
    return fail(400, {
      error: recipientError(assignment.error, assignment.role),
      reason: assignment.error,
      ...(assignment.role ? { role: assignment.role } : {}),
    });
  }

  const orderId = clean(body?.orderId) || clean(body?.bookingId);
  if (orderId) {
    const order = await prisma.order.findFirst({
      where: { id: orderId, workspaceId, isArchived: false },
      select: { id: true },
    });
    if (!order) return fail(404, { error: "Order not found." });
  }

  // The sender's own answers: typed in the send dialog, ticked by a choice,
  // or the field's default. Locked from here on -- signers see them, nobody
  // edits.
  const plan = planEnvelope(template, body?.choices, assignment.omittedRoles);
  const senderOnly = senderFields(plan.fields);
  const senderValues = buildSenderValues(
    senderOnly,
    body?.senderValues,
    plan.resolved.checkedFieldIds,
    plan.resolved.controlledFieldIds,
  );
  const missing = firstMissingRequired(senderOnly, senderValues);
  if (missing) {
    return fail(400, {
      error: `${missing.label} is required.`,
      reason: "sender_field_required",
      field: missing.label,
      fieldId: missing.id,
    });
  }

  return {
    ok: true as const,
    template,
    title,
    message: clean(body?.message),
    assignment,
    orderId,
    choiceSummary: plan.resolved.summary,
    pageCount: plan.resolved.keptPages.length,
    senderValues,
  };
}

export async function sendEnvelope({
  workspaceId,
  senderName,
  body,
  publicBase,
  req,
}: {
  workspaceId: string;
  senderName: string | null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  body: any;
  /** The origin signing links point at. */
  publicBase: string;
  req?: Request;
}) {
  const prepared = await prepareEnvelope(workspaceId, body);
  if (!prepared.ok) return prepared;
  const { template, assignment, senderValues } = prepared;

  const envelopeId = randomUUID();
  let snapshot;
  try {
    snapshot = await buildEnvelopeSnapshot({
      envelopeId,
      template,
      selections: body?.choices,
      omittedRoles: assignment.omittedRoles,
    });
  } catch (err) {
    return fail(500, {
      error: "The contract document could not be prepared.",
      reason: "snapshot_failed",
      detail: err instanceof Error ? err.message : String(err),
    });
  }

  // A sender blank left empty on purpose prints empty: its default must not
  // come back when the PDF is stamped (which falls back to defaultValue
  // for a field with no value). Cleared in the envelope's own field copy.
  const cleared = new Set(
    senderValues
      .filter((value) => value.value == null && value.checked == null)
      .map((value) => value.fieldId),
  );
  const frozenFields = snapshot.fields.map((field) =>
    cleared.has(field.id) ? { ...field, defaultValue: null } : field,
  );

  const envelope = await prisma.contractEnvelope.create({
    data: {
      id: envelopeId,
      workspaceId,
      templateId: template.id,
      orderId: prepared.orderId,
      title: prepared.title,
      message: prepared.message,
      status: "SENT",
      sentAt: new Date(),
      expiresAt: toExpiry(body?.expiresInDays),
      reminderEveryDays: toReminderDays(body?.reminderEveryDays),
      ccEmails: parseCcEmails(body?.ccEmails),
      pdfUrl: snapshot.pdfUrl,
      pdfPathname: snapshot.pdfPathname,
      pageCount: snapshot.pageCount,
      pageSizes: (snapshot.pageSizes ?? undefined) as Prisma.InputJsonValue | undefined,
      fieldsSnapshot: frozenFields as unknown as Prisma.InputJsonValue,
      choiceSelections: snapshot.selections,
      recipients: {
        create: assignment.recipients.map((recipient, index) => ({
          name: recipient.name,
          email: recipient.email,
          roleIndex: recipient.roleIndex,
          signingOrder: index + 1,
          token: randomToken(),
        })),
      },
      values: {
        create: senderValues
          .filter((value) => value.value != null || value.checked != null)
          .map((value) => ({
            fieldId: value.fieldId,
            value: value.value,
            checked: value.checked,
          })),
      },
    },
    include: ENVELOPE_INCLUDE,
  });
  await writeContractAuditLog({
    workspaceId,
    envelopeId: envelope.id,
    event: "CREATED",
    req,
    // The role names as they were when sent: the certificate reads them
    // from here, so editing the template's roles later cannot relabel who
    // signed as what.
    metadata: {
      roles: template.recipients.map((role) => role.name),
      ...(snapshot.summary.length ? { choices: snapshot.summary } : {}),
    },
  });
  await writeContractAuditLog({
    workspaceId,
    envelopeId: envelope.id,
    event: "SENT",
    req,
    metadata: { recipientCount: envelope.recipients.length },
  });

  const emailFailures: { email: string; error: string }[] = [];
  const firstRecipient = envelope.recipients[0];
  if (firstRecipient) {
    const result = await sendContractSigningEmail({
      to: firstRecipient.email,
      recipientName: firstRecipient.name,
      contractTitle: envelope.title,
      senderName,
      signingUrl: `${publicBase}/sign/${firstRecipient.token}`,
      message: envelope.message,
      from: await getWorkspaceSender(workspaceId),
    });
    if (!result.ok) {
      emailFailures.push({ email: firstRecipient.email, error: result.error || result.status });
      await writeContractAuditLog({
        workspaceId,
        envelopeId: envelope.id,
        recipientId: firstRecipient.id,
        event: "EMAIL_FAILED",
        req,
        metadata: result,
      });
    }
  }

  return { ok: true as const, envelope, emailFailures };
}

function recipientError(reason: "missing_recipient" | "invalid_email" | "no_recipients", role?: string) {
  if (reason === "no_recipients") return "At least one recipient is required.";
  if (reason === "invalid_email") return `Enter a valid email for ${role ?? "this signer"}.`;
  return `Enter a name and email for ${role ?? "every signer"}.`;
}

function buildSenderValues(
  fields: EnvelopeField[],
  submitted: unknown,
  checkedByChoice: Set<string>,
  controlledByChoice: Set<string>,
): SubmittedValue[] {
  const rows = Array.isArray(submitted) ? submitted.slice(0, 500) : [];
  const given = new Map<string, Record<string, unknown>>();
  for (const item of rows) {
    const record = item && typeof item === "object" ? (item as Record<string, unknown>) : null;
    if (record && typeof record.fieldId === "string") given.set(record.fieldId, record);
  }
  // A choice that picks one option of a radio group decides the whole
  // group: its other options are the choice's to leave unticked.
  const controlledGroups = new Set(
    fields.filter((f) => f.type === "RADIO" && controlledByChoice.has(f.id)).map((f) => f.groupName || f.id),
  );
  const controlled = new Set(controlledByChoice);
  for (const field of fields) {
    if (field.type === "RADIO" && controlledGroups.has(field.groupName || field.id)) controlled.add(field.id);
  }
  const values: SubmittedValue[] = fields.map((field) => {
    const record = given.get(field.id);
    if (field.type === "CHECKBOX" || field.type === "RADIO") {
      // Not in the request: the field's default ("true" = ticked) stands. A
      // box a choice controls is the choice's to tick, whatever was sent.
      const asked = record ? record.checked === true : field.defaultValue === "true";
      const checked = controlled.has(field.id) ? checkedByChoice.has(field.id) : asked;
      return { fieldId: field.id, value: null, signature: null, checked };
    }
    // A value the form sent stands, even empty: the sender cleared the
    // default on purpose. Only a field the form did not send takes it.
    if (typeof record?.value === "string") {
      return { fieldId: field.id, value: record.value.slice(0, 5_000).trim() || null, signature: null, checked: null };
    }
    return { fieldId: field.id, value: field.defaultValue || null, signature: null, checked: null };
  });
  return enforceRadioExclusivity(fields, values);
}

function parseCcEmails(value: unknown): string[] {
  const list = Array.isArray(value) ? value : typeof value === "string" ? value.split(/[,;\s]+/) : [];
  return [
    ...new Set(list.map((v) => (typeof v === "string" ? v.trim().toLowerCase() : "")).filter(isEmail)),
  ].slice(0, 10);
}

function toReminderDays(value: unknown) {
  const days = Number(value);
  if (!Number.isInteger(days) || days <= 0) return null;
  return Math.min(days, 30);
}

function clean(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function isEmail(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function randomToken() {
  return randomBytes(24).toString("base64url");
}

function toExpiry(value: unknown) {
  const days = Number(value);
  if (!Number.isFinite(days) || days <= 0) return null;
  return new Date(Date.now() + Math.min(days, 365) * 24 * 60 * 60 * 1000);
}
