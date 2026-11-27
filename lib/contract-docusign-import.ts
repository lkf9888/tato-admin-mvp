/**
 * Read a DocuSign template export (the .json its "Download" gives) into a
 * TATO contract template (ported from HostHub, v1.94.0).
 *
 * Pure and browser-safe: the editor runs it on the files the host picks, merges
 * the PDFs with pdf-lib and uploads the result through the normal template
 * upload — the export (8 MB for a scanned lease) never goes through our API.
 *
 * Several exports can be read into ONE template. Documents with the same name
 * and page count are kept once (the first copy); fields at the same spot on
 * the same document page are kept once; roles with the same name are one role.
 * That is how six DocuSign lease variants become one lease whose differences
 * are send-time choices (contract-choices.ts) — the choices themselves are set
 * in the editor afterwards.
 *
 * Mapping (DocuSign → here):
 *   signHere → SIGNATURE, initialHere → INITIALS, dateSigned → DATE_SIGNED,
 *   fullName → FULL_NAME, text / number / email / date / list / formula → TEXT
 *   (date → DATE), checkbox → CHECKBOX, radioGroup → one RADIO per option.
 *   signerAttachment, note, approve / decline and other tabs are reported, not
 *   imported.
 * The SENDER: a DocuSign role with a fixed email is the host. Its text boxes and
 * ticks are what the host fills before sending, so they become sender fields
 * (filled in the send dialog). Its signature, initials and dates stay with that
 * role, which signs first as before.
 *
 * Coordinates: DocuSign tabs are in points from the page's top-left; ours are
 * fractions of the page from the top-left. Tabs with no size get DocuSign's
 * usual on-screen size.
 */

export type DocusignDocument = {
  documentId: string;
  name: string;
  pages: number;
  base64: string;
};

export type ImportedRole = {
  name: string;
  /** The fixed address DocuSign kept for the role — the host's own. */
  email: string;
  isSender: boolean;
};

export type ImportedField = {
  /** Index into the merged document list, and the page within that document. */
  docIndex: number;
  docPage: number;
  /** Points from the top-left of that page. */
  x: number;
  y: number;
  width: number;
  height: number;
  type: "SIGNATURE" | "INITIALS" | "DATE_SIGNED" | "FULL_NAME" | "TEXT" | "DATE" | "CHECKBOX" | "RADIO";
  /** DocuSign's own label, cleaned of its id; null when it only said "Text". */
  hint: string | null;
  /** 1-based role, or 0 for the sender. */
  roleIndex: number;
  required: boolean;
  defaultValue: string | null;
  checked: boolean;
  groupName: string | null;
  optionValue: string | null;
  fontSize: number | null;
};

export type DocusignImport = {
  name: string;
  emailSubject: string | null;
  documents: DocusignDocument[];
  roles: ImportedRole[];
  fields: ImportedField[];
  /** Tab kinds that have no equivalent here, with how many were skipped. */
  skipped: Record<string, number>;
};

type Json = Record<string, unknown>;
const obj = (v: unknown): Json | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Json) : null);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown): string => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "");
const num = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const yes = (v: unknown) => v === true || v === "true";

// DocuSign's defaults, with or without a running number ("Checkbox 59", "Text2").
const GENERIC_LABEL = /^(text|文本|signature|签名|initial|date signed|签名日期|name|姓名|checkbox|复选框|附件|number|数字|email|日期|date|check box|field)\s*\d*$/i;

/** DocuSign's label without the id it appends: "Text 6623f0a4-…" → null; "租客姓名 9daba…" → "租客姓名". */
export function cleanTabLabel(label: string): string | null {
  const stripped = label
    .replace(/\s*[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\s*$/i, "")
    // Names carried over from the PDF's own form: "last name_4".
    .replace(/_\d+$/, "")
    .trim();
  if (!stripped || GENERIC_LABEL.test(stripped) || /^undefined/i.test(stripped)) return null;
  return stripped.slice(0, 80);
}

/** DocuSign's "size9" font size → 9. */
function fontSizeOf(raw: unknown): number | null {
  const m = /(\d+)/.exec(str(raw));
  return m ? Number(m[1]) : null;
}

const SKIP_KINDS = new Set([
  "signerAttachmentTabs",
  "noteTabs",
  "approveTabs",
  "declineTabs",
  "envelopeIdTabs",
  "titleTabs",
  "companyTabs",
  "viewTabs",
  "drawTabs",
  "smartSectionTabs",
  "polyLineOverlayTabs",
  "commissionCountyTabs",
  "commissionExpirationTabs",
  "commissionNumberTabs",
  "commissionStateTabs",
  "notarizeTabs",
  "notarySealTabs",
  "phoneNumberTabs",
  "prefillTabs",
]);

/**
 * Read one or more exports. The first file's name names the template; pass
 * `name` to override.
 */
export function readDocusignExports(files: unknown[], name?: string): DocusignImport {
  const documents: DocusignDocument[] = [];
  const roles: ImportedRole[] = [];
  const fields: ImportedField[] = [];
  const skipped: Record<string, number> = {};
  let emailSubject: string | null = null;
  let firstName = "";

  for (const raw of files) {
    const file = obj(raw);
    if (!file) continue;
    firstName ||= str(file.name) || str(obj(file.envelopeTemplateDefinition)?.name);
    emailSubject ??= str(file.emailSubject) || null;

    // This file's documentId → index in the merged list.
    const docIndexById = new Map<string, number>();
    for (const rawDoc of arr(file.documents)) {
      const doc = obj(rawDoc);
      if (!doc) continue;
      const docName = str(doc.name) || `document-${documents.length + 1}.pdf`;
      const pages = num(doc.pages) || arr(doc.pages).length || 0;
      const base64 = str(doc.documentBase64);
      if (!base64) continue;
      // The same document only when its bytes are the same too: two exports
      // can share a file name and page count and still say different things.
      const existing = documents.findIndex((d) => d.name === docName && d.pages === pages && d.base64 === base64);
      if (existing >= 0) {
        docIndexById.set(str(doc.documentId), existing);
      } else {
        documents.push({ documentId: str(doc.documentId), name: docName, pages, base64 });
        docIndexById.set(str(doc.documentId), documents.length - 1);
      }
    }

    const recipients = obj(file.recipients) ?? {};
    const signers = [...arr(recipients.signers), ...arr(recipients.inPersonSigners)]
      .map(obj)
      .filter((s): s is Json => !!s)
      .sort((a, b) => num(a.routingOrder) - num(b.routingOrder));

    for (const signer of signers) {
      const roleName = str(signer.roleName) || str(signer.name) || `Signer ${roles.length + 1}`;
      const email = str(signer.email).trim();
      let roleIndex = roles.findIndex((r) => r.name === roleName) + 1;
      if (roleIndex === 0) {
        roles.push({ name: roleName, email, isSender: !!email });
        roleIndex = roles.length;
      } else if (email && !roles[roleIndex - 1].email) {
        roles[roleIndex - 1].email = email;
        roles[roleIndex - 1].isSender = true;
      }
      const isSender = roles[roleIndex - 1].isSender;
      const tabs = obj(signer.tabs) ?? {};

      for (const [kind, list] of Object.entries(tabs)) {
        for (const rawTab of arr(list)) {
          const tab = obj(rawTab);
          if (!tab) continue;
          if (SKIP_KINDS.has(kind)) {
            skipped[kind] = (skipped[kind] ?? 0) + 1;
            continue;
          }
          const docIndex = docIndexById.get(str(tab.documentId));
          if (docIndex === undefined) continue;

          if (kind === "radioGroupTabs") {
            const groupName = str(tab.groupName) || `group-${fields.length + 1}`;
            for (const rawRadio of arr(tab.radios)) {
              const radio = obj(rawRadio);
              if (!radio) continue;
              push({
                docIndex,
                docPage: num(radio.pageNumber) || 1,
                x: num(radio.xPosition),
                y: num(radio.yPosition),
                width: 12,
                height: 12,
                type: "RADIO",
                hint: str(radio.value) || null,
                roleIndex: isSender ? 0 : roleIndex,
                required: yes(tab.required) || yes(radio.required),
                defaultValue: null,
                checked: yes(radio.selected),
                groupName,
                optionValue: str(radio.value) || null,
                fontSize: null,
              });
            }
            continue;
          }

          const mapped = mapKind(kind);
          if (!mapped) {
            skipped[kind] = (skipped[kind] ?? 0) + 1;
            continue;
          }
          const scale = num(tab.scaleValue) || 1;
          const size = defaultSize(mapped, scale);
          const width = num(tab.width) > 0 ? num(tab.width) : size.width;
          const height = num(tab.height) > 4 ? num(tab.height) : size.height;
          const fillable = mapped === "TEXT" || mapped === "DATE" || mapped === "CHECKBOX";
          push({
            docIndex,
            docPage: num(tab.pageNumber) || 1,
            x: num(tab.xPosition),
            y: num(tab.yPosition),
            width: mapped === "CHECKBOX" ? 12 : width,
            height: mapped === "CHECKBOX" ? 12 : height,
            type: mapped,
            // A checkbox's `name` is the words beside it on the form; its
            // tabLabel is often a short code.
            hint:
              mapped === "CHECKBOX"
                ? cleanTabLabel(str(tab.name)) ?? cleanTabLabel(str(tab.tabLabel))
                : cleanTabLabel(str(tab.tabLabel)),
            // The host's own boxes are filled before sending; everything a
            // signer draws or that is stamped at signing stays with the role.
            roleIndex: isSender && fillable ? 0 : roleIndex,
            required: mapped === "CHECKBOX" ? false : tab.optional === "true" ? false : tab.required === undefined ? true : yes(tab.required),
            defaultValue: mapped === "CHECKBOX" ? null : str(tab.value) || null,
            checked: mapped === "CHECKBOX" && yes(tab.selected),
            groupName: null,
            optionValue: null,
            fontSize: fontSizeOf(tab.fontSize),
          });
        }
      }
    }
  }

  // The same box from two exports of the same document lands a point or two
  // apart (DocuSign rounds as it saves); within 4pt it is one box. A signature
  // or a stamped date was often dragged to a slightly different spot on the
  // same line in each variant — one person signing one line twice is never
  // meant, so those merge across a wider span of the line.
  function push(field: ImportedField) {
    const loose = field.type === "SIGNATURE" || field.type === "INITIALS" || field.type === "DATE_SIGNED" || field.type === "FULL_NAME";
    const boxed = field.type === "TEXT" || field.type === "DATE";
    const duplicate = fields.some((other) => {
      if (
        other.docIndex !== field.docIndex ||
        other.docPage !== field.docPage ||
        other.type !== field.type ||
        other.roleIndex !== field.roleIndex
      ) {
        return false;
      }
      if (boxed) {
        // Two text boxes on the same line that mostly cover the same span are
        // the same blank on the form, however far apart their edges were drawn.
        const overlap = Math.min(other.x + other.width, field.x + field.width) - Math.max(other.x, field.x);
        return Math.abs(other.y - field.y) <= 6 && overlap >= 0.5 * Math.min(other.width, field.width);
      }
      return Math.abs(other.x - field.x) <= (loose ? 40 : 4) && Math.abs(other.y - field.y) <= (loose ? 10 : 4);
    });
    if (duplicate) return;
    fields.push(field);
  }

  return {
    name: (name || firstName || "DocuSign template").slice(0, 120),
    emailSubject,
    documents,
    roles,
    fields,
    skipped,
  };
}

function mapKind(kind: string): ImportedField["type"] | null {
  switch (kind) {
    case "signHereTabs":
      return "SIGNATURE";
    case "initialHereTabs":
      return "INITIALS";
    case "dateSignedTabs":
      return "DATE_SIGNED";
    case "fullNameTabs":
      return "FULL_NAME";
    // A first or last name alone: the signer types it. FULL_NAME would stamp
    // the whole name into both boxes.
    case "firstNameTabs":
    case "lastNameTabs":
      return "TEXT";
    case "dateTabs":
      return "DATE";
    case "checkboxTabs":
      return "CHECKBOX";
    case "textTabs":
    case "numberTabs":
    case "numericalTabs":
    case "emailTabs":
    case "emailAddressTabs":
    case "listTabs":
    case "formulaTabs":
    case "ssnTabs":
    case "zipTabs":
      return "TEXT";
    default:
      return null;
  }
}

/** DocuSign's on-screen size for a tab that does not state one, in points. */
function defaultSize(type: ImportedField["type"], scale: number) {
  switch (type) {
    case "SIGNATURE":
      return { width: 130 * scale, height: 36 * scale };
    case "INITIALS":
      return { width: 52 * scale, height: 30 * scale };
    case "DATE_SIGNED":
      return { width: 90, height: 14 };
    case "FULL_NAME":
      return { width: 150, height: 14 };
    default:
      return { width: 120, height: 16 };
  }
}

export type PageText = Array<{ str: string; x: number; y: number; width: number; height: number }>;

/**
 * A name for a field that DocuSign only called "Text …": the words just left
 * of it on the same line, else the line just above it. `text` is the page's
 * text in points from the TOP-left (pdf.js gives bottom-left; convert first).
 * Fifty boxes all called "Text" are useless in a send form; "Monthly rent"
 * is not.
 */
export function inferLabel(
  field: { x: number; y: number; width: number; height: number },
  text: PageText,
  options: { rightFirst?: boolean } = {},
): string | null {
  const midY = field.y + field.height / 2;
  // A tick box's words sit to its RIGHT on most forms ("☐ Water ☐ Electricity").
  if (options.rightFirst) {
    const right = text
      .filter((t) => t.str.trim() && Math.abs(t.y + t.height / 2 - midY) <= Math.max(6, field.height) && t.x >= field.x + field.width - 2 && t.x <= field.x + field.width + 120)
      .sort((a, b) => a.x - b.x);
    if (right.length) {
      const label = tidy(right[0].str);
      if (label) return label;
    }
  }
  const sameLine = text
    .filter((t) => t.str.trim() && Math.abs(t.y + t.height / 2 - midY) <= Math.max(6, field.height / 2) && t.x + t.width <= field.x + 6 && t.x + t.width >= field.x - 260)
    .sort((a, b) => b.x + b.width - (a.x + a.width));
  if (sameLine.length) {
    // The nearest run, plus the one before it when the nearest is only "$" or ":".
    const parts = [sameLine[0]];
    if (sameLine[0].str.trim().length <= 2 && sameLine[1]) parts.unshift(sameLine[1]);
    const label = tidy(parts.map((p) => p.str).join(" "));
    if (label) return label;
  }
  const above = text
    .filter((t) => t.str.trim() && t.y + t.height <= field.y + 2 && t.y + t.height >= field.y - 18 && t.x < field.x + field.width && t.x + t.width > field.x - 20)
    .sort((a, b) => b.y - a.y);
  if (above.length) return tidy(above[0].str);
  return null;
}

function tidy(s: string): string | null {
  const t = s.replace(/\s+/g, " ").replace(/[:：_\s]+$/, "").replace(/^[\s_]+/, "").trim();
  return t.length >= 2 ? t.slice(0, 60) : null;
}
