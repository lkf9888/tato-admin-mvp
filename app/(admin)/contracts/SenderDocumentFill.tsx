"use client";

import dynamic from "next/dynamic";

/**
 * The sender's blanks, filled in on the contract itself (from HostHub,
 * v1.93.0).
 *
 * A list of inputs named by whatever the form called each box -- "Text 2",
 * "last name" five times -- leaves the sender guessing which blank on the page
 * an input is. Here each blank is an input sitting where it prints, and the
 * other parties' boxes show where they will sign.
 */
export type FillField = {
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
  fontSize: number | null;
  groupName?: string | null;
  optionValue?: string | null;
};

export type FillValue = { value?: string; checked?: boolean };

const SENDER = 0;
const ROLE_COLORS = ["#2563eb", "#059669", "#dc2626", "#7c3aed", "#ea580c", "#0891b2"];

const PdfPageCanvas = dynamic(
  () => import("@/components/pdf-page-canvas").then((module) => module.PdfPageCanvas),
  { ssr: false },
);

export default function SenderDocumentFill({
  pdfUrl,
  pageSizes,
  fields,
  roleNames,
  valueOf,
  onChange,
  missingIds,
  pageLabel,
  fillsHereLabel,
  keptPages,
  controlledIds,
  controlledLabel = "",
}: {
  pdfUrl: string;
  pageSizes: Array<{ page: number; width: number; height: number }>;
  /** Every field that goes out: the sender's and the signers'. */
  fields: FillField[];
  /** Role names by 1-based role index (index 0 unused). */
  roleNames: string[];
  valueOf: (field: FillField) => FillValue;
  onChange: (field: FillField, next: FillValue) => void;
  /** Required blanks still empty, outlined once the sender tries to send. */
  missingIds: Set<string>;
  /** "Page 3", in the admin's language. */
  pageLabel: (page: number) => string;
  /** Tooltip on another party's box: "<role> fills this in". */
  fillsHereLabel: (role: string) => string;
  /**
   * Template pages that go out once the send-time choices are applied, in
   * order. Pages left out are not shown, and the label numbers a page by
   * where it lands in the contract as sent, not where it sat in the template.
   */
  keptPages?: number[];
  /** Boxes a send-time choice ticks: shown ticked or not, never editable. */
  controlledIds?: Set<string>;
  /** Tooltip suffix on such a box: "set by a choice". */
  controlledLabel?: string;
}) {
  const kept = keptPages ? new Set(keptPages) : null;
  // Only pages with something on them: a 12-page agreement with blanks on
  // two pages should not make the sender scroll through ten.
  const pages = [...new Set(fields.map((field) => field.page))]
    .filter((page) => !kept || kept.has(page))
    .sort((a, b) => a - b);
  const sentPageNumber = (page: number) => (keptPages ? keptPages.indexOf(page) + 1 : page);
  const sizeOf = (page: number) =>
    pageSizes.find((size) => size.page === page) ?? { page, width: 612, height: 792 };

  return (
    <div className="space-y-4">
      {pages.map((page) => {
        const size = sizeOf(page);
        return (
          <div key={page} className="mx-auto max-w-[760px]">
            <div className="mb-1 text-xs text-[var(--ink-soft)]">{pageLabel(sentPageNumber(page))}</div>
            <div
              className="relative w-full overflow-hidden rounded-lg border border-[var(--line-strong)] bg-white"
              style={{ aspectRatio: `${size.width} / ${size.height}` }}
            >
              <PdfPageCanvas url={pdfUrl} pageNumber={page} className="absolute inset-0 h-full w-full bg-white" />
              <div className="absolute inset-0">
                {fields
                  .filter((field) => field.page === page)
                  .map((field) => (
                    <FieldOverlay
                      key={field.id}
                      field={field}
                      roleName={field.recipientIndex ? roleNames[field.recipientIndex] ?? "" : ""}
                      value={valueOf(field)}
                      missing={missingIds.has(field.id)}
                      controlled={controlledIds?.has(field.id) ?? false}
                      controlledLabel={controlledLabel}
                      fillsHereLabel={fillsHereLabel}
                      onChange={(next) => onChange(field, next)}
                    />
                  ))}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function FieldOverlay({
  field,
  roleName,
  value,
  missing,
  controlled,
  controlledLabel,
  fillsHereLabel,
  onChange,
}: {
  field: FillField;
  roleName: string;
  value: FillValue;
  missing: boolean;
  controlled: boolean;
  controlledLabel: string;
  fillsHereLabel: (role: string) => string;
  onChange: (next: FillValue) => void;
}) {
  const style = {
    left: `${field.x * 100}%`,
    top: `${field.y * 100}%`,
    width: `${field.width * 100}%`,
    height: `${field.height * 100}%`,
  };

  if (field.recipientIndex !== SENDER) {
    // Someone else's box: where they will sign or write, so the sender sees
    // the whole contract and does not wonder who fills it.
    const color = ROLE_COLORS[((field.recipientIndex ?? 1) - 1) % ROLE_COLORS.length];
    return (
      <div
        className="pointer-events-none absolute flex items-center overflow-hidden rounded-sm border border-dashed px-0.5"
        style={{ ...style, borderColor: color, backgroundColor: `${color}14` }}
        title={roleName ? fillsHereLabel(roleName) : field.label}
      >
        <span className="truncate text-[9px] leading-none" style={{ color }}>
          {roleName}
        </span>
      </div>
    );
  }

  const ring = missing ? "ring-2 ring-red-500" : "";
  const title = controlled && controlledLabel ? `${field.label} · ${controlledLabel}` : field.label;

  if (field.type === "CHECKBOX" || field.type === "RADIO") {
    return (
      <label
        className={`absolute flex items-center justify-center rounded-sm ${controlled ? "bg-[var(--surface-muted)]/70" : "bg-amber-200/60"} ${ring}`}
        style={style}
        title={title}
      >
        <input
          type={field.type === "RADIO" ? "radio" : "checkbox"}
          aria-label={title}
          checked={value.checked === true}
          // The choice made above decides this box; ticking it by hand
          // would only be overwritten on send.
          disabled={controlled}
          onChange={(event) => onChange({ checked: field.type === "RADIO" ? true : event.target.checked })}
        />
      </label>
    );
  }

  return (
    <input
      data-sender-field={field.id}
      className={`absolute rounded-sm border border-amber-500/70 bg-amber-100/80 px-1 text-[11px] text-[var(--ink)] outline-none focus:border-blue-500 focus:bg-white ${ring}`}
      style={style}
      type={field.type === "DATE" ? "date" : "text"}
      title={field.label}
      aria-label={field.label}
      placeholder={field.placeholder || field.label}
      value={value.value ?? ""}
      onChange={(event) => onChange({ value: event.target.value })}
    />
  );
}
