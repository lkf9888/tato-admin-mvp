"use client";

import { useRef, useState } from "react";

import { chipToggle, Dialog, KIND_TONE, PRIMARY_BUTTON, type LibraryCopy, type MemoryCopy, type MemoryVehicle } from "@/components/memory-parts";
import { InlineSpinner } from "@/components/turo-task-progress";
import type { Locale } from "@/lib/i18n";
import { MEMORY_KINDS, MEMORY_LIMITS, MEMORY_SCOPES, type MemoryFields, type MemoryItem } from "@/lib/memory";
import { LOCATION_ROLES, TRIP_STAGES, type LocationRole } from "@/lib/message-knowledge";
import { PLACEHOLDER_KEYS, PLACEHOLDER_LABELS } from "@/lib/message-placeholders";

/** The form keeps lists as text and dates as days; everything else is the
 *  entry as it is stored. */
export type MemoryDraft = Omit<MemoryFields, "triggers" | "locations" | "validFrom" | "validUntil" | "overridesId"> & {
  triggers: string;
  locations: string;
  validFrom: string;
  validUntil: string;
  overridesId: string;
  /** The times as they were stored: a day left alone keeps its hour. */
  stored?: Pick<MemoryFields, "validFrom" | "validUntil">;
};

export const EMPTY_MEMORY: MemoryDraft = {
  scope: "fleet",
  groupId: null,
  vehicleIds: [],
  kind: "fact",
  title: "",
  content: "",
  triggers: "",
  stages: [],
  locations: "",
  locationRole: "pickup",
  validFrom: "",
  validUntil: "",
  audience: "all",
  aiEnabled: true,
  locked: false,
  overridesId: "",
  basis: null,
};

/** The day as it is here: 23:59 in Vancouver is already tomorrow in UTC. */
function localDay(iso: string | null) {
  if (!iso) return "";
  const date = new Date(iso);
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
}

export const toMemoryDraft = (fields: MemoryFields): MemoryDraft => ({
  ...fields,
  triggers: fields.triggers.join("\n"),
  locations: fields.locations.join("\n"),
  validFrom: localDay(fields.validFrom),
  validUntil: localDay(fields.validUntil),
  overridesId: fields.overridesId ?? "",
  stored: { validFrom: fields.validFrom, validUntil: fields.validUntil },
});

const moment = (day: string, time: string, stored: string | null | undefined) =>
  !day ? null : stored && localDay(stored) === day ? stored : new Date(`${day}T${time}`).toISOString();

const lines = (text: string) => text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);

export const fromMemoryDraft = (draft: MemoryDraft): MemoryFields => ({
  scope: draft.scope,
  groupId: draft.scope === "group" ? draft.groupId : null,
  vehicleIds: draft.scope === "vehicles" ? draft.vehicleIds : [],
  kind: draft.kind,
  title: draft.title.trim(),
  content: draft.content.trim(),
  triggers: lines(draft.triggers),
  stages: draft.stages,
  locations: lines(draft.locations),
  locationRole: draft.locationRole,
  validFrom: moment(draft.validFrom, "00:00:00", draft.stored?.validFrom),
  validUntil: moment(draft.validUntil, "23:59:59", draft.stored?.validUntil),
  audience: draft.audience,
  aiEnabled: draft.aiEnabled,
  locked: draft.locked,
  overridesId: draft.scope === "fleet" ? null : draft.overridesId || null,
  basis: draft.basis?.trim() || null,
});

const guestFacing = (kind: MemoryFields["kind"]) => kind !== "rule" && kind !== "lesson";

export function MemoryEditor({
  title,
  saveLabel,
  note,
  initial,
  entryId,
  vehicles,
  groups,
  active,
  saving,
  error,
  onSave,
  onClose,
  t,
  library,
  locale,
}: {
  title: string;
  saveLabel: string;
  note?: string;
  initial: MemoryDraft;
  /** The entry being edited, which cannot stand in for itself. */
  entryId: string | null;
  vehicles: MemoryVehicle[];
  groups: Array<{ id: string; name: string; covers: string[] }>;
  active: MemoryItem[];
  saving: boolean;
  error: string;
  onSave: (fields: MemoryFields) => void;
  onClose: () => void;
  t: MemoryCopy;
  library: LibraryCopy;
  locale: Locale;
}) {
  const [draft, setDraft] = useState(initial);
  const [carSearch, setCarSearch] = useState("");
  const contentRef = useRef<HTMLTextAreaElement>(null);
  const set = (patch: Partial<MemoryDraft>) => setDraft((current) => ({ ...current, ...patch }));

  const query = carSearch.trim().toLowerCase();
  const shownCars = query
    ? vehicles.filter((vehicle) => `${vehicle.label} ${vehicle.nickname ?? ""}`.toLowerCase().includes(query)).slice(0, 30)
    : [];
  const labels = Object.fromEntries(vehicles.map((vehicle) => [vehicle.id, vehicle.label]));
  // Only a wider entry can be stood in for, and never a locked one.
  const wider = active.filter(
    (item) => item.id !== entryId && !item.locked && (item.scope === "fleet" || (item.scope === "group" && draft.scope === "vehicles")),
  );
  const missingCars = (draft.scope === "vehicles" && draft.vehicleIds.length === 0) || (draft.scope === "group" && !draft.groupId);

  function insert(key: string) {
    const token = `{{${key}}}`;
    const area = contentRef.current;
    const start = area?.selectionStart ?? draft.content.length;
    const end = area?.selectionEnd ?? start;
    set({ content: `${draft.content.slice(0, start)}${token}${draft.content.slice(end)}` });
    requestAnimationFrame(() => {
      area?.focus();
      area?.setSelectionRange(start + token.length, start + token.length);
    });
  }

  const label = "grid gap-1 text-[12px] font-semibold text-[var(--ink)]";
  const hint = "text-[11px] font-normal leading-4 text-[var(--ink-soft)]";
  const field =
    "w-full min-w-0 rounded-md border border-[var(--line-strong)] bg-[var(--surface)] px-2.5 py-2 text-[13px] font-normal text-[var(--ink)] outline-none focus:border-[var(--brand)]";
  const tick = (checked: boolean, onChange: (checked: boolean) => void, name: string, about: string) => (
    <label className="flex items-start gap-2">
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} className="mt-0.5 h-4 w-4 shrink-0" />
      <span className="grid gap-0.5 text-[12.5px] font-semibold text-[var(--ink)]">
        {name}
        {about ? <span className={hint}>{about}</span> : null}
      </span>
    </label>
  );
  // Open when something in it is set, so nothing about an entry is hidden.
  const extras =
    draft.stages.length > 0 ||
    Boolean(draft.locations || draft.validFrom || draft.validUntil || draft.overridesId || draft.basis) ||
    draft.locked ||
    draft.audience === "internal" ||
    !draft.aiEnabled;
  const [more, setMore] = useState(extras);

  return (
    <Dialog
      title={title}
      closeLabel={library.cancel}
      onClose={onClose}
      footer={
        <div className="flex flex-wrap items-center justify-end gap-2">
          {error ? (
            <p role="alert" className="mr-auto min-w-0 flex-1 basis-56 text-[12px] leading-4 text-[var(--bad-fg)]">
              {error}
            </p>
          ) : null}
          <button type="button" onClick={onClose} className="tap-press h-9 rounded-full px-3.5 text-[13px] font-semibold text-[var(--ink-soft)]">
            {library.cancel}
          </button>
          <button
            type="button"
            onClick={() => onSave(fromMemoryDraft(draft))}
            disabled={saving || !draft.title.trim() || !draft.content.trim() || missingCars}
            className={PRIMARY_BUTTON}
          >
            {saving ? <InlineSpinner /> : null}
            {saving ? library.saving : saveLabel}
          </button>
        </div>
      }
    >
      <div className="grid gap-3">
        {note ? <p className="rounded-md bg-[var(--warn-bg)] px-2.5 py-2 text-[12px] leading-4 text-[var(--warn-fg)]">{note}</p> : null}

        <div className={label}>
          {library.fieldKind}
          <div className="flex flex-wrap gap-1.5">
            {MEMORY_KINDS.map((kind) => (
              <button key={kind} type="button" aria-pressed={draft.kind === kind} onClick={() => set({ kind })} className={chipToggle(draft.kind === kind)}>
                {t.kinds[kind]}
              </button>
            ))}
          </div>
          <span className={hint}>
            <span className={`mr-1 rounded-full px-1.5 py-0.5 font-bold ${KIND_TONE[draft.kind]}`}>{t.kinds[draft.kind]}</span>
            {t.kindHints[draft.kind]}
          </span>
        </div>

        <label className={label}>
          {library.fieldLabel}
          <input
            value={draft.title}
            maxLength={MEMORY_LIMITS.title}
            onChange={(event) => set({ title: event.target.value })}
            placeholder={library.fieldLabelHint}
            className={field}
          />
        </label>

        <label className={label}>
          {library.fieldContent}
          <textarea
            ref={contentRef}
            value={draft.content}
            maxLength={MEMORY_LIMITS.content}
            onChange={(event) => set({ content: event.target.value })}
            rows={5}
            className={field}
          />
        </label>
        {guestFacing(draft.kind) ? (
          <div className="-mt-1.5 grid gap-1">
            <div className="flex flex-wrap gap-1">
              {PLACEHOLDER_KEYS.map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => insert(key)}
                  className="tap-press rounded-full border border-[var(--line)] px-2 py-0.5 text-[11px] text-[var(--ink-mid)] hover:border-[var(--ink)]"
                >
                  + {PLACEHOLDER_LABELS[key][locale === "en" ? "en" : "zh"]}
                </button>
              ))}
            </div>
            <span className={hint}>{library.fieldContentHint}</span>
          </div>
        ) : null}

        <div className={label}>
          {t.scope}
          <div className="flex flex-wrap gap-1.5">
            {MEMORY_SCOPES.map((scope) => (
              <button key={scope} type="button" aria-pressed={draft.scope === scope} onClick={() => set({ scope })} className={chipToggle(draft.scope === scope)}>
                {t.scopes[scope]}
              </button>
            ))}
          </div>
          {draft.scope === "group" ? (
            groups.length === 0 ? (
              <span className={hint}>{t.noGroups}</span>
            ) : (
              <select aria-label={t.pickGroup} value={draft.groupId ?? ""} onChange={(event) => set({ groupId: event.target.value || null })} className={field}>
                <option value="">{t.pickGroup}</option>
                {groups.map((group) => (
                  <option key={group.id} value={group.id}>
                    {group.name} · {t.coversCars(group.covers.length)}
                  </option>
                ))}
              </select>
            )
          ) : null}
          {draft.scope === "vehicles" ? (
            <CarPicker
              chosen={draft.vehicleIds}
              onChange={(vehicleIds) => set({ vehicleIds })}
              shown={shownCars}
              labels={labels}
              search={carSearch}
              onSearch={setCarSearch}
              placeholder={library.carSearch}
              fallback={t.archivedCar}
              className={field}
            />
          ) : null}
          <span className={hint}>{t.scopeHint}</span>
        </div>

        {guestFacing(draft.kind) ? (
          <label className={label}>
            {library.fieldTriggers}
            <textarea
              value={draft.triggers}
              onChange={(event) => set({ triggers: event.target.value })}
              rows={2}
              placeholder={"Where do I pick up the car?\nHow do I get the key?"}
              className={field}
            />
            <span className={hint}>{library.fieldTriggersHint}</span>
          </label>
        ) : null}

        <details open={more} onToggle={(event) => setMore(event.currentTarget.open)} className="rounded-lg border border-[var(--line)] px-3 py-2">
          <summary className="tap-press cursor-pointer text-[12.5px] font-semibold text-[var(--ink)]">{t.more}</summary>
          <div className="mt-3 grid gap-3">
            <div className={label}>
              {library.fieldStages}
              <div className="flex flex-wrap gap-1.5">
                <button type="button" onClick={() => set({ stages: [] })} className={chipToggle(draft.stages.length === 0)}>
                  {library.stages.any}
                </button>
                {TRIP_STAGES.map((stage) => {
                  const on = draft.stages.includes(stage);
                  return (
                    <button
                      key={stage}
                      type="button"
                      aria-pressed={on}
                      onClick={() => set({ stages: on ? draft.stages.filter((value) => value !== stage) : [...draft.stages, stage] })}
                      className={chipToggle(on)}
                    >
                      {library.stages[stage]}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className={label}>
                {library.fieldLocations}
                <textarea
                  value={draft.locations}
                  onChange={(event) => set({ locations: event.target.value })}
                  rows={2}
                  placeholder={"YVR\nGrant McConachie"}
                  className={field}
                />
              </label>
              <label className={`${label} content-start`}>
                {library.fieldLocationRole}
                <select
                  value={draft.locationRole ?? ""}
                  onChange={(event) => set({ locationRole: (event.target.value || null) as LocationRole | null })}
                  className={field}
                >
                  <option value="">{library.locationRoles.unconfirmed}</option>
                  {LOCATION_ROLES.map((role) => (
                    <option key={role} value={role}>
                      {library.locationRoles[role]}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <span className={`${hint} -mt-2`}>{library.fieldLocationsHint}</span>

            <div className="grid grid-cols-2 gap-3">
              <label className={label}>
                {t.validFrom}
                <input type="date" value={draft.validFrom} onChange={(event) => set({ validFrom: event.target.value })} className={field} />
              </label>
              <label className={label}>
                {t.validUntil}
                <input type="date" value={draft.validUntil} onChange={(event) => set({ validUntil: event.target.value })} className={field} />
              </label>
            </div>

            {draft.scope !== "fleet" && (wider.length > 0 || draft.overridesId) ? (
              <label className={label}>
                {t.overrides}
                <select value={draft.overridesId} onChange={(event) => set({ overridesId: event.target.value })} className={field}>
                  <option value="">{t.overridesNone}</option>
                  {wider.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.title}
                    </option>
                  ))}
                  {draft.overridesId && !wider.some((item) => item.id === draft.overridesId) ? <option value={draft.overridesId}>?</option> : null}
                </select>
                <span className={hint}>{t.overridesHint}</span>
              </label>
            ) : null}

            {tick(draft.aiEnabled, (aiEnabled) => set({ aiEnabled }), library.fieldAi, "")}
            {tick(draft.audience === "internal", (on) => set({ audience: on ? "internal" : "all" }), t.internal, t.internalHint)}
            {tick(draft.locked, (locked) => set({ locked }), t.locked, t.lockedHint)}

            <label className={label}>
              {t.basis}
              <input value={draft.basis ?? ""} maxLength={MEMORY_LIMITS.basis} onChange={(event) => set({ basis: event.target.value })} className={field} />
              <span className={hint}>{t.basisHint}</span>
            </label>
          </div>
        </details>
      </div>
    </Dialog>
  );
}

/** Chosen cars as chips, more found by plate, model or nickname. */
export function CarPicker({
  chosen,
  onChange,
  shown,
  labels,
  search,
  onSearch,
  placeholder,
  fallback,
  className,
}: {
  chosen: string[];
  onChange: (vehicleIds: string[]) => void;
  shown: MemoryVehicle[];
  labels: Record<string, string>;
  search: string;
  onSearch: (value: string) => void;
  placeholder: string;
  fallback: string;
  className: string;
}) {
  return (
    <div className="grid gap-1.5">
      {chosen.length > 0 ? (
        <div className="flex max-h-28 flex-wrap gap-1 overflow-y-auto">
          {chosen.map((id) => (
            <button key={id} type="button" onClick={() => onChange(chosen.filter((value) => value !== id))} className={chipToggle(true)}>
              {labels[id]?.split(" · ")[0] ?? fallback} ×
            </button>
          ))}
        </div>
      ) : null}
      <input value={search} onChange={(event) => onSearch(event.target.value)} placeholder={placeholder} aria-label={placeholder} className={className} />
      {shown.length > 0 ? (
        <div className="flex max-h-32 flex-wrap gap-1 overflow-y-auto">
          {shown.map((vehicle) => {
            const on = chosen.includes(vehicle.id);
            return (
              <button
                key={vehicle.id}
                type="button"
                aria-pressed={on}
                onClick={() => onChange(on ? chosen.filter((value) => value !== vehicle.id) : [...chosen, vehicle.id])}
                className={chipToggle(on)}
              >
                {vehicle.label}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
