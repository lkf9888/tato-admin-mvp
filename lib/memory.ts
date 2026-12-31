/**
 * Memory: what the AI and the staff know about this business, in one
 * place. Facts, rules, settled answers and messages sent word for word,
 * each covering the fleet, a group of cars or named cars.
 *
 * Pure functions, shared by the page, the server and the migration.
 * Storage is lib/memory-server.ts; how an entry reaches a prompt is
 * lib/message-knowledge.ts, which reads memories and the old templates
 * through the same shape so the two can be compared entry by entry.
 *
 * WHAT MUST HOLD
 *
 * - Coverage is stated, never inferred. An entry whose cars or group are
 *   gone covers nothing. No path turns "unknown" into "the whole fleet".
 * - Nothing pending or deleted reaches an AI.
 * - No access codes and no guest's phone number, ever. Codes belong to a
 *   trip; an entry carries {{pickup_code}} instead.
 * - Every change is a new version with who made it, and any version can
 *   be put back.
 */

import type { KnowledgeEntry, KnowledgeKind, LocationRole, TripStage } from "@/lib/message-knowledge";
import { DIGIT_RUN, tellsSecret } from "@/lib/access-words";
import { ACCESS_CODE, knownCodesPattern } from "@/lib/guest-reply-rules";
import { PLACEHOLDER_KEYS } from "@/lib/message-placeholders";

/** Opens a blank the owner has to fill, "[待填：金额]". An entry with one
 *  left in it cannot be put into force. */
export const TO_FILL = "[待填";
/** Opens the basis of an entry whose details may be out of date. */
export const TO_CHECK = "待核对";
export const hasBlank = (item: { title: string; content: string; triggers: string[] }) =>
  [item.title, item.content, ...item.triggers].some((text) => text.includes(TO_FILL));
export const needsLook = (item: { title: string; content: string; triggers: string[]; basis: string | null }) =>
  hasBlank(item) || Boolean(item.basis?.startsWith(TO_CHECK));

/** The basis once the owner has looked: where it comes from stays, what
 *  was to be checked does not. */
export const basisChecked = (basis: string | null) => basis?.replace(new RegExp(`^${TO_CHECK}（[^）]*）。?`), "").trim() || null;

export const MEMORY_SCOPES = ["fleet", "group", "vehicles"] as const;
export type MemoryScope = (typeof MEMORY_SCOPES)[number];

export const MEMORY_KINDS = ["reply", "fact", "rule", "message", "lesson"] as const;
export type MemoryKind = (typeof MEMORY_KINDS)[number];

export const MEMORY_AUDIENCES = ["all", "internal"] as const;
export type MemoryAudience = (typeof MEMORY_AUDIENCES)[number];

export const MEMORY_LIMITS = {
  title: 80,
  content: 4000,
  basis: 1000,
  triggers: 20,
  triggerLength: 200,
  locations: 10,
  locationLength: 60,
  vehicles: 500,
  /** Active entries in one workspace. */
  entries: 500,
} as const;

/** What a person or an agent writes; the rest is bookkeeping. */
export type MemoryFields = {
  scope: MemoryScope;
  groupId: string | null;
  vehicleIds: string[];
  kind: MemoryKind;
  title: string;
  content: string;
  triggers: string[];
  stages: TripStage[];
  locations: string[];
  locationRole: LocationRole | null;
  validFrom: string | null;
  validUntil: string | null;
  audience: MemoryAudience;
  aiEnabled: boolean;
  locked: boolean;
  overridesId: string | null;
  basis: string | null;
};

/** One thing per line, as the old table keeps them: a line break inside an
 *  item would come back from there as two. */
export const linesOf = (items: string[]) => [
  ...new Set(items.flatMap((item) => item.split(/\r?\n/)).map((item) => item.trim()).filter(Boolean)),
];

/** Whether two entries say the same, `basis` aside. Cars, stages and the
 *  like are sets: their order says nothing. */
export function sameFields(a: MemoryFields, b: MemoryFields) {
  const said = (fields: MemoryFields) =>
    JSON.stringify([
      fields.scope,
      fields.groupId,
      [...new Set(fields.vehicleIds)].sort(),
      fields.kind,
      fields.title.trim(),
      fields.content.trim(),
      linesOf(fields.triggers),
      [...fields.stages].sort(),
      linesOf(fields.locations),
      fields.locationRole,
      fields.validFrom && new Date(fields.validFrom).getTime(),
      fields.validUntil && new Date(fields.validUntil).getTime(),
      fields.audience,
      fields.aiEnabled,
      fields.locked,
      fields.overridesId,
    ]);
  return said(a) === said(b);
}

export type VehicleFacts = { id: string; brand: string; model: string; year: number };

export type GroupRow = {
  id: string;
  name: string;
  brand: string | null;
  model: string | null;
  yearFrom: number | null;
  yearTo: number | null;
  archivedAt: Date | null;
  members: Array<{ vehicleId: string }>;
};

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** The cars in a group now: the ones picked by hand, and every car its
 *  brand-and-model rule matches. A retired group holds none. */
export function groupVehicleIds(group: GroupRow, vehicles: VehicleFacts[]) {
  if (group.archivedAt) return [];
  const known = new Set(vehicles.map((vehicle) => vehicle.id));
  const ids = new Set(group.members.map((member) => member.vehicleId).filter((id) => known.has(id)));
  if (group.brand && group.model) {
    for (const vehicle of vehicles) {
      if (!same(vehicle.brand, group.brand) || !same(vehicle.model, group.model)) continue;
      if (group.yearFrom != null && vehicle.year < group.yearFrom) continue;
      if (group.yearTo != null && vehicle.year > group.yearTo) continue;
      ids.add(vehicle.id);
    }
  }
  return [...ids];
}

export type MemoryRow = {
  id: string;
  scope: string;
  groupId: string | null;
  kind: string;
  title: string;
  content: string;
  triggers: string[];
  stages: string[];
  locations: string[];
  locationRole: string | null;
  validFrom: Date | null;
  validUntil: Date | null;
  audience: string;
  aiEnabled: boolean;
  locked: boolean;
  overridesId: string | null;
  createdAt: Date;
  updatedAt: Date;
  vehicles: Array<{ vehicleId: string }>;
  group: GroupRow | null;
};

/** A verbatim message is a settled answer to the AI, a lesson is
 *  guidance: two kinds for the people keeping them, not for the prompt. */
const PROMPT_KIND: Record<MemoryKind, KnowledgeKind> = {
  reply: "reply",
  message: "reply",
  fact: "fact",
  rule: "rule",
  lesson: "rule",
};

/** A memory as every prompt, page and agent reads the library. */
export function memoryToEntry(row: MemoryRow, vehicles: VehicleFacts[]): KnowledgeEntry {
  let vehicleIds: string[] | null = [];
  if (row.scope === "fleet") vehicleIds = null;
  else if (row.scope === "vehicles") vehicleIds = row.vehicles.map((item) => item.vehicleId);
  else if (row.scope === "group" && row.group) vehicleIds = groupVehicleIds(row.group, vehicles);
  return {
    id: row.id,
    label: row.title,
    content: row.content,
    kind: PROMPT_KIND[row.kind as MemoryKind] ?? "rule",
    triggers: row.triggers,
    vehicleIds,
    stages: row.stages.length > 0 ? (row.stages as TripStage[]) : null,
    locations: row.locations.length > 0 ? row.locations : null,
    locationRole: (row.locationRole as LocationRole | null) ?? null,
    validUntil: row.validUntil?.toISOString() ?? null,
    aiEnabled: row.aiEnabled,
    updatedAt: row.updatedAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
    validFrom: row.validFrom?.toISOString() ?? null,
    audience: row.audience === "internal" ? "internal" : "all",
    overridesId: row.overridesId,
    locked: row.locked,
    groupName: row.scope === "group" ? (row.group?.name ?? null) : null,
  };
}

/** A memory as the page and the agents are given it. */
export type MemoryItem = MemoryFields & {
  id: string;
  version: number;
  status: "active" | "pending";
  source: string;
  writer: string | null;
  proposal: "update" | "delete" | null;
  targetId: string | null;
  targetVersion: number | null;
  groupName: string | null;
  /** Every car it covers now; null is the whole fleet. */
  covers: string[] | null;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  deletedBy: string | null;
};

/** The same entry as a prompt reads it, for the page's preview. */
export function itemToEntry(item: MemoryItem): KnowledgeEntry {
  return {
    id: item.id,
    label: item.title,
    content: item.content,
    kind: PROMPT_KIND[item.kind],
    triggers: item.triggers,
    vehicleIds: item.covers,
    stages: item.stages.length > 0 ? item.stages : null,
    locations: item.locations.length > 0 ? item.locations : null,
    locationRole: item.locationRole,
    validUntil: item.validUntil,
    aiEnabled: item.aiEnabled,
    updatedAt: item.updatedAt,
    createdAt: item.createdAt,
    validFrom: item.validFrom,
    audience: item.audience,
    overridesId: item.overridesId,
    locked: item.locked,
    groupName: item.groupName,
  };
}

/** {{pickup_code}} is not a code, it is where one goes. Only a placeholder
 *  we know: "{{4471}}" is a code in braces, and loses them. */
const unbraced = (text: string, known: (placeholder: string) => string) =>
  text.replace(/\{\{([^{}]*)\}\}/g, (match, key: string) =>
    (PLACEHOLDER_KEYS as readonly string[]).includes(key.trim().toLowerCase()) ? known(match) : ` ${key} `,
  );

/**
 * Why a text may not be stored: it tells how to get in, or holds a number
 * the caller says is a guest's phone. `codes` are those on file. Null when
 * it may.
 */
export function forbiddenInMemory(text: string, isGuestPhone: (digits: string) => boolean = () => false, codes: string[] = []) {
  // Full-width digits and letters are the same ones.
  const plain = unbraced(text.normalize("NFKC"), () => " \u2026 ");
  if (tellsSecret(plain, codes)) return "SECRET_IN_CONTENT" as const;
  if (phoneNumbersIn(plain).some(isGuestPhone)) return "GUEST_PHONE_IN_CONTENT" as const;
  return null;
}

/** Every ten digits in a row that a text's long numbers contain, however
 *  they are spaced -- two numbers side by side read as one run -- and the
 *  shorter ones whole: seven to nine digits are a phone in some countries. */
export function phoneNumbersIn(text: string) {
  const found = new Set<string>();
  for (const run of text.normalize("NFKC").match(DIGIT_RUN) ?? []) {
    const digits = run.replace(/\D/g, "");
    if (digits.length < 10) found.add(digits);
    for (let at = 0; at + 10 <= digits.length; at += 1) found.add(digits.slice(at, at + 10));
  }
  return [...found];
}

/** The owner's words as they are kept with a change: codes and phone
 *  numbers are not part of why it was allowed. */
export function withoutSecrets(text: string) {
  return unbraced(text, (placeholder) => placeholder)
    .replace(ACCESS_CODE, "[code]")
    .replace(/\+\d(?:[\s()./\u2010-\u2015\u2212·-]{0,4}\d){6,}|\d(?:[\s()./+\u2010-\u2015\u2212·-]{0,4}\d){8,}/g, "[number]");
}

/** One trip's text where its codes and phone numbers have no business: for
 *  an agent outside, or in a log. `codes` are the trip's own, which may
 *  stand there without a label. */
export function maskTripText(text: string | null | undefined, codes: Array<string | null | undefined>) {
  if (!text) return null;
  const known = knownCodesPattern(codes.filter((code): code is string => Boolean(code)));
  return withoutSecrets(known ? text.replace(known, "[code]") : text);
}

/** Money, cancelling, insurance, damage and safety: what an agent may not
 *  add on its own. Charging a car is not charging a guest. */
const SENSITIVE =
  /\$\s?\d|\b(?:cad|usd|dollars?|refund|reimburse|charge(?!rs?\b|[ds]?\s+(?:(?:the|your|this|our)\s+)?(?:car|vehicle|battery|tesla)\b|\s+to\s+(?:at\s+least\s+)?\d)|fee|price|discount|deposit|fine|cancel|insurance|coverage|claim|damage|accident|crash|collision|injur|police|tow|safety|emergenc)|退款|退钱|费用|收费|价格|多少钱|折扣|优惠|押金|罚|赔|取消|保险|理赔|损坏|刮|撞|事故|受伤|报警|拖车|安全|\d\s*(?:元|刀|块)/i;
export const isSensitiveText = (text: string) => SENSITIVE.test(text);

/** The old template row a memory can be written back as, or null when the
 *  old table cannot say it -- then it holds no copy, so going back to the
 *  old reader loses the entry from view but never widens it. */
export function toTemplateRow(row: MemoryRow & { status: string; deletedAt: Date | null }, now: Date = new Date()) {
  if (row.status !== "active" || row.deletedAt) return null;
  if (row.scope === "group" || row.audience === "internal") return null;
  if (row.validFrom && row.validFrom > now) return null;
  const vehicleIds = row.scope === "fleet" ? null : row.vehicles.map((item) => item.vehicleId);
  if (vehicleIds && vehicleIds.length === 0) return null;
  return {
    label: row.title,
    content: row.content,
    kind: PROMPT_KIND[row.kind as MemoryKind] ?? "rule",
    triggers: row.triggers.length > 0 ? row.triggers.join("\n") : null,
    vehicleIds: vehicleIds ? JSON.stringify(vehicleIds) : null,
    vehicleId: vehicleIds?.length === 1 ? vehicleIds[0] : null,
    stages: row.stages.length > 0 ? JSON.stringify(row.stages) : null,
    locations: row.locations.length > 0 ? JSON.stringify(row.locations) : null,
    locationRole: row.locationRole,
    validUntil: row.validUntil,
    aiEnabled: row.aiEnabled,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}
