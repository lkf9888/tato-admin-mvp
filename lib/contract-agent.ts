import "server-only";

import { parseChoices } from "@/lib/contract-choices";
import { SENDER_ROLE } from "@/lib/contract-envelope";
import { parseCcEmails } from "@/lib/contract-finalize";
import { prepareEnvelope, sendEnvelope } from "@/lib/contract-send-envelope";
import { prisma } from "@/lib/prisma";
import { getAppUrl } from "@/lib/stripe";

/**
 * E-signed contracts for the agent API (`/api/agent/...`, ported from
 * HostHub's api-v1 contracts, v1.94.0): the templates an operator sends
 * from, the contracts out for signature or signed, and sending one.
 *
 * Only the data and the send live here; the routes, the token scope
 * (`contracts:send` for sending) and the API catalogue belong to the agent
 * API itself (lib/agent-*, app/api/agent). Sending runs the contracts page's
 * own code (lib/contract-send-envelope.ts): the first signer is emailed at
 * once and a sent contract can only be voided on the page. Signing links are
 * the signers' own and never come out of this API.
 */

const MAX_LIST = 100;
const STATUSES = ["SENT", "PARTIALLY_SIGNED", "COMPLETED", "VOIDED", "EXPIRED"] as const;

export async function agentListContractTemplates(workspaceId: string) {
  const templates = await prisma.contractTemplate.findMany({
    where: { workspaceId, active: true },
    orderBy: { createdAt: "desc" },
    include: { fields: true, recipients: { orderBy: { signingOrder: "asc" } } },
  });
  return templates.map((template) => {
    const fieldIds = new Set(template.fields.map((f) => f.id));
    const choices = parseChoices(template.choices, { pageCount: template.pageCount, fieldIds });
    const setByChoice = new Set(choices.flatMap((c) => c.options.flatMap((o) => o.check ?? [])));
    return {
      id: template.id,
      name: template.name,
      description: template.description,
      pageCount: template.pageCount,
      roles: template.recipients.map((role, index) => ({
        roleIndex: index + 1,
        name: role.name,
        // A preset address makes the role a fixed party (usually the
        // operator): sending fills it in when the caller leaves it out.
        presetEmail: role.email || null,
        optional: role.optional,
      })),
      choices: choices.map((choice) => ({
        key: choice.key,
        label: choice.label,
        defaultOption: choice.defaultOption ?? choice.options[0].key,
        options: choice.options.map((option) => ({ key: option.key, label: option.label })),
      })),
      senderFields: [...template.fields]
        .filter((field) => field.recipientIndex === SENDER_ROLE && field.type !== "REDACTION")
        .sort((a, b) => a.page - b.page || a.sortOrder - b.sortOrder)
        .map((field) => ({
          id: field.id,
          label: field.label,
          type: field.type,
          required: field.required,
          defaultValue: field.defaultValue,
          page: field.page,
          radioGroup: field.groupName,
          optionValue: field.optionValue,
          setByChoice: setByChoice.has(field.id),
        })),
    };
  });
}

const CONTRACT_INCLUDE = {
  template: { select: { id: true, name: true } },
  order: {
    select: { id: true, renterName: true, vehicle: { select: { plateNumber: true, nickname: true } } },
  },
  recipients: { orderBy: { signingOrder: "asc" as const } },
};

type ContractRow = NonNullable<Awaited<ReturnType<typeof loadContract>>>;

function loadContract(workspaceId: string, id: string) {
  return prisma.contractEnvelope.findFirst({ where: { id, workspaceId }, include: CONTRACT_INCLUDE });
}

function toAgentContract(row: ContractRow) {
  return {
    id: row.id,
    title: row.title,
    status: row.status,
    template: row.template ? { id: row.template.id, name: row.template.name } : null,
    order: row.order
      ? {
          id: row.order.id,
          renterName: row.order.renterName,
          vehicle: row.order.vehicle.nickname || row.order.vehicle.plateNumber,
        }
      : null,
    recipients: row.recipients.map((r) => ({
      name: r.name,
      email: r.email,
      signingOrder: r.signingOrder,
      status: r.status,
      viewedAt: r.viewedAt,
      signedAt: r.signedAt,
      declinedAt: r.declinedAt,
      declineReason: r.declineReason,
    })),
    ccEmails: parseCcEmails(row.ccEmails),
    sentAt: row.sentAt,
    completedAt: row.completedAt,
    voidedAt: row.voidedAt,
    voidReason: row.voidReason,
    expiresAt: row.expiresAt,
    // The admin-only download; a signer's own copy carries their token and
    // is never handed out here.
    signedPdfUrl: row.signedPdfUrl,
  };
}

export async function agentListContracts(
  workspaceId: string,
  filters: { status?: string | null; orderId?: string | null; limit?: number | null } = {},
) {
  const status = filters.status?.toUpperCase();
  const rows = await prisma.contractEnvelope.findMany({
    where: {
      workspaceId,
      ...(status && (STATUSES as readonly string[]).includes(status)
        ? { status: status as (typeof STATUSES)[number] }
        : {}),
      ...(filters.orderId ? { orderId: filters.orderId } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: Math.max(1, Math.min(MAX_LIST, filters.limit ?? 50)),
    include: CONTRACT_INCLUDE,
  });
  return rows.map(toAgentContract);
}

export async function agentGetContract(workspaceId: string, id: string) {
  const row = await loadContract(workspaceId, id);
  return row ? toAgentContract(row) : null;
}

/**
 * The send body as the API takes it, turned into the send dialog's. A role
 * left out that has a preset address (the operator) is filled in with it.
 */
export type AgentSendInput = {
  templateId: string;
  title: string;
  message?: string | null;
  orderId?: string | null;
  recipients: Array<{ roleIndex: number; name?: string; email?: string; skip?: boolean }>;
  choices?: Record<string, string>;
  senderValues?: Array<{ fieldId: string; value?: string; checked?: boolean }>;
  ccEmails?: string[];
  expiresInDays?: number | null;
  reminderEveryDays?: number | null;
};

async function toSendBody(workspaceId: string, input: AgentSendInput) {
  const template = await prisma.contractTemplate.findFirst({
    where: { id: input.templateId, workspaceId, active: true },
    select: { recipients: { orderBy: { signingOrder: "asc" } } },
  });
  const given = new Map((input.recipients ?? []).map((row) => [row.roleIndex, row]));
  const recipients = (template?.recipients ?? []).length
    ? template!.recipients.map((role, index) => {
        const row = given.get(index + 1);
        if (row) return { roleIndex: index + 1, name: row.name ?? "", email: row.email ?? "", skip: row.skip === true };
        return role.email
          ? { roleIndex: index + 1, name: role.name, email: role.email }
          : { roleIndex: index + 1, name: "", email: "", skip: role.optional };
      })
    : input.recipients;
  return { ...input, recipients };
}

/** Every check a send makes, nothing written: what the agent shows before it sends. */
export async function agentPreviewContractSend(workspaceId: string, input: AgentSendInput) {
  const prepared = await prepareEnvelope(workspaceId, await toSendBody(workspaceId, input));
  if (!prepared.ok) return prepared;
  return {
    ok: true as const,
    preview: {
      template: prepared.template.name,
      title: prepared.title,
      recipients: prepared.assignment.recipients.map((r) => ({
        roleIndex: r.roleIndex,
        role: prepared.template.recipients[r.roleIndex - 1]?.name ?? null,
        name: r.name,
        email: r.email,
      })),
      choices: prepared.choiceSummary,
      pageCount: prepared.pageCount,
      senderValues: prepared.senderValues.map((v) => ({ fieldId: v.fieldId, value: v.value, checked: v.checked })),
    },
  };
}

export async function agentSendContract(
  workspaceId: string,
  input: AgentSendInput,
  sender: { name: string | null },
) {
  const result = await sendEnvelope({
    workspaceId,
    senderName: sender.name,
    body: await toSendBody(workspaceId, input),
    publicBase: getAppUrl().replace(/\/$/, ""),
  });
  if (!result.ok) return result;
  const row = await loadContract(workspaceId, result.envelope.id);
  return { ok: true as const, contract: row ? toAgentContract(row) : null, emailFailures: result.emailFailures };
}
