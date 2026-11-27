/**
 * What an envelope is made of, and who fills which part of it.
 *
 * Ported from HostHub (v1.92.0). TATO differences: documents live on the
 * upload volume, so a document has both the URL a browser loads and the
 * pathname the server renders from; and the direct-booking rental agreement
 * marks its pre-filled facts with role 9, which no recipient ever fills.
 *
 * Until 2026-10-09 an envelope read its TEMPLATE live — its PDF and its fields
 * — until the moment it completed. Moving a box in the template moved it under
 * a tenant who had already signed; adding a required field after the first
 * signature meant it was never collected. Envelopes sent from now on carry a
 * snapshot (their own PDF copy and field list) and read only that. Envelopes
 * sent before keep reading the template, exactly as before: `envelopeDocument`
 * is the one place that knows the difference.
 *
 * Roles: a field's `recipientIndex` names a template role (1 = the first role,
 * …). 0 is the SENDER — filled in the send dialog, locked for every signer.
 * A recipient carries `roleIndex`; older recipients do not, and their
 * signingOrder stood in for it (the two were always equal then).
 */

export const SENDER_ROLE = 0;

export type ContractFieldKind =
  | "SIGNATURE"
  | "TEXT"
  | "DATE"
  | "CHECKBOX"
  | "REDACTION"
  | "INITIALS"
  | "DATE_SIGNED"
  | "FULL_NAME"
  | "RADIO";

/** Field types a signer fills by hand; the rest are drawn or derived. */
export const DRAWN_KINDS = new Set<ContractFieldKind>(["SIGNATURE", "INITIALS"]);
/** Types stamped by the server, never typed by anyone. */
export const AUTO_KINDS = new Set<ContractFieldKind>(["DATE_SIGNED", "FULL_NAME"]);
/** Types the sender can fill before sending. */
export const SENDER_KINDS = new Set<ContractFieldKind>(["TEXT", "DATE", "CHECKBOX", "RADIO"]);

export type EnvelopeField = {
  id: string;
  type: ContractFieldKind;
  label: string;
  required: boolean;
  /** Role index; SENDER_ROLE for sender fields; null only on REDACTION. */
  recipientIndex: number | null;
  page: number;
  x: number;
  y: number;
  width: number;
  height: number;
  placeholder: string | null;
  defaultValue: string | null;
  fontSize: number | null;
  groupName: string | null;
  optionValue: string | null;
};

export type EnvelopeDocument = {
  /** What a browser loads (needs a signer token or an admin session). */
  pdfUrl: string;
  /** What the server reads and stamps. */
  pdfPathname: string;
  pageCount: number;
  pageSizes: unknown;
  fields: EnvelopeField[];
  /** False for envelopes sent before snapshots: they still read the template. */
  snapshot: boolean;
};

type TemplateFieldRow = {
  id: string;
  type: string;
  label: string;
  required: boolean;
  recipientIndex: number | null;
  page: number;
  x: number;
  y: number;
  width: number;
  height: number;
  placeholder: string | null;
  defaultValue: string | null;
  fontSize: number | null;
  groupName?: string | null;
  optionValue?: string | null;
  sortOrder?: number;
};

export function toEnvelopeField(row: TemplateFieldRow): EnvelopeField {
  return {
    id: row.id,
    type: row.type as ContractFieldKind,
    label: row.label,
    required: row.required,
    recipientIndex: row.type === "REDACTION" ? null : row.recipientIndex ?? 1,
    page: row.page,
    x: row.x,
    y: row.y,
    width: row.width,
    height: row.height,
    placeholder: row.placeholder,
    defaultValue: row.defaultValue,
    fontSize: row.fontSize,
    groupName: row.groupName ?? null,
    optionValue: row.optionValue ?? null,
  };
}

/** Read a stored snapshot, dropping rows that are not fields. */
export function parseFieldsSnapshot(raw: unknown): EnvelopeField[] | null {
  if (!Array.isArray(raw)) return null;
  return raw
    .filter((f): f is Record<string, unknown> => !!f && typeof f === "object" && typeof (f as { id?: unknown }).id === "string")
    .map((f) => toEnvelopeField(f as unknown as TemplateFieldRow));
}

/**
 * The document an envelope is signed on: its snapshot when it has one, its
 * template's live PDF and fields otherwise.
 */
export function envelopeDocument(envelope: {
  pdfUrl?: string | null;
  pdfPathname?: string | null;
  pageCount?: number | null;
  pageSizes?: unknown;
  fieldsSnapshot?: unknown;
  template: {
    pdfUrl: string;
    pdfPathname: string;
    pageCount: number;
    pageSizes: unknown;
    fields: TemplateFieldRow[];
  };
}): EnvelopeDocument {
  const snapshot = parseFieldsSnapshot(envelope.fieldsSnapshot);
  if (snapshot && envelope.pdfUrl && envelope.pdfPathname) {
    return {
      pdfUrl: envelope.pdfUrl,
      pdfPathname: envelope.pdfPathname,
      pageCount: envelope.pageCount ?? envelope.template.pageCount,
      pageSizes: envelope.pageSizes ?? null,
      fields: snapshot,
      snapshot: true,
    };
  }
  return {
    pdfUrl: envelope.template.pdfUrl,
    pdfPathname: envelope.template.pdfPathname,
    pageCount: envelope.template.pageCount,
    pageSizes: envelope.template.pageSizes,
    fields: [...envelope.template.fields]
      .sort((a, b) => a.page - b.page || (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
      .map(toEnvelopeField),
    snapshot: false,
  };
}

/** The role a recipient fills. */
export function roleOf(recipient: { roleIndex?: number | null; signingOrder: number }): number {
  return recipient.roleIndex ?? recipient.signingOrder;
}

/** The fields this role fills in (redactions and sender fields belong to nobody who signs). */
export function fieldsForRole(fields: EnvelopeField[], role: number): EnvelopeField[] {
  return fields.filter((field) => field.type !== "REDACTION" && field.recipientIndex === role);
}

export function senderFields(fields: EnvelopeField[]): EnvelopeField[] {
  return fields.filter((field) => field.recipientIndex === SENDER_ROLE && field.type !== "REDACTION");
}

/**
 * Whether a role's group of radio options has an answer. A group is required
 * when any of its options is; answered when exactly one is checked.
 */
export function radioGroups(fields: EnvelopeField[]): Map<string, EnvelopeField[]> {
  const groups = new Map<string, EnvelopeField[]>();
  for (const field of fields) {
    if (field.type !== "RADIO") continue;
    const key = field.groupName || field.id;
    groups.set(key, [...(groups.get(key) ?? []), field]);
  }
  return groups;
}

export type SubmittedValue = {
  fieldId: string;
  value: string | null;
  signature: string | null;
  checked: boolean | null;
};

/**
 * The first required field left empty, or null. Shared by the signer's submit
 * and the sender's — the same rule for "filled".
 */
export function firstMissingRequired(
  fields: EnvelopeField[],
  values: SubmittedValue[],
): EnvelopeField | null {
  const byField = new Map(values.map((v) => [v.fieldId, v]));
  for (const [, group] of radioGroups(fields)) {
    if (!group.some((f) => f.required)) continue;
    if (!group.some((f) => byField.get(f.id)?.checked === true)) return group[0];
  }
  for (const field of fields) {
    if (!field.required || field.type === "RADIO" || AUTO_KINDS.has(field.type)) continue;
    const value = byField.get(field.id);
    if (DRAWN_KINDS.has(field.type)) {
      if (!value?.signature && !value?.value) return field;
    } else if (field.type === "CHECKBOX") {
      if (value?.checked !== true) return field;
    } else if (!value?.value) {
      return field;
    }
  }
  return null;
}

/**
 * Keep one checked option per radio group — the last one submitted — so a
 * crafted request cannot record two answers to one question.
 */
export function enforceRadioExclusivity(fields: EnvelopeField[], values: SubmittedValue[]): SubmittedValue[] {
  const byId = new Map(fields.map((f) => [f.id, f]));
  const winner = new Map<string, string>();
  for (const value of values) {
    const field = byId.get(value.fieldId);
    if (field?.type === "RADIO" && value.checked === true) winner.set(field.groupName || field.id, field.id);
  }
  return values.map((value) => {
    const field = byId.get(value.fieldId);
    if (field?.type !== "RADIO") return value;
    const checked = winner.get(field.groupName || field.id) === field.id;
    return { ...value, checked, value: checked ? field.optionValue ?? "true" : null };
  });
}
