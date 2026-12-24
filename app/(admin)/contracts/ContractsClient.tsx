"use client";

import { BusyLabel } from "@/components/booking-spinner";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { useRouter } from "next/navigation";

import { parseChoices, resolveChoices, type TemplateChoice } from "@/lib/contract-choices";
import { suggestFieldsForPage } from "@/lib/contract-field-detect";
import { fieldsInMarquee, normalizeMarquee, pastePlacement } from "@/lib/contract-field-select";
import { getMessages, type Locale, type Messages } from "@/lib/i18n";
import { loadPdfjs } from "@/lib/pdfjs-client";

import SenderDocumentFill, { type FillField, type FillValue } from "./SenderDocumentFill";

type ContractsCopy = Messages["contracts"];

type FieldType =
  | "SIGNATURE"
  | "TEXT"
  | "DATE"
  | "CHECKBOX"
  | "REDACTION"
  | "INITIALS"
  | "DATE_SIGNED"
  | "FULL_NAME"
  | "RADIO";

/** Role 0: filled in by the sender in the send form, locked for every signer. */
const SENDER_ROLE = 0;
/** Types the sender can fill before sending; the rest belong to someone who signs. */
const SENDER_TYPES = new Set<FieldType>(["TEXT", "DATE", "CHECKBOX", "RADIO"]);
const TICKABLE_TYPES = new Set<FieldType>(["CHECKBOX", "RADIO"]);
/** Filled in by the server at signing: nobody types them. */
const AUTO_TYPES = new Set<FieldType>(["DATE_SIGNED", "FULL_NAME"]);
/** The palette, in the order a contract is usually laid out. */
const PALETTE_TYPES: FieldType[] = ["SIGNATURE", "INITIALS", "DATE", "TEXT", "CHECKBOX", "RADIO", "DATE_SIGNED", "FULL_NAME", "REDACTION"];
/** Same rule as lib/contract-choices.ts: keys are what sent contracts record. */
const CHOICE_KEY_RE = /^[a-z0-9_-]{1,40}$/i;
/** A notice carried from /contracts/templates/new to the editor it opens. */
const FLASH_KEY = "tato.contracts.flash";
/** What pdfjs's getTextContent returns for a run of text. */
type TextItemLike = { str: string; transform: number[]; width: number; height: number };

type TemplateField = {
  id: string;
  type: FieldType;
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
  sortOrder: number;
  /** RADIO only: options sharing a group pick exactly one. */
  groupName?: string | null;
  optionValue?: string | null;
};

type Template = {
  id: string;
  name: string;
  description: string | null;
  pdfUrl: string;
  pdfPathname: string;
  pdfFilename: string | null;
  pdfContentType?: string | null;
  pdfSize: number | null;
  sourceType?: string | null;
  sourceUrl?: string | null;
  sourcePathname?: string | null;
  sourceFilename?: string | null;
  sourceContentType?: string | null;
  sourceSize?: number | null;
  editableContent?: string | null;
  pageCount: number;
  pageSizes: unknown;
  /** Send-time choices (lib/contract-choices.ts), as stored. */
  choices?: unknown;
  active: boolean;
  fields: TemplateField[];
  recipients: TemplateRecipient[];
  createdAt: string;
};

type TemplateRecipient = {
  id?: string;
  name: string;
  email: string;
  signingOrder: number;
  /** The sender may leave this role out when sending. */
  optional?: boolean;
};

type Envelope = {
  id: string;
  title: string;
  status: string;
  signedPdfUrl: string | null;
  signedPdfSha256?: string | null;
  createdAt: string;
  completedAt: string | null;
  template: { id: string; name: string };
  booking: null | {
    id: string;
    guestName: string | null;
    checkIn: string;
    checkOut: string;
    property: { name: string; nickname: string | null };
  };
  recipients: Array<{
    id: string;
    name: string;
    email: string;
    signingOrder: number;
    token: string;
    status: string;
    signedAt: string | null;
  }>;
};

type BookingOption = {
  id: string;
  guestName: string | null;
  guestEmail: string | null;
  checkIn: string;
  checkOut: string;
  property: { name: string; nickname: string | null };
};

type PageSize = { page: number; width: number; height: number };
/** A template role: "车主" / "租客". The email is an optional default. */
type DraftRecipient = { name: string; email: string; optional?: boolean };
/** A person filling a role in the send form; `include` is false for an optional role left out. */
type SendRecipient = { name: string; email: string; include: boolean };
/** A send-time choice as edited; empty keys are made up on save. */
type ChoiceDraft = {
  key: string;
  label: string;
  /** Index into `options` of the preselected one. */
  defaultIndex: number;
  options: ChoiceOptionDraft[];
};
type ChoiceOptionDraft = { key: string; label: string; pages: number[]; check: string[]; fields: string[] };
type ContractMode = "manage" | "create" | "edit";
type TextPreset = {
  id: string;
  label: string;
  value: string;
  createdAt: string;
};

const PDF_ZOOM_OPTIONS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
const RECIPIENT_COLORS = [
  { border: "#2563eb", bg: "rgba(37, 99, 235, 0.18)", text: "#1d4ed8" },
  { border: "#059669", bg: "rgba(5, 150, 105, 0.18)", text: "#047857" },
  { border: "#dc2626", bg: "rgba(220, 38, 38, 0.16)", text: "#b91c1c" },
  { border: "#7c3aed", bg: "rgba(124, 58, 237, 0.16)", text: "#6d28d9" },
  { border: "#ea580c", bg: "rgba(234, 88, 12, 0.16)", text: "#c2410c" },
  { border: "#0891b2", bg: "rgba(8, 145, 178, 0.16)", text: "#0e7490" },
];
const REDACTION_COLOR = { border: "#111827", bg: "rgba(17, 24, 39, 0.24)", text: "#111827" };
const SENDER_COLOR = { border: "#b45309", bg: "rgba(245, 158, 11, 0.2)", text: "#92400e" };

const PdfPageCanvas = dynamic(
  () => import("@/components/pdf-page-canvas").then((module) => module.PdfPageCanvas),
  {
    ssr: false,
    loading: () => <div className="absolute inset-0 bg-white" />,
  },
);

function safeFileStem(value: string) {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "contract"
  );
}

function isWordFile(file: File) {
  return file.name.toLowerCase().endsWith(".docx")
    || file.type === "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
}

function sourceContentTypeForFile(file: File) {
  return isWordFile(file)
    ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    : "application/pdf";
}

async function readJsonResponse<T extends Record<string, unknown> = Record<string, unknown>>(
  res: Response,
): Promise<T> {
  const text = await res.text();
  if (!text.trim()) return {} as T;
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error(text.slice(0, 300) || `HTTP ${res.status}`);
  }
}

async function uploadContractFile(_pathname: string, file: File, failedMessage: string) {
  const formData = new FormData();
  formData.set("file", file);
  const res = await fetch("/api/contracts/templates/upload-token", {
    method: "POST",
    body: formData,
  });
  const payload = await readJsonResponse<{
    url: string;
    pathname: string;
    filename?: string;
    contentType?: string;
    size?: number;
    error?: string;
  }>(res);
  if (!res.ok) throw new Error(payload.error || failedMessage);
  return payload;
}

function formatDate(value: string | null | undefined) {
  if (!value) return "—";
  return new Date(value).toLocaleDateString();
}

function defaultPageSizes(template: Template | null): PageSize[] {
  const raw = template?.pageSizes;
  if (Array.isArray(raw) && raw.length) {
    return raw
      .map((item) => {
        const record = item as Record<string, unknown>;
        return {
          page: Number(record.page) || 1,
          width: Number(record.width) || 612,
          height: Number(record.height) || 792,
        };
      })
      .filter((item) => item.width > 0 && item.height > 0);
  }
  const count = Math.max(1, template?.pageCount || 1);
  return Array.from({ length: count }, (_, index) => ({
    page: index + 1,
    width: 612,
    height: 792,
  }));
}

function mergeMeasuredPageSizes(stored: PageSize[], measured: Record<number, PageSize>) {
  return stored.map((page) => measured[page.page] || page);
}

function isSamePageSize(left: PageSize, right: PageSize) {
  return (
    Math.abs(left.width - right.width) < 0.01 &&
    Math.abs(left.height - right.height) < 0.01
  );
}

export default function ContractsClient({
  userId,
  userEmail = null,
  templates: initialTemplates,
  envelopes: initialEnvelopes,
  textPresets: initialTextPresets,
  bookings,
  mode = "manage",
  locale,
}: {
  userId: string;
  /** The signed-in admin's email: their own turn to sign is a "sign now" link. */
  userEmail?: string | null;
  templates: Template[];
  envelopes: Envelope[];
  textPresets: TextPreset[];
  bookings: BookingOption[];
  mode?: ContractMode;
  locale: Locale;
}) {
  const copy = getMessages(locale).contracts;
  const phoneCopy = getMessages(locale).directBookingPhone;
  // Phone only: which part of the contracts page is showing (mobile design 2026-12).
  const [phoneView, setPhoneView] = useState<"sent" | "templates" | "send">("sent");
  const router = useRouter();
  const [templates, setTemplates] = useState(initialTemplates);
  const [envelopes, setEnvelopes] = useState(initialEnvelopes);
  const [textPresets, setTextPresets] = useState(initialTextPresets);
  const [selectedTemplateId, setSelectedTemplateId] = useState(initialTemplates[0]?.id || "");
  const [fields, setFields] = useState<TemplateField[]>(initialTemplates[0]?.fields || []);
  const [uploadName, setUploadName] = useState("");
  const [uploadDescription, setUploadDescription] = useState("");
  const [templateFile, setTemplateFile] = useState<File | null>(null);
  const [appendFile, setAppendFile] = useState<File | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pdfZoom, setPdfZoom] = useState(1);
  const [selectedFieldId, setSelectedFieldId] = useState<string | null>(null);
  /**
   * The lasso's selection. `selectedFieldId` stays separate: it opens the
   * field settings dialog, and drawing a lasso should not pop one up.
   */
  const [selectedFieldIds, setSelectedFieldIds] = useState<string[]>([]);
  /** Fields copied with ⌘C or the copy button, waiting for a paste. */
  const [fieldClipboard, setFieldClipboard] = useState<TemplateField[]>([]);
  /** Page being dragged by its header, and the header it is over. */
  const [dragPage, setDragPage] = useState<number | null>(null);
  const [dropPage, setDropPage] = useState<number | null>(null);
  /** The page a move or delete is working on, so only its header says so. */
  const [busyPage, setBusyPage] = useState<number | null>(null);
  /**
   * A lasso in progress: its page, that page's rectangle on screen (captured
   * once, so a scroll mid-drag does not make it creep), and the corners as
   * page fractions.
   */
  const [marquee, setMarquee] = useState<{
    page: number;
    rect: DOMRect;
    x1: number;
    y1: number;
    x2: number;
    y2: number;
  } | null>(null);
  /** When set, the next click on bare page drops a field of this type there. */
  const [armedFieldType, setArmedFieldType] = useState<FieldType | null>(null);
  const [detecting, setDetecting] = useState(false);
  const [templateChoices, setTemplateChoices] = useState<ChoiceDraft[]>(() => choiceDraftsOf(initialTemplates[0]));
  const [savedChoicesSnapshot, setSavedChoicesSnapshot] = useState(() =>
    snapshotChoices(choiceDraftsOf(initialTemplates[0])),
  );
  const [docusignFiles, setDocusignFiles] = useState<File[]>([]);
  const [docusignName, setDocusignName] = useState("");
  const [docusignStep, setDocusignStep] = useState(0);
  const [measuredPageSizes, setMeasuredPageSizes] = useState<Record<number, PageSize>>({});
  const localFieldCounterRef = useRef(0);
  const [fieldInteraction, setFieldInteraction] = useState<{
    id: string;
    mode: "move" | "resize";
    startX: number;
    startY: number;
    originalX: number;
    originalY: number;
    originalWidth: number;
    originalHeight: number;
    minWidth: number;
    minHeight: number;
    rect: DOMRect;
    /**
     * The rest of the selection travelling with this box, as it was at
     * pointerdown. Read from here, not from `fields`, which the drag rewrites
     * on every move -- measuring from there would let the group drift apart.
     */
    group?: Array<{ id: string; x: number; y: number; width: number; height: number }>;
  } | null>(null);

  const [sendTemplateId, setSendTemplateId] = useState("");
  const [sendTitle, setSendTitle] = useState("");
  const [sendMessage, setSendMessage] = useState("");
  const [sendBookingId, setSendBookingId] = useState("");
  const [recipients, setRecipients] = useState<SendRecipient[]>([
    { name: "", email: "", include: true },
  ]);
  const [bulkRecipientIndex, setBulkRecipientIndex] = useState(1);
  /** Option key per choice key, for the template being sent. */
  const [sendChoices, setSendChoices] = useState<Record<string, string>>({});
  /** What the sender typed or ticked for the template's sender fields. */
  const [senderInputs, setSenderInputs] = useState<Record<string, FillValue>>({});
  /** Required blanks found empty on the last send attempt, outlined on the page. */
  const [sendMissing, setSendMissing] = useState<Set<string>>(() => new Set());
  /** What is wrong with the send form, said beside the send button. */
  const [sendError, setSendError] = useState<string | null>(null);
  /** How the last send went, under the send button. */
  const [sendResult, setSendResult] = useState<{ ok: boolean; text: string } | null>(null);
  /** The earlier contract whose answers were copied in, if any. */
  const [copiedFrom, setCopiedFrom] = useState("");
  /** The signing link just copied, so its button can say so. */
  const [copiedToken, setCopiedToken] = useState<string | null>(null);
  const [sendCc, setSendCc] = useState("");
  const [sendExpiresDays, setSendExpiresDays] = useState("");
  const [sendReminderDays, setSendReminderDays] = useState("");
  const [templateRecipients, setTemplateRecipients] = useState<DraftRecipient[]>(
    initialTemplates[0]?.recipients?.length
      ? initialTemplates[0].recipients.map((recipient: TemplateRecipient) => ({
          name: recipient.name,
          email: recipient.email,
          optional: recipient.optional === true,
        }))
      : mode === "create"
        ? // A new template starts as 车主 + 租客, the shape nearly every one has.
          [{ name: copy.defaultOwnerRole, email: userEmail || "" }, { name: copy.defaultRenterRole, email: "" }]
        : [{ name: "", email: "" }],
  );
  const [recipientSaveStatus, setRecipientSaveStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [presetLabel, setPresetLabel] = useState("");
  const [presetValue, setPresetValue] = useState("");
  const recipientAutoSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [editableContent, setEditableContent] = useState(initialTemplates[0]?.editableContent || "");
  const [fieldInsertPage, setFieldInsertPage] = useState(1);
  const [savedFieldsSnapshot, setSavedFieldsSnapshot] = useState(() =>
    snapshotFields(initialTemplates[0]?.fields || []),
  );
  const [savedRecipientsSnapshot, setSavedRecipientsSnapshot] = useState(() =>
    snapshotRecipients(
      initialTemplates[0]?.recipients?.length
        ? initialTemplates[0].recipients.map((recipient: TemplateRecipient) => ({
            name: recipient.name,
            email: recipient.email,
            optional: recipient.optional === true,
          }))
        : [{ name: "", email: "" }],
    ),
  );
  const [savedEditableSnapshot, setSavedEditableSnapshot] = useState(
    initialTemplates[0]?.editableContent || "",
  );
  const [pendingNavigationHref, setPendingNavigationHref] = useState<string | null>(null);
  const [savingBeforeLeave, setSavingBeforeLeave] = useState(false);

  const sendTemplate = useMemo(
    () => templates.find((template) => template.id === sendTemplateId) ?? null,
    [templates, sendTemplateId],
  );
  const selectedTemplate = useMemo(
    () => templates.find((template) => template.id === selectedTemplateId) || null,
    [selectedTemplateId, templates],
  );
  const selectedField = useMemo(
    () => fields.find((field) => field.id === selectedFieldId) || null,
    [fields, selectedFieldId],
  );
  const storedPageSizes = useMemo(() => defaultPageSizes(selectedTemplate), [selectedTemplate]);
  const pageSizes = useMemo(
    () => mergeMeasuredPageSizes(storedPageSizes, measuredPageSizes),
    [storedPageSizes, measuredPageSizes],
  );
  const fieldInsertPageMax = Math.max(1, pageSizes.length || selectedTemplate?.pageCount || 1);
  const validFieldInsertPage = clampPage(fieldInsertPage, fieldInsertPageMax);
  const signerOptions = useMemo(
    () => Array.from({ length: Math.max(1, templateRecipients.length) }, (_, index) => index + 1),
    [templateRecipients.length],
  );
  const isEditMode = mode === "edit";
  const fieldSnapshot = useMemo(() => snapshotFields(fields), [fields]);
  const recipientSnapshot = useMemo(
    () => snapshotRecipients(templateRecipients),
    [templateRecipients],
  );
  const fieldsDirty = fieldSnapshot !== savedFieldsSnapshot;
  const recipientsDirty = recipientSnapshot !== savedRecipientsSnapshot;
  const choicesDirty = snapshotChoices(templateChoices) !== savedChoicesSnapshot;
  const editableDirty =
    selectedTemplate?.sourceType === "WORD" &&
    editableContent !== savedEditableSnapshot;
  const hasUnsavedTemplateChanges =
    mode !== "manage" && Boolean(selectedTemplate) && (fieldsDirty || recipientsDirty || choicesDirty || editableDirty);
  /** Pages can be reordered when there are two and nothing else is running. */
  const reorderable = pageSizes.length > 1 && busy === null;
  // A choice names fields by id, so only fields the server has given an id
  // can be picked; new ones need a save first.
  // Only the sender's boxes: a choice ticks what the sender would have
  // ticked, and the send applies it to sender fields alone.
  const checkableFields = useMemo(
    () =>
      fields.filter(
        (field) =>
          TICKABLE_TYPES.has(field.type) && field.recipientIndex === SENDER_ROLE && !field.id.startsWith("local-"),
      ),
    [fields],
  );
  /** Fields a signer fills that one option can own (initials beside a clause...). */
  const optionOwnableFields = useMemo(
    () => fields.filter((field) => field.recipientIndex !== SENDER_ROLE && field.type !== "REDACTION" && !field.id.startsWith("local-")),
    [fields],
  );
  const unsavedPickableCount = fields.filter(
    (field) => field.id.startsWith("local-") && field.type !== "REDACTION" && (TICKABLE_TYPES.has(field.type) || field.recipientIndex !== SENDER_ROLE),
  ).length;
  const completedEnvelopes = useMemo(
    () => envelopes.filter((envelope) => envelope.status === "COMPLETED" && envelope.signedPdfUrl),
    [envelopes],
  );
  const handlePdfPageMeasured = useCallback((size: PageSize) => {
    setMeasuredPageSizes((current) => {
      const existing = current[size.page];
      if (existing && isSamePageSize(existing, size)) return current;
      return { ...current, [size.page]: size };
    });
  }, []);

  useEffect(() => {
    setMeasuredPageSizes({});
  }, [selectedTemplate?.id, selectedTemplate?.pdfUrl]);

  // A template just imported on /new arrives here with what happened to it.
  useEffect(() => {
    try {
      const flash = window.sessionStorage.getItem(FLASH_KEY);
      if (flash) {
        window.sessionStorage.removeItem(FLASH_KEY);
        setNotice(flash);
      }
    } catch {
      /* storage blocked: the editor opens without the summary */
    }
  }, []);

  useEffect(() => {
    return () => {
      if (recipientAutoSaveTimerRef.current) {
        clearTimeout(recipientAutoSaveTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!hasUnsavedTemplateChanges) return;
    function onBeforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = "";
    }
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [hasUnsavedTemplateChanges]);

  useEffect(() => {
    if (!hasUnsavedTemplateChanges) return;
    function onDocumentClick(event: MouseEvent) {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const anchor = target.closest("a[href]");
      if (!(anchor instanceof HTMLAnchorElement)) return;
      if (anchor.target || anchor.download || anchor.href.startsWith("mailto:")) return;
      const nextUrl = new URL(anchor.href);
      if (nextUrl.origin !== window.location.origin) return;
      if (
        nextUrl.pathname === window.location.pathname &&
        nextUrl.search === window.location.search &&
        nextUrl.hash === window.location.hash
      ) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      setPendingNavigationHref(anchor.href);
    }
    document.addEventListener("click", onDocumentClick, true);
    return () => document.removeEventListener("click", onDocumentClick, true);
  }, [hasUnsavedTemplateChanges]);

  useEffect(() => {
    if (!fieldInteraction) return;
    const activeInteraction = fieldInteraction;
    function onPointerMove(event: PointerEvent) {
      const dx = (event.clientX - activeInteraction.startX) / activeInteraction.rect.width;
      const dy = (event.clientY - activeInteraction.startY) / activeInteraction.rect.height;
      const group = activeInteraction.group;
      if (group && activeInteraction.mode === "move") {
        // Every box shifts by the same delta from where it started, so the
        // block arrives in the shape it left in.
        // The delta is limited once for the whole block, by whichever box
        // reaches an edge first, so no box stops while the others go on.
        const byId = new Map(group.map((item) => [item.id, item]));
        const gx = clamp(
          dx,
          Math.max(...group.map((item) => -item.x)),
          Math.min(...group.map((item) => 1 - item.width - item.x)),
        );
        const gy = clamp(
          dy,
          Math.max(...group.map((item) => -item.y)),
          Math.min(...group.map((item) => 1 - item.height - item.y)),
        );
        setFields((prev) =>
          prev.map((field) => {
            const start = byId.get(field.id);
            if (!start) return field;
            return { ...field, x: start.x + gx, y: start.y + gy };
          }),
        );
        return;
      }
      setFields((prev) =>
        prev.map((field) =>
          field.id === activeInteraction.id
            ? activeInteraction.mode === "resize"
              ? {
                  ...field,
                  width: clampFieldSize(
                    activeInteraction.originalWidth + dx,
                    activeInteraction.minWidth,
                    1 - activeInteraction.originalX,
                  ),
                  height: clampFieldSize(
                    activeInteraction.originalHeight + dy,
                    activeInteraction.minHeight,
                    1 - activeInteraction.originalY,
                  ),
                }
              : {
                  ...field,
                  x: clamp(activeInteraction.originalX + dx, 0, 1 - activeInteraction.originalWidth),
                  y: clamp(activeInteraction.originalY + dy, 0, 1 - activeInteraction.originalHeight),
                }
            : field,
        ),
      );
    }
    function onPointerUp() {
      setFieldInteraction(null);
    }
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp, { once: true });
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
    };
  }, [fieldInteraction]);

  // Wrapped because the key handler below depends on them; plain functions
  // would rebuild its subscription on every render.
  const copySelection = useCallback(() => {
    const picked = fields.filter((field) => selectedFieldIds.includes(field.id));
    if (!picked.length) return;
    setFieldClipboard(picked);
    setNotice(copy.copiedFields(picked.length));
  }, [fields, selectedFieldIds, copy]);

  const pasteClipboard = useCallback(() => {
    if (!fieldClipboard.length) return;
    const targetPage = validFieldInsertPage;
    // Onto the page it came from needs a nudge to be seen at all; onto another
    // page keeps the exact layout -- the reason to copy a block of boxes.
    const samePage = fieldClipboard.every((field) => field.page === targetPage);
    const placed = pastePlacement(fieldClipboard, samePage);
    const copies = fieldClipboard.map((field, index) => {
      localFieldCounterRef.current += 1;
      return {
        ...field,
        id: `local-${localFieldCounterRef.current}`,
        page: targetPage,
        ...placed[index],
      };
    });
    setFields((prev) => [
      ...prev,
      ...copies.map((field, index) => ({ ...field, sortOrder: prev.length + index })),
    ]);
    // The copies are selected: the next thing anyone does is move them.
    setSelectedFieldIds(copies.map((field) => field.id));
    setNotice(copy.pastedFields(copies.length, targetPage));
  }, [fieldClipboard, validFieldInsertPage, copy]);

  const deleteSelection = useCallback(() => {
    if (!selectedFieldIds.length) return;
    const doomed = new Set(selectedFieldIds);
    setFields((prev) => prev.filter((field) => !doomed.has(field.id)));
    setSelectedFieldIds([]);
    setNotice(copy.deletedFields(doomed.size));
  }, [selectedFieldIds, copy]);

  /**
   * ⌘C / ⌘V / Delete for the selection, Esc to put an armed type down. On the
   * window: the boxes are not focusable, so after a lasso nothing holds focus
   * for a key to travel up from. Anything that could be typing is left alone.
   */
  useEffect(() => {
    if (mode === "manage" || !selectedTemplate) return;
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      if (target && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))) return;
      // The field settings dialog is open over the page and has its own keys.
      if (selectedField) return;
      const accel = event.metaKey || event.ctrlKey;
      const key = event.key.toLowerCase();
      if (event.key === "Escape" && armedFieldType) {
        setArmedFieldType(null);
      } else if (accel && key === "c" && selectedFieldIds.length) {
        event.preventDefault();
        copySelection();
      } else if (accel && key === "v" && fieldClipboard.length) {
        event.preventDefault();
        pasteClipboard();
      } else if ((event.key === "Delete" || event.key === "Backspace") && selectedFieldIds.length) {
        event.preventDefault();
        deleteSelection();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    mode,
    selectedTemplate,
    selectedField,
    armedFieldType,
    selectedFieldIds,
    fieldClipboard,
    copySelection,
    pasteClipboard,
    deleteSelection,
  ]);

  /** Also loads the template's choices into the editor. */
  function syncSavedTemplateSnapshots(template: Template | null, recipientsOverride?: DraftRecipient[]) {
    const nextRecipients = recipientsOverride || (
      template?.recipients?.length
        ? template.recipients.map((recipient: TemplateRecipient) => ({
            name: recipient.name,
            email: recipient.email,
            optional: recipient.optional === true,
          }))
        : [{ name: "", email: "" }]
    );
    setSavedFieldsSnapshot(snapshotFields(template?.fields || []));
    setSavedRecipientsSnapshot(snapshotRecipients(nextRecipients));
    setSavedEditableSnapshot(template?.editableContent || "");
    const nextChoices = choiceDraftsOf(template);
    setTemplateChoices(nextChoices);
    setSavedChoicesSnapshot(snapshotChoices(nextChoices));
    setSelectedFieldIds([]);
  }

  async function createTemplate() {
    if (!templateFile) {
      setError(copy.pickTemplateFile);
      return;
    }
    const name = uploadName.trim() || templateFile.name.replace(/\.(pdf|docx)$/i, "");
    const sourceType = isWordFile(templateFile) ? "WORD" : "PDF";
    setBusy("upload");
    setError(null);
    setNotice(null);
    try {
      const extension = sourceType === "WORD" ? "docx" : "pdf";
      const pathname = `contracts/templates/${userId}/${Date.now()}-${safeFileStem(templateFile.name)}.${extension}`;
      const blob = await uploadContractFile(pathname, templateFile, copy.fileUploadFailed);
      const res = await fetch("/api/contracts/templates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          description: uploadDescription,
          sourceType,
          sourceUrl: blob.url,
          sourcePathname: blob.pathname,
          sourceFilename: templateFile.name,
          sourceContentType: templateFile.type || sourceContentTypeForFile(templateFile),
          sourceSize: templateFile.size,
          pdfUrl: blob.url,
          pdfPathname: blob.pathname,
          pdfFilename: templateFile.name,
          pdfContentType: templateFile.type || sourceContentTypeForFile(templateFile),
          pdfSize: templateFile.size,
          recipients: cleanDraftRecipients(templateRecipients),
        }),
      });
      const data = await readJsonResponse<{ template: Template; error?: string }>(res);
      if (!res.ok || !data.template) throw new Error(data.error || copy.uploadFailed);
      const nextRecipients = data.template.recipients?.length
        ? data.template.recipients.map((recipient: TemplateRecipient) => ({
            name: recipient.name,
            email: recipient.email,
            optional: recipient.optional === true,
          }))
        : templateRecipients;
      setTemplates((prev) => [data.template, ...prev]);
      setSelectedTemplateId(data.template.id);
      setSendTemplateId(data.template.id);
      setFields(data.template.fields || []);
      setSelectedFieldId(null);
      setTemplateRecipients(nextRecipients);
      setEditableContent(data.template.editableContent || "");
      syncSavedTemplateSnapshots(data.template, nextRecipients);
      setUploadName("");
      setUploadDescription("");
      setTemplateFile(null);
      setNotice(copy.templateCreated);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  /**
   * Build a template from DocuSign template downloads. The files are read and
   * merged in the browser (a scanned lease is megabytes of base64 the server
   * never needs); what goes up is one PDF, then the template, then its fields
   * and roles -- the same calls a hand-made template goes through.
   */
  async function importDocusign() {
    if (!docusignFiles.length) {
      setError(copy.docusignPickFiles);
      return;
    }
    setBusy("docusign");
    setDocusignStep(0);
    setError(null);
    setNotice(null);
    try {
      const { buildDocusignTemplate } = await import("./docusign-import-client");
      let draft;
      try {
        draft = await buildDocusignTemplate(docusignFiles, docusignName.trim() || undefined);
      } catch (err) {
        if (err instanceof Error && err.message === "no_documents") throw new Error(copy.docusignNoDocuments);
        if (err instanceof SyntaxError) throw new Error(copy.docusignBadFile(err.message));
        throw err;
      }

      setDocusignStep(1);
      const pdfName = `${safeFileStem(draft.name)}.pdf`;
      const file = new File([draft.pdf], pdfName, { type: "application/pdf" });
      const pathname = `contracts/templates/${userId}/${Date.now()}-docusign.pdf`;
      const blob = await uploadContractFile(pathname, file, copy.fileUploadFailed);

      setDocusignStep(2);
      const createRes = await fetch("/api/contracts/templates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: draft.name,
          description: uploadDescription,
          sourceType: "PDF",
          sourceUrl: blob.url,
          sourcePathname: blob.pathname,
          sourceFilename: pdfName,
          sourceContentType: "application/pdf",
          sourceSize: file.size,
          pdfUrl: blob.url,
          pdfPathname: blob.pathname,
          pdfFilename: pdfName,
          pdfContentType: "application/pdf",
          pdfSize: file.size,
          recipients: draft.recipients,
        }),
      });
      const created = await readJsonResponse<{ template: Template; error?: string }>(createRes);
      if (!createRes.ok || !created.template) throw new Error(created.error || copy.uploadFailed);

      setDocusignStep(3);
      // A template without its fields is not what was imported: whatever
      // goes wrong here -- a refusal, a dropped connection, a reply that is
      // not JSON -- it is taken back out, so trying again leaves no empty copy.
      let template: Template;
      try {
        const patchRes = await fetch(`/api/contracts/templates/${created.template.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ fields: draft.fields, recipients: draft.recipients }),
        });
        const patched = await readJsonResponse<{ template: Template; error?: string }>(patchRes);
        if (!patchRes.ok || !patched.template) throw new Error(patched.error || copy.saveFailed);
        template = patched.template;
      } catch (err) {
        await fetch(`/api/contracts/templates/${created.template.id}`, { method: "DELETE" }).catch(() => {});
        throw err;
      }
      const skipped = Object.entries(draft.skipped)
        .filter(([, count]) => count > 0)
        // DocuSign's own names ("signerAttachmentTabs"), minus the plural.
        .map(([kind, count]) => `${kind.replace(/Tabs$/, "")} ×${count}`);
      const summary = [
        copy.docusignSummary(
          template.name,
          template.pageCount,
          template.fields?.length ?? draft.fields.length,
          template.recipients?.length ?? draft.recipients.length,
        ),
        skipped.length ? copy.docusignSkipped(skipped.join(", ")) : "",
        draft.unnamed ? copy.docusignUnnamed(draft.unnamed) : "",
      ]
        .filter(Boolean)
        .join(" ");
      setDocusignFiles([]);
      setDocusignName("");
      setUploadDescription("");
      // Straight to the template's own editor: staying on /new would leave the
      // URL on a blank form that a refresh loses.
      try {
        window.sessionStorage.setItem(FLASH_KEY, summary);
      } catch {
        /* storage blocked: the editor opens without the summary */
      }
      router.push(`/contracts/templates/${template.id}`);
    } catch (err) {
      setError(copy.docusignFailed(err instanceof Error ? err.message : String(err)));
    } finally {
      setBusy(null);
    }
  }

  async function deleteTemplate(template: Template) {
    const ok = window.confirm(copy.confirmDeleteTemplate(template.name));
    if (!ok) return;
    setBusy(`delete-template-${template.id}`);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/contracts/templates/${template.id}`, { method: "DELETE" });
      const data = await readJsonResponse<{ error?: string }>(res);
      if (!res.ok) throw new Error(data.error || copy.deleteFailed);
      const nextTemplates = templates.filter((item) => item.id !== template.id);
      setTemplates(nextTemplates);
      if (selectedTemplateId === template.id) {
        const next = nextTemplates[0] || null;
        const nextRecipients = next?.recipients?.length
          ? next.recipients.map((recipient: TemplateRecipient) => ({
              name: recipient.name,
              email: recipient.email,
              optional: recipient.optional === true,
            }))
          : [{ name: "", email: "" }];
        setSelectedTemplateId(next?.id || "");
        setSendTemplateId((current) => current === template.id ? "" : current);
        setFields(next?.fields || []);
        setEditableContent(next?.editableContent || "");
        setTemplateRecipients(nextRecipients);
        syncSavedTemplateSnapshots(next, nextRecipients);
        setSelectedFieldId(null);
      }
      if (sendTemplateId === template.id) {
        setSendTemplateId("");
      }
      setNotice(copy.templateDeleted);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  async function appendTemplateDocument() {
    if (!selectedTemplate || !appendFile) {
      setError(copy.pickAppendFile);
      return;
    }
    const sourceType = isWordFile(appendFile) ? "WORD" : "PDF";
    setBusy("append-document");
    setError(null);
    setNotice(null);
    try {
      const extension = sourceType === "WORD" ? "docx" : "pdf";
      const pathname = `contracts/templates/${userId}/${Date.now()}-${safeFileStem(appendFile.name)}.${extension}`;
      const blob = await uploadContractFile(pathname, appendFile, copy.fileUploadFailed);
      const res = await fetch(`/api/contracts/templates/${selectedTemplate.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          appendDocument: {
            sourceType,
            sourceUrl: blob.url,
            sourcePathname: blob.pathname,
            sourceFilename: appendFile.name,
            sourceContentType: appendFile.type || sourceContentTypeForFile(appendFile),
            sourceSize: appendFile.size,
          },
        }),
      });
      const data = await readJsonResponse<{ template: Template; error?: string }>(res);
      if (!res.ok || !data.template) throw new Error(data.error || copy.appendFailed);
      setTemplates((prev) =>
        prev.map((item) => item.id === data.template.id ? data.template : item),
      );
      setFields(data.template.fields || fields);
      setEditableContent(data.template.editableContent || editableContent);
      setFieldInsertPage(data.template.pageCount || fieldInsertPage);
      setAppendFile(null);
      setNotice(copy.appendDone);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  /** The server's reason a page change was refused, in words. */
  function pageChangeError(
    data: { error?: string; detail?: string; count?: number },
    action: "remove" | "move",
  ) {
    if (data.error === "envelopes_in_flight") {
      return action === "remove" ? copy.pagesInFlight(data.count ?? "") : copy.reorderInFlight(data.count ?? "");
    }
    if (data.error === "last_page") return copy.lastPage;
    if (data.error === "out_of_range") return copy.pageOutOfRange;
    if (data.error === "template_changed") return copy.templateChangedReload;
    const reason = data.detail || data.error || copy.unknownReason;
    return action === "remove" ? copy.removePageFailed(reason) : copy.movePageFailed(reason);
  }

  /** After a page change the server's template is the truth: fields, pages, choices. */
  function applyPageChange(template: Template) {
    setTemplates((prev) => prev.map((item) => (item.id === template.id ? template : item)));
    const nextFields = template.fields || [];
    setFields(nextFields);
    setSavedFieldsSnapshot(snapshotFields(nextFields));
    // The server renumbered the choices' pages along with the document.
    const nextChoices = choiceDraftsOf(template);
    setTemplateChoices(nextChoices);
    setSavedChoicesSnapshot(snapshotChoices(nextChoices));
    setFieldInsertPage((prev) => Math.min(prev, template.pageCount || 1));
    setSelectedFieldId(null);
    setSelectedFieldIds([]);
  }

  /**
   * Take a page out of the template. A page carries its fields away and every
   * later field slides up a page number; both are irreversible, so the count
   * is said before it happens.
   */
  async function removePage(pageNumber: number) {
    if (!selectedTemplate) return;
    if ((fieldsDirty || choicesDirty || editableDirty) && !window.confirm(copy.confirmPageChangeUnsaved)) return;
    const doomed = fields.filter((field) => field.page === pageNumber).length;
    const warning = doomed
      ? copy.confirmRemovePageWithFields(pageNumber, doomed)
      : copy.confirmRemovePage(pageNumber);
    if (!window.confirm(warning)) return;
    setBusy("remove-page");
    setBusyPage(pageNumber);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/contracts/templates/${selectedTemplate.id}/pages/${pageNumber}`, {
        method: "DELETE",
      });
      const data = await readJsonResponse<{
        template?: Template;
        removedFields?: number;
        error?: string;
        detail?: string;
        count?: number;
      }>(res);
      if (!res.ok || !data.template) throw new Error(pageChangeError(data, "remove"));
      applyPageChange(data.template);
      setNotice(
        data.removedFields
          ? copy.pageRemovedWithFields(pageNumber, data.removedFields)
          : copy.pageRemoved(pageNumber),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
      setBusyPage(null);
    }
  }

  /**
   * Move a page to another position. The server hands back the whole
   * template, so unsaved box moves would vanish without a word -- hence the
   * question first.
   */
  async function movePage(from: number, to: number) {
    if (!selectedTemplate || from === to) return;
    if ((fieldsDirty || choicesDirty || editableDirty) && !window.confirm(copy.confirmPageChangeUnsaved)) return;
    setBusy("move-page");
    setBusyPage(from);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/contracts/templates/${selectedTemplate.id}/pages`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ from, to }),
      });
      const data = await readJsonResponse<{
        template?: Template;
        moved?: number;
        error?: string;
        detail?: string;
        count?: number;
      }>(res);
      if (!res.ok || !data.template) throw new Error(pageChangeError(data, "move"));
      applyPageChange(data.template);
      setNotice(copy.pageMoved(from, to));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
      setBusyPage(null);
      setDragPage(null);
      setDropPage(null);
    }
  }

  async function createTextPreset() {
    const value = presetValue.trim();
    const label = presetLabel.trim() || value.slice(0, 60);
    if (!value) {
      setError(copy.presetValueRequired);
      return;
    }
    setBusy("preset");
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/contracts/text-presets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ label, value }),
      });
      const data = await readJsonResponse<{ preset: TextPreset; error?: string }>(res);
      if (!res.ok || !data.preset) throw new Error(data.error || copy.presetSaveFailed);
      setTextPresets((prev) => [data.preset, ...prev]);
      setPresetLabel("");
      setPresetValue("");
      setNotice(copy.presetSaved);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  async function deleteTextPreset(preset: TextPreset) {
    const ok = window.confirm(copy.confirmDeletePreset(preset.label));
    if (!ok) return;
    setBusy(`delete-preset-${preset.id}`);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/contracts/text-presets?id=${encodeURIComponent(preset.id)}`, {
        method: "DELETE",
      });
      const data = await readJsonResponse<{ error?: string }>(res);
      if (!res.ok) throw new Error(data.error || copy.presetDeleteFailed);
      setTextPresets((prev) => prev.filter((item) => item.id !== preset.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  function scheduleTemplateRecipientsAutoSave(nextRecipients: DraftRecipient[]) {
    if (!isEditMode || !selectedTemplate) return;
    if (recipientAutoSaveTimerRef.current) {
      clearTimeout(recipientAutoSaveTimerRef.current);
    }
    recipientAutoSaveTimerRef.current = setTimeout(() => {
      void saveTemplateRecipientsOnly(nextRecipients);
    }, 700);
  }

  async function saveTemplateRecipientsOnly(nextRecipients: DraftRecipient[]) {
    if (!selectedTemplate || !canSaveDraftRecipients(nextRecipients)) {
      setRecipientSaveStatus("idle");
      return false;
    }
    setRecipientSaveStatus("saving");
    setError(null);
    try {
      const res = await fetch(`/api/contracts/templates/${selectedTemplate.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ recipients: cleanDraftRecipients(nextRecipients) }),
      });
      const data = await readJsonResponse<{ template: Template; error?: string }>(res);
      if (!res.ok || !data.template) throw new Error(data.error || copy.recipientsSaveFailed);
      setTemplates((prev) =>
        prev.map((item) => item.id === data.template.id ? data.template : item),
      );
      setSavedRecipientsSnapshot(snapshotRecipients(nextRecipients));
      setRecipientSaveStatus("saved");
      return true;
    } catch (err) {
      setRecipientSaveStatus("error");
      setError(err instanceof Error ? err.message : String(err));
      return false;
    }
  }

  function saveTemplateRecipientsNow() {
    if (recipientAutoSaveTimerRef.current) {
      clearTimeout(recipientAutoSaveTimerRef.current);
      recipientAutoSaveTimerRef.current = null;
    }
    void saveTemplateRecipientsOnly(templateRecipients);
  }

  /**
   * A new field. `at` is where an armed type was clicked onto the page (the
   * field is centred there); without it, the old cascade down the left edge.
   */
  function addField(type: FieldType, at?: { page: number; x: number; y: number }) {
    localFieldCounterRef.current += 1;
    const id = `local-${localFieldCounterRef.current}`;
    const targetPage = at?.page ?? validFieldInsertPage;
    const width =
      type === "CHECKBOX" || type === "RADIO"
        ? 0.04
        : type === "INITIALS"
          ? 0.1
          : type === "REDACTION"
            ? 0.22
            : 0.28;
    const height =
      type === "SIGNATURE"
        ? 0.08
        : type === "INITIALS"
          ? 0.05
          : type === "CHECKBOX" || type === "RADIO"
            ? 0.03
            : type === "REDACTION"
              ? 0.035
              : 0.045;
    setFields((prev) => [
      ...prev,
      {
        id,
        type,
        label: copy.fieldTypes[type],
        required: !["REDACTION", "CHECKBOX", "RADIO", "DATE_SIGNED", "FULL_NAME"].includes(type),
        recipientIndex: type === "REDACTION" ? null : 1,
        page: targetPage,
        x: at ? clamp(at.x - width / 2, 0, 1 - width) : 0.12,
        y: at
          ? clamp(at.y - height / 2, 0, 1 - height)
          : 0.12 + Math.min(prev.filter((field) => field.page === targetPage).length, 8) * 0.06,
        width,
        height,
        placeholder: null,
        defaultValue: null,
        fontSize: null,
        sortOrder: prev.length,
        groupName: type === "RADIO" ? "group-1" : null,
        optionValue: type === "RADIO" ? copy.fieldTypes[type] : null,
      },
    ]);
    setSelectedFieldId(id);
    setFieldInsertPage(targetPage);
  }

  /**
   * Read the document's own layout and lay fields out from it: a short label
   * ending in ":" with clear space after it is a blank. Everything it adds is
   * an ordinary unsaved field, so a wrong guess is deleted or dragged like any
   * other.
   */
  async function detectFields() {
    if (!selectedTemplate || detecting) return;
    setDetecting(true);
    setError(null);
    setNotice(null);
    try {
      const pdfjs = await loadPdfjs();
      const doc = await pdfjs.getDocument({ url: selectedTemplate.pdfUrl, withCredentials: true }).promise;
      const added: TemplateField[] = [];
      try {
        for (let pageNumber = 1; pageNumber <= doc.numPages; pageNumber++) {
          const page = await doc.getPage(pageNumber);
          const viewport = page.getViewport({ scale: 1 });
          const content = await page.getTextContent();
          const items = (content.items as unknown[])
            .filter((item): item is TextItemLike => Boolean(item) && typeof (item as TextItemLike).str === "string")
            .filter((item) => item.str.trim().length > 0)
            .map((item) => ({
              text: item.str.trim(),
              x: item.transform[4],
              y: item.transform[5],
              width: item.width,
              height: item.height,
            }));
          for (const suggestion of suggestFieldsForPage(items, viewport.width, viewport.height)) {
            localFieldCounterRef.current += 1;
            added.push({
              id: `local-${localFieldCounterRef.current}`,
              type: suggestion.type,
              label: suggestion.label,
              required: true,
              recipientIndex: 1,
              page: pageNumber,
              x: suggestion.x,
              y: suggestion.y,
              width: suggestion.width,
              height: suggestion.height,
              placeholder: null,
              defaultValue: null,
              fontSize: null,
              sortOrder: 0,
              groupName: null,
              optionValue: null,
            });
          }
        }
      } finally {
        void doc.destroy();
      }
      if (added.length === 0) {
        setNotice(copy.detectNone);
        return;
      }
      setFields((prev) => [
        ...prev,
        ...added.map((field, index) => ({ ...field, sortOrder: prev.length + index })),
      ]);
      setNotice(copy.detectFound(added.length));
    } catch (err) {
      setError(err instanceof Error && err.message ? `${copy.detectFailed} ${err.message}` : copy.detectFailed);
    } finally {
      setDetecting(false);
    }
  }

  /**
   * Point a whole group of fields at one role. A two-party agreement is
   * usually laid out in two columns -- operator left, renter right -- so
   * "everything on the right half of this page is the renter's" does in one
   * click what was two dozen.
   */
  function bulkAssignRecipient(
    scope: "page-left" | "page-right" | "page" | "all",
    recipientIndex: number,
  ) {
    setFields((prev) =>
      prev.map((field) => {
        // Redactions cover the page for everyone; they have no signer.
        if (field.type === "REDACTION") return field;
        if (scope !== "all" && field.page !== validFieldInsertPage) return field;
        if (scope === "page-left" && field.x + field.width / 2 >= 0.5) return field;
        if (scope === "page-right" && field.x + field.width / 2 < 0.5) return field;
        return { ...field, recipientIndex };
      }),
    );
  }

  function duplicateField(id: string) {
    const source = fields.find((field) => field.id === id);
    if (!source) return;
    localFieldCounterRef.current += 1;
    const nextId = `local-${localFieldCounterRef.current}`;
    const nextField: TemplateField = {
      ...source,
      id: nextId,
      label: source.label || copy.fieldTypes[source.type],
      x: clamp(source.x + 0.02, 0, 1 - source.width),
      y: clamp(source.y + 0.02, 0, 1 - source.height),
      sortOrder: fields.length,
    };
    setFields((prev) => [...prev, nextField]);
    setSelectedFieldId(nextId);
  }

  async function saveFields() {
    if (!selectedTemplate) return false;
    setBusy("fields");
    setError(null);
    setNotice(null);
    // Changed choices ride along when they are complete; one still being
    // typed waits for its own save button rather than blocking the fields.
    const choicesPayload = choicesDirty ? serializeChoices(templateChoices, copy) : null;
    const choicesToo = choicesPayload?.ok === true ? choicesPayload.choices : null;
    try {
      const res = await fetch(`/api/contracts/templates/${selectedTemplate.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          recipients: cleanDraftRecipients(templateRecipients),
          fields: fields.map((field) => ({
            ...field,
            required: field.type === "REDACTION" || AUTO_TYPES.has(field.type) ? false : field.required,
            recipientIndex: field.type === "REDACTION" ? null : field.recipientIndex ?? 1,
          })),
          ...(choicesToo ? { choices: choicesToo.length ? choicesToo : null } : {}),
        }),
      });
      const data = await readJsonResponse<{ template: Template; error?: string }>(res);
      if (!res.ok || !data.template) throw new Error(data.error || copy.saveFailed);
      setTemplates((prev) =>
        prev.map((item) => item.id === data.template.id ? data.template : item),
      );
      const nextRecipients =
        data.template.recipients?.length
          ? data.template.recipients.map((recipient: TemplateRecipient) => ({
              name: recipient.name,
              email: recipient.email,
              optional: recipient.optional === true,
            }))
          : [{ name: "", email: "" }];
      setTemplateRecipients(nextRecipients);
      setEditableContent(data.template.editableContent || editableContent);
      const nextFields = data.template.fields || fields;
      setFields(nextFields);
      setSavedFieldsSnapshot(snapshotFields(nextFields));
      setSavedRecipientsSnapshot(snapshotRecipients(nextRecipients));
      if (choicesToo) {
        const nextChoices = choiceDraftsOf(data.template);
        setTemplateChoices(nextChoices);
        setSavedChoicesSnapshot(snapshotChoices(nextChoices));
      }
      setNotice(mode === "create" ? copy.templateSaved : copy.fieldsSaved);
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      return false;
    } finally {
      setBusy(null);
    }
  }

  async function saveEditableContent() {
    if (!selectedTemplate || selectedTemplate.sourceType !== "WORD") return false;
    setBusy("editable-content");
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/contracts/templates/${selectedTemplate.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ editableContent }),
      });
      const data = await readJsonResponse<{ template: Template; error?: string }>(res);
      if (!res.ok || !data.template) throw new Error(data.error || copy.wordSaveFailed);
      setTemplates((prev) =>
        prev.map((item) => item.id === data.template.id ? data.template : item),
      );
      const nextFields = data.template.fields || [];
      setFields(nextFields);
      setEditableContent(data.template.editableContent || editableContent);
      setSavedFieldsSnapshot(snapshotFields(nextFields));
      setSavedEditableSnapshot(data.template.editableContent || editableContent);
      setNotice(copy.wordSaved);
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      return false;
    } finally {
      setBusy(null);
    }
  }

  async function saveAllTemplateChangesBeforeLeave() {
    if (!selectedTemplate) return true;
    if (recipientAutoSaveTimerRef.current) {
      clearTimeout(recipientAutoSaveTimerRef.current);
      recipientAutoSaveTimerRef.current = null;
    }
    if (choicesDirty) {
      const checked = serializeChoices(templateChoices, copy);
      if (!checked.ok) {
        setError(checked.error);
        return false;
      }
    }
    let ok = true;
    if (editableDirty) {
      ok = await saveEditableContent();
    }
    if (ok && (fieldsDirty || recipientsDirty || choicesDirty)) {
      ok = await saveFields();
    }
    return ok;
  }

  async function saveChoices() {
    if (!selectedTemplate) return;
    const payload = serializeChoices(templateChoices, copy);
    if (!payload.ok) {
      setError(payload.error);
      return;
    }
    setBusy("choices");
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/contracts/templates/${selectedTemplate.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ choices: payload.choices.length ? payload.choices : null }),
      });
      const data = await readJsonResponse<{ template: Template; error?: string }>(res);
      if (!res.ok || !data.template) throw new Error(data.error || copy.choicesSaveFailed);
      // Only the choices: the fields on screen may hold edits not saved yet.
      setTemplates((prev) =>
        prev.map((item) => (item.id === data.template.id ? { ...item, choices: data.template.choices } : item)),
      );
      const nextChoices = choiceDraftsOf(data.template);
      setTemplateChoices(nextChoices);
      setSavedChoicesSnapshot(snapshotChoices(nextChoices));
      setNotice(copy.choicesSaved);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  /** The send-time choices of the template being sent. */
  const sendChoiceList = useMemo(
    () => (sendTemplate ? parseChoices(sendTemplate.choices, { pageCount: sendTemplate.pageCount }) : []),
    [sendTemplate],
  );
  /** What the picks mean: pages that go, fields dropped, boxes ticked -- as the server will apply them. */
  const sendResolved = useMemo(() => {
    const resolved = resolveChoices(sendChoiceList, sendChoices, sendTemplate?.pageCount ?? 1);
    // A choice that picks one option of a radio group decides the whole
    // group: the other options are locked too, or the sender could tick a
    // second answer next to the choice's. Same rule as the server's send.
    const groupOf = (field: TemplateField) => field.groupName || field.id;
    const radios = (sendTemplate?.fields ?? []).filter((field) => field.type === "RADIO");
    const controlledGroups = new Set(
      radios.filter((field) => resolved.controlledFieldIds.has(field.id)).map(groupOf),
    );
    for (const field of radios) {
      if (controlledGroups.has(groupOf(field))) resolved.controlledFieldIds.add(field.id);
    }
    return resolved;
  }, [sendChoiceList, sendChoices, sendTemplate]);
  /** Every field that goes out with these picks, for the page preview. */
  const sendPreviewFields = useMemo(() => {
    if (!sendTemplate) return [];
    const kept = new Set(sendResolved.keptPages);
    return sendTemplate.fields.filter(
      (field) => field.type !== "REDACTION" && kept.has(field.page) && !sendResolved.droppedFieldIds.has(field.id),
    );
  }, [sendTemplate, sendResolved]);
  /** The sender's blanks on the template being sent (role 0) that go out. */
  const sendSenderFields = useMemo(
    () => sendPreviewFields.filter((field) => field.recipientIndex === SENDER_ROLE),
    [sendPreviewFields],
  );
  /** Earlier contracts from the same template, whose blanks can be copied in. */
  const copyableEnvelopes = useMemo(
    () => (sendTemplateId ? envelopes.filter((envelope) => envelope.template?.id === sendTemplateId) : []),
    [envelopes, sendTemplateId],
  );
  /** What the title becomes when the sender leaves it empty: template + renter. */
  const defaultSendTitle = useMemo(() => {
    if (!sendTemplate) return "";
    const roles = sendTemplate.recipients ?? [];
    const renterIndex = roles.length ? roles.findIndex((role) => !role.email) : 0;
    const renter = recipients[renterIndex < 0 ? 0 : renterIndex]?.name.trim();
    return renter ? `${sendTemplate.name} - ${renter}` : sendTemplate.name;
  }, [sendTemplate, recipients]);

  /** The sender's current answer for one of their fields, defaults filled in. */
  function senderValueOf(field: Pick<TemplateField, "id" | "type" | "defaultValue">): FillValue {
    if (TICKABLE_TYPES.has(field.type)) {
      // A box a choice controls is the choice's to tick.
      if (sendResolved.controlledFieldIds.has(field.id)) {
        return { checked: sendResolved.checkedFieldIds.has(field.id) };
      }
      return { checked: senderInputs[field.id]?.checked ?? field.defaultValue === "true" };
    }
    return { value: senderInputs[field.id]?.value ?? field.defaultValue ?? "" };
  }

  function setSenderValue(field: FillField, input: FillValue) {
    if (sendMissing.has(field.id)) {
      setSendMissing((prev) => {
        const next = new Set(prev);
        next.delete(field.id);
        return next;
      });
    }
    setSenderInputs((prev) => {
      const next = { ...prev, [field.id]: input };
      // Picking one option of a radio group un-picks the others.
      if (field.type === "RADIO" && input.checked) {
        for (const other of sendSenderFields) {
          if (other.id !== field.id && other.type === "RADIO" && (other.groupName || other.id) === (field.groupName || field.id)) {
            next[other.id] = { checked: false };
          }
        }
      }
      return next;
    });
  }

  /** Required sender blanks still empty, in page order. */
  function missingSenderFields() {
    const out: TemplateField[] = [];
    const groups = new Map<string, { required: boolean; picked: boolean; first: TemplateField }>();
    for (const field of sendSenderFields) {
      // A choice decides these; the sender cannot be asked to tick them --
      // but an option a choice ticked does answer its radio group.
      if (sendResolved.controlledFieldIds.has(field.id)) {
        if (field.type === "RADIO") {
          const key = field.groupName || field.id;
          const group = groups.get(key) ?? { required: false, picked: false, first: field };
          group.required ||= field.required;
          group.picked ||= sendResolved.checkedFieldIds.has(field.id);
          groups.set(key, group);
        }
        continue;
      }
      if (field.type === "RADIO") {
        const key = field.groupName || field.id;
        const group = groups.get(key) ?? { required: false, picked: false, first: field };
        group.required ||= field.required;
        group.picked ||= senderValueOf(field).checked === true;
        groups.set(key, group);
        continue;
      }
      if (!field.required) continue;
      if (field.type === "CHECKBOX") {
        if (senderValueOf(field).checked !== true) out.push(field);
      } else if (!(senderValueOf(field).value ?? "").trim()) {
        out.push(field);
      }
    }
    for (const group of groups.values()) if (group.required && !group.picked) out.push(group.first);
    return out.sort((a, b) => a.page - b.page || a.y - b.y || a.x - b.x);
  }

  function focusSenderField(id: string) {
    const node = document.querySelector<HTMLElement>(`[data-sender-field="${id}"]`);
    node?.scrollIntoView({ behavior: "smooth", block: "center" });
    node?.focus({ preventScroll: true });
  }

  /** Copy the sender's blanks from an earlier contract of the same template. */
  async function copySenderValuesFrom(envelopeId: string) {
    setCopiedFrom(envelopeId);
    setSendResult(null);
    if (!envelopeId || !sendTemplate) return;
    setBusy("copy-values");
    setSendError(null);
    try {
      const res = await fetch(`/api/contracts/envelopes/${envelopeId}`);
      const data = await readJsonResponse<{
        envelope?: {
          title: string;
          values?: Array<{ fieldId: string; recipientId: string | null; value: string | null; checked: boolean | null }>;
          choiceSelections?: unknown;
        };
        error?: string;
      }>(res);
      if (!res.ok || !data.envelope) throw new Error(data.error || copy.loadEnvelopeFailed);
      // The earlier contract's version first: it decides which blanks there are.
      const picks = data.envelope.choiceSelections;
      if (picks && typeof picks === "object" && !Array.isArray(picks)) {
        const restored: Record<string, string> = {};
        for (const choice of sendChoiceList) {
          const pick = (picks as Record<string, unknown>)[choice.key];
          if (typeof pick === "string" && choice.options.some((option) => option.key === pick)) restored[choice.key] = pick;
        }
        setSendChoices(restored);
      }
      // Every sender field of the template, not only the ones the current
      // picks show: the restored picks may bring others back.
      const senderIds = new Set(
        sendTemplate.fields
          .filter((field) => field.recipientIndex === SENDER_ROLE && field.type !== "REDACTION")
          .map((field) => field.id),
      );
      const next: Record<string, FillValue> = {};
      for (const item of data.envelope.values ?? []) {
        // The sender's answers only: a signer's are theirs, not the next renter's.
        if (item.recipientId || !senderIds.has(item.fieldId)) continue;
        next[item.fieldId] = item.checked != null ? { checked: item.checked } : { value: item.value ?? "" };
      }
      setSenderInputs(next);
      setSendMissing(new Set());
      setSendResult({ ok: true, text: copy.copiedFromEnvelope(data.envelope.title, Object.keys(next).length) });
    } catch (err) {
      setSendError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  async function copySigningLink(token: string) {
    const url = `${window.location.origin}/sign/${token}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedToken(token);
      window.setTimeout(() => setCopiedToken((current) => (current === token ? null : current)), 2500);
    } catch {
      window.prompt(copy.copyLinkPrompt, url);
    }
  }

  async function sendEnvelope() {
    const roles = sendTemplate?.recipients ?? [];
    // Each row is a role's slot: its number goes with it, so leaving an
    // optional role out never shifts the next person onto its fields.
    const cleanedRecipients = recipients.map((item, index) => ({
      roleIndex: roles.length ? index + 1 : null,
      name: item.name.trim(),
      email: item.email.trim(),
      skip: Boolean(roles[index]?.optional) && (!item.include || (!item.name.trim() && !item.email.trim())),
    }));
    // Everything wrong is said at once, and the empty blanks are outlined on
    // the page: one round trip per mistake is how sending used to feel.
    const problems: string[] = [];
    if (!sendTemplateId) problems.push(copy.selectTemplateRequired);
    if (roles.length) {
      cleanedRecipients.forEach((row, index) => {
        if (row.skip) return;
        const role = roles[index]?.name ?? copy.nthSigner(index + 1);
        if (!row.name || !row.email) problems.push(copy.signerNameEmailRequired(role));
        else if (!isDraftEmail(row.email)) problems.push(copy.signerEmailInvalid(role));
      });
    } else if (cleanedRecipients.every((item) => !item.name || !isDraftEmail(item.email))) {
      problems.push(copy.atLeastOneSigner);
    }
    const missing = missingSenderFields();
    setSendMissing(new Set(missing.map((field) => field.id)));
    if (missing.length) problems.push(copy.senderBlanksMissing(missing.length));
    if (problems.length) {
      setSendError(problems.join(" "));
      if (missing.length) focusSenderField(missing[0].id);
      return;
    }
    const title = sendTitle.trim() || defaultSendTitle;
    setBusy("send");
    setError(null);
    setNotice(null);
    setSendError(null);
    setSendResult(null);
    try {
      const res = await fetch("/api/contracts/envelopes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          templateId: sendTemplateId,
          title,
          message: sendMessage,
          orderId: sendBookingId || null,
          recipients: roles.length
            ? cleanedRecipients
            : cleanedRecipients.filter((item) => item.name && isDraftEmail(item.email)),
          ...(sendChoiceList.length ? { choices: sendResolved.selections } : {}),
          senderValues: sendSenderFields.map((field) => {
            const current = senderValueOf(field);
            return TICKABLE_TYPES.has(field.type)
              ? { fieldId: field.id, checked: current.checked === true }
              : { fieldId: field.id, value: current.value ?? "" };
          }),
          ccEmails: sendCc.split(/[,;\s]+/).map((item) => item.trim()).filter(Boolean),
          expiresInDays: Number(sendExpiresDays) > 0 ? Number(sendExpiresDays) : null,
          reminderEveryDays: Number(sendReminderDays) > 0 ? Number(sendReminderDays) : null,
        }),
      });
      const data = await readJsonResponse<{ envelope: Envelope; emailFailures?: unknown[]; error?: string; fieldId?: string }>(res);
      if (!res.ok || !data.envelope) {
        if (data.fieldId) {
          setSendMissing(new Set([data.fieldId]));
          focusSenderField(data.fieldId);
        }
        throw new Error(data.error || copy.sendFailed);
      }
      setEnvelopes((prev) => [data.envelope, ...prev]);
      setSendTitle("");
      setSendMessage("");
      setSendCc("");
      setSenderInputs({});
      setSendChoices({});
      setSendMissing(new Set());
      setCopiedFrom("");
      setRecipients(sendTemplate ? recipientsForTemplate(sendTemplate, null) : [{ name: "", email: "", include: true }]);
      // Said beside the button that was pressed, not at the top of a page
      // the sender has scrolled two screens past.
      setSendResult(
        data.emailFailures?.length
          ? {
              ok: false,
              text: copy.sentWithEmailFailures(data.emailFailures.length),
            }
          : { ok: true, text: copy.sent },
      );
    } catch (err) {
      setSendError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  async function deleteEnvelopeDocument(envelope: Envelope) {
    const ok = window.confirm(copy.confirmDeleteCompleted(envelope.title));
    if (!ok) return;
    setBusy(`delete-envelope-${envelope.id}`);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/contracts/envelopes/${envelope.id}`, {
        method: "DELETE",
      });
      const data = await readJsonResponse<{ error?: string }>(res);
      if (!res.ok) throw new Error(data.error || copy.deleteHistoryFailed);
      setEnvelopes((prev) => prev.filter((item) => item.id !== envelope.id));
      setNotice(copy.historyDeleted);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  async function resendEnvelopeInvitation(envelope: Envelope) {
    setBusy(`resend-envelope-${envelope.id}`);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/contracts/envelopes/${envelope.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "resend" }),
      });
      const data = await readJsonResponse<{ error?: string; to?: string }>(res);
      if (!res.ok) throw new Error(data.error || copy.resendFailed);
      setNotice(copy.resent(String(data.to)));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  function fillFromBooking(value: string) {
    setSendBookingId(value);
    const booking = bookings.find((item) => item.id === value);
    if (!booking) return;
    setSendTitle(
      `${booking.property.nickname || booking.property.name} · ${booking.guestName || "Guest"} rental contract`,
    );
    // The renter goes to the role nobody preset an address for (the
    // renter's), not blindly to signer 1 -- which is often the operator.
    setRecipients((current) => applyBookingGuest(current, sendTemplate, booking));
  }

  function selectSendTemplate(templateId: string) {
    setSendTemplateId(templateId);
    setSenderInputs({});
    setSendChoices({});
    setSendMissing(new Set());
    setCopiedFrom("");
    setSendError(null);
    setSendResult(null);
    const template = templates.find((item) => item.id === templateId);
    if (!template?.recipients?.length) {
      setRecipients((current) =>
        current.length ? current.map((row) => ({ ...row, include: true })) : [{ name: "", email: "", include: true }],
      );
      return;
    }
    // The template decides HOW MANY signers there are and what they are
    // called. Rows are rebuilt from the roles' defaults and the order's
    // renter, so a renter typed into slot 1 cannot end up in the operator's role.
    const booking = bookings.find((item) => item.id === sendBookingId) ?? null;
    setRecipients(recipientsForTemplate(template, booking));
  }

  if (mode === "manage") {
    return (
      <div className="max-w-7xl space-y-5 p-3 max-sm:space-y-3 max-sm:px-0 max-sm:py-0 sm:p-6">
        <h1 className="sr-only">{copy.pageTitle}</h1>
        {/* Phone: two segments, and sending opens as its own view (mobile design 2026-12). */}
        {phoneView === "send" ? (
          <div className="flex min-h-11 items-center gap-1 sm:hidden">
            <button
              type="button"
              onClick={() => setPhoneView("sent")}
              className="tap-compact -ml-1 flex min-h-11 items-center gap-0.5 pr-2 text-[15px] text-[color:var(--ink-soft)]"
            >
              <ChevronLeft className="size-5" aria-hidden />
              {phoneCopy.contractsSent}
            </button>
            <span className="text-[17px] font-semibold text-[color:var(--ink)]">{phoneCopy.contractsSend}</span>
          </div>
        ) : (
          <div className="space-y-2.5 sm:hidden">
            <div
              role="tablist"
              className="grid grid-cols-2 gap-1 rounded-[10px] bg-[var(--surface-muted)] p-1"
            >
              {(["sent", "templates"] as const).map((view) => (
                <button
                  key={view}
                  type="button"
                  role="tab"
                  aria-selected={phoneView === view}
                  onClick={() => setPhoneView(view)}
                  className={`flex h-9 items-center justify-center rounded-lg text-[14px] font-medium ${
                    phoneView === view
                      ? "bg-[var(--surface)] text-[color:var(--ink)] shadow-sm"
                      : "text-[color:var(--ink-soft)]"
                  }`}
                >
                  {view === "sent" ? phoneCopy.contractsSent : phoneCopy.contractsTemplates}
                </button>
              ))}
            </div>
            {phoneView === "sent" ? (
              <button
                type="button"
                onClick={() => setPhoneView("send")}
                className="btn-primary flex min-h-11 w-full items-center justify-center text-[15px]"
              >
                {phoneCopy.contractsSend}
              </button>
            ) : (
              <Link
                href="/contracts/templates/new"
                className="btn-primary flex min-h-11 w-full items-center justify-center text-[15px]"
              >
                {copy.createTemplate}
              </Link>
            )}
          </div>
        )}
        <div className="flex justify-end max-sm:hidden">
          <Link href="/contracts/templates/new" className="btn-primary text-center">
            {copy.createTemplate}
          </Link>
        </div>

        {error && <div className="rounded-lg border border-[color:var(--bad-fg)]/30 bg-[var(--bad-bg)] p-3 text-sm text-[color:var(--bad-fg)]">{error}</div>}
        {notice && <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-700">{notice}</div>}

        <section className={`card p-4 max-sm:p-3.5 ${phoneView === "templates" ? "" : "max-sm:hidden"}`}>
          <h2 className="text-lg font-semibold max-sm:hidden">{copy.templatesHeading}</h2>
          <div className="mt-3 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {templates.length === 0 ? (
              <div className="rounded-lg border border-dashed border-[var(--line-strong)] p-4 text-sm text-[var(--ink-soft)]">
                {copy.noTemplatesHint}
              </div>
            ) : templates.map((template) => (
              <div key={template.id} className="rounded-lg border border-[var(--line)] p-3 text-sm dark:border-neutral-800">
                <div className="font-semibold">{template.name}</div>
                <div className="mt-1 text-xs text-[var(--ink-soft)]">
                  {copy.templateSummary(template.pageCount, template.fields.length, template.recipients?.length || 0)}
                </div>
                {template.recipients?.length ? (
                  <div className="mt-2 space-y-1 text-xs text-[var(--ink-soft)]">
                    {template.recipients.map((recipient) => (
                      <div key={`${template.id}-${recipient.signingOrder}`}>
                        {recipient.signingOrder}. {recipient.name} · {recipient.email}
                      </div>
                    ))}
                  </div>
                ) : null}
                <div className="mt-3 flex flex-wrap gap-2">
                  <Link className="btn-secondary text-xs" href={`/contracts/templates/${template.id}`}>
                    {copy.editTemplate}
                  </Link>
                  <a className="btn-secondary text-xs" href={template.pdfUrl} target="_blank" rel="noreferrer">
                    {copy.viewPdf}
                  </a>
                  <button
                    type="button"
                    className="text-xs font-semibold text-[color:var(--bad-fg)] disabled:opacity-50"
                    disabled={busy === `delete-template-${template.id}`}
                    onClick={() => deleteTemplate(template)}
                  >
                    {busy === `delete-template-${template.id}` ? copy.deleting : copy.deleteTemplate}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className={`card p-4 max-sm:p-3.5 ${phoneView === "send" ? "" : "max-sm:hidden"}`}>
          <h2 className="text-lg font-semibold max-sm:text-[13px] max-sm:font-normal max-sm:text-[color:var(--ink-soft)]">{copy.sendHeading}</h2>
          <div className="mt-3 grid gap-3 max-sm:gap-4 lg:grid-cols-2">
            {/* The order comes first because it fills in the rest: the
                renter, the title, and where the signed PDF is filed. */}
            <label className="block text-sm">
              <span className="font-medium">{copy.stepBooking}</span>
              <select className="input mt-1" value={sendBookingId} onChange={(e) => fillFromBooking(e.target.value)}>
                <option value="">{copy.noBooking}</option>
                {bookings.map((booking) => (
                  <option key={booking.id} value={booking.id}>
                    {booking.property.nickname || booking.property.name} · {booking.guestName || "Guest"} · {formatDate(booking.checkIn)}
                  </option>
                ))}
              </select>
              <span className="mt-1 block text-xs text-[var(--ink-soft)]">
                {copy.bookingHint}
              </span>
            </label>
            <label className="block text-sm">
              <span className="font-medium">{copy.stepTemplate}</span>
              <select className="input mt-1" value={sendTemplateId} onChange={(e) => selectSendTemplate(e.target.value)}>
                <option value="">{copy.selectTemplate}</option>
                {templates.map((template) => (
                  <option key={template.id} value={template.id}>{template.name}</option>
                ))}
              </select>
            </label>
            <label className="block text-sm lg:col-span-2">
              <span className="font-medium">{copy.stepTitle}</span>
              <input className="input mt-1" value={sendTitle} onChange={(e) => setSendTitle(e.target.value)} placeholder={defaultSendTitle ? copy.titlePlaceholderDefault(defaultSendTitle) : copy.titlePlaceholderExample} />
            </label>
            <label className="block text-sm lg:col-span-2">
              <span className="font-medium">{copy.stepMessage}</span>
              <textarea className="input mt-1 min-h-20" value={sendMessage} onChange={(e) => setSendMessage(e.target.value)} placeholder={copy.messagePlaceholder} />
            </label>
          </div>
          {sendTemplate && sendChoiceList.length > 0 && (
            <div className="mt-4 space-y-3 rounded-lg border border-[var(--line)] p-3 dark:border-neutral-800">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-medium">{copy.sendChoicesHeading}</div>
                <div className="text-sm text-[var(--ink-soft)]">
                  {copy.pagesOut(sendResolved.keptPages.length, sendTemplate.pageCount)}
                </div>
              </div>
              {sendChoiceList.map((choice) => (
                <div key={choice.key} className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="min-w-24 text-[var(--ink-mid)]">{choice.label}</span>
                  <div
                    className="inline-flex flex-wrap overflow-hidden rounded-lg border border-[var(--line-strong)]"
                    role="radiogroup"
                    aria-label={choice.label}
                  >
                    {choice.options.map((option) => {
                      const on = sendResolved.selections[choice.key] === option.key;
                      return (
                        <button
                          key={option.key}
                          type="button"
                          role="radio"
                          aria-checked={on}
                          className={`px-3 py-1.5 text-sm ${
                            on ? "bg-[var(--ink)] text-[var(--surface)]" : "hover:bg-[var(--surface-muted)]"
                          }`}
                          onClick={() => {
                            setSendChoices((prev) => ({ ...prev, [choice.key]: option.key }));
                            setSendMissing(new Set());
                          }}
                        >
                          {option.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
          <div className="mt-4 space-y-2">
            <div className="font-medium">{copy.stepSigners}</div>
            {recipients.map((recipient, index) => {
              const role = sendTemplate?.recipients?.[index];
              const left = Boolean(role?.optional) && !recipient.include;
              return (
                <div key={index} className="grid gap-2 sm:grid-cols-[110px_1fr_1fr_auto]">
                  {/* The role the template defined for this slot, so each row
                      reads "2 · 租客" rather than "第 2 位". */}
                  <div className="flex items-center text-sm text-[var(--ink-soft)]">
                    {role ? `${index + 1} · ${role.name}` : copy.nthSigner(index + 1)}
                  </div>
                  <input className="input" disabled={left} value={recipient.name} onChange={(e) => updateRecipient(index, { name: e.target.value })} placeholder={copy.namePlaceholder} />
                  <input className="input" disabled={left} value={recipient.email} onChange={(e) => updateRecipient(index, { email: e.target.value })} placeholder="Email" />
                  {role ? (
                    role.optional ? (
                      <label className="flex items-center gap-1.5 text-xs text-[var(--ink-mid)]">
                        <input type="checkbox" checked={!recipient.include} onChange={(e) => updateRecipient(index, { include: !e.target.checked })} />
                        {copy.notNeededThisTime}
                      </label>
                    ) : (
                      <span />
                    )
                  ) : (
                    <button type="button" className="btn-secondary text-sm" onClick={() => setRecipients((prev) => prev.filter((_, i) => i !== index))} disabled={recipients.length === 1}>
                      {copy.delete}
                    </button>
                  )}
                </div>
              );
            })}
            {!sendTemplate?.recipients?.length && (
              <button type="button" className="btn-secondary text-sm" onClick={() => setRecipients((prev) => [...prev, { name: "", email: "", include: true }])}>
                {copy.addSigner}
              </button>
            )}
          </div>
          {sendTemplate && sendSenderFields.length > 0 && (
            <div className="mt-5 space-y-2">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <div className="font-medium">{copy.stepSenderFill}</div>
                  <p className="text-xs text-[var(--ink-soft)]">
                    {copy.senderFillHint}
                  </p>
                </div>
                {copyableEnvelopes.length > 0 && (
                  <label className="block text-sm">
                    <span className="text-xs text-[var(--ink-soft)]">{copy.copyFromEarlier}</span>
                    <select
                      className="input mt-1 py-1 text-sm"
                      value={copiedFrom}
                      disabled={busy === "copy-values"}
                      onChange={(event) => void copySenderValuesFrom(event.target.value)}
                    >
                      <option value="">{copy.selectEarlier}</option>
                      {copyableEnvelopes.slice(0, 30).map((envelope) => (
                        <option key={envelope.id} value={envelope.id}>
                          {envelope.title} · {formatDate(envelope.createdAt)}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </div>
              <SenderDocumentFill
                pdfUrl={sendTemplate.pdfUrl}
                pageSizes={defaultPageSizes(sendTemplate)}
                fields={sendPreviewFields}
                keptPages={sendResolved.keptPages}
                controlledIds={sendResolved.controlledFieldIds}
                controlledLabel={copy.controlledByChoice}
                roleNames={["", ...(sendTemplate.recipients ?? []).map((role) => role.name)]}
                valueOf={(field) => senderValueOf(field as TemplateField)}
                onChange={setSenderValue}
                missingIds={sendMissing}
                pageLabel={copy.pageN}
                fillsHereLabel={copy.fillsHere}
              />
            </div>
          )}
          <details className="mt-5 rounded-lg border border-[var(--line)] p-3 text-sm dark:border-neutral-800">
            <summary className="cursor-pointer font-medium">{copy.optionsSummary(sendTemplate && sendSenderFields.length > 0 ? "7" : "6")}</summary>
            <div className="mt-3 grid gap-3 sm:grid-cols-3">
              <label className="block">
                <span className="text-xs text-[var(--ink-soft)]">{copy.ccLabel}</span>
                <input className="input mt-1" value={sendCc} onChange={(e) => setSendCc(e.target.value)} placeholder="a@example.com, b@example.com" />
              </label>
              <label className="block">
                <span className="text-xs text-[var(--ink-soft)]">{copy.expiresLabel}</span>
                <input className="input mt-1" type="number" min={1} max={365} value={sendExpiresDays} onChange={(e) => setSendExpiresDays(e.target.value)} placeholder={copy.expiresPlaceholder} />
              </label>
              <label className="block">
                <span className="text-xs text-[var(--ink-soft)]">{copy.reminderLabel}</span>
                <input className="input mt-1" type="number" min={1} max={30} value={sendReminderDays} onChange={(e) => setSendReminderDays(e.target.value)} placeholder={copy.reminderPlaceholder} />
              </label>
            </div>
          </details>
          {sendError && (
            <div className="mt-4 rounded-lg border border-[color:var(--bad-fg)]/30 bg-[var(--bad-bg)] p-3 text-sm text-[color:var(--bad-fg)]">
              {sendError}
            </div>
          )}
          <button type="button" className="btn-primary mt-4" disabled={busy === "send"} onClick={sendEnvelope}>
            <BusyLabel busy={busy === "send"} idle={copy.sendButton} working={copy.sending} />
          </button>
          {sendResult && (
            <div
              className={`mt-3 rounded-lg border p-3 text-sm ${
                sendResult.ok
                  ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                  : "border-amber-200 bg-amber-50 text-amber-900"
              }`}
            >
              {sendResult.text}
            </div>
          )}
        </section>

        <section className={`card p-4 max-sm:p-3.5 ${phoneView === "sent" ? "" : "max-sm:hidden"}`}>
          <h2 className="text-lg font-semibold max-sm:text-[15px]">{copy.envelopesHeading}</h2>
          {/* Phone: each row reads as a stacked card instead of a wide table. */}
          <div className="mt-3 overflow-x-auto max-sm:mt-1 max-sm:overflow-visible">
            <table className="min-w-full text-sm max-sm:block max-sm:[&_tbody]:block max-sm:[&_td]:block max-sm:[&_td]:py-0.5 max-sm:[&_tr]:block max-sm:[&_tr]:py-2.5">
              <thead className="text-left text-[var(--ink-soft)] max-sm:hidden">
                <tr className="border-b">
                  <th className="py-2 pr-4">{copy.columnContract}</th>
                  <th className="py-2 pr-4">{copy.columnStatus}</th>
                  <th className="py-2 pr-4">{copy.columnSigners}</th>
                  <th className="py-2 pr-4">{copy.columnCreated}</th>
                  <th className="py-2 pr-4">{copy.columnFile}</th>
                </tr>
              </thead>
              <tbody>
                {envelopes.map((envelope) => (
                  <tr key={envelope.id} className="border-b border-[var(--line)] dark:border-neutral-800">
                    <td className="py-2 pr-4">
                      <div className="font-medium">{envelope.title}</div>
                      <div className="text-xs text-[var(--ink-soft)]">{envelope.template?.name}</div>
                    </td>
                    <td className="py-2 pr-4">{(copy.envelopeStatus as Record<string, string>)[envelope.status] ?? envelope.status}</td>
                    <td className="py-2 pr-4">
                      {envelope.recipients.map((recipient) => {
                        const open = envelope.status === "SENT" || envelope.status === "PARTIALLY_SIGNED";
                        const waitingOn = open
                          ? envelope.recipients.find((item) => item.status !== "SIGNED" && item.status !== "DECLINED")
                          : undefined;
                        return (
                          <div key={recipient.id} className="flex flex-wrap items-center gap-x-2 text-xs">
                            <span>
                              {recipient.signingOrder}. {recipient.name} · {(copy.recipientStatus as Record<string, string>)[recipient.status] ?? recipient.status}
                            </span>
                            {waitingOn?.id === recipient.id && userEmail && recipient.email.toLowerCase() === userEmail.toLowerCase() && (
                              // Your own turn is a click here, not a trip to your inbox.
                              <a className="font-semibold text-[color:var(--brand)] hover:underline" href={`/sign/${recipient.token}`} target="_blank" rel="noreferrer">
                                {copy.signNow}
                              </a>
                            )}
                            {waitingOn?.id === recipient.id && (
                              // Plenty of renters answer WeChat or WhatsApp sooner than email.
                              <button
                                type="button"
                                className="text-[color:var(--brand)] hover:underline"
                                onClick={() => void copySigningLink(recipient.token)}
                              >
                                {copiedToken === recipient.token ? copy.copied : copy.copySignLink}
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </td>
                    <td className="py-2 pr-4">{formatDate(envelope.createdAt)}</td>
                    <td className="py-2 pr-4">
                      {envelope.signedPdfUrl ? (
                        <div className="flex flex-wrap gap-2">
                          <a className="text-[color:var(--brand)] hover:underline" href={envelope.signedPdfUrl} target="_blank" rel="noreferrer">
                            {copy.downloadSignedPdf}
                          </a>
                          <button
                            type="button"
                            className="text-[color:var(--bad-fg)] hover:underline disabled:opacity-50"
                            disabled={busy === `delete-envelope-${envelope.id}`}
                            onClick={() => deleteEnvelopeDocument(envelope)}
                          >
                            {busy === `delete-envelope-${envelope.id}` ? copy.deleting : copy.delete}
                          </button>
                        </div>
                      ) : envelope.status === "SENT" || envelope.status === "PARTIALLY_SIGNED" ? (
                        <button
                          type="button"
                          className="text-[color:var(--brand)] hover:underline disabled:opacity-50"
                          disabled={busy === `resend-envelope-${envelope.id}`}
                          onClick={() => resendEnvelopeInvitation(envelope)}
                        >
                          {busy === `resend-envelope-${envelope.id}` ? copy.sending : copy.resendInvite}
                        </button>
                      ) : (
                        <span className="text-[var(--ink-soft)]">{copy.incomplete}</span>
                      )}
                    </td>
                  </tr>
                ))}
                {envelopes.length === 0 && (
                  <tr>
                    <td className="py-8 text-center text-[var(--ink-soft)]" colSpan={5}>{copy.noEnvelopes}</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className={`card p-4 max-sm:p-3.5 ${phoneView === "sent" ? "" : "max-sm:hidden"}`}>
          <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 className="text-lg font-semibold max-sm:text-[15px]">{copy.historyHeading}</h2>
              <p className="text-sm text-[var(--ink-soft)]">{copy.historyIntro}</p>
            </div>
            <div className="text-sm text-[var(--ink-soft)]">{copy.historyCount(completedEnvelopes.length)}</div>
          </div>
          <div className="mt-3 grid gap-3 lg:grid-cols-2">
            {completedEnvelopes.map((envelope) => (
              <div key={envelope.id} className="rounded-lg border border-[var(--line)] p-3 text-sm dark:border-neutral-800">
                <div className="font-semibold">{envelope.title}</div>
                <div className="mt-1 text-xs text-[var(--ink-soft)]">
                  {envelope.template?.name} · {copy.completedOn(formatDate(envelope.completedAt || envelope.createdAt))}
                </div>
                <div className="mt-2 flex flex-wrap gap-1 text-xs text-[var(--ink-soft)]">
                  {envelope.recipients.map((recipient) => (
                    <span key={recipient.id} className="rounded-full bg-[var(--surface-muted)] px-2 py-1 dark:bg-neutral-800">
                      {recipient.signingOrder}. {recipient.name}
                    </span>
                  ))}
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <a className="btn-secondary text-xs" href={envelope.signedPdfUrl || "#"} target="_blank" rel="noreferrer">
                    {copy.downloadPdf}
                  </a>
                  <button
                    type="button"
                    className="btn-secondary text-xs text-[color:var(--bad-fg)] disabled:opacity-50"
                    disabled={busy === `delete-envelope-${envelope.id}`}
                    onClick={() => deleteEnvelopeDocument(envelope)}
                  >
                    {busy === `delete-envelope-${envelope.id}` ? copy.deleting : copy.deleteFile}
                  </button>
                </div>
              </div>
            ))}
            {completedEnvelopes.length === 0 && (
              <div className="rounded-lg border border-dashed border-[var(--line-strong)] p-4 text-sm text-[var(--ink-soft)] dark:border-neutral-700">
                {copy.noCompleted}
              </div>
            )}
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className={`${isEditMode ? "w-full max-w-none" : "max-w-7xl"} space-y-5 p-3 sm:p-6`}>
      <h1 className="sr-only">{isEditMode ? copy.editTemplateTitle : copy.createTemplateTitle}</h1>
      <div className="flex justify-end">
        <Link href="/contracts" className="btn-secondary text-center">
          {copy.backToContracts}
        </Link>
      </div>

      {error && <div className="rounded-lg border border-[color:var(--bad-fg)]/30 bg-[var(--bad-bg)] p-3 text-sm text-[color:var(--bad-fg)]">{error}</div>}
      {notice && <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-700">{notice}</div>}

      <section className="card p-4">
        <div className={isEditMode ? "grid gap-4" : "grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(320px,420px)]"}>
          <div>
            <h2 className="text-lg font-semibold">{isEditMode ? copy.currentTemplateHeading : copy.templateHeading}</h2>
            <p className="text-sm text-[var(--ink-soft)] dark:text-[var(--ink-soft)]">
              {isEditMode ? copy.editIntro : copy.createIntro}
            </p>
            {isEditMode && selectedTemplate ? (
              <div className="mt-3 grid gap-3 rounded-lg border border-[var(--line)] p-3 text-sm dark:border-neutral-800">
                <div>
                  <div className="font-semibold">{selectedTemplate.name}</div>
                  <div className="mt-1 text-[var(--ink-soft)]">
                    {copy.templateSummary(selectedTemplate.pageCount, fields.length, templateRecipients.length)}
                  </div>
                  <a className="mt-3 inline-flex text-[color:var(--brand)] hover:underline" href={selectedTemplate.pdfUrl} target="_blank" rel="noreferrer">
                    {copy.openCurrentPdf}
                  </a>
                </div>
                <div className="rounded-lg border border-dashed border-[var(--line-strong)] p-3 dark:border-neutral-700">
                  <div className="font-medium">{copy.appendHeading}</div>
                  <p className="mt-1 text-xs text-[var(--ink-soft)]">
                    {copy.appendHint}
                  </p>
                  <div className="mt-2 grid gap-2 sm:grid-cols-[1fr_auto]">
                    <input
                      className="input"
                      type="file"
                      accept="application/pdf,.pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,.docx"
                      onChange={(event) => setAppendFile(event.target.files?.[0] || null)}
                    />
                    <button
                      type="button"
                      className="btn-secondary text-sm"
                      disabled={!appendFile || busy === "append-document"}
                      onClick={appendTemplateDocument}
                    >
                      <BusyLabel busy={busy === "append-document"} idle={copy.appendButton} working={copy.appending} />
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <label className="block text-sm">
                    <span className="font-medium">{copy.templateName}</span>
                    <input className="input mt-1" value={uploadName} onChange={(e) => setUploadName(e.target.value)} placeholder={copy.templateNamePlaceholder} />
                  </label>
                  <label className="block text-sm">
                    <span className="font-medium">{copy.fileLabel}</span>
                    <input
                      className="input mt-1"
                      type="file"
                      accept="application/pdf,.pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,.docx"
                      onChange={(e) => setTemplateFile(e.target.files?.[0] || null)}
                    />
                  </label>
                  <label className="block text-sm sm:col-span-2">
                    <span className="font-medium">{copy.notes}</span>
                    <input className="input mt-1" value={uploadDescription} onChange={(e) => setUploadDescription(e.target.value)} placeholder={copy.optional} />
                  </label>
                </div>
                <button type="button" className="btn-primary mt-3" disabled={busy === "upload"} onClick={createTemplate}>
                  <BusyLabel busy={busy === "upload"} idle={copy.uploadCreate} working={copy.uploading} />
                </button>

                <div className="mt-4 rounded-lg border border-dashed border-[var(--line-strong)] p-3 dark:border-neutral-700">
                  <div className="font-medium">{copy.docusignHeading}</div>
                  <p className="mt-1 text-xs text-[var(--ink-soft)]">{copy.docusignHint}</p>
                  <div className="mt-2 grid gap-3 sm:grid-cols-2">
                    <label className="block text-sm">
                      <span className="font-medium">{copy.docusignFiles}</span>
                      <input
                        className="input mt-1"
                        type="file"
                        multiple
                        accept="application/json,.json"
                        onChange={(e) => setDocusignFiles(Array.from(e.target.files ?? []))}
                      />
                      {docusignFiles.length > 1 && (
                        <span className="mt-1 block text-xs text-[var(--ink-soft)]">
                          {copy.docusignFilesChosen(docusignFiles.length)}
                        </span>
                      )}
                    </label>
                    <label className="block text-sm">
                      <span className="font-medium">{copy.docusignName}</span>
                      <input
                        className="input mt-1"
                        value={docusignName}
                        onChange={(e) => setDocusignName(e.target.value)}
                        placeholder={copy.docusignNamePlaceholder}
                      />
                    </label>
                  </div>
                  <button
                    type="button"
                    className="btn-secondary mt-3"
                    disabled={busy === "docusign" || docusignFiles.length === 0}
                    onClick={() => void importDocusign()}
                  >
                    <BusyLabel busy={busy === "docusign"} idle={copy.docusignButton} working={copy.docusignImporting} />
                  </button>
                  {busy === "docusign" && (
                    <ol className="mt-3 space-y-1 text-sm">
                      {[copy.docusignStepRead, copy.docusignStepUpload, copy.docusignStepCreate, copy.docusignStepFields].map(
                        (label, index) => (
                          <li
                            key={label}
                            className={
                              index < docusignStep
                                ? "text-emerald-700"
                                : index === docusignStep
                                  ? "font-semibold text-[var(--ink)]"
                                  : "text-[var(--ink-soft)]"
                            }
                          >
                            {index < docusignStep ? "✓" : index === docusignStep ? "…" : "·"} {label}
                          </li>
                        ),
                      )}
                    </ol>
                  )}
                </div>
              </>
            )}
          </div>
          {!isEditMode && <div className="rounded-lg border border-[var(--line)] p-3 dark:border-neutral-800">
            <div className="mb-2 text-sm font-medium">{copy.existingTemplates}</div>
            <div className="max-h-52 space-y-2 overflow-auto">
              {templates.length === 0 ? (
                <div className="text-sm text-[var(--ink-soft)]">{copy.noTemplates}</div>
              ) : templates.map((template) => (
                <div
                  key={template.id}
                  className={`rounded-lg border p-2 text-sm ${
                    template.id === selectedTemplateId
                      ? "border-neutral-900 bg-[var(--surface-muted)] dark:border-[var(--line)] dark:bg-neutral-800"
                      : "border-[var(--line)] hover:bg-[var(--surface-muted)] dark:border-neutral-800 dark:hover:bg-neutral-800"
                  }`}
                >
                  <button
                    type="button"
                    className="w-full text-left"
                    onClick={() => {
                      const nextRecipients = template.recipients?.length
                        ? template.recipients.map((recipient: TemplateRecipient) => ({
                            name: recipient.name,
                            email: recipient.email,
                            optional: recipient.optional === true,
                          }))
                        : [{ name: "", email: "" }];
                      setSelectedTemplateId(template.id);
                      setSendTemplateId(template.id);
                      setFields(template.fields || []);
                      setEditableContent(template.editableContent || "");
                      setSelectedFieldId(null);
                      setTemplateRecipients(nextRecipients);
                      syncSavedTemplateSnapshots(template, nextRecipients);
                    }}
                  >
                    <div className="font-medium">{template.name}</div>
                    <div className="text-xs text-[var(--ink-soft)]">
                      {copy.templatePagesFields(template.pageCount, template.fields.length)}
                    </div>
                  </button>
                  <button
                    type="button"
                    className="mt-2 text-xs font-semibold text-[color:var(--bad-fg)] disabled:opacity-50"
                    disabled={busy === `delete-template-${template.id}`}
                    onClick={() => deleteTemplate(template)}
                  >
                    {busy === `delete-template-${template.id}` ? copy.deleting : copy.deleteTemplate}
                  </button>
                </div>
              ))}
            </div>
          </div>}
        </div>
      </section>

      <section className="card p-4">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-lg font-semibold">{copy.rolesHeading}</h2>
          {isEditMode && recipientSaveStatus !== "idle" && (
            <span className={`text-xs ${recipientSaveStatus === "error" ? "text-[color:var(--bad-fg)]" : "text-[var(--ink-soft)] dark:text-[var(--ink-soft)]"}`}>
              {recipientSaveStatus === "saving" ? copy.rolesSaving : recipientSaveStatus === "saved" ? copy.rolesSaved : copy.rolesSaveError}
            </span>
          )}
        </div>
        <p className="text-sm text-[var(--ink-soft)] dark:text-[var(--ink-soft)]">
          {copy.rolesIntroBefore}<strong>{copy.rolesIntroStrong}</strong>{copy.rolesIntroAfter}
        </p>
        <div className="mt-3 space-y-2">
          {templateRecipients.map((recipient, index) => (
            <div key={index} className="grid gap-2 rounded-lg border border-[var(--line)] p-2 sm:grid-cols-[90px_1fr_1fr_auto_auto] dark:border-neutral-800">
              <div className="flex items-center text-sm font-medium text-[var(--ink-mid)] dark:text-neutral-300">
                {copy.nthSigner(index + 1)}
              </div>
              <input
                className="input"
                value={recipient.name}
                onChange={(event) => updateTemplateRecipient(index, { name: event.target.value })}
                placeholder={copy.rolePlaceholder}
              />
              <input
                className="input"
                value={recipient.email}
                onChange={(event) => updateTemplateRecipient(index, { email: event.target.value })}
                placeholder={copy.defaultEmailPlaceholder}
              />
              <label className="flex items-center gap-1.5 text-xs text-[var(--ink-mid)]">
                <input
                  type="checkbox"
                  checked={recipient.optional === true}
                  onChange={(event) => updateTemplateRecipient(index, { optional: event.target.checked })}
                />
                {copy.optionalRole}
              </label>
              <div className="flex gap-2">
                <button type="button" className="btn-secondary px-3 text-xs" disabled={index === 0} onClick={() => moveTemplateRecipient(index, -1)}>
                  {copy.moveUp}
                </button>
                <button type="button" className="btn-secondary px-3 text-xs" disabled={index === templateRecipients.length - 1} onClick={() => moveTemplateRecipient(index, 1)}>
                  {copy.moveDown}
                </button>
                <button type="button" className="btn-secondary px-3 text-xs" disabled={templateRecipients.length === 1} onClick={() => deleteTemplateRecipient(index)}>
                  {copy.delete}
                </button>
              </div>
            </div>
          ))}
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className="btn-secondary text-sm" onClick={addTemplateRecipient}>
              {copy.addRole}
            </button>
            {isEditMode && (
              <button
                type="button"
                className="btn-primary text-sm"
                disabled={recipientSaveStatus === "saving" || !canSaveDraftRecipients(templateRecipients)}
                onClick={saveTemplateRecipientsNow}
              >
                {recipientSaveStatus === "saving" ? copy.saving : copy.saveRoles}
              </button>
            )}
          </div>
        </div>
      </section>

      {selectedTemplate?.sourceType === "WORD" && (
        <section className="card p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <h2 className="text-lg font-semibold">{copy.wordHeading}</h2>
              <p className="text-sm text-[var(--ink-soft)] dark:text-[var(--ink-soft)]">
                {copy.wordIntro}
              </p>
            </div>
            {selectedTemplate.sourceUrl && (
              <a className="btn-secondary text-sm" href={selectedTemplate.sourceUrl} target="_blank" rel="noreferrer">
                {copy.openOriginalWord}
              </a>
            )}
          </div>
          <textarea
            className="input mt-3 min-h-72 font-mono text-sm leading-6"
            value={editableContent}
            onChange={(event) => setEditableContent(event.target.value)}
            placeholder={copy.wordPlaceholder}
          />
          <div className="mt-3 flex items-center justify-between gap-3">
            <div className="text-xs text-[var(--ink-soft)]">
              {copy.wordNote}
            </div>
            <button type="button" className="btn-primary" disabled={busy === "editable-content"} onClick={saveEditableContent}>
              <BusyLabel busy={busy === "editable-content"} idle={copy.saveWord} working={copy.generating} />
            </button>
          </div>
        </section>
      )}

      <section className="card p-4">
        <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-semibold">{copy.fieldEditorHeading(selectedTemplate?.sourceType === "WORD" ? "4" : "3")}</h2>
            <p className="text-sm text-[var(--ink-soft)] dark:text-[var(--ink-soft)]">
              {copy.fieldEditorIntro}
            </p>
          </div>
          {selectedTemplate && (
            <a className="btn-secondary text-sm" href={selectedTemplate.pdfUrl} target="_blank" rel="noreferrer">
              {copy.openOriginalPdf}
            </a>
          )}
        </div>
        {!selectedTemplate ? (
          <div className="rounded-lg border border-dashed border-[var(--line-strong)] p-8 text-center text-[var(--ink-soft)]">
            {copy.noTemplateSelected}
          </div>
        ) : (
          <div className="grid gap-4">
            <div className="order-2 max-h-[calc(100vh-220px)] min-h-[70vh] overflow-auto rounded-lg bg-[var(--surface-muted)] p-3 dark:bg-neutral-950">
              <div className="sticky top-0 z-10 mb-3 flex flex-wrap items-center gap-2 rounded-lg bg-[var(--surface)] p-2 text-sm backdrop-blur dark:bg-[var(--ink)]/90">
                <span className="font-medium text-[var(--ink-mid)] dark:text-neutral-200">{copy.pdfZoom}</span>
                <button
                  type="button"
                  className="btn-secondary px-3 py-1 text-xs"
                  onClick={() => setPdfZoom((value) => clampPdfZoom(value - 0.25))}
                >
                  {copy.zoomOut}
                </button>
                <select
                  className="input w-28 py-1 text-sm"
                  value={pdfZoom.toString()}
                  onChange={(event) => setPdfZoom(clampPdfZoom(Number(event.target.value)))}
                >
                  {PDF_ZOOM_OPTIONS.map((zoom) => (
                    <option key={zoom} value={zoom.toString()}>
                      {Math.round(zoom * 100)}%
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="btn-secondary px-3 py-1 text-xs"
                  onClick={() => setPdfZoom((value) => clampPdfZoom(value + 0.25))}
                >
                  {copy.zoomIn}
                </button>
              </div>
              <div className="space-y-4">
                {pageSizes.map((page) => (
                  <div
                    key={page.page}
                    className="mx-auto"
                    style={{
                      width: `${Math.round(pdfZoom * 100)}%`,
                      minWidth: pdfZoom > 1 ? `${Math.round(pdfZoom * 100)}%` : undefined,
                    }}
                  >
                    {/* The header is the drag handle, not the page: dragging a
                        full-size page through a list of full-size pages is a
                        fight, and the header is at the top of the one in view. */}
                    <div
                      className={`mb-1 flex items-center justify-between gap-2 rounded px-1 py-0.5 text-xs text-[var(--ink-soft)] transition ${
                        dragPage === page.page ? "opacity-40" : ""
                      } ${
                        dropPage === page.page && dragPage !== null && dragPage !== page.page
                          ? "bg-blue-50 ring-2 ring-blue-400 dark:bg-blue-950"
                          : ""
                      }`}
                      draggable={reorderable}
                      onDragStart={(event) => {
                        if (!reorderable) return;
                        setDragPage(page.page);
                        event.dataTransfer.effectAllowed = "move";
                        // Firefox starts no drag at all without a payload.
                        event.dataTransfer.setData("text/plain", String(page.page));
                      }}
                      onDragEnd={() => {
                        setDragPage(null);
                        setDropPage(null);
                      }}
                      onDragOver={(event) => {
                        if (dragPage === null) return;
                        event.preventDefault();
                        event.dataTransfer.dropEffect = "move";
                        setDropPage(page.page);
                      }}
                      onDragLeave={() => setDropPage((current) => (current === page.page ? null : current))}
                      onDrop={(event) => {
                        event.preventDefault();
                        const from = dragPage;
                        setDragPage(null);
                        setDropPage(null);
                        if (from !== null && from !== page.page) void movePage(from, page.page);
                      }}
                    >
                      <span className="flex items-center gap-1.5">
                        {reorderable && (
                          <span className="cursor-grab select-none text-[var(--ink-soft)]" title={copy.dragPageTitle} aria-hidden>
                            ⠿
                          </span>
                        )}
                        <span>{copy.pageN(page.page)}</span>
                        {busyPage === page.page && (
                          <span>{busy === "move-page" ? copy.movingPage : busy === "remove-page" ? copy.removingPage : ""}</span>
                        )}
                      </span>
                      <span className="flex items-center gap-0.5">
                        {/* Buttons as well as the drag: one step at a time is
                            precise and works on a touchscreen. */}
                        {pageSizes.length > 1 && (
                          <>
                            <button
                              type="button"
                              className="rounded px-1.5 py-0.5 text-[11px] hover:bg-[var(--surface-muted)] disabled:opacity-30"
                              disabled={busy !== null || page.page === 1}
                              title={copy.movePageUp}
                              aria-label={copy.movePageUp}
                              onClick={() => void movePage(page.page, page.page - 1)}
                            >
                              ↑
                            </button>
                            <button
                              type="button"
                              className="rounded px-1.5 py-0.5 text-[11px] hover:bg-[var(--surface-muted)] disabled:opacity-30"
                              disabled={busy !== null || page.page === pageSizes.length}
                              title={copy.movePageDown}
                              aria-label={copy.movePageDown}
                              onClick={() => void movePage(page.page, page.page + 1)}
                            >
                              ↓
                            </button>
                            {/* Only with a page to spare: a template keeps one. */}
                            <button
                              type="button"
                              className="rounded px-1.5 py-0.5 text-[11px] text-[color:var(--bad-fg)] hover:bg-[var(--bad-bg)] disabled:opacity-40"
                              disabled={busy !== null}
                              onClick={() => void removePage(page.page)}
                            >
                              {copy.removePage}
                            </button>
                          </>
                        )}
                      </span>
                    </div>
                    <div
                      className={`relative w-full overflow-hidden rounded-lg border bg-white dark:bg-[var(--ink)] ${
                        armedFieldType
                          ? "cursor-crosshair border-blue-400 ring-2 ring-blue-200 dark:border-blue-500"
                          : "border-[var(--line-strong)] dark:border-neutral-700"
                      }`}
                      style={{ aspectRatio: `${page.width} / ${page.height}` }}
                      // The lasso. Pointer capture rather than window listeners:
                      // the drag keeps reporting here even off the page's edge.
                      onPointerDown={(event) => {
                        // An armed type waits for a click; a pointerdown on a
                        // field is that field's own move.
                        if (armedFieldType || event.button !== 0) return;
                        // The page canvas covers the container, so the test is
                        // "did this land on a field", not "on the container".
                        if ((event.target as HTMLElement).closest("[data-field-box]")) return;
                        // Touch is left to scroll the pages.
                        if (event.pointerType === "touch") return;
                        const rect = event.currentTarget.getBoundingClientRect();
                        event.currentTarget.setPointerCapture(event.pointerId);
                        const x = (event.clientX - rect.left) / rect.width;
                        const y = (event.clientY - rect.top) / rect.height;
                        setMarquee({ page: page.page, rect, x1: x, y1: y, x2: x, y2: y });
                      }}
                      onPointerMove={(event) => {
                        if (!marquee || marquee.page !== page.page) return;
                        const { clientX, clientY } = event;
                        setMarquee((current) =>
                          current && {
                            ...current,
                            x2: (clientX - current.rect.left) / current.rect.width,
                            y2: (clientY - current.rect.top) / current.rect.height,
                          },
                        );
                      }}
                      onPointerUp={(event) => {
                        if (!marquee || marquee.page !== page.page) return;
                        if (event.currentTarget.hasPointerCapture(event.pointerId)) {
                          event.currentTarget.releasePointerCapture(event.pointerId);
                        }
                        // A click on bare page is a lasso with no area: it
                        // catches nothing and so clears the selection.
                        const caught = fieldsInMarquee(
                          fields,
                          page.page,
                          normalizeMarquee(marquee.x1, marquee.y1, marquee.x2, marquee.y2),
                        );
                        setSelectedFieldIds(caught);
                        if (caught.length) setFieldInsertPage(page.page);
                        setMarquee(null);
                      }}
                      onPointerCancel={() => setMarquee(null)}
                      onClick={(event) => {
                        if (!armedFieldType) return;
                        // A click on an existing field is not a request for another.
                        if ((event.target as HTMLElement).closest("[data-field-box]")) return;
                        const rect = event.currentTarget.getBoundingClientRect();
                        addField(armedFieldType, {
                          page: page.page,
                          x: (event.clientX - rect.left) / rect.width,
                          y: (event.clientY - rect.top) / rect.height,
                        });
                        setArmedFieldType(null);
                      }}
                    >
                      <PdfPageCanvas
                        url={selectedTemplate.pdfUrl}
                        pageNumber={page.page}
                        className="absolute inset-0 h-full w-full bg-white"
                        onPageMeasured={handlePdfPageMeasured}
                      />
                      <div className="absolute left-2 top-2 rounded bg-[var(--surface)] px-2 py-1 text-[11px] font-medium text-[var(--ink-soft)]">
                        PDF Page {page.page} · {Math.round(page.width)}×{Math.round(page.height)}
                      </div>
                      {fields.filter((field) => field.page === page.page).map((field) => {
                        const color = fieldColor(field);
                        const isSelected = field.id === selectedFieldId || selectedFieldIds.includes(field.id);
                        return (
                        <div
                          key={field.id}
                          role="button"
                          tabIndex={0}
                          data-field-box=""
                          className={`absolute box-border select-none rounded border px-1 text-left text-[11px] font-semibold transition ${
                            isSelected ? "ring-2 ring-neutral-900 ring-offset-1 dark:ring-neutral-100" : ""
                          }`}
                          style={{
                            left: `${field.x * 100}%`,
                            top: `${field.y * 100}%`,
                            width: `${field.width * 100}%`,
                            height: `${field.height * 100}%`,
                            boxSizing: "border-box",
                            borderColor: color.border,
                            backgroundColor: color.bg,
                            color: color.text,
                            cursor: fieldInteraction?.id === field.id && fieldInteraction.mode === "resize" ? "nwse-resize" : "move",
                            touchAction: "none",
                          }}
                          onDoubleClick={(event) => {
                            event.preventDefault();
                            event.stopPropagation();
                            setSelectedFieldId(field.id);
                            setFieldInsertPage(field.page);
                          }}
                          onKeyDown={(event) => {
                            if (event.key === "Enter" || event.key === " ") {
                              event.preventDefault();
                              setSelectedFieldId(field.id);
                              setFieldInsertPage(field.page);
                            }
                          }}
                          onPointerDown={(event) => {
                            if (event.detail >= 2) return;
                            event.preventDefault();
                            setFieldInsertPage(field.page);
                            const inSelection = selectedFieldIds.includes(field.id);
                            // Shift or ⌘ adds or removes one box without a
                            // drag, so building a selection nudges nothing.
                            if (event.shiftKey || event.metaKey || event.ctrlKey) {
                              setSelectedFieldIds((prev) =>
                                inSelection ? prev.filter((id) => id !== field.id) : [...prev, field.id],
                              );
                              return;
                            }
                            // Grabbing a selected box drags the whole selection;
                            // grabbing another starts over from that box alone.
                            if (!inSelection) setSelectedFieldIds([field.id]);
                            const rect = event.currentTarget.parentElement?.getBoundingClientRect();
                            if (!rect) return;
                            const minSize = fieldMinSize(field.type);
                            const travelling = inSelection ? selectedFieldIds : [field.id];
                            setFieldInteraction({
                              id: field.id,
                              mode: "move",
                              startX: event.clientX,
                              startY: event.clientY,
                              originalX: field.x,
                              originalY: field.y,
                              originalWidth: field.width,
                              originalHeight: field.height,
                              minWidth: minSize.width,
                              minHeight: minSize.height,
                              rect,
                              group:
                                travelling.length > 1
                                  ? fields
                                      .filter((item) => travelling.includes(item.id))
                                      .map((item) => ({ id: item.id, x: item.x, y: item.y, width: item.width, height: item.height }))
                                  : undefined,
                            });
                          }}
                        >
                          <span className="block truncate pr-3 leading-tight">
                            {fieldDisplayLabel(copy, field)}
                          </span>
                          {fieldPreviewText(field) && (
                            <span className="mt-0.5 block truncate text-[10px] font-medium leading-tight opacity-90">
                              {fieldPreviewText(field)}
                            </span>
                          )}
                          <span
                            className="absolute -bottom-1.5 -right-1.5 h-4 w-4 rounded-full border bg-white shadow dark:bg-neutral-950"
                            style={{ borderColor: color.border, cursor: "nwse-resize" }}
                            title={copy.resizeHandle}
                            onPointerDown={(event) => {
                              event.preventDefault();
                              event.stopPropagation();
                              const pageElement = event.currentTarget.parentElement?.parentElement;
                              const rect = pageElement?.getBoundingClientRect();
                              if (!rect) return;
                              const minSize = fieldMinSize(field.type);
                              setFieldInteraction({
                                id: field.id,
                                mode: "resize",
                                startX: event.clientX,
                                startY: event.clientY,
                                originalX: field.x,
                                originalY: field.y,
                                originalWidth: field.width,
                                originalHeight: field.height,
                                minWidth: minSize.width,
                                minHeight: minSize.height,
                                rect,
                              });
                            }}
                          />
                        </div>
                      );
                      })}
                      {marquee?.page === page.page && (() => {
                        const box = normalizeMarquee(marquee.x1, marquee.y1, marquee.x2, marquee.y2);
                        return (
                          <div
                            className="pointer-events-none absolute rounded-sm border-2 border-blue-500 bg-blue-400/20"
                            style={{
                              left: `${box.x * 100}%`,
                              top: `${box.y * 100}%`,
                              width: `${box.width * 100}%`,
                              height: `${box.height * 100}%`,
                            }}
                          />
                        );
                      })()}
                    </div>
                  </div>
                ))}
              </div>
            </div>
            <div className="order-1 space-y-3 rounded-lg border border-[var(--line)] p-3 dark:border-neutral-800">
              <div className="flex flex-wrap items-center gap-2">
                <label className="flex items-center gap-2 rounded-lg border border-[var(--line)] px-3 py-2 text-sm dark:border-neutral-800">
                  <span className="font-medium">{copy.addTo}</span>
                  <select
                    className="input w-24 py-1 text-sm"
                    value={validFieldInsertPage}
                    onChange={(event) => setFieldInsertPage(Number(event.target.value) || 1)}
                  >
                    {pageSizes.map((page) => (
                      <option key={page.page} value={page.page}>
                        {copy.pageN(page.page)}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  className="btn-primary text-sm"
                  disabled={detecting}
                  title={copy.detectTitle}
                  onClick={() => void detectFields()}
                >
                  <BusyLabel busy={detecting} idle={copy.detectFields} working={copy.detecting} />
                </button>
                {PALETTE_TYPES.map((type) => (
                  <button
                    key={type}
                    type="button"
                    className={`text-sm ${armedFieldType === type ? "btn-primary" : "btn-secondary"}`}
                    aria-pressed={armedFieldType === type}
                    title={copy.armTitle}
                    onClick={() => setArmedFieldType((current) => (current === type ? null : type))}
                  >
                    + {copy.fieldTypes[type]}
                  </button>
                ))}
                <button
                  type="button"
                  className="btn-secondary text-sm"
                  disabled={!selectedField}
                  onClick={() => selectedField && duplicateField(selectedField.id)}
                >
                  {copy.duplicateSelected}
                </button>
              </div>
              {armedFieldType && (
                <div className="rounded-lg bg-blue-50 px-3 py-2 text-sm text-blue-800 dark:bg-blue-950/40 dark:text-blue-200">
                  {copy.armedHint(copy.fieldTypes[armedFieldType])}
                  <button type="button" className="ml-2 underline" onClick={() => setArmedFieldType(null)}>
                    {copy.cancel}
                  </button>
                </div>
              )}
              {/* The lasso and copy/paste have nothing on screen announcing
                  them; this row is how anyone finds out, and the only way to
                  reach them without a keyboard. */}
              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-dashed border-[var(--line-strong)] px-3 py-2 text-xs dark:border-neutral-700">
                {selectedFieldIds.length > 0 ? (
                  <span className="font-medium text-[var(--ink-mid)]">{copy.selectedCount(selectedFieldIds.length)}</span>
                ) : (
                  <span className="text-[var(--ink-soft)]">{copy.lassoHint}</span>
                )}
                <button
                  type="button"
                  className="btn-secondary px-2 py-1 text-xs"
                  disabled={!selectedFieldIds.length}
                  onClick={copySelection}
                >
                  {copy.copySelection}
                </button>
                <button
                  type="button"
                  className="btn-secondary px-2 py-1 text-xs"
                  disabled={!fieldClipboard.length}
                  onClick={pasteClipboard}
                >
                  {copy.pasteTo(validFieldInsertPage)}
                  {fieldClipboard.length > 0 && copy.clipboardCount(fieldClipboard.length)}
                </button>
                <button
                  type="button"
                  className="px-2 py-1 text-xs text-[color:var(--bad-fg)] hover:underline disabled:text-[var(--ink-soft)] disabled:no-underline"
                  disabled={!selectedFieldIds.length}
                  onClick={deleteSelection}
                >
                  {copy.deleteSelection}
                </button>
                {selectedFieldIds.length > 0 && (
                  <button
                    type="button"
                    className="px-2 py-1 text-xs text-[var(--ink-soft)] hover:underline"
                    onClick={() => setSelectedFieldIds([])}
                  >
                    {copy.clearSelection}
                  </button>
                )}
              </div>
              {templateRecipients.length > 1 && (
                <div className="flex flex-wrap items-center gap-2 rounded-lg border border-[var(--line)] px-3 py-2 text-sm dark:border-neutral-800">
                  <span className="text-[var(--ink-mid)]">{copy.bulkAssign}</span>
                  <select
                    className="input w-auto py-1 text-sm"
                    value={bulkRecipientIndex}
                    onChange={(event) => setBulkRecipientIndex(Number(event.target.value) || 1)}
                  >
                    {templateRecipients.map((recipient, index) => (
                      <option key={index} value={index + 1}>
                        {index + 1} · {recipient.name.trim() || copy.nthSigner(index + 1)}
                      </option>
                    ))}
                  </select>
                  {(
                    [
                      ["page-left", copy.scopePageLeft(validFieldInsertPage)],
                      ["page-right", copy.scopePageRight(validFieldInsertPage)],
                      ["page", copy.scopePageAll(validFieldInsertPage)],
                      ["all", copy.scopeAllPages],
                    ] as const
                  ).map(([scope, label]) => (
                    <button
                      key={scope}
                      type="button"
                      className="btn-secondary px-2 py-1 text-xs"
                      onClick={() => bulkAssignRecipient(scope, bulkRecipientIndex)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}
              <div className="rounded-lg border border-[var(--line)] p-3 text-sm dark:border-neutral-800">
                <div className="font-semibold">{copy.presetsHeading}</div>
                <p className="mt-1 text-xs text-[var(--ink-soft)]">
                  {copy.presetsIntro}
                </p>
                <div className="mt-2 grid gap-2 sm:grid-cols-[0.7fr_1fr_auto]">
                  <input
                    className="input"
                    value={presetLabel}
                    onChange={(event) => setPresetLabel(event.target.value)}
                    placeholder={copy.presetLabelPlaceholder}
                  />
                  <input
                    className="input"
                    value={presetValue}
                    onChange={(event) => setPresetValue(event.target.value)}
                    placeholder={copy.presetValuePlaceholder}
                  />
                  <button
                    type="button"
                    className="btn-secondary text-sm"
                    disabled={busy === "preset"}
                    onClick={createTextPreset}
                  >
                    <BusyLabel busy={busy === "preset"} idle={copy.save} working={copy.saving} />
                  </button>
                </div>
                {textPresets.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {textPresets.slice(0, 8).map((preset) => (
                      <span key={preset.id} className="inline-flex items-center gap-1 rounded-full bg-[var(--surface-muted)] px-2 py-1 text-xs dark:bg-neutral-800">
                        {preset.label}
                        <button
                          type="button"
                          className="text-[color:var(--bad-fg)] disabled:opacity-50"
                          disabled={busy === `delete-preset-${preset.id}`}
                          onClick={() => deleteTextPreset(preset)}
                          aria-label={copy.deletePresetAria(preset.label)}
                        >
                          ×
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
              <div className="rounded-lg border border-dashed border-[var(--line-strong)] p-4 text-sm text-[var(--ink-soft)] dark:border-neutral-700">
                {fields.length === 0 ? (
                  <span>{copy.noFields}</span>
                ) : (
                  <div className="space-y-2">
                    <div>{copy.fieldsCount(fields.length)}</div>
                    <div className="flex flex-wrap gap-2">
                      {fields.map((field, index) => {
                        const color = fieldColor(field);
                        return (
                          <button
                            key={field.id}
                            type="button"
                            className="rounded-full border px-2 py-1 text-xs font-semibold"
                            style={{ borderColor: color.border, color: color.text, backgroundColor: color.bg }}
                            onClick={() => {
                              setSelectedFieldId(field.id);
                              setFieldInsertPage(field.page);
                            }}
                          >
                            {index + 1}. {fieldDisplayLabel(copy, field)}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
              <button type="button" className="btn-primary w-full" disabled={busy === "fields"} onClick={saveFields}>
                <BusyLabel busy={busy === "fields"} idle={copy.saveFields} working={copy.saving} />
              </button>
            </div>
          </div>
        )}
      </section>

      {selectedTemplate && (
        <section className="card p-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <h2 className="text-lg font-semibold">
                {copy.choicesHeading}
                {templateChoices.length > 0 && (
                  <span className="ml-1 text-sm font-normal text-[var(--ink-soft)]">({templateChoices.length})</span>
                )}
              </h2>
              <p className="text-sm text-[var(--ink-soft)]">{copy.choicesIntro}</p>
              <p className="mt-1 text-xs text-[var(--ink-soft)]">{copy.choicesKeyHint}</p>
            </div>
            <button
              type="button"
              className="btn-primary text-sm"
              disabled={busy === "choices" || !choicesDirty}
              onClick={() => void saveChoices()}
            >
              <BusyLabel busy={busy === "choices"} idle={copy.saveChoices} working={copy.saving} />
            </button>
          </div>
          <div className="mt-3 space-y-3">
            {templateChoices.length === 0 && (
              <div className="rounded-lg border border-dashed border-[var(--line-strong)] p-3 text-sm text-[var(--ink-soft)]">
                {copy.choicesEmpty}
              </div>
            )}
            {templateChoices.map((choice, choiceIndex) => (
              <div key={choiceIndex} className="space-y-3 rounded-lg border border-[var(--line)] p-3 dark:border-neutral-800">
                <div className="grid gap-2 sm:grid-cols-[1fr_180px_auto]">
                  <label className="block text-sm">
                    <span className="font-medium">{copy.choiceLabel}</span>
                    <input
                      className="input mt-1"
                      value={choice.label}
                      onChange={(event) => patchChoice(choiceIndex, (c) => ({ ...c, label: event.target.value }))}
                      placeholder={copy.choiceLabelPlaceholder}
                    />
                  </label>
                  <label className="block text-sm">
                    <span className="font-medium">{copy.choiceKey}</span>
                    <input
                      className="input mt-1 font-mono text-xs"
                      value={choice.key}
                      onChange={(event) => patchChoice(choiceIndex, (c) => ({ ...c, key: event.target.value }))}
                      placeholder={`choice-${choiceIndex + 1}`}
                    />
                  </label>
                  <button
                    type="button"
                    className="self-end px-2 py-2 text-xs text-[color:var(--bad-fg)] hover:underline"
                    onClick={() => setTemplateChoices((prev) => prev.filter((_, i) => i !== choiceIndex))}
                  >
                    {copy.removeChoice}
                  </button>
                </div>
                <div className="text-sm font-medium">{copy.optionsHeading}</div>
                {choice.options.map((option, optionIndex) => (
                  <div key={optionIndex} className="space-y-2 rounded-lg bg-[var(--surface-muted)] p-2 dark:bg-neutral-900">
                    <div className="grid gap-2 sm:grid-cols-[1fr_160px_auto_auto]">
                      <input
                        className="input"
                        value={option.label}
                        onChange={(event) => patchOption(choiceIndex, optionIndex, (o) => ({ ...o, label: event.target.value }))}
                        placeholder={copy.optionLabelPlaceholder}
                        aria-label={copy.optionsHeading}
                      />
                      <input
                        className="input font-mono text-xs"
                        value={option.key}
                        onChange={(event) => patchOption(choiceIndex, optionIndex, (o) => ({ ...o, key: event.target.value }))}
                        placeholder={`option-${optionIndex + 1}`}
                        aria-label={copy.choiceKey}
                      />
                      <label className="flex items-center gap-1.5 whitespace-nowrap text-xs">
                        <input
                          type="radio"
                          name={`choice-default-${choiceIndex}`}
                          checked={choice.defaultIndex === optionIndex}
                          onChange={() => patchChoice(choiceIndex, (c) => ({ ...c, defaultIndex: optionIndex }))}
                        />
                        {copy.defaultOption}
                      </label>
                      <button
                        type="button"
                        className="px-2 text-xs text-[color:var(--bad-fg)] hover:underline disabled:text-[var(--ink-soft)] disabled:no-underline"
                        disabled={choice.options.length <= 2}
                        onClick={() =>
                          patchChoice(choiceIndex, (c) => ({
                            ...c,
                            options: c.options.filter((_, i) => i !== optionIndex),
                            defaultIndex:
                              c.defaultIndex === optionIndex
                                ? 0
                                : c.defaultIndex > optionIndex
                                  ? c.defaultIndex - 1
                                  : c.defaultIndex,
                          }))
                        }
                      >
                        {copy.removeOption}
                      </button>
                    </div>
                    <div className="text-xs text-[var(--ink-soft)]">{copy.optionPages}</div>
                    <div className="flex flex-wrap gap-1">
                      {Array.from({ length: fieldInsertPageMax }, (_, i) => i + 1).map((pageNumber) => {
                        const on = option.pages.includes(pageNumber);
                        return (
                          <button
                            key={pageNumber}
                            type="button"
                            aria-pressed={on}
                            aria-label={copy.pageN(pageNumber)}
                            className={`min-w-8 rounded-full border px-2 py-0.5 text-xs ${on ? "border-[var(--ink)] bg-[var(--ink)] text-[var(--surface)]" : "border-[var(--line-strong)] text-[var(--ink-mid)] hover:bg-[var(--surface-muted)]"}`}
                            onClick={() =>
                              patchOption(choiceIndex, optionIndex, (o) => ({
                                ...o,
                                pages: on
                                  ? o.pages.filter((p) => p !== pageNumber)
                                  : [...o.pages, pageNumber].sort((a, b) => a - b),
                              }))
                            }
                          >
                            {pageNumber}
                          </button>
                        );
                      })}
                    </div>
                    <div className="text-xs text-[var(--ink-soft)]">{copy.optionChecks}</div>
                    {checkableFields.length === 0 ? (
                      <div className="text-xs text-[var(--ink-soft)]">{copy.noCheckable}</div>
                    ) : (
                      <div className="flex max-h-32 flex-wrap gap-1 overflow-y-auto">
                        {checkableFields.map((field) => {
                          const on = option.check.includes(field.id);
                          return (
                            <button
                              key={field.id}
                              type="button"
                              aria-pressed={on}
                              className={`rounded-full border px-2 py-0.5 text-xs ${on ? "border-[var(--ink)] bg-[var(--ink)] text-[var(--surface)]" : "border-[var(--line-strong)] text-[var(--ink-mid)] hover:bg-[var(--surface-muted)]"}`}
                              onClick={() =>
                                patchOption(choiceIndex, optionIndex, (o) => ({
                                  ...o,
                                  check: on ? o.check.filter((id) => id !== field.id) : [...o.check, field.id],
                                }))
                              }
                            >
                              {field.type === "RADIO" ? "○ " : "☐ "}
                              {copy.fieldOnPage(fieldDisplayLabel(copy, field), field.page)}
                            </button>
                          );
                        })}
                      </div>
                    )}
                    {optionOwnableFields.length > 0 && (
                      <>
                        <div className="text-xs text-[var(--ink-soft)]">{copy.optionFields}</div>
                        <div className="flex max-h-32 flex-wrap gap-1 overflow-y-auto">
                          {optionOwnableFields.map((field) => {
                            const on = option.fields.includes(field.id);
                            return (
                              <button
                                key={field.id}
                                type="button"
                                aria-pressed={on}
                                className={`rounded-full border px-2 py-0.5 text-xs ${on ? "border-[var(--ink)] bg-[var(--ink)] text-[var(--surface)]" : "border-[var(--line-strong)] text-[var(--ink-mid)] hover:bg-[var(--surface-muted)]"}`}
                                onClick={() =>
                                  patchOption(choiceIndex, optionIndex, (o) => ({
                                    ...o,
                                    fields: on ? o.fields.filter((id) => id !== field.id) : [...o.fields, field.id],
                                  }))
                                }
                              >
                                {copy.fieldOnPage(fieldDisplayLabel(copy, field), field.page)}
                              </button>
                            );
                          })}
                        </div>
                      </>
                    )}
                  </div>
                ))}
                <button
                  type="button"
                  className="btn-secondary text-xs"
                  disabled={choice.options.length >= 8}
                  onClick={() =>
                    patchChoice(choiceIndex, (c) => ({ ...c, options: [...c.options, emptyChoiceOption()] }))
                  }
                >
                  {copy.addOption}
                </button>
              </div>
            ))}
            {unsavedPickableCount > 0 && (
              <div className="text-xs text-amber-700 dark:text-amber-400">{copy.unsavedCheckable}</div>
            )}
            <button
              type="button"
              className="btn-secondary text-sm"
              disabled={templateChoices.length >= 12}
              onClick={() =>
                setTemplateChoices((prev) => [
                  ...prev,
                  { key: "", label: "", defaultIndex: 0, options: [emptyChoiceOption(), emptyChoiceOption()] },
                ])
              }
            >
              {copy.addChoice}
            </button>
          </div>
        </section>
      )}

      {selectedTemplate && selectedField && (
        <FieldEditModal
          copy={copy}
          field={selectedField}
          signerOptions={signerOptions}
          templateRecipients={templateRecipients}
          textPresets={textPresets}
          onClose={() => setSelectedFieldId(null)}
          onDuplicate={() => duplicateField(selectedField.id)}
          onDelete={() => {
            setFields((prev) => prev.filter((item) => item.id !== selectedField.id));
            setSelectedFieldId(null);
          }}
          onChange={(patch) => updateField(selectedField.id, patch)}
        />
      )}

      {pendingNavigationHref && (
        <UnsavedChangesModal
          copy={copy}
          saving={savingBeforeLeave}
          onCancel={() => setPendingNavigationHref(null)}
          onDiscard={() => {
            const href = pendingNavigationHref;
            setPendingNavigationHref(null);
            router.push(internalHrefForRouter(href));
          }}
          onSave={async () => {
            setSavingBeforeLeave(true);
            const ok = await saveAllTemplateChangesBeforeLeave();
            setSavingBeforeLeave(false);
            if (!ok) return;
            const href = pendingNavigationHref;
            setPendingNavigationHref(null);
            router.push(internalHrefForRouter(href));
          }}
        />
      )}

      <div className="flex justify-end">
        <Link href="/contracts" className="btn-primary">
          {copy.backToTemplates}
        </Link>
      </div>
    </div>
  );

  function patchChoice(index: number, change: (choice: ChoiceDraft) => ChoiceDraft) {
    setTemplateChoices((prev) => prev.map((choice, i) => (i === index ? change(choice) : choice)));
  }

  function patchOption(
    choiceIndex: number,
    optionIndex: number,
    change: (option: ChoiceOptionDraft) => ChoiceOptionDraft,
  ) {
    patchChoice(choiceIndex, (choice) => ({
      ...choice,
      options: choice.options.map((option, i) => (i === optionIndex ? change(option) : option)),
    }));
  }

  function updateField(id: string, patch: Partial<TemplateField>) {
    setFields((prev) =>
      prev.map((field) => field.id === id ? { ...field, ...patch } : field),
    );
  }

  function updateRecipient(index: number, patch: Partial<SendRecipient>) {
    setRecipients((prev) =>
      prev.map((recipient, i) => i === index ? { ...recipient, ...patch } : recipient),
    );
  }

  function updateTemplateRecipient(index: number, patch: Partial<DraftRecipient>) {
    const next = templateRecipients.map((recipient, i) =>
      i === index ? { ...recipient, ...patch } : recipient,
    );
    setTemplateRecipients(next);
    scheduleTemplateRecipientsAutoSave(next);
  }

  function moveTemplateRecipient(index: number, direction: -1 | 1) {
    const nextIndex = index + direction;
    if (nextIndex < 0 || nextIndex >= templateRecipients.length) return;
    const next = [...templateRecipients];
    const current = next[index];
    next[index] = next[nextIndex];
    next[nextIndex] = current;
    setTemplateRecipients(next);
    scheduleTemplateRecipientsAutoSave(next);
  }

  function deleteTemplateRecipient(index: number) {
    if (templateRecipients.length === 1) return;
    const next = templateRecipients.filter((_, i) => i !== index);
    setTemplateRecipients(next);
    scheduleTemplateRecipientsAutoSave(next);
  }

  function addTemplateRecipient() {
    const next = [...templateRecipients, { name: "", email: "" }];
    setTemplateRecipients(next);
    setRecipientSaveStatus("idle");
  }
}

function cleanDraftRecipients(recipients: DraftRecipient[]) {
  return recipients
    .map((recipient) => ({
      name: recipient.name.trim(),
      email: recipient.email.trim(),
      optional: recipient.optional === true,
    }))
    // Only the role's name is required; a default email, when given, has to
    // be a usable one (see parseTemplateRecipients on the server).
    .filter((recipient) => recipient.name && (!recipient.email || isDraftEmail(recipient.email)));
}

/** The send form's rows for a template: one per role, defaults filled in. */
function recipientsForTemplate(template: Template, booking: BookingOption | null): SendRecipient[] {
  if (!template.recipients?.length) return [{ name: "", email: "", include: true }];
  const rows = template.recipients.map((role) => ({
    // A role with a preset address is a fixed party (usually the operator),
    // so its name comes along; everyone else is typed or comes from an order.
    name: role.email ? role.name : "",
    email: role.email || "",
    include: true,
  }));
  return booking ? applyBookingGuest(rows, template, booking) : rows;
}

/**
 * Put the order's renter on the first role nobody preset an address for --
 * on a 车主 + 租客 template, the renter -- or on the first row without roles.
 */
function applyBookingGuest(
  rows: SendRecipient[],
  template: Template | null,
  booking: BookingOption,
): SendRecipient[] {
  if (!booking.guestName && !booking.guestEmail) return rows;
  const next = rows.length ? [...rows] : [{ name: "", email: "", include: true }];
  const roles = template?.recipients ?? [];
  const guestRole = roles.length ? roles.findIndex((role) => !role.email) : 0;
  // Every role has a preset address: they are fixed parties, and the
  // renter belongs to none of them.
  if (guestRole < 0) return rows;
  const index = guestRole;
  const current = next[index] ?? { name: "", email: "", include: true };
  next[index] = {
    name: booking.guestName || current.name,
    email: booking.guestEmail || current.email,
    include: true,
  };
  return next;
}

function emptyChoiceOption(): ChoiceOptionDraft {
  return { key: "", label: "", pages: [], check: [], fields: [] };
}

function choiceDraftsOf(template: Pick<Template, "choices" | "pageCount"> | null | undefined): ChoiceDraft[] {
  if (!template) return [];
  return parseChoices(template.choices, { pageCount: template.pageCount || Number.POSITIVE_INFINITY }).map((choice) => ({
    key: choice.key,
    label: choice.label,
    defaultIndex: Math.max(0, choice.options.findIndex((option) => option.key === choice.defaultOption)),
    options: choice.options.map((option) => ({
      key: option.key,
      label: option.label,
      pages: option.pages ?? [],
      check: option.check ?? [],
      fields: option.fields ?? [],
    })),
  }));
}

function snapshotChoices(choices: ChoiceDraft[]) {
  return JSON.stringify(choices);
}

function uniqueKey(base: string, used: Set<string>) {
  let key = base;
  for (let n = 2; used.has(key); n++) key = `${base}-${n}`;
  return key;
}

/**
 * The drafts as the API stores them, or the first thing wrong with them.
 * Keys left empty are made up from the position; a key once saved stays, so
 * reordering later does not change what an older envelope recorded.
 */
function serializeChoices(
  drafts: ChoiceDraft[],
  copy: ContractsCopy,
): { ok: true; choices: TemplateChoice[] } | { ok: false; error: string } {
  const usedChoiceKeys = new Set(drafts.map((choice) => choice.key.trim()).filter(Boolean));
  const seen = new Set<string>();
  const out: TemplateChoice[] = [];
  for (const [index, draft] of drafts.entries()) {
    const label = draft.label.trim();
    if (!label) return { ok: false, error: copy.choiceNeedLabel };
    let key = draft.key.trim();
    if (!key) {
      key = uniqueKey(`choice-${index + 1}`, usedChoiceKeys);
      usedChoiceKeys.add(key);
    }
    if (!CHOICE_KEY_RE.test(key)) return { ok: false, error: copy.choiceInvalidKey(label) };
    if (seen.has(key)) return { ok: false, error: copy.choiceDuplicateKey(key) };
    seen.add(key);
    if (draft.options.length < 2) return { ok: false, error: copy.choiceNeedTwoOptions(label) };
    const usedOptionKeys = new Set(draft.options.map((option) => option.key.trim()).filter(Boolean));
    const seenOptions = new Set<string>();
    const options: TemplateChoice["options"] = [];
    for (const [optionIndex, option] of draft.options.entries()) {
      const optionLabel = option.label.trim();
      if (!optionLabel) return { ok: false, error: copy.choiceNeedLabel };
      let optionKey = option.key.trim();
      if (!optionKey) {
        optionKey = uniqueKey(`option-${optionIndex + 1}`, usedOptionKeys);
        usedOptionKeys.add(optionKey);
      }
      if (!CHOICE_KEY_RE.test(optionKey)) return { ok: false, error: copy.choiceInvalidKey(optionLabel) };
      if (seenOptions.has(optionKey)) return { ok: false, error: copy.choiceDuplicateKey(optionKey) };
      seenOptions.add(optionKey);
      options.push({
        key: optionKey,
        label: optionLabel,
        ...(option.pages.length ? { pages: [...option.pages].sort((a, b) => a - b) } : {}),
        ...(option.check.length ? { check: option.check } : {}),
        ...(option.fields.length ? { fields: option.fields } : {}),
      });
    }
    out.push({
      key,
      label,
      options,
      defaultOption: options[Math.min(Math.max(0, draft.defaultIndex), options.length - 1)].key,
    });
  }
  return { ok: true, choices: out };
}

function snapshotFields(fields: TemplateField[]) {
  return JSON.stringify(
    fields.map((field) => ({
      type: field.type,
      label: field.label,
      required: field.required,
      recipientIndex: field.recipientIndex,
      page: field.page,
      x: roundSnapshotNumber(field.x),
      y: roundSnapshotNumber(field.y),
      width: roundSnapshotNumber(field.width),
      height: roundSnapshotNumber(field.height),
      placeholder: field.placeholder || null,
      defaultValue: field.defaultValue || null,
      fontSize: field.fontSize || null,
      sortOrder: field.sortOrder,
      groupName: field.groupName || null,
      optionValue: field.optionValue || null,
    })),
  );
}

function snapshotRecipients(recipients: DraftRecipient[]) {
  return JSON.stringify(
    recipients.map((recipient) => ({
      name: recipient.name.trim(),
      email: recipient.email.trim(),
      optional: recipient.optional === true,
    })),
  );
}

function roundSnapshotNumber(value: number) {
  return Math.round(value * 100000) / 100000;
}

function internalHrefForRouter(href: string) {
  const url = new URL(href, window.location.origin);
  return `${url.pathname}${url.search}${url.hash}`;
}

function canSaveDraftRecipients(recipients: DraftRecipient[]) {
  const completeRecipients = cleanDraftRecipients(recipients);
  return completeRecipients.length > 0
    && recipients.every((recipient) => {
      const name = recipient.name.trim();
      const email = recipient.email.trim();
      if (!name && !email) return true;
      // The role needs a name; a default address is optional but, if
      // given, has to be usable.
      return Boolean(name && (!email || isDraftEmail(email)));
    });
}

function isDraftEmail(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function UnsavedChangesModal({
  copy,
  saving,
  onCancel,
  onDiscard,
  onSave,
}: {
  copy: ContractsCopy;
  saving: boolean;
  onCancel: () => void;
  onDiscard: () => void;
  onSave: () => void;
}) {
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/45 p-4">
      <div className="w-full max-w-lg rounded-lg bg-white p-5 shadow-2xl dark:bg-neutral-950">
        <div className="text-xl font-semibold">{copy.unsavedTitle}</div>
        <p className="mt-2 text-sm leading-6 text-[var(--ink-mid)] dark:text-neutral-300">
          {copy.unsavedBody}
        </p>
        <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:justify-end">
          <button type="button" className="btn-secondary text-sm" disabled={saving} onClick={onCancel}>
            {copy.cancel}
          </button>
          <button type="button" className="btn-secondary text-sm text-[color:var(--bad-fg)]" disabled={saving} onClick={onDiscard}>
            {copy.discardAndLeave}
          </button>
          <button type="button" className="btn-primary text-sm" disabled={saving} onClick={onSave}>
            {saving ? copy.saving : copy.saveAndLeave}
          </button>
        </div>
      </div>
    </div>
  );
}

function signerLabel(copy: ContractsCopy, recipients: DraftRecipient[], signerNumber: number) {
  if (signerNumber === SENDER_ROLE) return copy.senderRole;
  const recipient = recipients[signerNumber - 1];
  const label = recipient?.name?.trim() || recipient?.email?.trim();
  return label ? copy.signerWithLabel(signerNumber, label) : copy.signerN(signerNumber);
}

function fieldDisplayLabel(copy: ContractsCopy, field: Pick<TemplateField, "label" | "type">) {
  return field.label.trim() || copy.fieldTypes[field.type];
}

function fieldPreviewText(field: Pick<TemplateField, "defaultValue" | "type">) {
  if (!["TEXT", "DATE"].includes(field.type)) return "";
  return field.defaultValue?.trim() || "";
}

function fieldColor(field: Pick<TemplateField, "type" | "recipientIndex">) {
  if (field.type === "REDACTION") return REDACTION_COLOR;
  if (field.recipientIndex === SENDER_ROLE) return SENDER_COLOR;
  const index = Math.max(1, field.recipientIndex ?? 1) - 1;
  return RECIPIENT_COLORS[index % RECIPIENT_COLORS.length];
}

function FieldEditModal({
  copy,
  field,
  signerOptions,
  templateRecipients,
  textPresets,
  onChange,
  onClose,
  onDuplicate,
  onDelete,
}: {
  copy: ContractsCopy;
  field: TemplateField;
  signerOptions: number[];
  templateRecipients: DraftRecipient[];
  textPresets: TextPreset[];
  onChange: (patch: Partial<TemplateField>) => void;
  onClose: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
}) {
  const color = fieldColor(field);
  const canHaveText = field.type === "TEXT" || field.type === "DATE";
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
      <div className="w-full max-w-3xl rounded-lg bg-white p-5 shadow-2xl dark:bg-neutral-950">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <div className="text-xl font-semibold">{copy.fieldModalTitle}</div>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-[var(--ink-soft)]">
              <span
                className="inline-flex rounded-full border px-2 py-0.5 text-xs font-semibold"
                style={{ borderColor: color.border, color: color.text, backgroundColor: color.bg }}
              >
                {fieldDisplayLabel(copy, field)}
              </span>
              <span>{copy.fieldTypes[field.type]}</span>
              {field.type === "REDACTION" ? copy.redactionHint : signerLabel(copy, templateRecipients, field.recipientIndex ?? 1)}
            </div>
          </div>
          <button type="button" className="text-2xl leading-none text-[var(--ink-soft)] hover:text-[var(--ink)]" onClick={onClose}>
            ×
          </button>
        </div>

        <div className="grid gap-4 rounded-lg border border-[var(--line)] p-4 dark:border-neutral-800">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-sm">
              <span className="font-medium">{copy.labelLabel}</span>
              <input
                className="input mt-1"
                value={field.label}
                onChange={(event) => onChange({ label: event.target.value })}
                placeholder={copy.fieldTypes[field.type]}
              />
              <span className="mt-1 block text-xs text-[var(--ink-soft)]">
                {copy.labelHint}
              </span>
            </label>
            <label className="block text-sm">
              <span className="font-medium">{copy.fontSize}</span>
              <input
                className="input mt-1"
                type="number"
                value={field.fontSize ?? ""}
                onChange={(event) => onChange({ fontSize: event.target.value ? Number(event.target.value) : null })}
                placeholder={copy.fontSizeAuto}
              />
            </label>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
          {field.type !== "REDACTION" && (
            <label className="block text-sm">
              <span className="font-medium">{copy.signer}</span>
              <select
                className="input mt-1"
                value={field.recipientIndex ?? 1}
                onChange={(event) => {
                  const next = Number(event.target.value);
                  onChange({ recipientIndex: Number.isInteger(next) && next >= 0 ? next : 1 });
                }}
              >
                {SENDER_TYPES.has(field.type) && (
                  <option value={SENDER_ROLE}>{signerLabel(copy, templateRecipients, SENDER_ROLE)}</option>
                )}
                {signerOptions.map((signerNumber) => (
                  <option key={signerNumber} value={signerNumber}>
                    {signerLabel(copy, templateRecipients, signerNumber)}
                  </option>
                ))}
              </select>
            </label>
          )}
          {AUTO_TYPES.has(field.type) ? (
            <div className="rounded-lg border border-[var(--line)] px-3 py-3 text-sm text-[var(--ink-soft)] dark:border-neutral-800">
              {field.type === "DATE_SIGNED" ? copy.autoDateHint : copy.autoNameHint}
            </div>
          ) : field.type !== "REDACTION" ? (
            <label className="flex items-center gap-2 self-end rounded-lg border border-[var(--line)] px-3 py-3 text-sm dark:border-neutral-800">
              <input type="checkbox" checked={field.required} onChange={(event) => onChange({ required: event.target.checked })} />
              {field.type === "CHECKBOX" ? copy.mustTick : field.type === "RADIO" ? copy.radioRequired : copy.required}
            </label>
          ) : (
            <div className="rounded-lg border border-[var(--line)] px-3 py-3 text-sm text-[var(--ink-soft)] dark:border-neutral-800">
              {copy.redactionNote}
            </div>
          )}
          </div>
        </div>

        {field.type === "RADIO" && (
          <div className="mt-4 grid gap-3 rounded-lg border border-[var(--line)] p-4 sm:grid-cols-2 dark:border-neutral-800">
            <label className="block text-sm">
              <span className="font-medium">{copy.group}</span>
              <input
                className="input mt-1"
                value={field.groupName ?? ""}
                onChange={(event) => onChange({ groupName: event.target.value || null })}
                placeholder={copy.groupPlaceholder}
              />
              <span className="mt-1 block text-xs text-[var(--ink-soft)]">{copy.groupHint}</span>
            </label>
            <label className="block text-sm">
              <span className="font-medium">{copy.optionMeans}</span>
              <input
                className="input mt-1"
                value={field.optionValue ?? ""}
                onChange={(event) => onChange({ optionValue: event.target.value || null })}
                placeholder={copy.optionPlaceholder}
              />
            </label>
          </div>
        )}

        {canHaveText && (
          <div className="mt-4 grid gap-3 rounded-lg border border-[var(--line)] p-4 dark:border-neutral-800">
            <label className="block text-sm sm:col-span-2">
              <span className="font-medium">{copy.pickPreset}</span>
              <select
                className="input mt-1"
                value=""
                onChange={(event) => {
                  const preset = textPresets.find((item) => item.id === event.target.value);
                  if (preset) onChange({ defaultValue: preset.value });
                }}
              >
                <option value="">{copy.pickPresetPlaceholder}</option>
                {textPresets.map((preset) => (
                  <option key={preset.id} value={preset.id}>
                    {preset.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-sm sm:col-span-2">
              <span className="font-medium">{copy.defaultContent}</span>
              <textarea
                className="input mt-1 min-h-24 resize-y leading-6"
                value={field.defaultValue ?? ""}
                onChange={(event) => onChange({ defaultValue: event.target.value || null })}
                placeholder={copy.defaultContentPlaceholder}
                rows={3}
              />
            </label>
            <label className="block text-sm sm:col-span-2">
              <span className="font-medium">{copy.hintText}</span>
              <input
                className="input mt-1"
                value={field.placeholder ?? ""}
                onChange={(event) => onChange({ placeholder: event.target.value || null })}
                placeholder={copy.hintPlaceholder}
              />
            </label>
          </div>
        )}

        <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-end">
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" className="btn-secondary text-sm" onClick={onDuplicate}>
              {copy.duplicateField}
            </button>
            <button type="button" className="btn-secondary text-sm text-[color:var(--bad-fg)]" onClick={onDelete}>
              {copy.deleteField}
            </button>
            <button type="button" className="btn-primary text-sm" onClick={onClose}>
              {copy.done}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function clamp(value: number, min: number, max: number) {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}

function clampPage(value: number, max: number) {
  const parsed = Number(value);
  if (!Number.isInteger(parsed)) return 1;
  return Math.max(1, Math.min(Math.max(1, max), parsed));
}

function clampPdfZoom(value: number) {
  return clamp(value, 0.5, 2);
}

function fieldMinSize(type: FieldType) {
  if (type === "CHECKBOX" || type === "RADIO") {
    return { width: 0.025, height: 0.025 };
  }
  if (type === "SIGNATURE") {
    return { width: 0.08, height: 0.035 };
  }
  if (type === "REDACTION") {
    return { width: 0.04, height: 0.018 };
  }
  return { width: 0.06, height: 0.025 };
}

function clampFieldSize(value: number, min: number, max: number) {
  const safeMax = Math.max(0.01, max);
  return clamp(value, Math.min(min, safeMax), safeMax);
}
