/**
 * Matching the people typed in the send dialog to a template's roles.
 */

export type RecipientInput = {
  name: string;
  email: string;
  roleIndex: number | null;
  /** The sender left this optional role out. */
  skip: boolean;
};

export type RoleRow = { name: string; email: string; signingOrder: number; optional?: boolean };

export type RecipientAssignment =
  | {
      ok: true;
      recipients: Array<{ roleIndex: number; name: string; email: string }>;
      omittedRoles: Set<number>;
    }
  | { ok: false; error: "missing_recipient" | "invalid_email" | "no_recipients"; role?: string };

/**
 * Match the people typed in the send dialog to the template's roles.
 *
 * A submitted row names its role with `roleIndex`; rows without one fill the
 * roles in order (what older clients sent). A template with no roles at all
 * takes the rows as they come, one role each.
 */
export function assignRecipients(roles: RoleRow[], submitted: unknown): RecipientAssignment {
  const rows = parseRecipients(submitted);
  if (roles.length === 0) {
    const valid = rows.filter((row) => row.name && isEmail(row.email));
    if (valid.length === 0) return { ok: false, error: "no_recipients" };
    return {
      ok: true,
      recipients: valid.map((row, index) => ({ roleIndex: index + 1, name: row.name, email: row.email })),
      omittedRoles: new Set(),
    };
  }
  const byRole = new Map<number, RecipientInput>();
  rows.forEach((row, index) => {
    const role = row.roleIndex ?? index + 1;
    if (role >= 1 && role <= roles.length && !byRole.has(role)) byRole.set(role, row);
  });
  const recipients: Array<{ roleIndex: number; name: string; email: string }> = [];
  const omittedRoles = new Set<number>();
  for (const [index, role] of roles.entries()) {
    const roleIndex = index + 1;
    const row = byRole.get(roleIndex);
    const filledIn = !!row && (row.name || row.email);
    if (!filledIn || row?.skip) {
      if (role.optional) {
        omittedRoles.add(roleIndex);
        continue;
      }
      return { ok: false, error: "missing_recipient", role: role.name };
    }
    if (!row.name || !isEmail(row.email)) {
      return { ok: false, error: row.name ? "invalid_email" : "missing_recipient", role: role.name };
    }
    recipients.push({ roleIndex, name: row.name, email: row.email });
  }
  if (recipients.length === 0) return { ok: false, error: "no_recipients" };
  return { ok: true, recipients, omittedRoles };
}


export function parseRecipients(value: unknown): RecipientInput[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 20).map((item) => {
    const record = typeof item === "object" && item ? item as Record<string, unknown> : {};
    const roleIndex = Number(record.roleIndex);
    return {
      name: cleanText(record.name) || "",
      email: cleanText(record.email) || "",
      roleIndex: Number.isInteger(roleIndex) && roleIndex > 0 ? roleIndex : null,
      skip: record.skip === true,
    };
  });
}


function cleanText(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

export function isEmail(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}
