"use client";

import { BusyLabel } from "@/components/booking-spinner";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { getMessages, type Locale, type Messages } from "@/lib/i18n";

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
  } | null>(null);

  const [sendTemplateId, setSendTemplateId] = useState("");
  const [sendTitle, setSendTitle] = useState("");
  const [sendMessage, setSendMessage] = useState("");
  const [sendBookingId, setSendBookingId] = useState("");
  const [recipients, setRecipients] = useState<SendRecipient[]>([
    { name: "", email: "", include: true },
  ]);
  const [bulkRecipientIndex, setBulkRecipientIndex] = useState(1);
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
  const editableDirty =
    selectedTemplate?.sourceType === "WORD" &&
    editableContent !== savedEditableSnapshot;
  const hasUnsavedTemplateChanges =
    mode !== "manage" && Boolean(selectedTemplate) && (fieldsDirty || recipientsDirty || editableDirty);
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

  function addField(type: FieldType) {
    localFieldCounterRef.current += 1;
    const id = `local-${localFieldCounterRef.current}`;
    const targetPage = validFieldInsertPage;
    setFields((prev) => [
      ...prev,
      {
        id,
        type,
        label: copy.fieldTypes[type],
        required: !["REDACTION", "CHECKBOX", "RADIO", "DATE_SIGNED", "FULL_NAME"].includes(type),
        recipientIndex: type === "REDACTION" ? null : 1,
        page: targetPage,
        x: 0.12,
        y: 0.12 + Math.min(prev.filter((field) => field.page === targetPage).length, 8) * 0.06,
        width:
          type === "CHECKBOX" || type === "RADIO"
            ? 0.04
            : type === "INITIALS"
              ? 0.1
              : type === "REDACTION"
                ? 0.22
                : 0.28,
        height:
          type === "SIGNATURE"
            ? 0.08
            : type === "INITIALS"
              ? 0.05
              : type === "CHECKBOX" || type === "RADIO"
                ? 0.03
                : type === "REDACTION"
                  ? 0.035
                  : 0.045,
        placeholder: null,
        defaultValue: null,
        fontSize: null,
        sortOrder: prev.length,
        groupName: type === "RADIO" ? "group-1" : null,
        optionValue: type === "RADIO" ? copy.fieldTypes[type] : null,
      },
    ]);
    setSelectedFieldId(id);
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
    let ok = true;
    if (editableDirty) {
      ok = await saveEditableContent();
    }
    if (ok && (fieldsDirty || recipientsDirty)) {
      ok = await saveFields();
    }
    return ok;
  }

  /** The sender's blanks on the template being sent (role 0). */
  const sendSenderFields = useMemo(
    () => (sendTemplate?.fields ?? []).filter((field) => field.recipientIndex === SENDER_ROLE && field.type !== "REDACTION"),
    [sendTemplate],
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
        };
        error?: string;
      }>(res);
      if (!res.ok || !data.envelope) throw new Error(data.error || copy.loadEnvelopeFailed);
      const senderIds = new Set(sendSenderFields.map((field) => field.id));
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
      <div className="max-w-7xl space-y-5 p-3 sm:p-6">
        <h1 className="sr-only">{copy.pageTitle}</h1>
        <div className="flex justify-end">
          <Link href="/contracts/templates/new" className="btn-primary text-center">
            {copy.createTemplate}
          </Link>
        </div>

        {error && <div className="rounded-lg border border-[color:var(--bad-fg)]/30 bg-[var(--bad-bg)] p-3 text-sm text-[color:var(--bad-fg)]">{error}</div>}
        {notice && <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-700">{notice}</div>}

        <section className="card p-4">
          <h2 className="text-lg font-semibold">{copy.templatesHeading}</h2>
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

        <section className="card p-4">
          <h2 className="text-lg font-semibold">{copy.sendHeading}</h2>
          <div className="mt-3 grid gap-3 lg:grid-cols-2">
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
                fields={sendTemplate.fields.filter((field) => field.type !== "REDACTION")}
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

        <section className="card p-4">
          <h2 className="text-lg font-semibold">{copy.envelopesHeading}</h2>
          <div className="mt-3 overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead className="text-left text-[var(--ink-soft)]">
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

        <section className="card p-4">
          <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 className="text-lg font-semibold">{copy.historyHeading}</h2>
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
                    <div className="mb-1 text-xs text-[var(--ink-soft)]">Page {page.page}</div>
                    <div
                      className="relative w-full overflow-hidden rounded-lg border border-[var(--line-strong)] bg-white dark:border-neutral-700 dark:bg-[var(--ink)]"
                      style={{ aspectRatio: `${page.width} / ${page.height}` }}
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
                        const isSelected = field.id === selectedFieldId;
                        return (
                        <div
                          key={field.id}
                          role="button"
                          tabIndex={0}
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
                            const rect = event.currentTarget.parentElement?.getBoundingClientRect();
                            if (!rect) return;
                            const minSize = fieldMinSize(field.type);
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
                {(["SIGNATURE", "INITIALS", "DATE", "TEXT", "CHECKBOX", "RADIO", "DATE_SIGNED", "FULL_NAME", "REDACTION"] as FieldType[]).map((type) => (
                  <button key={type} type="button" className="btn-secondary text-sm" onClick={() => addField(type)}>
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
