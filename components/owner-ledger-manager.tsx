"use client";

import Link from "next/link";
import { useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import { SearchableSelect } from "@/components/searchable-select";
import type { Locale } from "@/lib/i18n";
import { cn, formatCurrency, formatCurrencyInputText, formatDate } from "@/lib/utils";

const OwnerLedgerKind = {
  OWNER_NET_EARNING: "OWNER_NET_EARNING",
  MANAGER_COMMISSION: "MANAGER_COMMISSION",
  CLEANING_FEE: "CLEANING_FEE",
  EXPENSE_REIMBURSEMENT: "EXPENSE_REIMBURSEMENT",
  MANUAL_ADJUSTMENT: "MANUAL_ADJUSTMENT",
  SETTLEMENT_PAYMENT: "SETTLEMENT_PAYMENT",
  DIRECT_TO_OWNER: "DIRECT_TO_OWNER",
} as const;

type OwnerLedgerKind = (typeof OwnerLedgerKind)[keyof typeof OwnerLedgerKind];

type OwnerOption = {
  id: string;
  name: string;
};

type VehicleOption = {
  id: string;
  label: string;
};

type LedgerReceipt = {
  id: string;
  url: string;
  filename: string | null;
  contentType: string | null;
  size: number | null;
  uploadedAt: string;
};

type LedgerItem = {
  id: string;
  ownerId: string;
  vehicleId: string | null;
  orderId: string | null;
  kind: OwnerLedgerKind;
  amount: number;
  occurredAt: string;
  note: string | null;
  isAuto: boolean;
  /** Set when a recurring expense wrote this row. */
  recurringExpenseId?: string | null;
  createdAt: string;
  receipts?: LedgerReceipt[];
  vehicle: {
    id: string;
    plateNumber: string;
    nickname: string;
    brand: string;
    model: string;
    year: number;
  } | null;
  order: {
    id: string;
    renterName: string;
    pickupDatetime: string;
    returnDatetime: string;
  } | null;
};

type RecurringRule = {
  id: string;
  amount: number;
  note: string;
  interval: string;
  startOn: string;
  /** The next charge; null once stopped. */
  nextOn: string | null;
  vehicleLabel: string | null;
  stopped: boolean;
  stoppedReason: string | null;
};

type Recurrence = "" | "WEEKLY" | "MONTHLY";

/** What people most often put on a schedule; one tap fills the note. */
const RECURRING_PRESETS_ZH = ["GPS 月费", "保险", "停车", "贷款/租赁", "牌照"];
const RECURRING_PRESETS_EN = ["GPS subscription", "Insurance", "Parking", "Loan / lease", "Plates"];

type ModalState =
  | null
  | { mode: "create"; kind: OwnerLedgerKind }
  | { mode: "edit"; item: LedgerItem };

function copy(locale: Locale, operatorName: string) {
  return locale !== "en"
    ? {
        title: "流水账",
        backPrefix: "返回",
        viewAsOwner: "以车主视角查看",
        currentBalance: "当前余额",
        tatoOwesOwner: `${operatorName} 应付给车主`,
        ownerOwesTato: "车主应付给 TATO",
        zeroBalance: "账目已结清",
        periodSubtotal: "筛选区间小计",
        addExpense: "添加报销",
        addPayment: "记录收款",
        addAdjustment: "手动调整",
        resync: "重新同步自动行",
        resyncing: "同步中...",
        confirmResync: "重新同步会按订单重建自动账目，手动账目和凭证会保留。继续吗？",
        dateFrom: "起始",
        dateTo: "截止",
        clearDateRange: "清除筛选",
        empty: "暂无账目。请先给车辆绑定车主并重新同步，或手动添加一条账目。",
        date: "日期",
        type: "类型",
        detail: "说明",
        credit: "收入（车主得款）",
        balance: "余额",
        breakdownToggle: "计算明细(内部)",
        breakdownGross: "Turo 打款",
        breakdownPaidOut: (amount: string) => `（到账 ${amount}，按客人价扣）`,
        breakdownNet: "车主净收益",
        debit: "支出（车主抵扣）",
        auto: "auto",
        edit: "修改",
        delete: "删除",
        confirmDelete: "确定删除这条账目吗？",
        notifyOwner: "通知车主对账单已出",
        notifyTitle: "邮件通知车主",
        notifyIntro: "邮件里只有车主的只读账本链接，不含任何金额。车主还没有链接的话会自动建一个。",
        sendTo: (email: string) => `收件人：${email}`,
        noOwnerEmail: "这位车主还没有邮箱，先在车主资料里填上。",
        editOwner: "去填写",
        notifyNote: "附言（可选）",
        notifyNotePlaceholder: "比如：9 月的 GPS 费已经扣了。",
        emailLanguage: "邮件语言",
        send: "发送",
        sending: "发送中…",
        sent: (email: string) => `已发送到 ${email}`,
        sendFailed: "发送失败，请稍后再试。",
        emailNotConfigured: "邮件服务还没有配置。",
        confirmDeleteRecurring: "这一笔是固定扣款写的。删除后这条固定扣款会停止，以后不再自动记账。确定删除？",
        repeat: "重复",
        repeatNone: "不重复",
        repeatWeekly: "每周",
        repeatMonthly: "每月",
        repeatHint: "这一笔是第一期，之后每期自动记一笔，直到停止。",
        recurringTitle: "固定扣款",
        recurringBadge: "固定",
        nextCharge: (date: string) => `下次 ${date}`,
        startedOn: (date: string) => `从 ${date} 起`,
        stopRecurring: "停止",
        confirmStop: "停止这条固定扣款？已经记的账保留，以后不再自动记。",
        stoppedManual: "已停止",
        stoppedByDelete: "已停止（删除了其中一笔）",
        save: "保存",
        saving: "保存中...",
        cancel: "取消",
        amount: "金额",
        signedAmount: "带正负号金额",
        vehicle: "车辆",
        noVehicle: "不指定车辆",
        note: "备注",
        direction: "付款方向",
        managerToOwner: `${operatorName} → 车主`,
        ownerToManager: "车主 → TATO",
        createTitle: "新增账目",
        editTitle: "修改账目",
        autoEditHint: "自动生成的账目被修改后，会变成手动账目，后续订单同步不会覆盖这条修改。",
        receipts: "凭证",
        uploadReceipts: "上传凭证",
        dragHint: "选择图片或 PDF",
        fileCount: (count: number) => `${count} 个文件待上传`,
        uploadFailed: "账目已保存，但凭证上传失败，请重新打开账目补传。",
        remove: "移除",
        kindLabels: {
          OWNER_NET_EARNING: "车主净收益",
          MANAGER_COMMISSION: `${operatorName} 佣金`,
          DIRECT_TO_OWNER: "租金已由车主直接收取",
          CLEANING_FEE: "洗车费",
          EXPENSE_REIMBURSEMENT: "报销",
          MANUAL_ADJUSTMENT: "手动调整",
          SETTLEMENT_PAYMENT: "Payment",
        },
      }
    : {
        title: "Ledger",
        backPrefix: "Back",
        viewAsOwner: "View as owner",
        currentBalance: "Current balance",
        tatoOwesOwner: `${operatorName} owes owner`,
        ownerOwesTato: "Owner owes TATO",
        zeroBalance: "Settled",
        periodSubtotal: "Period subtotal",
        addExpense: "Add reimbursement",
        addPayment: "Record payment",
        addAdjustment: "Manual adjustment",
        resync: "Resync auto rows",
        resyncing: "Syncing...",
        confirmResync: "Resyncing rebuilds automatic rows from orders. Manual rows and receipts are preserved. Continue?",
        dateFrom: "From",
        dateTo: "To",
        clearDateRange: "Clear",
        empty: "No ledger items yet. Assign vehicles to this owner and resync, or add a manual item.",
        date: "Date",
        type: "Type",
        detail: "Description",
        credit: "Income",
        balance: "Balance",
        breakdownToggle: "How this was calculated (internal)",
        breakdownGross: "Turo payout",
        breakdownPaidOut: (amount: string) => ` (paid out ${amount}; deducted at guest price)`,
        breakdownNet: "Owner net earning",
        debit: "Deductions",
        auto: "auto",
        edit: "Edit",
        delete: "Delete",
        confirmDelete: "Delete this ledger item?",
        notifyOwner: "Tell the owner the statement is ready",
        notifyTitle: "Email the owner",
        notifyIntro:
          "The email carries only the owner's read-only ledger link, no amounts. A link is created if the owner has none.",
        sendTo: (email: string) => `To: ${email}`,
        noOwnerEmail: "This owner has no email yet. Add one to the owner's details first.",
        editOwner: "Add it",
        notifyNote: "Note (optional)",
        notifyNotePlaceholder: "For example: September's GPS fee has been charged.",
        emailLanguage: "Email language",
        send: "Send",
        sending: "Sending…",
        sent: (email: string) => `Sent to ${email}`,
        sendFailed: "Could not send. Try again later.",
        emailNotConfigured: "Email is not set up.",
        confirmDeleteRecurring:
          "A recurring expense wrote this charge. Deleting it stops the recurring expense, so no more charges are written. Delete it?",
        repeat: "Repeat",
        repeatNone: "Does not repeat",
        repeatWeekly: "Every week",
        repeatMonthly: "Every month",
        repeatHint: "This is the first charge; one more is written each period until it is stopped.",
        recurringTitle: "Recurring expenses",
        recurringBadge: "Recurring",
        nextCharge: (date: string) => `Next ${date}`,
        startedOn: (date: string) => `since ${date}`,
        stopRecurring: "Stop",
        confirmStop: "Stop this recurring expense? Charges already written stay; no more are written.",
        stoppedManual: "Stopped",
        stoppedByDelete: "Stopped (a charge was deleted)",
        save: "Save",
        saving: "Saving...",
        cancel: "Cancel",
        amount: "Amount",
        signedAmount: "Signed amount",
        vehicle: "Vehicle",
        noVehicle: "No vehicle",
        note: "Note",
        direction: "Payment direction",
        managerToOwner: `${operatorName} → owner`,
        ownerToManager: "Owner → TATO",
        createTitle: "Add ledger item",
        editTitle: "Edit ledger item",
        autoEditHint: "Editing an auto row turns it into a manual row so future order syncs will not overwrite it.",
        receipts: "Receipts",
        uploadReceipts: "Upload receipts",
        dragHint: "Choose images or PDFs",
        fileCount: (count: number) => `${count} file(s) ready`,
        uploadFailed: "The ledger item was saved, but receipt upload failed. Reopen it to retry.",
        remove: "Remove",
        kindLabels: {
          OWNER_NET_EARNING: "Owner net earning",
          MANAGER_COMMISSION: `${operatorName} commission`,
          DIRECT_TO_OWNER: "Collected directly by owner",
          CLEANING_FEE: "Cleaning fee",
          EXPENSE_REIMBURSEMENT: "Reimbursement",
          MANUAL_ADJUSTMENT: "Adjustment",
          SETTLEMENT_PAYMENT: "Payment",
        },
      };
}

function toDateInput(value: string | Date) {
  return new Date(value).toISOString().slice(0, 10);
}

function isImageReceipt(receipt: Pick<LedgerReceipt, "contentType" | "filename" | "url">) {
  if (receipt.contentType?.startsWith("image/")) return true;
  return /\.(jpe?g|png|webp|gif|heic|heif|avif)$/i.test(receipt.filename || receipt.url);
}

function sortLedgerItems(items: LedgerItem[]) {
  return [...items].sort(
    (a, b) =>
      new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime() ||
      new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );
}

/** The ledger's own names for each kind of line, for other pages that list a few. */
export function ownerLedgerKindLabels(locale: Locale, operatorName: string) {
  return copy(locale, operatorName).kindLabels;
}

/** How a net-earning line was arrived at, keyed by ledger item id. */
export type NetEarningBreakdown = Record<
  string,
  {
    gross: number;
    /** `payoutAmount`: what Turo paid out for it, when the deduction is at the guest's price. */
    withheld: Array<{ column: string; amount: number; payoutAmount?: number }>;
    net: number;
  }
>;

export function OwnerLedgerManager({
  locale,
  owners,
  selectedOwner,
  vehicles,
  items,
  netEarningBreakdown = {},
  operatorName,
  shareToken,
  ownerSelectRoute = "query",
  recurringRules = [],
  ownerEmail = null,
  initialCreate = null,
}: {
  locale: Locale;
  owners: OwnerOption[];
  selectedOwner: OwnerOption;
  vehicles: VehicleOption[];
  items: LedgerItem[];
  /** How each net-earning line was arrived at. Admin view only. */
  netEarningBreakdown?: NetEarningBreakdown;
  /** The operator's own trading name, for the commission line. */
  operatorName: string;
  shareToken?: string | null;
  ownerSelectRoute?: "query" | "ledger";
  recurringRules?: RecurringRule[];
  /** Where the statement email goes; null when the owner has none. */
  ownerEmail?: string | null;
  /** Open the new-line form on arrival: the owner page's phone buttons
   *  (记一笔 / 记录付款) land here with it set. */
  initialCreate?: "expense" | "payment" | null;
}) {
  const labels = copy(locale, operatorName);
  const router = useRouter();
  const [modal, setModal] = useState<ModalState>(() =>
    initialCreate === "expense"
      ? { mode: "create", kind: OwnerLedgerKind.EXPENSE_REIMBURSEMENT }
      : initialCreate === "payment"
        ? { mode: "create", kind: OwnerLedgerKind.SETTLEMENT_PAYMENT }
        : null,
  );
  const [notifyOpen, setNotifyOpen] = useState(false);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [isPending, startTransition] = useTransition();
  const ownerOptions = owners.map((owner) => ({ value: owner.id, label: owner.name }));
  const sortedItems = useMemo(() => sortLedgerItems(items), [items]);
  const totalBalance = useMemo(() => items.reduce((sum, item) => sum + item.amount, 0), [items]);
  const filteredItems = useMemo(() => {
    if (!dateFrom && !dateTo) return sortedItems;
    return sortedItems.filter((item) => {
      const value = item.occurredAt.slice(0, 10);
      if (dateFrom && value < dateFrom) return false;
      if (dateTo && value > dateTo) return false;
      return true;
    });
  }, [dateFrom, dateTo, sortedItems]);
  const filterActive = Boolean(dateFrom || dateTo);
  const periodSubtotal = filteredItems.reduce((sum, item) => sum + item.amount, 0);

  async function deleteItem(item: LedgerItem) {
    if (!confirm(item.recurringExpenseId ? labels.confirmDeleteRecurring : labels.confirmDelete)) return;
    const response = await fetch(`/api/owners/${selectedOwner.id}/ledger/${item.id}`, {
      method: "DELETE",
    });
    if (response.ok) {
      startTransition(() => router.refresh());
    }
  }

  async function stopRule(rule: RecurringRule) {
    if (!confirm(labels.confirmStop)) return;
    const response = await fetch(`/api/owners/${selectedOwner.id}/ledger/recurring/${rule.id}`, {
      method: "DELETE",
    });
    if (response.ok) {
      startTransition(() => router.refresh());
    }
  }

  async function resync() {
    if (!confirm(labels.confirmResync)) return;
    const response = await fetch(`/api/owners/${selectedOwner.id}/ledger/resync`, {
      method: "POST",
    });
    if (response.ok) {
      startTransition(() => router.refresh());
    }
  }

  return (
    <div className="max-w-5xl p-3 sm:p-6">
      <div className="mb-4">
        <Link href={`/owners/${selectedOwner.id}`} className="text-sm text-[var(--ink-soft)] hover:text-[var(--ink)]">
          &lt; {selectedOwner.name}
        </Link>
        <div className="mt-2 flex flex-col gap-1.5 sm:flex-row sm:items-end sm:justify-between sm:gap-2">
          <h1 className="text-2xl font-semibold">{labels.title}</h1>
          {shareToken ? (
            <a
              href={`/share/${shareToken}`}
              target="_blank"
              rel="noreferrer"
              className="text-sm text-blue-600 hover:underline"
            >
              {labels.viewAsOwner} ↗
            </a>
          ) : null}
          <button type="button" className="btn-secondary text-sm" onClick={() => setNotifyOpen(true)}>
            ✉ {labels.notifyOwner}
          </button>
        </div>
      </div>

      <section
        className={cn(
          "card mb-4 flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between",
          totalBalance > 0
            ? "border-emerald-200 bg-emerald-50"
            : totalBalance < 0
              ? "border-amber-200 bg-amber-50"
              : "",
        )}
      >
        <div>
          <div className="text-xs uppercase tracking-wide text-[var(--ink-soft)]">{labels.currentBalance}</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums">
            {formatCurrency(Math.abs(totalBalance), locale)}
          </div>
          <div className="mt-1 text-sm text-[var(--ink-mid)]">
            {totalBalance > 0
              ? labels.tatoOwesOwner
              : totalBalance < 0
                ? labels.ownerOwesTato
                : labels.zeroBalance}
          </div>
          {filterActive ? (
            <div className="mt-3 border-t border-[var(--line)]/70 pt-3">
              <div className="text-xs uppercase tracking-wide text-[var(--ink-soft)]">{labels.periodSubtotal}</div>
              <div className="text-lg font-semibold tabular-nums">
                {periodSubtotal >= 0 ? "+" : "-"}
                {formatCurrency(Math.abs(periodSubtotal), locale)}
              </div>
            </div>
          ) : null}
        </div>

        <div className="grid w-full grid-cols-2 gap-1.5 sm:w-auto sm:flex sm:flex-wrap sm:justify-end sm:gap-2">
          <button
            className="btn-secondary"
            onClick={() => setModal({ mode: "create", kind: OwnerLedgerKind.EXPENSE_REIMBURSEMENT })}
          >
            + {labels.addExpense}
          </button>
          <button
            className="btn-secondary"
            onClick={() => setModal({ mode: "create", kind: OwnerLedgerKind.SETTLEMENT_PAYMENT })}
          >
            + {labels.addPayment}
          </button>
          <button
            className="btn-secondary"
            onClick={() => setModal({ mode: "create", kind: OwnerLedgerKind.MANUAL_ADJUSTMENT })}
          >
            + {labels.addAdjustment}
          </button>
          <button className="btn-secondary" onClick={resync} disabled={isPending}>
            ↻ {isPending ? labels.resyncing : labels.resync}
          </button>
        </div>
      </section>

      {recurringRules.length > 0 ? (
        <section className="card mb-4 p-4">
          <h2 className="text-sm font-semibold text-[var(--ink)]">{labels.recurringTitle}</h2>
          <ul className="mt-2 divide-y divide-[var(--line)]">
            {recurringRules.map((rule) => (
              <li key={rule.id} className={cn("flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm", rule.stopped ? "opacity-60" : "")}>
                <span className="min-w-0 flex-1 truncate text-[var(--ink)]">
                  {rule.note}
                  {rule.vehicleLabel ? <span className="ml-1.5 text-xs text-[var(--ink-soft)]">{rule.vehicleLabel}</span> : null}
                </span>
                <span className="text-xs text-[var(--ink-soft)]">
                  {rule.interval === "WEEKLY" ? labels.repeatWeekly : labels.repeatMonthly} · {labels.startedOn(rule.startOn)}
                </span>
                <span className="font-semibold tabular-nums">{formatCurrency(Math.abs(rule.amount), locale)}</span>
                {rule.stopped ? (
                  <span className="text-xs text-[var(--ink-soft)]">
                    {rule.stoppedReason === "occurrence_deleted" ? labels.stoppedByDelete : labels.stoppedManual}
                  </span>
                ) : (
                  <>
                    {rule.nextOn ? <span className="text-xs text-[var(--ink-mid)]">{labels.nextCharge(rule.nextOn)}</span> : null}
                    <button type="button" className="btn-secondary min-h-8 px-2 text-xs" onClick={() => void stopRule(rule)}>
                      {labels.stopRecurring}
                    </button>
                  </>
                )}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="card mb-4 grid grid-cols-2 gap-2 p-2 sm:flex sm:flex-wrap sm:items-center">
        <label className="inline-flex flex-col gap-1 text-xs text-[var(--ink-soft)] sm:flex-row sm:items-center sm:gap-2">
          {labels.dateFrom}
          <input
            type="date"
            className="input text-sm"
            value={dateFrom}
            max={dateTo || undefined}
            onChange={(event) => setDateFrom(event.target.value)}
          />
        </label>
        <label className="inline-flex flex-col gap-1 text-xs text-[var(--ink-soft)] sm:flex-row sm:items-center sm:gap-2">
          {labels.dateTo}
          <input
            type="date"
            className="input text-sm"
            value={dateTo}
            min={dateFrom || undefined}
            onChange={(event) => setDateTo(event.target.value)}
          />
        </label>
        {filterActive ? (
          <button
            type="button"
            className="btn-secondary text-xs"
            onClick={() => {
              setDateFrom("");
              setDateTo("");
            }}
          >
            {labels.clearDateRange}
          </button>
        ) : null}
        <div className="min-w-[12rem] sm:ml-auto">
          <SearchableSelect
            value={selectedOwner.id}
            onChange={(value) =>
              router.push(ownerSelectRoute === "ledger" ? `/owners/${value}/ledger` : `/owners?ownerId=${value}`)
            }
            options={ownerOptions}
            placeholder={locale !== "en" ? "车主" : "Owner"}
            searchPlaceholder={locale !== "en" ? "搜索车主" : "Search owner"}
            className="h-10"
          />
        </div>
      </section>

      <LedgerRows
        breakdown={netEarningBreakdown}
        labels={labels}
        locale={locale}
        rows={filteredItems}
        onEdit={(item) => setModal({ mode: "edit", item })}
        onDelete={deleteItem}
      />

      {notifyOpen ? (
        <StatementEmailDialog
          labels={labels}
          locale={locale}
          ownerId={selectedOwner.id}
          ownerEmail={ownerEmail}
          onClose={() => setNotifyOpen(false)}
        />
      ) : null}

      {modal ? (
        <LedgerModal
          labels={labels}
          locale={locale}
          ownerId={selectedOwner.id}
          vehicles={vehicles}
          modal={modal}
          onClose={() => setModal(null)}
          onSaved={() => {
            setModal(null);
            startTransition(() => router.refresh());
          }}
        />
      ) : null}
    </div>
  );
}

function LedgerRows({
  labels,
  locale,
  rows,
  breakdown,
  onEdit,
  onDelete,
}: {
  labels: ReturnType<typeof copy>;
  locale: Locale;
  rows: LedgerItem[];
  breakdown: NetEarningBreakdown;
  onEdit: (item: LedgerItem) => void;
  onDelete: (item: LedgerItem) => void;
}) {
  if (rows.length === 0) {
    return <div className="card p-10 text-center text-[var(--ink-soft)]">{labels.empty}</div>;
  }

  return (
    <>
      <div className="space-y-2 md:hidden">
        {rows.map((item) => (
          <article key={item.id} className="card p-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="text-xs tabular-nums text-[var(--ink-soft)]">
                  {formatDate(item.occurredAt, locale)}
                </div>
                <KindBadge labels={labels} item={item} />
              </div>
              <SignedAmount amount={item.amount} locale={locale} />
            </div>
            <ItemDetail labels={labels} locale={locale} item={item} />
            <div className="mt-3 flex justify-end gap-3 border-t border-[var(--line)] pt-3 text-sm">
              <button className="text-[var(--ink-mid)] hover:text-[var(--ink)]" onClick={() => onEdit(item)}>
                {labels.edit}
              </button>
              <button className="text-red-600 hover:text-red-800" onClick={() => onDelete(item)}>
                {labels.delete}
              </button>
            </div>
          </article>
        ))}
      </div>

      <div className="card hidden overflow-x-auto md:block">
        <table className="w-full min-w-[760px] text-sm">
          <thead className="bg-[var(--surface-muted)]">
            <tr className="text-left">
              <th className="px-3 py-2 font-medium">{labels.date}</th>
              <th className="px-3 py-2 font-medium">{labels.type}</th>
              <th className="px-3 py-2 font-medium">{labels.detail}</th>
              <th className="px-3 py-2 text-right font-medium">{labels.credit}</th>
              <th className="px-3 py-2 text-right font-medium">{labels.debit}</th>
              <th className="px-3 py-2 text-right font-medium">{labels.balance}</th>
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--line)]">
            {/* Rows are newest-first, so the running balance is
                accumulated from the bottom up -- the number on a row is
                the balance as it stood after that entry, which is what
                a statement is read against. */}
            {rows.map((item, index) => (
              <tr key={item.id} className="group align-top hover:bg-[var(--surface-muted)]">
                <td className="whitespace-nowrap px-3 py-3 text-[var(--ink-mid)]">
                  {formatDate(item.occurredAt, locale)}
                </td>
                <td className="px-3 py-3">
                  <KindBadge labels={labels} item={item} />
                </td>
                <td className="px-3 py-3">
                  <ItemDetail labels={labels} locale={locale} item={item} compact />
                  {/* Internal only. The owner's copy of this statement
                      is rendered by a different component that is never
                      given this data, so "hidden from the owner" is a
                      fact about the payload rather than about CSS. */}
                  {breakdown[item.id] ? (
                    <details className="mt-1">
                      <summary className="cursor-pointer list-none text-[11px] font-semibold text-[var(--ink-soft)] underline underline-offset-2">
                        {labels.breakdownToggle}
                      </summary>
                      <table className="mt-1.5 w-full max-w-sm text-[11px]">
                        <tbody>
                          <tr>
                            <td className="py-0.5 text-[var(--ink-soft)]">{labels.breakdownGross}</td>
                            <td className="py-0.5 text-right tabular-nums">
                              {formatCurrency(breakdown[item.id].gross, locale)}
                            </td>
                          </tr>
                          {breakdown[item.id].withheld.map((line) => (
                            <tr key={line.column}>
                              <td className="py-0.5 pl-2 text-[var(--ink-soft)]">
                                − {line.column}
                                {line.payoutAmount != null && Math.abs(line.payoutAmount - line.amount) >= 0.005 ? (
                                  <span className="text-[10px]">
                                    {labels.breakdownPaidOut(formatCurrency(line.payoutAmount, locale))}
                                  </span>
                                ) : null}
                              </td>
                              <td className="py-0.5 text-right tabular-nums text-amber-700">
                                −{formatCurrency(line.amount, locale)}
                              </td>
                            </tr>
                          ))}
                          <tr className="border-t border-[var(--line)]">
                            <td className="py-0.5 font-semibold">{labels.breakdownNet}</td>
                            <td className="py-0.5 text-right font-semibold tabular-nums">
                              {formatCurrency(breakdown[item.id].net, locale)}
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </details>
                  ) : null}
                </td>
                <td className="whitespace-nowrap px-3 py-3 text-right">
                  {item.amount > 0 ? <SignedAmount amount={item.amount} locale={locale} /> : null}
                </td>
                <td className="whitespace-nowrap px-3 py-3 text-right">
                  {item.amount < 0 ? <SignedAmount amount={item.amount} locale={locale} /> : null}
                </td>
                <td className="whitespace-nowrap px-3 py-3 text-right font-medium tabular-nums text-[var(--ink-mid)]">
                  {formatCurrency(
                    rows.slice(index).reduce((sum, row) => sum + row.amount, 0),
                    locale,
                  )}
                </td>
                <td className="whitespace-nowrap px-3 py-3 text-right">
                  <div className="flex justify-end gap-2 opacity-0 group-hover:opacity-100">
                    <button className="text-xs font-semibold text-[var(--ink-mid)]" onClick={() => onEdit(item)}>
                      {labels.edit}
                    </button>
                    <button className="text-xs font-semibold text-red-600" onClick={() => onDelete(item)}>
                      {labels.delete}
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function StatementEmailDialog({
  labels,
  locale,
  ownerId,
  ownerEmail,
  onClose,
}: {
  labels: ReturnType<typeof copy>;
  locale: Locale;
  ownerId: string;
  ownerEmail: string | null;
  onClose: () => void;
}) {
  const [note, setNote] = useState("");
  const [emailLocale, setEmailLocale] = useState<"zh" | "en">(locale === "en" ? "en" : "zh");
  const [state, setState] = useState<{ kind: "idle" | "sending" | "sent" | "error"; message?: string }>({
    kind: "idle",
  });

  async function send() {
    setState({ kind: "sending" });
    const response = await fetch(`/api/owners/${ownerId}/statement-email`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ note, locale: emailLocale }),
    }).catch(() => null);
    const payload = response ? await response.json().catch(() => ({})) : {};
    if (response?.ok) {
      setState({ kind: "sent", message: labels.sent(payload.sentTo ?? ownerEmail ?? "") });
      return;
    }
    setState({
      kind: "error",
      message:
        payload.error === "NO_RECIPIENT"
          ? labels.noOwnerEmail
          : payload.error === "EMAIL_NOT_CONFIGURED"
            ? labels.emailNotConfigured
            : labels.sendFailed,
    });
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-md rounded-lg bg-white p-5 shadow-xl">
        <div className="mb-2 flex items-start justify-between gap-3">
          <h3 className="text-lg font-semibold">{labels.notifyTitle}</h3>
          <button
            type="button"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded text-2xl leading-none text-[var(--ink-soft)] hover:bg-[var(--surface-muted)]"
            onClick={onClose}
            aria-label={labels.cancel}
          >
            x
          </button>
        </div>
        <p className="text-xs leading-5 text-[var(--ink-soft)]">{labels.notifyIntro}</p>

        {ownerEmail ? (
          <div className="mt-3 space-y-3">
            <p className="text-sm text-[var(--ink-mid)]">{labels.sendTo(ownerEmail)}</p>
            <div>
              <label className="label">{labels.notifyNote}</label>
              <textarea
                value={note}
                onChange={(event) => setNote(event.target.value)}
                rows={3}
                className="input"
                placeholder={labels.notifyNotePlaceholder}
              />
            </div>
            <div>
              <label className="label">{labels.emailLanguage}</label>
              <select
                value={emailLocale}
                onChange={(event) => setEmailLocale(event.target.value === "en" ? "en" : "zh")}
                className="input"
              >
                <option value="zh">中文</option>
                <option value="en">English</option>
              </select>
            </div>
          </div>
        ) : (
          <p className="mt-3 rounded bg-amber-50 px-3 py-2 text-sm text-amber-800">
            {labels.noOwnerEmail}{" "}
            <Link href={`/owners/${ownerId}`} className="font-semibold underline">
              {labels.editOwner}
            </Link>
          </p>
        )}

        {state.message ? (
          <p className={cn("mt-3 text-sm", state.kind === "sent" ? "text-emerald-700" : "text-rose-600")}>
            {state.message}
          </p>
        ) : null}

        <div className="mt-5 flex justify-end gap-2">
          <button className="btn-secondary" onClick={onClose}>
            {labels.cancel}
          </button>
          {ownerEmail && state.kind !== "sent" ? (
            <button className="btn-primary" onClick={() => void send()} disabled={state.kind === "sending"}>
              {state.kind === "sending" ? labels.sending : labels.send}
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function KindBadge({ labels, item }: { labels: ReturnType<typeof copy>; item: LedgerItem }) {
  return (
    <div className="mt-1 flex flex-wrap items-center gap-1.5">
      <span className="rounded bg-[var(--surface-muted)] px-2 py-0.5 text-xs">{labels.kindLabels[item.kind]}</span>
      {item.isAuto ? <span className="text-[10px] text-[var(--ink-soft)]">{labels.auto}</span> : null}
      {item.recurringExpenseId ? (
        <span className="rounded border border-[var(--line)] px-1.5 py-0.5 text-[10px] text-[var(--ink-mid)]">
          {labels.recurringBadge}
        </span>
      ) : null}
    </div>
  );
}

function SignedAmount({ amount, locale }: { amount: number; locale: Locale }) {
  return (
    <span
      className={cn(
        "font-medium tabular-nums",
        amount >= 0 ? "text-emerald-700" : "text-amber-700",
      )}
    >
      {formatCurrency(amount, locale)}
    </span>
  );
}

function ItemDetail({
  labels,
  locale,
  item,
  compact = false,
}: {
  labels: ReturnType<typeof copy>;
  locale: Locale;
  item: LedgerItem;
  compact?: boolean;
}) {
  return (
    <div className={compact ? "" : "mt-3"}>
      <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--ink-soft)]">
        {item.vehicle ? (
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-blue-600" />
            {item.vehicle.plateNumber} · {item.vehicle.nickname}
          </span>
        ) : null}
        {item.order ? (
          <span>
            {item.order.renterName} · {formatDate(item.order.pickupDatetime, locale)} →{" "}
            {formatDate(item.order.returnDatetime, locale)}
          </span>
        ) : null}
      </div>
      {item.note ? (
        <div className="mt-1 whitespace-pre-wrap text-[var(--ink-mid)]">{item.note}</div>
      ) : null}
      <ReceiptPreviewList receipts={item.receipts ?? []} label={labels.receipts} />
    </div>
  );
}

function ReceiptPreviewList({
  receipts,
  label,
  onRemove,
}: {
  receipts: LedgerReceipt[];
  label: string;
  onRemove?: (id: string) => void;
}) {
  const [preview, setPreview] = useState<LedgerReceipt | null>(null);
  if (receipts.length === 0) return null;

  return (
    <>
      <div className="mt-2 flex flex-wrap gap-2">
        {receipts.map((receipt) =>
          isImageReceipt(receipt) ? (
            <div key={receipt.id} className="group relative">
              <button
                type="button"
                className="h-14 w-14 overflow-hidden rounded border border-[var(--line)] bg-[var(--surface-muted)] hover:opacity-90"
                onClick={() => setPreview(receipt)}
                title={receipt.filename || label}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={receipt.url} alt={receipt.filename || label} className="h-full w-full object-cover" />
              </button>
              {onRemove ? (
                <button
                  type="button"
                  className="absolute right-1 top-1 h-5 w-5 rounded-full bg-red-600 text-xs text-white opacity-0 group-hover:opacity-100"
                  onClick={() => onRemove(receipt.id)}
                >
                  x
                </button>
              ) : null}
            </div>
          ) : (
            <a
              key={receipt.id}
              href={receipt.url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-xs text-blue-600 hover:underline"
            >
              {receipt.filename || label}
            </a>
          ),
        )}
      </div>
      {preview ? (
        <div
          className="fixed inset-0 z-[95] flex items-center justify-center bg-black/90 p-4"
          onClick={() => setPreview(null)}
        >
          <button
            type="button"
            className="absolute right-4 top-4 flex h-10 w-10 items-center justify-center rounded text-3xl leading-none text-white hover:bg-white/10"
            onClick={(event) => {
              event.stopPropagation();
              setPreview(null);
            }}
            aria-label="Close"
          >
            x
          </button>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={preview.url}
            alt={preview.filename || label}
            className="max-h-full max-w-full object-contain"
            onClick={(event) => event.stopPropagation()}
          />
        </div>
      ) : null}
    </>
  );
}

function LedgerModal({
  labels,
  locale,
  ownerId,
  vehicles,
  modal,
  onClose,
  onSaved,
}: {
  labels: ReturnType<typeof copy>;
  locale: Locale;
  ownerId: string;
  vehicles: VehicleOption[];
  modal: NonNullable<ModalState>;
  onClose: () => void;
  onSaved: () => void;
}) {
  const isEdit = modal.mode === "edit";
  const initialItem = modal.mode === "edit" ? modal.item : null;
  const fixedKind = modal.mode === "edit" ? modal.item.kind : modal.kind;
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [kind, setKind] = useState<OwnerLedgerKind>(fixedKind);
  const [amount, setAmount] = useState(
    initialItem
      ? fixedKind === OwnerLedgerKind.MANUAL_ADJUSTMENT
        ? String(initialItem.amount)
        : String(Math.abs(initialItem.amount))
      : "",
  );
  const [direction, setDirection] = useState<"managerToOwner" | "ownerToManager">(
    initialItem && initialItem.amount > 0 ? "ownerToManager" : "managerToOwner",
  );
  const [occurredAt, setOccurredAt] = useState(
    initialItem ? toDateInput(initialItem.occurredAt) : toDateInput(new Date()),
  );
  const [vehicleId, setVehicleId] = useState(initialItem?.vehicleId ?? "");
  const [note, setNote] = useState(initialItem?.note ?? "");
  const [recurrence, setRecurrence] = useState<Recurrence>("");
  const canRepeat = !isEdit && kind === OwnerLedgerKind.EXPENSE_REIMBURSEMENT;
  const existingReceipts = initialItem?.receipts ?? [];
  const [receiptFiles, setReceiptFiles] = useState<File[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const kindOptions = [
    { value: OwnerLedgerKind.EXPENSE_REIMBURSEMENT, label: labels.kindLabels.EXPENSE_REIMBURSEMENT },
    { value: OwnerLedgerKind.SETTLEMENT_PAYMENT, label: labels.kindLabels.SETTLEMENT_PAYMENT },
    { value: OwnerLedgerKind.MANUAL_ADJUSTMENT, label: labels.kindLabels.MANUAL_ADJUSTMENT },
  ];
  const vehicleOptions = [
    { value: "", label: labels.noVehicle },
    ...vehicles.map((vehicle) => ({ value: vehicle.id, label: vehicle.label })),
  ];

  function appendFiles(files: FileList | null) {
    if (!files?.length) return;
    setReceiptFiles((current) => [...current, ...Array.from(files)]);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  async function save() {
    const parsed = Number(amount);
    if (!Number.isFinite(parsed)) {
      setError("Invalid amount");
      return;
    }

    let signedAmount = parsed;
    if (kind === OwnerLedgerKind.EXPENSE_REIMBURSEMENT) {
      signedAmount = -Math.abs(parsed);
    } else if (kind === OwnerLedgerKind.SETTLEMENT_PAYMENT) {
      signedAmount = direction === "managerToOwner" ? -Math.abs(parsed) : Math.abs(parsed);
    } else if (kind !== OwnerLedgerKind.MANUAL_ADJUSTMENT && initialItem) {
      signedAmount = initialItem.amount < 0 ? -Math.abs(parsed) : Math.abs(parsed);
    }

    setSaving(true);
    setError(null);
    const response = await fetch(
      isEdit ? `/api/owners/${ownerId}/ledger/${initialItem!.id}` : `/api/owners/${ownerId}/ledger`,
      {
        method: isEdit ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind,
          amount: signedAmount,
          occurredAt: new Date(`${occurredAt}T00:00:00`).toISOString(),
          vehicleId: vehicleId || null,
          note,
          ...(canRepeat && recurrence ? { recurrence } : {}),
        }),
      },
    );

    if (!response.ok) {
      const payload = await response.json().catch(() => ({}));
      setSaving(false);
      setError(payload.error || "Save failed");
      return;
    }

    const payload = await response.json().catch(() => ({}));
    const savedItemId = isEdit ? initialItem!.id : payload.item?.id;
    if (savedItemId && receiptFiles.length > 0) {
      const formData = new FormData();
      receiptFiles.forEach((file) => formData.append("files", file));
      const receiptResponse = await fetch(`/api/owners/${ownerId}/ledger/${savedItemId}/receipts`, {
        method: "POST",
        body: formData,
      });
      if (!receiptResponse.ok) {
        setSaving(false);
        setError(labels.uploadFailed);
        return;
      }
    }

    setSaving(false);
    onSaved();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-lg bg-white p-5 shadow-xl">
        <div className="mb-3 flex items-start justify-between gap-3">
          <h3 className="text-lg font-semibold">{isEdit ? labels.editTitle : labels.createTitle}</h3>
          <button
            type="button"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded text-2xl leading-none text-[var(--ink-soft)] hover:bg-[var(--surface-muted)] hover:text-[var(--ink-mid)]"
            onClick={onClose}
            aria-label={labels.cancel}
          >
            x
          </button>
        </div>

        {initialItem?.isAuto ? <p className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">{labels.autoEditHint}</p> : null}
        {error ? <p className="mb-3 text-sm text-rose-600">{error}</p> : null}

        <div className="space-y-3">
          {!isEdit ? (
            <div>
              <label className="label">{labels.type}</label>
              <SearchableSelect value={kind} onChange={(value) => setKind(value as OwnerLedgerKind)} options={kindOptions} />
            </div>
          ) : null}

          {kind === OwnerLedgerKind.SETTLEMENT_PAYMENT ? (
            <div>
              <label className="label">{labels.direction}</label>
              <SearchableSelect
                value={direction}
                onChange={(value) => setDirection(value as "managerToOwner" | "ownerToManager")}
                options={[
                  { value: "managerToOwner", label: labels.managerToOwner },
                  { value: "ownerToManager", label: labels.ownerToManager },
                ]}
              />
            </div>
          ) : null}

          <div>
            <label className="label">{kind === OwnerLedgerKind.MANUAL_ADJUSTMENT ? labels.signedAmount : labels.amount}</label>
            <input
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              onBlur={(event) => setAmount(formatCurrencyInputText(event.target.value))}
              type="number"
              step="0.01"
              className="input"
            />
          </div>

          <div>
            <label className="label">{labels.date}</label>
            <input value={occurredAt} onChange={(event) => setOccurredAt(event.target.value)} type="date" className="input" />
          </div>

          {canRepeat ? (
            <div>
              <label className="label">{labels.repeat}</label>
              <select
                value={recurrence}
                onChange={(event) => setRecurrence(event.target.value as Recurrence)}
                className="input"
              >
                <option value="">{labels.repeatNone}</option>
                <option value="MONTHLY">{labels.repeatMonthly}</option>
                <option value="WEEKLY">{labels.repeatWeekly}</option>
              </select>
              {recurrence ? (
                <>
                  <p className="mt-1 text-xs text-[var(--ink-soft)]">{labels.repeatHint}</p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {(locale === "en" ? RECURRING_PRESETS_EN : RECURRING_PRESETS_ZH).map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        className="rounded-full border border-[var(--line)] px-2.5 py-1 text-xs text-[var(--ink-mid)] hover:bg-[var(--surface-muted)]"
                        onClick={() => setNote(preset)}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                </>
              ) : null}
            </div>
          ) : null}

          <div>
            <label className="label">{labels.vehicle}</label>
            <SearchableSelect value={vehicleId} onChange={setVehicleId} options={vehicleOptions} placeholder={labels.noVehicle} />
          </div>

          <div>
            <label className="label">{labels.note}</label>
            <textarea value={note} onChange={(event) => setNote(event.target.value)} rows={3} className="input" />
          </div>

          <div>
            <label className="label">{labels.receipts}</label>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,application/pdf"
              multiple
              className="hidden"
              onChange={(event) => appendFiles(event.target.files)}
            />
            <div className="rounded-lg border-2 border-dashed border-[var(--line-strong)] px-3 py-3">
              <button type="button" className="btn-secondary text-sm" disabled={saving} onClick={() => fileInputRef.current?.click()}>
                {labels.uploadReceipts}
              </button>
              <span className="ml-2 text-xs text-[var(--ink-soft)]">{labels.dragHint}</span>
            </div>
            <ReceiptPreviewList receipts={existingReceipts} label={labels.receipts} />
            {receiptFiles.length > 0 ? (
              <div className="mt-2 space-y-1 text-xs text-[var(--ink-soft)]">
                <p>{labels.fileCount(receiptFiles.length)}</p>
                {receiptFiles.map((file, index) => (
                  <div key={`${file.name}-${file.size}-${index}`} className="flex items-center justify-between rounded bg-[var(--surface-muted)] px-2 py-1">
                    <span className="min-w-0 truncate">{file.name}</span>
                    <button
                      type="button"
                      className="text-red-600"
                      onClick={() => setReceiptFiles((current) => current.filter((_, itemIndex) => itemIndex !== index))}
                    >
                      {labels.remove}
                    </button>
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <button className="btn-secondary" onClick={onClose} disabled={saving}>{labels.cancel}</button>
          <button className="btn-primary" onClick={save} disabled={saving || !amount}>{saving ? labels.saving : labels.save}</button>
        </div>
      </div>
    </div>
  );
}
