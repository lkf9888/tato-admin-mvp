"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";

import { BookingSpinner, BusyLabel } from "@/components/booking-spinner";
import { SignaturePad } from "@/components/signature-pad";

/**
 * The page a signer opens from their link (rebuilt from HostHub's, v1.93.0).
 *
 * Signatures and initials are drawn in a full-width sheet -- a box on the
 * page is a few millimetres tall on a phone -- and on a phone text boxes
 * open there too. "Next" walks through what is still required, a drawn
 * signature can be put into every other empty box of its kind, and what the
 * sender filled in or earlier signers gave is shown on the page, not edited.
 */
type FieldType =
  | "SIGNATURE"
  | "TEXT"
  | "DATE"
  | "CHECKBOX"
  | "INITIALS"
  | "DATE_SIGNED"
  | "FULL_NAME"
  | "RADIO";

const DRAWN: ReadonlySet<FieldType> = new Set(["SIGNATURE", "INITIALS"]);
const AUTO: ReadonlySet<FieldType> = new Set(["DATE_SIGNED", "FULL_NAME"]);

type Field = {
  id: string;
  type: FieldType;
  label: string;
  required: boolean;
  placeholder: string | null;
  defaultValue: string | null;
  page: number;
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize: number | null;
  groupName?: string | null;
  optionValue?: string | null;
};

/** What the sender filled in and earlier signers gave: shown, not editable. */
type ContextValue = {
  field: Field;
  value: string | null;
  checked: boolean | null;
  signature: string | null;
  by: "sender" | "signer";
};

type PageSize = { page: number; width: number; height: number };

type SignPayload = {
  brandName: string | null;
  recipient: {
    id: string;
    name: string;
    email: string;
    signingOrder: number;
    status: string;
  };
  envelope: {
    id: string;
    title: string;
    message: string | null;
    status: string;
    signedPdfUrl: string | null;
  };
  template: {
    name: string;
    pdfUrl: string;
    pageCount: number;
    pageSizes?: unknown;
    fields: Field[];
  };
  existingValues: Array<{
    fieldId: string;
    value: string | null;
    signature: string | null;
    checked: boolean | null;
  }>;
  context?: ContextValue[];
};

type FieldState = {
  value: string;
  signature: string;
  checked: boolean;
};

const EMPTY: FieldState = { value: "", signature: "", checked: false };

type SignLocale = "en" | "zh-CN" | "zh-TW";

const SIGN_LOCALES: Array<{ value: SignLocale; label: string }> = [
  { value: "en", label: "English" },
  { value: "zh-CN", label: "简体中文" },
  { value: "zh-TW", label: "繁體中文" },
];

const PdfPageCanvas = dynamic(
  () => import("@/components/pdf-page-canvas").then((module) => module.PdfPageCanvas),
  {
    ssr: false,
    loading: () => (
      <div className="absolute inset-0 flex items-center justify-center bg-white text-[var(--ink-soft)]">
        <BookingSpinner className="h-6 w-6" />
      </div>
    ),
  },
);

type SignCopy = {
  loading: string;
  unableToLoad: string;
  consentRequired: string;
  unableToSubmit: string;
  submitTimedOut: string;
  pdfPending: string;
  closed: string;
  document: string;
  signer: string;
  instruction: string;
  signedNotice: string;
  downloadCompletedPdf: string;
  pageLabel: string;
  consent: string;
  submitting: string;
  keepOpen: string;
  submitSignature: string;
  clear: string;
  tapToSign: string;
  tapToInitial: string;
  padDone: string;
  padCancel: string;
  padNext: string;
  checkboxDefault: string;
  language: string;
  eSignature: string;
  remaining: string;
  allDone: string;
  nextField: string;
  applySignatureToAll: string;
  applyInitialsToAll: string;
  dateSignedAuto: string;
  fullNameAuto: string;
  filledBySender: string;
  filledByEarlier: string;
  declineLink: string;
  declineTitle: string;
  declineReasonPlaceholder: string;
  declineConfirm: string;
  declineCancel: string;
  declinedNotice: string;
};

const SIGN_COPY: Record<SignLocale, SignCopy> = {
  en: {
    loading: "Loading signing request...",
    unableToLoad: "Unable to load signing request.",
    consentRequired: "Please confirm that you agree to use electronic signatures.",
    unableToSubmit: "Unable to submit signature.",
    submitTimedOut:
      "This is taking longer than expected. Your signature may already be saved -- reload this page to check before signing again.",
    pdfPending:
      "Your signature is saved. The final document is still being prepared and will arrive by email shortly.",
    closed: "This signing request is no longer open.",
    document: "Document",
    signer: "Signer",
    instruction: "Fill the highlighted fields directly on the document.",
    signedNotice: "You have signed this document.",
    downloadCompletedPdf: "Download completed PDF",
    pageLabel: "Page {n}",
    consent:
      "By submitting, I agree to use electronic signatures and confirm that the information I provided is accurate.",
    submitting: "Submitting...",
    keepOpen: "Preparing the signed document -- this can take up to a minute. Please don't close this page.",
    submitSignature: "Submit signature",
    clear: "Clear",
    tapToSign: "Tap to sign",
    tapToInitial: "Tap to initial",
    padDone: "Done",
    padCancel: "Cancel",
    padNext: "Next",
    checkboxDefault: "I agree",
    language: "Language",
    eSignature: "eSignature",
    remaining: "{n} required fields left",
    allDone: "All required fields are filled",
    nextField: "Next",
    applySignatureToAll: "Use this signature for the other {n}",
    applyInitialsToAll: "Use these initials for the other {n}",
    dateSignedAuto: "Date signed (filled in when you submit)",
    fullNameAuto: "Your name (filled in for you)",
    filledBySender: "Filled in by the sender",
    filledByEarlier: "Filled in by an earlier signer",
    declineLink: "I don't agree -- decline to sign",
    declineTitle: "Decline to sign this document",
    declineReasonPlaceholder: "Optionally say why; the sender will see it",
    declineConfirm: "Decline",
    declineCancel: "Cancel",
    declinedNotice: "You declined to sign this document. The sender has been told.",
  },
  "zh-CN": {
    loading: "正在加载签署请求...",
    unableToLoad: "无法加载签署请求。",
    consentRequired: "请先确认同意使用电子签名。",
    unableToSubmit: "无法提交签名。",
    submitTimedOut: "提交时间过长。您的签名可能已经保存，请刷新本页确认后再决定是否重新签署。",
    pdfPending: "签名已保存。最终文件还在生成，稍后会通过电子邮件发给您。",
    closed: "这个签署请求已经关闭。",
    document: "文件",
    signer: "签署人",
    instruction: "请直接在文件上填写高亮字段。",
    signedNotice: "您已签署此文件。",
    downloadCompletedPdf: "下载已完成 PDF",
    pageLabel: "第 {n} 页",
    consent: "提交即表示我同意使用电子签名，并确认我填写的信息准确无误。",
    submitting: "正在提交...",
    keepOpen: "正在生成签好的文件，可能需要一分钟。请不要关闭这个页面。",
    submitSignature: "提交签名",
    clear: "清除",
    tapToSign: "点击签名",
    tapToInitial: "点击签姓名缩写",
    padDone: "完成",
    padCancel: "取消",
    padNext: "下一处",
    checkboxDefault: "我同意",
    language: "语言",
    eSignature: "电子签名",
    remaining: "还有 {n} 处必填",
    allDone: "必填项都填好了",
    nextField: "下一处",
    applySignatureToAll: "用这个签名填其余 {n} 处",
    applyInitialsToAll: "用这个缩写填其余 {n} 处",
    dateSignedAuto: "签署日期（提交时自动填写）",
    fullNameAuto: "您的姓名（自动填写）",
    filledBySender: "发件人填写",
    filledByEarlier: "已签署方填写",
    declineLink: "我不同意，拒绝签署",
    declineTitle: "拒绝签署这份文件",
    declineReasonPlaceholder: "可以写明原因，会转告发件人（选填）",
    declineConfirm: "确认拒签",
    declineCancel: "取消",
    declinedNotice: "您已拒绝签署这份文件，发件人已收到通知。",
  },
  "zh-TW": {
    loading: "正在載入簽署請求...",
    unableToLoad: "無法載入簽署請求。",
    consentRequired: "請先確認同意使用電子簽名。",
    unableToSubmit: "無法提交簽名。",
    submitTimedOut: "提交耗時過長。您的簽名可能已儲存，請重新整理本頁確認後再決定是否重新簽署。",
    pdfPending: "簽名已儲存。最終文件仍在產生中，稍後會透過電子郵件寄給您。",
    closed: "這個簽署請求已經關閉。",
    document: "文件",
    signer: "簽署人",
    instruction: "請直接在文件上填寫高亮欄位。",
    signedNotice: "您已簽署此文件。",
    downloadCompletedPdf: "下載已完成 PDF",
    pageLabel: "第 {n} 頁",
    consent: "提交即表示我同意使用電子簽名，並確認我填寫的資訊準確無誤。",
    submitting: "正在提交...",
    keepOpen: "正在產生簽好的文件，可能需要一分鐘。請不要關閉這個頁面。",
    submitSignature: "提交簽名",
    clear: "清除",
    tapToSign: "點擊簽名",
    tapToInitial: "點擊簽姓名縮寫",
    padDone: "完成",
    padCancel: "取消",
    padNext: "下一處",
    checkboxDefault: "我同意",
    language: "語言",
    eSignature: "電子簽名",
    remaining: "還有 {n} 處必填",
    allDone: "必填項都填好了",
    nextField: "下一處",
    applySignatureToAll: "用這個簽名填其餘 {n} 處",
    applyInitialsToAll: "用這個縮寫填其餘 {n} 處",
    dateSignedAuto: "簽署日期（提交時自動填寫）",
    fullNameAuto: "您的姓名（自動填寫）",
    filledBySender: "寄件人填寫",
    filledByEarlier: "已簽署方填寫",
    declineLink: "我不同意，拒絕簽署",
    declineTitle: "拒絕簽署這份文件",
    declineReasonPlaceholder: "可以寫明原因，會轉告寄件人（選填）",
    declineConfirm: "確認拒簽",
    declineCancel: "取消",
    declinedNotice: "您已拒絕簽署這份文件，寄件人已收到通知。",
  },
};

function preferredSignLocale(): SignLocale {
  if (typeof navigator === "undefined") return "en";
  const language = navigator.language.toLowerCase();
  if (language.includes("tw") || language.includes("hk") || language.includes("hant")) return "zh-TW";
  if (language.startsWith("zh")) return "zh-CN";
  return "en";
}

/** Widest a page is drawn, and the scale below which its boxes go to the sheet. */
const MAX_PAGE_WIDTH = 920;
const COMPACT_SCALE = 0.75;

export default function SignContractClient({ token }: { token: string }) {
  const [data, setData] = useState<SignPayload | null>(null);
  const [values, setValues] = useState<Record<string, FieldState>>({});
  // The box being filled in the sheet: a signature or initials (always), or
  // on a phone a text box too.
  const [padField, setPadField] = useState<Field | null>(null);
  /** The sheet's draft: a drawing as a data URL, or the text typed. */
  const [padDraft, setPadDraft] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [longSubmit, setLongSubmit] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [completedUrl, setCompletedUrl] = useState<string | null>(null);
  const [consent, setConsent] = useState(false);
  const [missingId, setMissingId] = useState<string | null>(null);
  const [declineOpen, setDeclineOpen] = useState(false);
  const [declineReason, setDeclineReason] = useState("");
  const [declining, setDeclining] = useState(false);
  const [declined, setDeclined] = useState(false);
  const [locale, setLocale] = useState<SignLocale>(() => preferredSignLocale());
  const [measuredPageSizes, setMeasuredPageSizes] = useState<Record<number, PageSize>>({});
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [scrollerWidth, setScrollerWidth] = useState(MAX_PAGE_WIDTH);

  const copy = SIGN_COPY[locale];

  // The operator's name in the tab, not TATO's.
  useEffect(() => {
    if (data) document.title = data.brandName ? `${data.envelope.title} · ${data.brandName}` : data.envelope.title;
  }, [data]);

  // Most signers are done in a second; the last one waits for the PDF, so
  // the "keep this page open" line only shows once the wait is clearly long.
  useEffect(() => {
    if (!submitting) {
      setLongSubmit(false);
      return;
    }
    const timer = setTimeout(() => setLongSubmit(true), 1500);
    return () => clearTimeout(timer);
  }, [submitting]);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(`/api/contracts/sign/${token}`);
        const payload = await readJsonResponse<SignPayload & { error?: string }>(res);
        if (!res.ok) throw new Error(payload.error || SIGN_COPY.en.unableToLoad);
        if (cancelled) return;
        setData(payload);
        setMeasuredPageSizes({});
        const openedDate = todayDateInputValue();
        const next: Record<string, FieldState> = {};
        for (const field of payload.template.fields as Field[]) {
          const existing = payload.existingValues.find((item) => item.fieldId === field.id);
          next[field.id] = {
            value:
              existing?.value ||
              (field.type === "DATE" || field.type === "DATE_SIGNED"
                ? openedDate
                : field.type === "FULL_NAME"
                  ? payload.recipient.name
                  : field.defaultValue || ""),
            signature: existing?.signature || "",
            checked:
              existing?.checked ??
              ((field.type === "CHECKBOX" || field.type === "RADIO") && field.defaultValue === "true"),
          };
        }
        setValues(next);
        setCompletedUrl(payload.envelope.signedPdfUrl || null);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : String(err));
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [token]);

  // How wide a page can be drawn, to know which boxes are too small to use
  // in place on this screen.
  useEffect(() => {
    const el = scrollerRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const style = window.getComputedStyle(el);
    const inner = el.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    if (inner > 0) setScrollerWidth(Math.max(280, Math.floor(inner)));
    const observer = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width;
      if (width) setScrollerWidth(Math.max(280, Math.floor(width)));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [data]);

  const storedPageSizes = useMemo(() => defaultPageSizes(data?.template), [data?.template]);
  const pageSizes = useMemo(
    () => mergeMeasuredPageSizes(storedPageSizes, measuredPageSizes),
    [storedPageSizes, measuredPageSizes],
  );
  const handlePdfPageMeasured = useCallback((size: PageSize) => {
    setMeasuredPageSizes((current) => {
      const existing = current[size.page];
      if (existing && isSamePageSize(existing, size)) return current;
      return { ...current, [size.page]: size };
    });
  }, []);

  const fields = useMemo(() => data?.template.fields ?? [], [data]);
  const requiredLeft = useMemo(() => missingRequired(fields, values), [fields, values]);

  function setField(id: string, next: Partial<FieldState>) {
    setValues((current) => ({ ...current, [id]: { ...(current[id] || EMPTY), ...next } }));
    if (missingId === id) setMissingId(null);
  }

  /** Choosing one option of a radio group clears the others. */
  function chooseRadio(field: Field) {
    const group = field.groupName || field.id;
    setValues((current) => {
      const next = { ...current };
      for (const other of fields) {
        if (other.type !== "RADIO" || (other.groupName || other.id) !== group) continue;
        next[other.id] = { ...(next[other.id] || EMPTY), checked: other.id === field.id };
      }
      return next;
    });
    if (missingId === field.id) setMissingId(null);
  }

  /** Put one drawn signature (or initials) into every empty box of that kind. */
  function applyToAll(kind: "SIGNATURE" | "INITIALS", signature: string) {
    setValues((current) => {
      const next = { ...current };
      for (const field of fields) {
        if (field.type !== kind) continue;
        if (!next[field.id]?.signature) next[field.id] = { ...(next[field.id] || EMPTY), signature };
      }
      return next;
    });
  }

  /** Whether a page is drawn so small that its text boxes are filled in the sheet. */
  function compactPage(pageNumber: number) {
    const size = pageSizes.find((page) => page.page === pageNumber);
    return Math.min(MAX_PAGE_WIDTH, scrollerWidth) / (size?.width || 612) < COMPACT_SCALE;
  }

  function opensInSheet(field: Field) {
    return DRAWN.has(field.type) || ((field.type === "TEXT" || field.type === "DATE") && compactPage(field.page));
  }

  function openSheet(field: Field) {
    const state = values[field.id];
    setPadDraft(DRAWN.has(field.type) ? state?.signature || "" : state?.value || "");
    setPadField(field);
  }

  /**
   * Keep what the sheet holds; with `next`, go straight on to the next empty
   * required box -- one sheet after another instead of closing, finding the
   * box, tapping it and opening the next.
   */
  function closeSheet(save: boolean, next = false) {
    const field = padField;
    if (!field) return;
    const update: Partial<FieldState> = DRAWN.has(field.type) ? { signature: padDraft } : { value: padDraft };
    if (save) setField(field.id, update);
    setPadField(null);
    if (!next) return;
    const after = { ...values, [field.id]: { ...(values[field.id] || EMPTY), ...(save ? update : {}) } };
    const following = missingRequired(fields, after).find((item) => item.id !== field.id);
    if (!following) return;
    scrollToField(following.id);
    if (opensInSheet(following)) openSheet(following);
  }

  function scrollToField(id: string) {
    const el = document.querySelector<HTMLElement>(`[data-field-id="${id}"]`);
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
    setMissingId(id);
  }

  async function decline() {
    setDeclining(true);
    setError(null);
    try {
      const res = await fetch(`/api/contracts/sign/${token}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "decline", reason: declineReason }),
      });
      const payload = await readJsonResponse<{ error?: string }>(res);
      if (!res.ok) throw new Error(payload.error || copy.unableToSubmit);
      setDeclined(true);
      setDeclineOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setDeclining(false);
    }
  }

  async function submit() {
    if (!data) return;
    if (!consent) {
      setError(copy.consentRequired);
      return;
    }
    const firstMissing = requiredLeft[0];
    if (firstMissing) {
      scrollToField(firstMissing.id);
      setError(copy.remaining.replace("{n}", String(requiredLeft.length)));
      return;
    }
    setSubmitting(true);
    setError(null);
    // The last signer waits while the document is made, but never forever:
    // an unbounded request left signers staring at a stuck button with no way
    // to tell whether it had worked.
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 120_000);
    try {
      const res = await fetch(`/api/contracts/sign/${token}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          consent: true,
          consentText: copy.consent,
          values: data.template.fields.map((field) => ({
            fieldId: field.id,
            value: values[field.id]?.value || "",
            signature: values[field.id]?.signature || "",
            checked: values[field.id]?.checked === true,
          })),
        }),
      });
      const payload = await readJsonResponse<{
        completed?: boolean;
        signedPdfUrl?: string;
        pdfPending?: boolean;
        error?: string;
        fieldId?: string;
      }>(res);
      if (!res.ok) {
        if (payload.fieldId) scrollToField(payload.fieldId);
        throw new Error(
          payload.error === "consent_required" ? copy.consentRequired : payload.error || copy.unableToSubmit,
        );
      }
      // The signature is stored even when the document isn't ready yet; say
      // so instead of leaving the page looking unfinished.
      if (payload.pdfPending) setError(copy.pdfPending);
      if (payload.completed && payload.signedPdfUrl) setCompletedUrl(payload.signedPdfUrl);
      setData((current) =>
        current
          ? {
              ...current,
              recipient: { ...current.recipient, status: "SIGNED" },
              envelope: {
                ...current.envelope,
                status: payload.completed ? "COMPLETED" : current.envelope.status,
                signedPdfUrl: payload.signedPdfUrl || current.envelope.signedPdfUrl,
              },
            }
          : current,
      );
    } catch (err) {
      const aborted = (err as { name?: string })?.name === "AbortError";
      setError(aborted ? copy.submitTimedOut : err instanceof Error ? err.message : String(err));
    } finally {
      clearTimeout(timeout);
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <main className="min-h-screen bg-[var(--surface-muted)] p-6 text-[var(--ink)]">
        <div className="mx-auto max-w-3xl rounded-lg border bg-white p-8">
          <span className="inline-flex items-center gap-2" role="status">
            <BookingSpinner />
            {copy.loading}
          </span>
        </div>
      </main>
    );
  }

  if (error && !data) {
    return (
      <main className="min-h-screen bg-[var(--surface-muted)] p-6 text-[var(--ink)]">
        <div className="mx-auto max-w-3xl rounded-lg border border-red-200 bg-white p-8 text-red-700">
          {error}
        </div>
      </main>
    );
  }

  if (!data) return null;
  const alreadySigned = data.recipient.status === "SIGNED";
  const isDeclined = declined || data.recipient.status === "DECLINED";
  const finished = alreadySigned || isDeclined;
  const fieldsByPage = new Map<number, Field[]>();
  for (const field of data.template.fields) {
    const page = Math.max(1, Number(field.page) || 1);
    fieldsByPage.set(page, [...(fieldsByPage.get(page) || []), field]);
  }
  const contextByPage = new Map<number, ContextValue[]>();
  for (const item of data.context ?? []) {
    const page = Math.max(1, Number(item.field.page) || 1);
    contextByPage.set(page, [...(contextByPage.get(page) || []), item]);
  }
  const drawnSignature = fields.find((f) => f.type === "SIGNATURE" && values[f.id]?.signature);
  const emptySignatures = fields.filter((f) => f.type === "SIGNATURE" && !values[f.id]?.signature).length;
  const drawnInitials = fields.find((f) => f.type === "INITIALS" && values[f.id]?.signature);
  const emptyInitials = fields.filter((f) => f.type === "INITIALS" && !values[f.id]?.signature).length;

  return (
    <main className="min-h-screen bg-[var(--surface-muted)] p-3 text-[var(--ink)] sm:p-6">
      <div className="mx-auto max-w-7xl space-y-4">
        <section className="rounded-lg border bg-white p-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
            <div>
              <div className="text-xs font-bold uppercase tracking-[0.16em] text-[var(--ink)]">
                {data.brandName ? `${data.brandName} · ${copy.eSignature}` : copy.eSignature}
              </div>
              <h1 className="mt-2 text-2xl font-semibold">{data.envelope.title}</h1>
              <p className="mt-1 text-sm text-[var(--ink-soft)]">
                {copy.document}: {data.template.name} · {copy.signer} {data.recipient.signingOrder}:{" "}
                {data.recipient.name}
              </p>
              {data.envelope.message && (
                <div className="mt-3 rounded-lg bg-[var(--surface-muted)] p-3 text-sm text-[var(--ink-mid)]">
                  {data.envelope.message}
                </div>
              )}
            </div>
            <div className="flex flex-col gap-3 sm:flex-row lg:flex-col">
              <label className="flex items-center gap-2 rounded-lg border bg-white px-3 py-2 text-sm text-[var(--ink-mid)]">
                <span>{copy.language}</span>
                <select
                  className="rounded-lg border border-[var(--line)] bg-white px-2 py-1 font-semibold text-[var(--ink)]"
                  value={locale}
                  onChange={(event) => setLocale(event.target.value as SignLocale)}
                >
                  {SIGN_LOCALES.map((item) => (
                    <option key={item.value} value={item.value}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </label>
              <div className="rounded-lg border border-blue-100 bg-blue-50 px-4 py-3 text-sm text-blue-900">
                {copy.instruction}
              </div>
            </div>
          </div>
          {error && (
            <div className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
              {error}
            </div>
          )}
          {isDeclined && (
            <div className="mt-4 rounded-lg border border-[var(--line-strong)] bg-[var(--surface-muted)] p-3 text-sm text-[var(--ink-mid)]">
              {copy.declinedNotice}
            </div>
          )}
          {alreadySigned && (
            <div className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-700">
              {copy.signedNotice}
              {completedUrl && (
                <div className="mt-2">
                  <a className="font-semibold underline" href={completedUrl} target="_blank" rel="noreferrer">
                    {copy.downloadCompletedPdf}
                  </a>
                </div>
              )}
            </div>
          )}
        </section>

        <section className="rounded-lg border bg-white p-3 sm:p-4">
          <div
            ref={scrollerRef}
            className="max-h-[calc(100vh-220px)] overflow-auto rounded-lg bg-[var(--surface-muted)] p-3"
          >
            <div className="space-y-5">
              {pageSizes.map((page) => {
                const displayScale = Math.min(MAX_PAGE_WIDTH, scrollerWidth) / page.width;
                return (
                  <div key={page.page} className="mx-auto max-w-[920px]">
                    <div className="mb-1 text-xs font-medium text-[var(--ink-soft)]">
                      {copy.pageLabel.replace("{n}", String(page.page))}
                    </div>
                    <div
                      className="relative w-full overflow-hidden rounded-lg border border-[var(--line-strong)] bg-white"
                      style={{ aspectRatio: `${page.width} / ${page.height}` }}
                    >
                      <PdfPageCanvas
                        url={data.template.pdfUrl}
                        pageNumber={page.page}
                        className="absolute inset-0 h-full w-full bg-white"
                        onPageMeasured={handlePdfPageMeasured}
                      />
                      <div className="absolute inset-0">
                        {(contextByPage.get(page.page) || []).map((item) => (
                          <ContextField
                            key={item.field.id}
                            item={item}
                            scale={displayScale}
                            title={item.by === "sender" ? copy.filledBySender : copy.filledByEarlier}
                          />
                        ))}
                        {(fieldsByPage.get(page.page) || []).map((field) => (
                          <DocumentField
                            key={field.id}
                            field={field}
                            state={values[field.id] || EMPTY}
                            disabled={finished || submitting}
                            missing={missingId === field.id}
                            checkboxLabel={copy.checkboxDefault}
                            autoLabel={field.type === "DATE_SIGNED" ? copy.dateSignedAuto : copy.fullNameAuto}
                            tapLabel={field.type === "INITIALS" ? copy.tapToInitial : copy.tapToSign}
                            showLabel={displayScale >= COMPACT_SCALE}
                            inSheet={opensInSheet(field)}
                            onChange={(next) => setField(field.id, next)}
                            onChoose={() => chooseRadio(field)}
                            onOpenPad={() => openSheet(field)}
                          />
                        ))}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {!finished && (
          <section className="sticky bottom-3 z-20 rounded-lg border bg-white p-4 shadow-lg">
            <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
              <span className={requiredLeft.length ? "font-semibold text-amber-700" : "font-semibold text-emerald-700"}>
                {requiredLeft.length ? copy.remaining.replace("{n}", String(requiredLeft.length)) : copy.allDone}
              </span>
              {requiredLeft.length > 0 && (
                <button
                  type="button"
                  className="rounded-md border border-[var(--line-strong)] px-2 py-1 text-xs font-semibold"
                  onClick={() => {
                    const field = requiredLeft[0];
                    scrollToField(field.id);
                    if (opensInSheet(field)) openSheet(field);
                  }}
                >
                  {copy.nextField}
                </button>
              )}
              {drawnSignature && emptySignatures > 0 && (
                <button
                  type="button"
                  className="rounded-md border border-blue-300 bg-blue-50 px-2 py-1 text-xs font-semibold text-blue-800"
                  onClick={() => applyToAll("SIGNATURE", values[drawnSignature.id].signature)}
                >
                  {copy.applySignatureToAll.replace("{n}", String(emptySignatures))}
                </button>
              )}
              {drawnInitials && emptyInitials > 0 && (
                <button
                  type="button"
                  className="rounded-md border border-blue-300 bg-blue-50 px-2 py-1 text-xs font-semibold text-blue-800"
                  onClick={() => applyToAll("INITIALS", values[drawnInitials.id].signature)}
                >
                  {copy.applyInitialsToAll.replace("{n}", String(emptyInitials))}
                </button>
              )}
            </div>
            <label className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
              <input
                type="checkbox"
                className="mt-1 shrink-0"
                checked={consent}
                onChange={(event) => setConsent(event.target.checked)}
              />
              <span>{copy.consent}</span>
            </label>
            {longSubmit && (
              <p className="mt-3 flex items-center gap-2 text-sm text-[var(--ink-mid)]" role="status">
                <BookingSpinner />
                {copy.keepOpen}
              </p>
            )}
            <button
              type="button"
              className="mt-3 w-full rounded-lg bg-[var(--ink)] px-4 py-3 font-semibold text-white disabled:opacity-50"
              disabled={submitting}
              onClick={submit}
            >
              <BusyLabel busy={submitting} idle={copy.submitSignature} working={copy.submitting} />
            </button>
            {declineOpen ? (
              <div className="mt-3 rounded-lg border border-[var(--line-strong)] bg-[var(--surface-muted)] p-3 text-sm">
                <div className="font-semibold">{copy.declineTitle}</div>
                <textarea
                  className="mt-2 w-full rounded-md border border-[var(--line-strong)] bg-white p-2 text-base"
                  rows={2}
                  value={declineReason}
                  placeholder={copy.declineReasonPlaceholder}
                  onChange={(event) => setDeclineReason(event.target.value)}
                />
                <div className="mt-2 flex gap-2">
                  <button
                    type="button"
                    className="rounded-md bg-red-600 px-3 py-1.5 font-semibold text-white disabled:opacity-50"
                    disabled={declining}
                    onClick={decline}
                  >
                    <BusyLabel busy={declining} idle={copy.declineConfirm} working={copy.declineConfirm} />
                  </button>
                  <button type="button" className="rounded-md border px-3 py-1.5" onClick={() => setDeclineOpen(false)}>
                    {copy.declineCancel}
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                className="mt-2 w-full text-center text-xs text-[var(--ink-soft)] underline"
                onClick={() => setDeclineOpen(true)}
              >
                {copy.declineLink}
              </button>
            )}
          </section>
        )}
      </div>

      {padField && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-3 sm:items-center"
          role="dialog"
          aria-modal="true"
          aria-label={padField.label}
          onClick={() => closeSheet(false)}
        >
          <div className="w-full max-w-lg rounded-lg bg-white p-4 shadow-xl" onClick={(event) => event.stopPropagation()}>
            <div className="text-sm font-semibold text-[var(--ink)]">
              {padField.label}
              <span className="ml-2 font-normal text-[var(--ink-soft)]">{data.recipient.name}</span>
            </div>
            {DRAWN.has(padField.type) ? (
              <SignaturePad clearLabel={copy.clear} value={padDraft} onChange={setPadDraft} />
            ) : (
              <input
                // 16px: smaller makes iOS zoom the page when the box takes focus.
                className="mt-2 w-full rounded-lg border border-[var(--line-strong)] px-3 py-2.5 text-base outline-none focus:border-blue-500"
                type={padField.type === "DATE" ? "date" : "text"}
                autoFocus
                value={padDraft}
                placeholder={padField.placeholder || padField.label}
                onChange={(event) => setPadDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") closeSheet(true, true);
                }}
              />
            )}
            <div className="mt-3 flex flex-wrap justify-end gap-2">
              <button type="button" className="rounded-md border px-4 py-2 text-sm" onClick={() => closeSheet(false)}>
                {copy.padCancel}
              </button>
              <button
                type="button"
                className="rounded-md border border-[var(--ink)] px-4 py-2 text-sm font-semibold"
                onClick={() => closeSheet(true)}
              >
                {copy.padDone}
              </button>
              {missingRequired(fields, values).some((item) => item.id !== padField.id) && (
                <button
                  type="button"
                  className="rounded-md bg-[var(--ink)] px-4 py-2 text-sm font-semibold text-white"
                  onClick={() => closeSheet(true, true)}
                >
                  {copy.padNext}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

function DocumentField({
  field,
  state,
  disabled,
  missing,
  checkboxLabel,
  autoLabel,
  tapLabel,
  showLabel,
  inSheet,
  onChange,
  onChoose,
  onOpenPad,
}: {
  field: Field;
  state: FieldState;
  disabled: boolean;
  missing: boolean;
  checkboxLabel: string;
  autoLabel: string;
  tapLabel: string;
  /** Off on a phone, where the tag would be bigger than the box it names. */
  showLabel: boolean;
  /** Filled in the sheet rather than in place (text boxes on a phone). */
  inSheet: boolean;
  onChange: (next: Partial<FieldState>) => void;
  onChoose: () => void;
  onOpenPad: () => void;
}) {
  const style = {
    left: `${field.x * 100}%`,
    top: `${field.y * 100}%`,
    width: `${field.width * 100}%`,
    height: `${field.height * 100}%`,
    boxSizing: "border-box" as const,
  };
  const inputStyle = { fontSize: field.fontSize ? `${field.fontSize}px` : undefined };
  const small = field.type === "CHECKBOX" || field.type === "RADIO";

  return (
    <div
      data-field-id={field.id}
      className={`absolute box-border rounded-md border-2 bg-[var(--surface)] ring-2 ring-white/80 focus-within:ring-blue-300 ${
        missing ? "border-red-500 ring-red-200" : AUTO.has(field.type) ? "border-emerald-500" : "border-blue-500"
      }`}
      style={style}
      title={AUTO.has(field.type) ? autoLabel : field.label}
    >
      {!small && showLabel && (
        <span className="pointer-events-none absolute -top-4 left-0 max-w-full truncate rounded bg-blue-600 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-white">
          {field.label}
          {field.required && !AUTO.has(field.type) ? " *" : ""}
        </span>
      )}
      {DRAWN.has(field.type) ? (
        <button
          type="button"
          className="flex h-full w-full items-center justify-center overflow-hidden rounded-[3px] bg-white/95 text-[11px] font-semibold text-blue-700 disabled:cursor-default"
          disabled={disabled}
          onClick={onOpenPad}
          aria-label={`${field.label} · ${tapLabel}`}
        >
          {state.signature ? (
            // eslint-disable-next-line @next/next/no-img-element -- a data URL the signer just drew
            <img src={state.signature} alt="" className="h-full w-full object-contain" />
          ) : (
            <span className="truncate px-1">{tapLabel}</span>
          )}
        </button>
      ) : field.type === "CHECKBOX" ? (
        <label className="flex h-full w-full items-center justify-center" title={field.label}>
          <input
            type="checkbox"
            aria-label={field.placeholder || field.label || checkboxLabel}
            disabled={disabled}
            checked={state.checked}
            onChange={(event) => onChange({ checked: event.target.checked })}
          />
        </label>
      ) : field.type === "RADIO" ? (
        <label className="flex h-full w-full items-center justify-center" title={field.label}>
          <input
            type="radio"
            name={`radio-${field.groupName || field.id}`}
            aria-label={field.optionValue || field.label}
            disabled={disabled}
            checked={state.checked}
            onChange={onChoose}
          />
        </label>
      ) : AUTO.has(field.type) ? (
        <div className="flex h-full w-full items-center truncate px-1.5 text-sm text-emerald-900" style={inputStyle}>
          {state.value}
        </div>
      ) : inSheet ? (
        <button
          type="button"
          className="flex h-full w-full items-center overflow-hidden rounded-[3px] bg-white/95 px-1 text-left text-[11px] disabled:cursor-default"
          disabled={disabled}
          onClick={onOpenPad}
          aria-label={field.label}
        >
          <span className={`truncate ${state.value ? "text-[var(--ink)]" : "text-blue-700"}`}>
            {state.value || field.label}
          </span>
        </button>
      ) : (
        <input
          className="tap-compact h-full w-full rounded-[3px] border-0 bg-white/95 px-1.5 text-sm outline-none disabled:bg-[var(--surface-muted)]"
          style={inputStyle}
          type={field.type === "DATE" ? "date" : "text"}
          disabled={disabled}
          value={state.value}
          placeholder={field.placeholder || field.label}
          onChange={(event) => onChange({ value: event.target.value })}
        />
      )}
    </div>
  );
}

/** A value someone else gave, drawn where it will sit in the signed copy. */
function ContextField({ item, title, scale }: { item: ContextValue; title: string; scale: number }) {
  const { field } = item;
  const style = {
    left: `${field.x * 100}%`,
    top: `${field.y * 100}%`,
    width: `${field.width * 100}%`,
    height: `${field.height * 100}%`,
  };
  return (
    <div
      className="pointer-events-none absolute flex items-center overflow-hidden rounded-sm bg-amber-50/70 px-1 text-[var(--ink)]"
      style={style}
      title={title}
    >
      {item.signature ? (
        // eslint-disable-next-line @next/next/no-img-element -- a data URL drawn by an earlier signer
        <img src={item.signature} alt="" className="h-full w-full object-contain" />
      ) : field.type === "CHECKBOX" || field.type === "RADIO" ? (
        item.checked ? <span className="w-full text-center text-xs font-bold">✓</span> : null
      ) : (
        // At the size it will print, so a phone shows what fits in the box.
        <span className="truncate leading-tight" style={{ fontSize: `${Math.max(5, (field.fontSize ?? 10) * scale)}px` }}>
          {item.value}
        </span>
      )}
    </div>
  );
}

/** The required fields still empty, in page order -- what "next" walks through. */
function missingRequired(fields: Field[], values: Record<string, FieldState>): Field[] {
  const out: Field[] = [];
  const groupsDone = new Set<string>();
  const groupsSeen = new Set<string>();
  for (const field of fields) {
    if (field.type !== "RADIO") continue;
    if (values[field.id]?.checked) groupsDone.add(field.groupName || field.id);
  }
  for (const field of fields) {
    if (!field.required || AUTO.has(field.type)) continue;
    const state = values[field.id];
    if (field.type === "RADIO") {
      const group = field.groupName || field.id;
      if (!groupsDone.has(group) && !groupsSeen.has(group)) out.push(field);
      groupsSeen.add(group);
    } else if (DRAWN.has(field.type)) {
      if (!state?.signature) out.push(field);
    } else if (field.type === "CHECKBOX") {
      if (!state?.checked) out.push(field);
    } else if (!state?.value?.trim()) {
      out.push(field);
    }
  }
  return out.sort((a, b) => a.page - b.page || a.y - b.y || a.x - b.x);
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

function defaultPageSizes(template: SignPayload["template"] | null | undefined): PageSize[] {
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
  return Math.abs(left.width - right.width) < 0.01 && Math.abs(left.height - right.height) < 0.01;
}

function todayDateInputValue() {
  const now = new Date();
  const year = now.getFullYear();
  const month = `${now.getMonth() + 1}`.padStart(2, "0");
  const day = `${now.getDate()}`.padStart(2, "0");
  return `${year}-${month}-${day}`;
}
