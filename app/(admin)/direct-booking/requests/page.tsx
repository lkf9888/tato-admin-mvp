import { BookingRequestKind, BookingRequestStatus } from "@prisma/client";

import { BookingRequestActions } from "@/components/booking-request-actions";
import { DirectBookingSubpageFrame } from "@/components/direct-booking-subpage-frame";
import { requireCurrentWorkspace } from "@/lib/auth";
import { formatBookingMoment } from "@/lib/booking-time";
import { getI18n } from "@/lib/i18n-server";
import { prisma } from "@/lib/prisma";
import { formatCurrency, formatDateTime } from "@/lib/utils";

export default async function BookingRequestsPage() {
  const workspace = await requireCurrentWorkspace();
  const [{ locale, messages }, requests] = await Promise.all([
    getI18n(),
    prisma.bookingChangeRequest.findMany({
      where: { workspaceId: workspace.id },
      orderBy: [{ status: "asc" }, { createdAt: "desc" }],
      take: 100,
      include: {
        order: {
          select: {
            id: true,
            renterName: true,
            renterPhone: true,
            pickupDatetime: true,
            returnDatetime: true,
            vehicle: { select: { plateNumber: true, nickname: true } },
          },
        },
      },
    }),
  ]);

  const copy = messages.bookingRequestsPage;
  const pending = requests.filter((request) => request.status === BookingRequestStatus.PENDING);
  const resolved = requests.filter((request) => request.status !== BookingRequestStatus.PENDING);

  return (
    <div className="space-y-3">
      <DirectBookingSubpageFrame workspaceId={workspace.id} locale={locale} active="requests" />
      <section
        className={`rounded-lg border border-[color:var(--line)] bg-[rgba(255,255,255,0.88)] px-4 py-4 max-sm:rounded-[12px] max-sm:px-3.5 ${
          requests.length === 0 ? "" : "max-sm:hidden"
        }`}
      >
        <h3 className="text-[1.05rem] font-semibold text-[color:var(--ink)] max-sm:hidden">{copy.title}</h3>
        {requests.length === 0 ? (
          <p className="mt-2 text-[12px] text-[color:var(--ink-soft)] max-sm:mt-0 max-sm:text-[15px]">{copy.empty}</p>
        ) : null}
      </section>

      {[...pending, ...resolved].map((request) => {
        const isCancel = request.kind === BookingRequestKind.CANCEL;
        const isPending = request.status === BookingRequestStatus.PENDING;

        return (
          <article
            key={request.id}
            className={`rounded-lg border px-4 py-3 max-sm:rounded-[12px] max-sm:px-3.5 ${
              isPending
                ? "border-[color:var(--warn-fg)]/25 bg-[var(--warn-bg)]"
                : "border-[color:var(--line)] bg-[rgba(255,255,255,0.88)]"
            }`}
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[13px] font-semibold text-[color:var(--ink)] max-sm:text-[15px]">
                  {isCancel ? copy.kindCancel : copy.kindReschedule} ·{" "}
                  {request.order.vehicle.plateNumber} · {request.order.renterName}
                </p>
                <p className="mt-0.5 text-[11px] text-[color:var(--ink-soft)] max-sm:text-[13px]">
                  {formatBookingMoment(request.order.pickupDatetime)} –{" "}
                  {formatBookingMoment(request.order.returnDatetime)}
                  {request.order.renterPhone ? ` · ${request.order.renterPhone}` : ""}
                </p>
              </div>
              <span className="shrink-0 text-[11px] text-[color:var(--ink-soft)] max-sm:text-[12px]">
                {copy.requestedLabel} {formatDateTime(request.createdAt, locale)}
              </span>
            </div>

            {!isCancel && request.requestedPickupDate && request.requestedReturnDate ? (
              <p className="mt-2 text-[12px] text-[color:var(--ink-mid)] max-sm:text-[14px]">
                → {formatBookingMoment(request.requestedPickupDate)} –{" "}
                {formatBookingMoment(request.requestedReturnDate)}
              </p>
            ) : null}

            {!isCancel && request.quotedPriceDifference != null ? (
              <p className="mt-2 text-[12px] font-medium text-[color:var(--ink)] max-sm:text-[14px]">
                {request.quotedPriceDifference > 0
                  ? copy.differenceCharge(formatCurrency(request.quotedPriceDifference, locale))
                  : request.quotedPriceDifference < 0
                    ? copy.differenceRefund(formatCurrency(-request.quotedPriceDifference, locale))
                    : copy.differenceNone}
              </p>
            ) : null}

            {isCancel && request.quotedRefundAmount != null ? (
              <p className="mt-2 text-[12px] text-[color:var(--ink-mid)] max-sm:text-[14px]">
                {copy.quotedRefundLabel}: {formatCurrency(request.quotedRefundAmount, locale)}
              </p>
            ) : null}

            {request.renterNote ? (
              <p className="mt-2 whitespace-pre-line rounded-md bg-white/70 px-3 py-2 text-[12px] leading-5 max-sm:text-[14px] text-[color:var(--ink-mid)]">
                {request.renterNote}
              </p>
            ) : null}

            {isPending ? (
              <BookingRequestActions locale={locale} requestId={request.id} />
            ) : (
              <p className="mt-2 text-[11px] text-[color:var(--ink-soft)] max-sm:text-[13px]">
                {request.status === BookingRequestStatus.APPROVED
                  ? copy.approvedLabel
                  : copy.declinedLabel}
                {request.refundedAmount
                  ? ` · ${copy.refundedLabel} ${formatCurrency(request.refundedAmount, locale)}`
                  : ""}
                {request.resolvedBy ? ` · ${request.resolvedBy}` : ""}
              </p>
            )}

            {/* Turo cannot be written to: the block a person made there
                has to be released or moved by a person too. Only while
                the trip is still ahead, after that it no longer matters. */}
            {request.status === BookingRequestStatus.APPROVED && request.order.returnDatetime > new Date() ? (
              <p className="mt-1.5 rounded-md bg-[var(--warn-bg)] px-2 py-1.5 text-[12px] text-[color:var(--warn-fg)] max-sm:text-[13px]">
                {isCancel
                  ? copy.turoReleaseHint(
                      `${formatBookingMoment(request.order.pickupDatetime)} – ${formatBookingMoment(request.order.returnDatetime)}`,
                    )
                  : copy.turoMoveHint(
                      `${formatBookingMoment(request.previousPickupDate ?? request.order.pickupDatetime)} – ${formatBookingMoment(request.previousReturnDate ?? request.order.returnDatetime)}`,
                      `${formatBookingMoment(request.order.pickupDatetime)} – ${formatBookingMoment(request.order.returnDatetime)}`,
                    )}
              </p>
            ) : null}
          </article>
        );
      })}
    </div>
  );
}
