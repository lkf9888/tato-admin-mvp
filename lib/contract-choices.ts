/**
 * Choices made when a contract is sent.
 *
 * One BC lease used to be six DocuSign templates: apartment or house (a
 * different addendum), ending at the term or rolling to month-to-month (RTB-8
 * and a different box on page 2), with or without the owner co-signing. Here it
 * is one template with choices:
 *
 *   [{ key: "home", label: "房屋类型", options: [
 *        { key: "condo", label: "公寓", pages: [7, 8] },
 *        { key: "house", label: "House", pages: [9, 10] } ] },
 *    { key: "term", label: "到期方式", options: [
 *        { key: "vacate",   label: "到期搬离", pages: [11], check: ["<field id>"],
 *          fields: ["<initials id>", …] },
 *        { key: "continue", label: "到期转月租", check: ["<field id>"] } ] }]
 *
 * A page named by any option of a choice belongs to that choice and goes out
 * only when the chosen option names it; every other page always goes. `check`
 * ticks sender boxes (or picks a radio option) so the right box on the form is
 * marked without the sender hunting for it. `fields` are fields that go out
 * only with that option — the initials RTB-1 asks for beside box E are not
 * asked of anyone when the tenancy rolls on. Whether a co-signer comes along is
 * not a choice here — that is a role marked optional.
 *
 * Pure: the send route applies the result to the PDF and the fields.
 */

export type ChoiceOption = {
  key: string;
  label: string;
  /** Template pages (1-based) that go out only when this option is chosen. */
  pages?: number[];
  /** Field ids ticked when this option is chosen (CHECKBOX or RADIO). */
  check?: string[];
  /** Field ids that go out only when this option is chosen. */
  fields?: string[];
};

export type TemplateChoice = {
  key: string;
  label: string;
  options: ChoiceOption[];
  /** Option key preselected in the send dialog; the first option otherwise. */
  defaultOption?: string;
};

const KEY_RE = /^[a-z0-9_-]{1,40}$/i;

function str(value: unknown, max = 80): string | null {
  return typeof value === "string" && value.trim() ? value.trim().slice(0, max) : null;
}

/**
 * Read stored or submitted choices, dropping anything malformed rather than
 * failing: a template must stay sendable even if one option was saved badly.
 * Pages outside the document and fields the template does not own are dropped.
 */
export function parseChoices(
  raw: unknown,
  limits: { pageCount: number; fieldIds?: Set<string> } = { pageCount: Number.POSITIVE_INFINITY },
): TemplateChoice[] {
  if (!Array.isArray(raw)) return [];
  const out: TemplateChoice[] = [];
  const seenChoice = new Set<string>();
  for (const item of raw.slice(0, 12)) {
    const record = item && typeof item === "object" ? (item as Record<string, unknown>) : null;
    if (!record) continue;
    const key = str(record.key, 40);
    const label = str(record.label);
    if (!key || !KEY_RE.test(key) || !label || seenChoice.has(key)) continue;
    const options: ChoiceOption[] = [];
    const seenOption = new Set<string>();
    for (const opt of Array.isArray(record.options) ? record.options.slice(0, 8) : []) {
      const o = opt && typeof opt === "object" ? (opt as Record<string, unknown>) : null;
      if (!o) continue;
      const optKey = str(o.key, 40);
      const optLabel = str(o.label);
      if (!optKey || !KEY_RE.test(optKey) || !optLabel || seenOption.has(optKey)) continue;
      const pages = Array.isArray(o.pages)
        ? [...new Set(o.pages.map(Number).filter((p) => Number.isInteger(p) && p >= 1 && p <= limits.pageCount))].sort((a, b) => a - b)
        : [];
      const ids = (list: unknown) =>
        Array.isArray(list)
          ? [...new Set(list.filter((id): id is string => typeof id === "string" && (!limits.fieldIds || limits.fieldIds.has(id))))]
          : [];
      const check = ids(o.check);
      const fields = ids(o.fields);
      seenOption.add(optKey);
      options.push({
        key: optKey,
        label: optLabel,
        ...(pages.length ? { pages } : {}),
        ...(check.length ? { check } : {}),
        ...(fields.length ? { fields } : {}),
      });
    }
    if (options.length < 2) continue;
    seenChoice.add(key);
    const defaultOption = str(record.defaultOption, 40);
    out.push({
      key,
      label,
      options,
      ...(defaultOption && options.some((o) => o.key === defaultOption) ? { defaultOption } : {}),
    });
  }
  return out;
}

export type ResolvedChoices = {
  /** Option key per choice key, defaults filled in. */
  selections: Record<string, string>;
  /** Template pages that stay, in order. */
  keptPages: number[];
  /** Field ids to tick because of the options chosen. */
  checkedFieldIds: Set<string>;
  /** Every field id any option names: the choice decides these, ticked or not. */
  controlledFieldIds: Set<string>;
  /** Fields that belong to options not chosen: left out of the envelope. */
  droppedFieldIds: Set<string>;
  /** Human-readable "房屋类型: 公寓" lines, for the audit log and the sender. */
  summary: string[];
};

/** Apply what the sender picked (unknown or missing picks fall back to the default). */
export function resolveChoices(
  choices: TemplateChoice[],
  submitted: unknown,
  pageCount: number,
): ResolvedChoices {
  const picks = submitted && typeof submitted === "object" ? (submitted as Record<string, unknown>) : {};
  const selections: Record<string, string> = {};
  const excluded = new Set<number>();
  const checkedFieldIds = new Set<string>();
  const controlledFieldIds = new Set<string>();
  const droppedFieldIds = new Set<string>();
  const summary: string[] = [];
  for (const choice of choices) {
    const wanted = typeof picks[choice.key] === "string" ? (picks[choice.key] as string) : null;
    const chosen =
      choice.options.find((o) => o.key === wanted) ??
      choice.options.find((o) => o.key === choice.defaultOption) ??
      choice.options[0];
    selections[choice.key] = chosen.key;
    summary.push(`${choice.label}: ${chosen.label}`);
    for (const option of choice.options) {
      for (const id of option.check ?? []) controlledFieldIds.add(id);
      if (option === chosen) continue;
      for (const page of option.pages ?? []) excluded.add(page);
      for (const id of option.fields ?? []) droppedFieldIds.add(id);
    }
    // A page (or field) two options both list stays when either is chosen.
    for (const page of chosen.pages ?? []) excluded.delete(page);
    for (const id of chosen.fields ?? []) droppedFieldIds.delete(id);
    for (const id of chosen.check ?? []) checkedFieldIds.add(id);
  }
  const keptPages: number[] = [];
  for (let page = 1; page <= pageCount; page++) if (!excluded.has(page)) keptPages.push(page);
  return { selections, keptPages, checkedFieldIds, controlledFieldIds, droppedFieldIds, summary };
}

/** Old page number → new page number once `keptPages` are all that remain. */
export function pageRemap(keptPages: number[]): Map<number, number> {
  return new Map(keptPages.map((page, index) => [page, index + 1]));
}
