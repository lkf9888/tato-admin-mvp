"use client";

import { useState } from "react";

import { CarPicker } from "@/components/memory-editor";
import {
  callMemory,
  chipToggle,
  Dialog,
  errorText,
  PLAIN_BUTTON,
  PRIMARY_BUTTON,
  type LibraryCopy,
  type MemoryCopy,
  type MemoryVehicle,
} from "@/components/memory-parts";
import { InlineSpinner } from "@/components/turo-task-progress";

export type MemoryGroup = {
  id: string;
  name: string;
  brand: string | null;
  model: string | null;
  yearFrom: number | null;
  yearTo: number | null;
  vehicleIds: string[];
  covers: string[];
  memories: string[];
  seen: string;
};
export type GroupSuggestion = { name: string; brand: string; model: string; count: number; years: [number, number] };
export type GroupList = { groups: MemoryGroup[]; suggestions: GroupSuggestion[] };

type Draft = Omit<MemoryGroup, "id" | "covers" | "memories" | "seen"> & { id: string | null; seen: string | null };

/** Cars that share what is written once: a model, some years of it, or
 *  cars picked by hand. */
export function MemoryGroups({
  list,
  vehicles,
  onChange,
  onClose,
  t,
  library,
}: {
  list: GroupList;
  vehicles: MemoryVehicle[];
  /** `trashed`: memories went to the trash with a group. */
  onChange: (list: GroupList, trashed: boolean) => void;
  onClose: () => void;
  t: MemoryCopy;
  library: LibraryCopy;
}) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [carSearch, setCarSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function save(group: Draft) {
    setBusy(true);
    setError("");
    const result = await callMemory<GroupList>("/api/messages/memory/groups", {
      method: "POST",
      body: {
        id: group.id,
        seen: group.seen,
        name: group.name.trim(),
        brand: group.brand,
        model: group.model,
        yearFrom: group.model ? group.yearFrom : null,
        yearTo: group.model ? group.yearTo : null,
        vehicleIds: group.vehicleIds,
      },
    });
    setBusy(false);
    if ("error" in result) return setError(errorText(result.error, t));
    onChange({ groups: result.data.groups, suggestions: result.data.suggestions }, false);
    setDraft(null);
  }

  async function remove(group: MemoryGroup) {
    if (!window.confirm(t.groupDeleteConfirm(group.memories.length))) return;
    setBusy(true);
    setError("");
    const result = await callMemory<GroupList>("/api/messages/memory/groups", { method: "DELETE", body: { id: group.id, seen: group.seen, memories: group.memories } });
    setBusy(false);
    if ("error" in result) return setError(errorText(result.error, t));
    onChange({ groups: result.data.groups, suggestions: result.data.suggestions }, group.memories.length > 0);
    setDraft(null);
  }

  const open = (group: Draft) => {
    setDraft(group);
    setCarSearch("");
    setError("");
  };
  const label = "grid gap-1 text-[12px] font-semibold text-[var(--ink)]";
  const field =
    "w-full min-w-0 rounded-md border border-[var(--line-strong)] bg-[var(--surface)] px-2.5 py-2 text-[13px] font-normal text-[var(--ink)] outline-none focus:border-[var(--brand)]";
  const alert = error ? (
    <p role="alert" className="text-[12px] text-[var(--bad-fg)]">
      {error}
    </p>
  ) : null;
  const year = (value: string) => (/^\d{4}$/.test(value) ? Number(value) : null);

  if (draft) {
    const query = carSearch.trim().toLowerCase();
    const shown = query
      ? vehicles.filter((vehicle) => `${vehicle.label} ${vehicle.nickname ?? ""}`.toLowerCase().includes(query)).slice(0, 30)
      : [];
    const current = list.groups.find((group) => group.id === draft.id);
    return (
      <Dialog
        title={draft.id ? draft.name || t.groups : t.groupNew}
        closeLabel={library.cancel}
        onClose={() => setDraft(null)}
        footer={
          <div className="flex flex-wrap items-center justify-end gap-2">
            {current ? (
              <button type="button" disabled={busy} onClick={() => void remove(current)} className="tap-press mr-auto h-9 text-[13px] font-semibold text-[var(--bad-fg)]">
                {t.groupDelete}
              </button>
            ) : null}
            <button type="button" onClick={() => setDraft(null)} className="tap-press h-9 rounded-full px-3.5 text-[13px] font-semibold text-[var(--ink-soft)]">
              {library.cancel}
            </button>
            <button
              type="button"
              disabled={busy || !draft.name.trim() || (!draft.model && draft.vehicleIds.length === 0)}
              onClick={() => void save(draft)}
              className={PRIMARY_BUTTON}
            >
              {busy ? <InlineSpinner /> : null}
              {library.save}
            </button>
          </div>
        }
      >
        <div className="grid gap-3">
          {alert}
          <label className={label}>
            {t.groupName}
            <input value={draft.name} maxLength={60} onChange={(event) => setDraft({ ...draft, name: event.target.value })} className={field} />
          </label>
          {draft.model ? (
            <div className={label}>
              {t.groupRule}
              <div className="flex flex-wrap items-center gap-2">
                <span className={chipToggle(true)}>
                  {draft.brand} {draft.model}
                </span>
                <span className="font-normal text-[var(--ink-soft)]">{t.groupYears}</span>
                {(["yearFrom", "yearTo"] as const).map((key) => (
                  <input
                    key={key}
                    inputMode="numeric"
                    maxLength={4}
                    aria-label={key === "yearFrom" ? t.groupYearFrom : t.groupYearTo}
                    placeholder={key === "yearFrom" ? t.groupYearFrom : t.groupYearTo}
                    defaultValue={draft[key] ?? ""}
                    onChange={(event) => setDraft({ ...draft, [key]: year(event.target.value) })}
                    className={`${field} w-20`}
                  />
                ))}
              </div>
            </div>
          ) : (
            <p className="text-[12px] text-[var(--ink-soft)]">{t.groupNoRule}</p>
          )}
          <div className={label}>
            {draft.model ? t.groupCars : t.scopes.vehicles}
            <CarPicker
              chosen={draft.vehicleIds}
              onChange={(vehicleIds) => setDraft({ ...draft, vehicleIds })}
              shown={shown}
              labels={Object.fromEntries(vehicles.map((vehicle) => [vehicle.id, vehicle.label]))}
              search={carSearch}
              onSearch={setCarSearch}
              placeholder={library.carSearch}
              fallback={t.archivedCar}
              className={field}
            />
          </div>
        </div>
      </Dialog>
    );
  }

  return (
    <Dialog title={t.groups} closeLabel={library.cancel} onClose={onClose}>
      <div className="grid gap-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <p className="min-w-0 flex-1 basis-56 text-[12.5px] leading-5 text-[var(--ink-soft)]">{t.groupsIntro}</p>
          <button
            type="button"
            onClick={() => open({ id: null, seen: null, name: "", brand: null, model: null, yearFrom: null, yearTo: null, vehicleIds: [] })}
            className={PLAIN_BUTTON}
          >
            {t.groupNew}
          </button>
        </div>
        {alert}
        {list.groups.length === 0 ? <p className="text-[12.5px] text-[var(--ink-soft)]">{t.groupsNone}</p> : null}
        <ul className="grid gap-1.5">
          {list.groups.map((group) => (
            <li key={group.id}>
              <button
                type="button"
                onClick={() => open({ ...group })}
                className="tap-press flex w-full items-center justify-between gap-2 rounded-lg border border-[var(--line)] px-3 py-2.5 text-left hover:bg-[var(--surface-muted)]"
              >
                <span className="min-w-0 truncate text-[13px] font-semibold text-[var(--ink)]">
                  {group.name}
                  {group.yearFrom || group.yearTo ? (
                    <span className="ml-1.5 font-normal text-[var(--ink-soft)]">
                      {group.yearFrom ?? ""}–{group.yearTo ?? ""}
                    </span>
                  ) : null}
                </span>
                <span className="shrink-0 text-[12px] text-[var(--ink-soft)]">
                  {t.coversCars(group.covers.length)} · {t.groupMemories(group.memories.length)}
                </span>
              </button>
            </li>
          ))}
        </ul>
        {list.suggestions.length > 0 ? (
          <div>
            <h4 className="text-[12.5px] font-bold text-[var(--ink)]">{t.groupsSuggested}</h4>
            <ul className="mt-1.5 grid gap-1.5 sm:grid-cols-2">
              {list.suggestions.map((item) => (
                <li key={`${item.brand} ${item.model}`} className="flex items-center justify-between gap-2 rounded-lg bg-[var(--surface-muted)] px-3 py-2">
                  <span className="min-w-0">
                    <span className="block truncate text-[12.5px] font-semibold text-[var(--ink)]">{item.name}</span>
                    <span className="block text-[11.5px] text-[var(--ink-soft)]">
                      {t.coversCars(item.count)} · {item.years[0] === item.years[1] ? item.years[0] : `${item.years[0]}–${item.years[1]}`}
                    </span>
                  </span>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void save({ id: null, seen: null, name: item.name, brand: item.brand, model: item.model, yearFrom: null, yearTo: null, vehicleIds: [] })}
                    className={`${PLAIN_BUTTON} h-8 shrink-0`}
                  >
                    {t.groupsMake}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    </Dialog>
  );
}
