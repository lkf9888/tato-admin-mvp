"use client";

import { FlaskConical, History, Pencil, Plus, Trash2, Undo2 } from "lucide-react";
import Link from "next/link";
import { useCallback, useMemo, useState } from "react";

import { EMPTY_MEMORY, MemoryEditor, toMemoryDraft, type MemoryDraft } from "@/components/memory-editor";
import { MemoryGaps } from "@/components/memory-gaps";
import { MemoryGroups, type GroupList } from "@/components/memory-groups";
import { MemoryHistory } from "@/components/memory-history";
import {
  callMemory,
  Dialog,
  errorText,
  fieldsOfItem,
  formatDay,
  KIND_TONE,
  MemoryChips,
  PLAIN_BUTTON,
  PRIMARY_BUTTON,
  type MemoryVehicle,
} from "@/components/memory-parts";
import { MemoryPending } from "@/components/memory-pending";
import { AiPreview } from "@/components/memory-preview";
import { MobilePageHeader } from "@/components/mobile-chrome";
import { SearchableSelect } from "@/components/searchable-select";
import type { Gap } from "@/lib/auto-reply-trial";
import { getMessages, type Locale } from "@/lib/i18n";
import { itemToEntry, MEMORY_KINDS, type MemoryFields, type MemoryItem, type MemoryKind } from "@/lib/memory";
import { SEARCH_FIELD_PROPS } from "@/lib/search-field-props";

type Tab = "active" | "pending" | "gaps" | "trash";
type Editing =
  | { mode: "new"; draft: MemoryDraft; gapId?: string }
  | { mode: "edit"; item: MemoryItem }
  | { mode: "confirm"; item: MemoryItem; targetVersion: number | null }
  | { mode: "restore"; item: MemoryItem };

/**
 * What the AI and the staff know about this business.
 *
 * Two things have to be easy to see: what is in force, and for which
 * cars. So suggestions sit apart until the owner confirms them, every
 * entry says who it covers, and "try it" shows the exact text the AI is
 * given for any car and moment.
 */
export function MemoryView({
  locale,
  initialActive,
  initialPending,
  initialGroups,
  vehicles,
  aiReady,
  initialTab,
  initialCar,
}: {
  locale: Locale;
  initialActive: MemoryItem[];
  initialPending: MemoryItem[];
  initialGroups: GroupList;
  vehicles: MemoryVehicle[];
  /** Whether there is an AI to title what the history suggests. */
  aiReady: boolean;
  initialTab: Tab;
  initialCar: string | null;
}) {
  const all = getMessages(locale);
  const t = all.memoryPage;
  const library = all.messageLibrary;
  const [tab, setTab] = useState<Tab>(initialTab);
  const [active, setActive] = useState(initialActive);
  const [pending, setPending] = useState(initialPending);
  const [trash, setTrash] = useState<MemoryItem[] | null>(null);
  const [gaps, setGaps] = useState<Gap[] | null>(null);
  const [groups, setGroups] = useState(initialGroups);
  const [search, setSearch] = useState("");
  const [kind, setKind] = useState<MemoryKind | "all">("all");
  const [car, setCar] = useState(initialCar ?? "all");
  const [editing, setEditing] = useState<Editing | null>(null);
  const [historyOf, setHistoryOf] = useState<MemoryItem | null>(null);
  const [showGroups, setShowGroups] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const labels = useMemo(() => Object.fromEntries(vehicles.map((vehicle) => [vehicle.id, vehicle.label])), [vehicles]);
  const plates = useMemo(() => Object.fromEntries(vehicles.map((vehicle) => [vehicle.id, vehicle.label.split(" · ")[0]])), [vehicles]);
  const titles = useMemo(() => Object.fromEntries(active.map((item) => [item.id, item.title])), [active]);
  const entries = useMemo(() => active.map(itemToEntry), [active]);

  // The lists are read again after every change: one action can move an
  // entry between them, and someone else may be at work here too.
  const reload = useCallback(async () => {
    const list = (name: "active" | "pending") => callMemory<{ items: MemoryItem[] }>(`/api/messages/memory?list=${name}`);
    const [live, waiting] = await Promise.all([list("active"), list("pending")]);
    if ("data" in live) setActive(live.data.items);
    if ("data" in waiting) setPending(waiting.data.items);
    setTrash(null);
  }, []);
  const loadTrash = useCallback(async () => {
    const result = await callMemory<{ items: MemoryItem[] }>("/api/messages/memory?list=trash");
    if ("data" in result) setTrash(result.data.items);
    else setError(errorText(result.error, t));
  }, [t]);

  const loadGaps = useCallback(async () => {
    const result = await callMemory<{ gaps: Gap[] }>("/api/messages/memory/gaps");
    if ("data" in result) setGaps(result.data.gaps);
    else setError(errorText(result.error, t));
  }, [t]);

  function show(next: Tab) {
    setTab(next);
    setError("");
    if (next === "gaps") void loadGaps();
    if (next === "trash") void loadTrash();
  }

  const query = search.trim().toLowerCase();
  const matches = (item: MemoryItem) =>
    (kind === "all" || item.kind === kind) &&
    (car === "all" || (car === "fleet" ? item.covers === null : item.covers === null || item.covers.includes(car))) &&
    (!query || [item.title, item.content, item.groupName ?? "", ...item.triggers].join("\n").toLowerCase().includes(query));
  const shown = (tab === "trash" ? (trash ?? []) : active).filter(matches);

  async function save(fields: MemoryFields) {
    if (!editing) return;
    setSaving(true);
    setError("");
    const result = await (editing.mode === "new"
      ? callMemory("/api/messages/memory", { method: "POST", body: { fields } })
      : editing.mode === "edit"
        ? callMemory("/api/messages/memory", { method: "POST", body: { id: editing.item.id, expectedVersion: editing.item.version, fields } })
        : callMemory(`/api/messages/memory/${editing.item.id}`, {
            method: "POST",
            body:
              editing.mode === "confirm"
                ? { action: "confirm", expectedVersion: editing.item.version, targetVersion: editing.targetVersion, fields }
                : { action: "restore", expectedVersion: editing.item.version, fields },
          }));
    if ("error" in result) {
      setError(errorText(result.error, t));
      if (result.error === "VERSION_CONFLICT") await reload();
    } else {
      if (editing.mode === "new" && editing.gapId) {
        // Written: no longer missing. Not worth failing the save over.
        await callMemory("/api/messages/memory/gaps", { method: "POST", body: { close: editing.gapId } });
        await loadGaps();
      }
      await reload();
      if (editing.mode === "restore") await loadTrash();
      setEditing(null);
    }
    setSaving(false);
  }

  async function remove(item: MemoryItem) {
    setError("");
    const found = await callMemory<{ uses: { rules: string[]; trips: number } }>(`/api/messages/memory/${item.id}`);
    if ("error" in found) return setError(errorText(found.error, t));
    const uses = t.deleteUses(found.data.uses.rules, found.data.uses.trips);
    if (!window.confirm(uses ? `${uses}\n\n${t.deleteConfirm}` : t.deleteConfirm)) return;
    const result = await callMemory(`/api/messages/memory/${item.id}`, { method: "POST", body: { action: "delete", expectedVersion: item.version } });
    if ("error" in result) setError(errorText(result.error, t));
    await reload();
  }

  async function restore(item: MemoryItem) {
    setError("");
    const result = await callMemory(`/api/messages/memory/${item.id}`, { method: "POST", body: { action: "restore", expectedVersion: item.version } });
    if ("error" in result) {
      // What it covered is gone, or what it stood in for: say what it is
      // for now. Anything else is only reported.
      if (["VEHICLE_REQUIRED", "VEHICLE_NOT_FOUND", "GROUP_NOT_FOUND", "OVERRIDE_NOT_FOUND"].includes(result.error)) {
        return setEditing({ mode: "restore", item });
      }
      setError(errorText(result.error, t));
    }
    await reload();
    await loadTrash();
  }

  const icon = "tap-press flex h-9 w-9 items-center justify-center rounded-full text-[var(--ink-soft)] hover:bg-[var(--surface-muted)] hover:text-[var(--ink)]";
  const count: Record<Tab, number | null> = { active: active.length, pending: pending.length, gaps: gaps?.length ?? null, trash: null };
  const preview = <AiPreview entries={entries} vehicles={vehicles} vehicleLabel={labels} t={library} ask={aiReady ? { page: t, trial: all.autoReply } : undefined} />;

  return (
    <div className="space-y-3">
      <MobilePageHeader title={t.title} />
      <section className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3 sm:p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 max-w-2xl flex-1 basis-80">
            <h2 className="hidden text-[16px] font-bold text-[var(--ink)] lg:block">{t.title}</h2>
            <p className="text-[12.5px] leading-5 text-[var(--ink-soft)] lg:mt-1">{t.intro}</p>
          </div>
          <div className="flex flex-wrap gap-2 lg:shrink-0">
            <button type="button" onClick={() => setShowPreview(true)} className={`${PLAIN_BUTTON} lg:hidden`}>
              <FlaskConical className="h-4 w-4" aria-hidden />
              {t.tryIt}
            </button>
            <Link href="/messages/auto-reply" className={PLAIN_BUTTON}>
              {all.autoReply.title}
            </Link>
            <button type="button" onClick={() => setShowGroups(true)} className={PLAIN_BUTTON}>
              {t.groups}
            </button>
            <button
              type="button"
              onClick={() => {
                setError("");
                setEditing({ mode: "new", draft: car !== "all" && car !== "fleet" ? { ...EMPTY_MEMORY, scope: "vehicles", vehicleIds: [car] } : EMPTY_MEMORY });
              }}
              className={PRIMARY_BUTTON}
            >
              <Plus className="h-4 w-4" aria-hidden />
              {t.newEntry}
            </button>
          </div>
        </div>

        <div role="tablist" aria-label={t.title} className="mt-3 flex gap-1 border-b border-[var(--line)]">
          {(["active", "pending", "gaps", "trash"] as const).map((name) => (
            <button
              key={name}
              type="button"
              role="tab"
              aria-selected={tab === name}
              onClick={() => show(name)}
              className={`tap-press -mb-px border-b-2 px-3 py-2 text-[13px] font-semibold ${
                tab === name ? "border-[var(--ink)] text-[var(--ink)]" : "border-transparent text-[var(--ink-soft)]"
              }`}
            >
              {t.tabs[name]}
              {count[name] != null ? <span className="ml-1 tabular-nums text-[var(--ink-soft)]">{count[name]}</span> : null}
            </button>
          ))}
        </div>

        {tab === "pending" || tab === "gaps" ? null : (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <input
              type="search"
              {...SEARCH_FIELD_PROPS}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={library.searchPlaceholder}
              aria-label={library.searchPlaceholder}
              className="h-9 min-w-0 flex-1 basis-56 rounded-full border border-[var(--line)] bg-[var(--surface-muted)] px-3.5 text-[13px] outline-none focus:border-[var(--line-strong)] sm:max-w-sm"
            />
            <select
              value={kind}
              aria-label={library.fieldKind}
              onChange={(event) => setKind(event.target.value as MemoryKind | "all")}
              className="h-9 rounded-full border border-[var(--line)] bg-[var(--surface)] px-3 text-[13px] text-[var(--ink)]"
            >
              <option value="all">{library.filterAllKinds}</option>
              {MEMORY_KINDS.map((value) => (
                <option key={value} value={value}>
                  {t.kinds[value]}
                </option>
              ))}
            </select>
            <div className="min-w-0 flex-1 basis-44 sm:max-w-[16rem]">
              <SearchableSelect
                value={car}
                onChange={setCar}
                searchPlaceholder={library.carSearch}
                emptyLabel={t.emptyFiltered}
                options={[
                  { value: "all", label: library.filterAllCars },
                  { value: "fleet", label: library.filterFleetOnly },
                  ...vehicles.map((vehicle) => ({ value: vehicle.id, label: vehicle.label, searchText: vehicle.nickname ?? undefined })),
                ]}
              />
            </div>
            <span className="ml-auto text-[12px] tabular-nums text-[var(--ink-soft)]">{t.count(shown.length)}</span>
          </div>
        )}
        {error && !editing ? (
          <p role="alert" className="mt-2 text-[12.5px] text-[var(--bad-fg)]">
            {error}
          </p>
        ) : null}
      </section>

      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,360px)]">
        {tab === "pending" ? (
          <MemoryPending
            items={pending}
            active={active}
            plates={plates}
            titles={titles}
            onEdit={(item, targetVersion) => {
              setError("");
              setEditing({ mode: "confirm", item, targetVersion });
            }}
            onDone={reload}
            aiReady={aiReady}
            t={t}
            library={library}
            locale={locale}
          />
        ) : tab === "gaps" ? (
          <MemoryGaps
            gaps={gaps}
            plates={plates}
            onWrite={(gap) => {
              setError("");
              setEditing({
                mode: "new",
                gapId: gap.id,
                draft: {
                  ...EMPTY_MEMORY,
                  // Asked about one car, it may be true of that one only.
                  ...(gap.vehicleIds.length === 1 && labels[gap.vehicleIds[0]] ? { scope: "vehicles" as const, vehicleIds: gap.vehicleIds } : {}),
                  title: gap.subject,
                  content: gap.answers[0] ?? "",
                  basis: t.gapTimes(gap.times, gap.recent),
                },
              });
            }}
            onDone={loadGaps}
            t={t}
            locale={locale}
          />
        ) : (
          <ul className="grid content-start gap-2">
            {tab === "trash" ? <li className="text-[12.5px] text-[var(--ink-soft)]">{t.trashIntro}</li> : null}
            {shown.length === 0 ? (
              <li className="rounded-xl border border-dashed border-[var(--line-strong)] p-6 text-center text-[13px] text-[var(--ink-soft)]">
                {tab === "trash" ? (trash === null ? t.loading : trash.length === 0 ? t.trashEmpty : t.emptyFiltered) : active.length === 0 ? t.empty : t.emptyFiltered}
              </li>
            ) : null}
            {shown.map((item) => (
              <li key={item.id} className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3">
                <div className="flex items-center gap-1.5">
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-bold ${KIND_TONE[item.kind]}`}>{t.kinds[item.kind]}</span>
                  <h3 className="min-w-0 flex-1 truncate text-[14px] font-semibold text-[var(--ink)]">{item.title}</h3>
                  <div className="flex shrink-0 items-center">
                    <button type="button" title={t.history} aria-label={t.history} onClick={() => setHistoryOf(item)} className={icon}>
                      <History className="h-4 w-4" aria-hidden />
                    </button>
                    {tab === "trash" ? (
                      <button type="button" title={t.restore} aria-label={t.restore} onClick={() => void restore(item)} className={icon}>
                        <Undo2 className="h-4 w-4" aria-hidden />
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          title={library.edit}
                          aria-label={library.edit}
                          onClick={() => {
                            setError("");
                            setEditing({ mode: "edit", item });
                          }}
                          className={icon}
                        >
                          <Pencil className="h-4 w-4" aria-hidden />
                        </button>
                        <button type="button" title={library.delete} aria-label={library.delete} onClick={() => void remove(item)} className={icon}>
                          <Trash2 className="h-4 w-4" aria-hidden />
                        </button>
                      </>
                    )}
                  </div>
                </div>
                <MemoryChips item={item} plates={plates} titles={titles} t={t} library={library} locale={locale} />
                {item.triggers.length > 0 ? (
                  <p className="mt-1.5 text-[11.5px] text-[var(--ink-soft)]">
                    {library.guestsAsk}: {item.triggers.join(" / ")}
                  </p>
                ) : null}
                <p className="mt-1.5 line-clamp-4 whitespace-pre-wrap break-words text-[12.5px] leading-5 text-[var(--ink-mid)]">{item.content}</p>
                {tab === "trash" && item.deletedAt ? (
                  <p className="mt-1.5 text-[11.5px] text-[var(--ink-soft)]">{t.deletedBy(item.deletedBy ?? "?", formatDay(item.deletedAt, locale))}</p>
                ) : null}
              </li>
            ))}
          </ul>
        )}
        <div className="hidden lg:block">{preview}</div>
      </div>

      {editing ? (
        <MemoryEditor
          key={editing.mode === "new" ? (editing.gapId ?? "new") : editing.item.id}
          title={editing.mode === "new" ? library.formTitleNew : editing.mode === "confirm" ? t.confirmEdited : library.formTitleEdit}
          saveLabel={editing.mode === "confirm" ? t.confirm : library.save}
          note={editing.mode === "restore" ? t.restoreScope : undefined}
          initial={editing.mode === "new" ? editing.draft : toMemoryDraft(fieldsOfItem(editing.item))}
          entryId={editing.mode === "new" ? null : editing.mode === "confirm" ? editing.item.targetId : editing.item.id}
          vehicles={vehicles}
          groups={groups.groups}
          active={active}
          saving={saving}
          error={error}
          onSave={(fields) => void save(fields)}
          onClose={() => {
            setEditing(null);
            setError("");
          }}
          t={t}
          library={library}
          locale={locale}
        />
      ) : null}
      {historyOf ? (
        <MemoryHistory
          item={historyOf}
          onClose={() => setHistoryOf(null)}
          onReverted={() => {
            setHistoryOf(null);
            void reload();
          }}
          t={t}
          library={library}
          locale={locale}
        />
      ) : null}
      {showGroups ? (
        <MemoryGroups
          list={groups}
          vehicles={vehicles}
          onChange={(list) => {
            setGroups(list);
            // A group's cars decide what its memories cover.
            void reload();
          }}
          onClose={() => setShowGroups(false)}
          t={t}
          library={library}
        />
      ) : null}
      {showPreview ? (
        <Dialog title={t.tryIt} closeLabel={library.cancel} onClose={() => setShowPreview(false)}>
          {preview}
        </Dialog>
      ) : null}
    </div>
  );
}
