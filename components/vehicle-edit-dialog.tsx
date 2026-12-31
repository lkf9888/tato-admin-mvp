"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createPortal } from "react-dom";

import { saveVehicleAction } from "@/app/actions";
import { SearchableSelect } from "@/components/searchable-select";
import { VehicleAttachments } from "@/components/vehicle-attachments";
import { getMessages, getVehicleStatusOptions, type Locale } from "@/lib/i18n";

export type VehicleEditDialogVehicle = {
  id: string;
  ownerId?: string | null;
  plateNumber: string;
  nickname: string;
  brand: string;
  model: string;
  year: number;
  vin?: string | null;
  status: string;
  isArchived?: boolean;
  turoListingName?: string | null;
  turoAccount?: string | null;
  turoVehicleCode?: string | null;
  purchasePrice?: number | null;
  ownerCommissionRate?: number | null;
  cleaningFee?: number | null;
  turoPlanPercent?: number | null;
  pickupPassword?: string | null;
  bookingTaxName?: string | null;
  bookingTaxRate?: number | null;
  notes?: string | null;
};

type OwnerOption = {
  id: string;
  label: string;
};

export function VehicleEditDialog({
  vehicle,
  locale,
  owners,
  trigger,
  triggerClassName,
  open,
  onOpenChange,
}: {
  vehicle: VehicleEditDialogVehicle;
  locale: Locale;
  owners: OwnerOption[];
  trigger?: ReactNode;
  triggerClassName?: string;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const router = useRouter();
  const messages = getMessages(locale).vehicles;
  const vehicleStatusOptions = getVehicleStatusOptions(locale);
  const statusLabel = locale === "en" ? "Status" : locale === "zh-Hant" ? "狀態" : "状态";
  const closeLabel = locale === "en" ? "Close" : locale === "zh-Hant" ? "關閉" : "关闭";
  const savingLabel = locale === "en" ? "Saving..." : locale === "zh-Hant" ? "保存中..." : "保存中...";
  const [internalOpen, setInternalOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const isOpen = open ?? internalOpen;
  const ownerSelectOptions = [
    { value: "", label: messages.placeholders.unassignedOwner },
    ...owners.map((owner) => ({ value: owner.id, label: owner.label })),
  ];
  const vehicleStatusSelectOptions = vehicleStatusOptions.map((option) => ({
    value: option.value,
    label: option.label,
  }));
  const fieldClass = "min-h-9 w-full rounded-md border border-[var(--line)] bg-white px-2.5 py-1.5";

  function setOpen(nextOpen: boolean) {
    setInternalOpen(nextOpen);
    onOpenChange?.(nextOpen);
  }

  async function handleSave(formData: FormData) {
    setIsSaving(true);
    try {
      await saveVehicleAction(formData);
      setOpen(false);
      router.refresh();
    } finally {
      setIsSaving(false);
    }
  }

  const dialog = isOpen ? (
    <div className="fixed inset-0 z-[95] flex items-center justify-center p-4">
      <button
        type="button"
        className="absolute inset-0 bg-[var(--ink)]/40"
        onClick={() => setOpen(false)}
        aria-label={closeLabel}
      />
      <div
        role="dialog"
        aria-modal="true"
        className="relative max-h-[90vh] w-[min(58rem,calc(100vw-2rem))] overflow-y-auto rounded-lg border border-[var(--line)] bg-white shadow-2xl"
      >
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-[var(--line)] bg-white px-4 py-3">
          <div className="min-w-0">
            {/* The same dialog creates and edits -- `saveVehicleAction`
                keys off whether an id came with the form -- so it has
                to say which one it is doing. A blank id is a new car. */}
            <h2 className="truncate text-base font-semibold text-[var(--ink)]">
              {vehicle.id ? messages.editVehicle : messages.addVehicle}
            </h2>
            {vehicle.id ? (
              <p className="mt-0.5 truncate text-xs text-[var(--ink-soft)]">
                {vehicle.plateNumber} · {vehicle.nickname} ·{" "}
                <Link href={`/messages/memory?car=${vehicle.id}`} className="font-semibold text-[var(--brand)] underline underline-offset-2">
                  {getMessages(locale).memoryPage.thisCarLink}
                </Link>
              </p>
            ) : null}
          </div>
          <button
            type="button"
            className="inline-flex min-h-8 items-center justify-center rounded-md border border-[var(--line)] bg-white px-2.5 text-sm font-semibold text-[var(--ink-mid)] transition hover:bg-[var(--surface-muted)]"
            onClick={() => setOpen(false)}
          >
            ×
          </button>
        </div>

        <form action={handleSave} className="grid gap-3 p-4 text-[12px] max-sm:text-[15px]">
          <input type="hidden" name="id" value={vehicle.id} />

          <DialogSection title={locale === "en" ? "Vehicle identity" : locale === "zh-Hant" ? "基礎資訊" : "基础信息"}>
            <DialogField label={messages.placeholders.plateNumber}>
              <input name="plateNumber" defaultValue={vehicle.plateNumber} className={fieldClass} />
            </DialogField>
            <DialogField label={messages.placeholders.nickname}>
              <input name="nickname" defaultValue={vehicle.nickname} className={fieldClass} />
            </DialogField>
            <DialogField label={messages.placeholders.brand}>
              <input name="brand" defaultValue={vehicle.brand} className={fieldClass} />
            </DialogField>
            <DialogField label={messages.placeholders.model}>
              <input name="model" defaultValue={vehicle.model} className={fieldClass} />
            </DialogField>
            <DialogField label={messages.placeholders.year}>
              <input name="year" type="number" defaultValue={vehicle.year} className={fieldClass} />
            </DialogField>
            <DialogField label={messages.placeholders.vin}>
              <input name="vin" defaultValue={vehicle.vin ?? ""} className={fieldClass} />
            </DialogField>
            <DialogField label={statusLabel}>
              <SearchableSelect
                name="status"
                defaultValue={vehicle.status}
                options={vehicleStatusSelectOptions}
                placeholder={statusLabel}
                searchPlaceholder={statusLabel}
                className={fieldClass}
              />
            </DialogField>

            {/* Distinct from `inactive`, and the label says how. A car
                out of service still has real trips that the CSV should
                keep correcting; an archived one should stop receiving
                anything at all. */}
            <label className="flex items-start gap-2 sm:col-span-2">
              <input
                type="checkbox"
                name="isArchived"
                defaultChecked={vehicle.isArchived ?? false}
                className="mt-0.5 h-4 w-4"
              />
              <span className="min-w-0">
                <span className="block text-[12px] font-semibold text-[var(--ink)] max-sm:text-[14px]">
                  {locale === "en"
                    ? "Archive this vehicle"
                    : locale === "zh-Hant"
                      ? "封存這台車"
                      : "归档这台车"}
                </span>
                <span className="block text-[11px] leading-4 text-[var(--ink-soft)] max-sm:text-[13px] max-sm:leading-5">
                  {locale === "en"
                    ? "CSV imports skip its rows and booking email stops filing new trips against it. Existing orders and history are kept."
                    : locale === "zh-Hant"
                      ? "CSV 匯入會略過它的資料列，預訂郵件也不再把新行程掛到它身上。既有訂單與歷史都會保留。"
                      : "CSV 导入会跳过它的数据行,预订邮件也不再把新行程挂到它身上。已有订单和历史都保留。"}
                </span>
              </span>
            </label>
          </DialogSection>

          <DialogSection title={locale === "en" ? "Owner and costs" : locale === "zh-Hant" ? "車主與費用" : "车主与费用"}>
            <DialogField label={messages.placeholders.unassignedOwner}>
              <SearchableSelect
                name="ownerId"
                defaultValue={vehicle.ownerId ?? ""}
                options={ownerSelectOptions}
                placeholder={messages.placeholders.unassignedOwner}
                searchPlaceholder={messages.placeholders.unassignedOwner}
                className={fieldClass}
              />
            </DialogField>
            <DialogField label={messages.placeholders.purchasePrice}>
              <input
                name="purchasePrice"
                type="number"
                step="0.01"
                defaultValue={vehicle.purchasePrice ?? ""}
                className={fieldClass}
              />
            </DialogField>
            <DialogField label={messages.placeholders.ownerCommissionRate}>
              <input
                name="ownerCommissionRate"
                type="number"
                min="0"
                max="100"
                step="0.01"
                defaultValue={
                  vehicle.ownerCommissionRate == null
                    ? ""
                    : (vehicle.ownerCommissionRate * 100).toFixed(2)
                }
                className={fieldClass}
              />
            </DialogField>
            <DialogField label={messages.placeholders.cleaningFee}>
              <input
                name="cleaningFee"
                type="number"
                min="0"
                step="0.01"
                defaultValue={vehicle.cleaningFee ?? ""}
                className={fieldClass}
              />
            </DialogField>
            <DialogField label={messages.placeholders.turoPlanPercent}>
              <input
                name="turoPlanPercent"
                type="number"
                min="1"
                max="100"
                step="1"
                placeholder="75"
                defaultValue={vehicle.turoPlanPercent ?? ""}
                className={fieldClass}
              />
            </DialogField>
          </DialogSection>

          <DialogSection title={locale === "en" ? "Booking settings" : locale === "zh-Hant" ? "預訂設定" : "预订设置"}>
            <DialogField label={messages.placeholders.pickupPassword}>
              <input name="pickupPassword" defaultValue={vehicle.pickupPassword ?? ""} className={fieldClass} />
            </DialogField>
            <DialogField label={messages.placeholders.bookingTaxName}>
              <input name="bookingTaxName" defaultValue={vehicle.bookingTaxName ?? ""} className={fieldClass} />
            </DialogField>
            <DialogField label={messages.placeholders.bookingTaxRate}>
              <input
                name="bookingTaxRate"
                type="number"
                min="0"
                max="100"
                step="0.001"
                defaultValue={vehicle.bookingTaxRate ?? ""}
                className={fieldClass}
              />
            </DialogField>
          </DialogSection>

          <DialogSection title={locale === "en" ? "Turo and notes" : locale === "zh-Hant" ? "Turo 與備註" : "Turo 与备注"}>
            <DialogField label={messages.placeholders.turoAccount}>
              <input
                name="turoAccount"
                defaultValue={vehicle.turoAccount ?? ""}
                placeholder={messages.placeholders.turoAccountHint}
                className={fieldClass}
              />
            </DialogField>
            <DialogField label={messages.placeholders.turoListingName}>
              <input name="turoListingName" defaultValue={vehicle.turoListingName ?? ""} className={fieldClass} />
            </DialogField>
            <DialogField label={messages.placeholders.turoVehicleCode}>
              <input name="turoVehicleCode" defaultValue={vehicle.turoVehicleCode ?? ""} className={fieldClass} />
            </DialogField>
            <DialogField label={messages.placeholders.notes}>
              <input name="notes" defaultValue={vehicle.notes ?? ""} className={fieldClass} />
            </DialogField>
          </DialogSection>

          <div className="flex flex-wrap justify-end gap-2 border-t border-[var(--line)] pt-3 max-sm:sticky max-sm:-bottom-4 max-sm:z-10 max-sm:-mx-4 max-sm:bg-[var(--surface)] max-sm:px-4 max-sm:pb-4">
            <button
              type="button"
              className="inline-flex min-h-9 items-center justify-center rounded-md border border-[var(--line)] bg-white px-3 text-[12px] font-semibold text-[var(--ink-mid)] max-sm:h-11 max-sm:flex-1 max-sm:text-[15px] transition hover:bg-[var(--surface-muted)]"
              onClick={() => setOpen(false)}
            >
              {closeLabel}
            </button>
            <button
              className="inline-flex min-h-9 items-center justify-center rounded-md bg-[var(--ink)] px-3 text-[12px] font-semibold text-white max-sm:h-11 max-sm:flex-1 max-sm:text-[15px] transition hover:bg-[var(--ink)] disabled:cursor-not-allowed disabled:opacity-60"
              disabled={isSaving}
            >
              {isSaving ? savingLabel : messages.saveChanges}
            </button>
          </div>
        </form>

        <div className="border-t border-[var(--line)] p-4">
          <VehicleAttachments vehicleId={vehicle.id} locale={locale} compact />
        </div>
      </div>
    </div>
  ) : null;

  return (
    <>
      {trigger ? (
        <button type="button" className={triggerClassName} onClick={() => setOpen(true)}>
          {trigger}
        </button>
      ) : null}

      {dialog && typeof document !== "undefined" ? createPortal(dialog, document.body) : null}
    </>
  );
}

function DialogField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block min-w-0">
      <span className="mb-1 block truncate text-[10px] font-semibold leading-4 text-[var(--ink-soft)] max-sm:text-[13px] max-sm:leading-5">
        {label}
      </span>
      {children}
    </label>
  );
}

function DialogSection({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <fieldset className="border-t border-[var(--line)] pt-3 first:border-t-0 first:pt-0">
      <legend className="px-0 text-[11px] font-semibold tracking-[0.08em] text-[var(--ink-mid)] max-sm:text-[13px] max-sm:tracking-normal">
        {title}
      </legend>
      <div className="mt-2 grid gap-2 md:grid-cols-3">{children}</div>
    </fieldset>
  );
}
