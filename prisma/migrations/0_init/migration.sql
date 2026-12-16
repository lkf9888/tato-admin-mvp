-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "VehicleStatus" AS ENUM ('available', 'maintenance', 'inactive');

-- CreateEnum
CREATE TYPE "OwnerAccessType" AS ENUM ('share_link', 'account_login');

-- CreateEnum
CREATE TYPE "OrderSource" AS ENUM ('turo', 'offline');

-- CreateEnum
CREATE TYPE "OrderStatus" AS ENUM ('booked', 'ongoing', 'completed', 'cancelled');

-- CreateEnum
CREATE TYPE "ShareVisibility" AS ENUM ('standard', 'privacy');

-- CreateEnum
CREATE TYPE "WorkspaceBillingStatus" AS ENUM ('inactive', 'incomplete', 'incomplete_expired', 'trialing', 'active', 'past_due', 'canceled', 'unpaid', 'paused');

-- CreateEnum
CREATE TYPE "OwnerLedgerKind" AS ENUM ('OWNER_NET_EARNING', 'MANAGER_COMMISSION', 'CLEANING_FEE', 'EXPENSE_REIMBURSEMENT', 'MANUAL_ADJUSTMENT', 'SETTLEMENT_PAYMENT', 'DIRECT_TO_OWNER');

-- CreateEnum
CREATE TYPE "OwnerSettlementDirection" AS ENUM ('COMPANY_COLLECTS', 'OWNER_COLLECTS');

-- CreateEnum
CREATE TYPE "OrderAttachmentKind" AS ENUM ('photo', 'document');

-- CreateEnum
CREATE TYPE "StaffTaskStatus" AS ENUM ('todo', 'in_progress', 'done', 'cancelled');

-- CreateEnum
CREATE TYPE "StaffTaskPriority" AS ENUM ('low', 'normal', 'high');

-- CreateEnum
CREATE TYPE "ContractFieldType" AS ENUM ('SIGNATURE', 'TEXT', 'DATE', 'CHECKBOX', 'REDACTION', 'INITIALS', 'DATE_SIGNED', 'FULL_NAME', 'RADIO');

-- CreateEnum
CREATE TYPE "ContractEnvelopeStatus" AS ENUM ('DRAFT', 'SENT', 'PARTIALLY_SIGNED', 'COMPLETED', 'VOIDED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "ContractRecipientStatus" AS ENUM ('PENDING', 'VIEWED', 'SIGNED', 'DECLINED');

-- CreateEnum
CREATE TYPE "ContractAuditEvent" AS ENUM ('CREATED', 'SENT', 'VIEWED', 'SIGNED', 'COMPLETED', 'VOIDED', 'PDF_GENERATED', 'PDF_FAILED', 'EMAIL_FAILED', 'DECLINED', 'REMINDER_SENT', 'EXPIRED', 'CONSENTED');

-- CreateEnum
CREATE TYPE "LedgerShareTarget" AS ENUM ('OWNER', 'MANAGER');

-- CreateEnum
CREATE TYPE "InboundEmailKind" AS ENUM ('GUEST_MESSAGE', 'BOOKING_CREATED', 'BOOKING_MODIFIED', 'BOOKING_CANCELLED', 'TRIP_STARTED', 'TRIP_ENDED', 'PAYOUT', 'SUPPORT', 'OTHER');

-- CreateEnum
CREATE TYPE "AssistantMessageRole" AS ENUM ('USER', 'ASSISTANT');

-- CreateEnum
CREATE TYPE "AssistantAlertSeverity" AS ENUM ('INFO', 'WARNING', 'CRITICAL');

-- CreateEnum
CREATE TYPE "TuroMessageDirection" AS ENUM ('inbound', 'outbound');

-- CreateEnum
CREATE TYPE "InspectionKind" AS ENUM ('checkout', 'checkin');

-- CreateEnum
CREATE TYPE "BookingRequestKind" AS ENUM ('CANCEL', 'RESCHEDULE');

-- CreateEnum
CREATE TYPE "BookingRequestStatus" AS ENUM ('PENDING', 'APPROVED', 'DECLINED');

-- CreateTable
CREATE TABLE "Workspace" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "reimbursementShare" "LedgerShareTarget" NOT NULL DEFAULT 'OWNER',
    "serviceShare" "LedgerShareTarget" NOT NULL DEFAULT 'OWNER',
    "penaltyShare" "LedgerShareTarget" NOT NULL DEFAULT 'OWNER',

    CONSTRAINT "Workspace_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "isBillingExempt" BOOLEAN NOT NULL DEFAULT false,
    "role" TEXT NOT NULL DEFAULT 'OWNER',
    "pageAccess" TEXT,
    "vehicleScope" TEXT,
    "invitedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserInvite" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT,
    "role" TEXT NOT NULL DEFAULT 'ADMIN',
    "pageAccess" TEXT,
    "vehicleScope" TEXT,
    "token" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdBy" TEXT NOT NULL,
    "acceptedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UserInvite_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrderView" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "viewedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OrderView_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Owner" (
    "workspaceId" TEXT,
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT,
    "email" TEXT,
    "companyName" TEXT,
    "accessType" "OwnerAccessType" NOT NULL DEFAULT 'share_link',
    "feeShareOverrides" TEXT,
    "retentionBasis" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Owner_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Vehicle" (
    "workspaceId" TEXT,
    "id" TEXT NOT NULL,
    "ownerId" TEXT,
    "plateNumber" TEXT NOT NULL,
    "nickname" TEXT NOT NULL,
    "brand" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "vin" TEXT,
    "status" "VehicleStatus" NOT NULL DEFAULT 'available',
    "isArchived" BOOLEAN NOT NULL DEFAULT false,
    "turoListingName" TEXT,
    "turoAccount" TEXT,
    "turoVehicleCode" TEXT,
    "purchasePrice" DOUBLE PRECISION,
    "ownerCommissionRate" DOUBLE PRECISION,
    "cleaningFee" DOUBLE PRECISION,
    "turoPlanPercent" INTEGER,
    "pickupPassword" TEXT,
    "directBookingEnabled" BOOLEAN NOT NULL DEFAULT false,
    "bookingDailyRate" DOUBLE PRECISION,
    "bookingInsuranceFee" DOUBLE PRECISION,
    "bookingDepositAmount" DOUBLE PRECISION,
    "bookingTaxName" TEXT,
    "bookingTaxRate" DOUBLE PRECISION,
    "bookingWeeklyDiscountPercent" DOUBLE PRECISION,
    "bookingMinimumRentalDays" INTEGER,
    "bookingDailyKmAllowance" INTEGER,
    "bookingExtraKmRate" DOUBLE PRECISION,
    "bookingIntro" TEXT,
    "bookingFeatures" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Vehicle_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Order" (
    "workspaceId" TEXT,
    "id" TEXT NOT NULL,
    "vehicleId" TEXT NOT NULL,
    "importBatchId" TEXT,
    "source" "OrderSource" NOT NULL,
    "externalOrderId" TEXT,
    "renterName" TEXT NOT NULL,
    "renterPhone" TEXT,
    "pickupDatetime" TIMESTAMP(3) NOT NULL,
    "returnDatetime" TIMESTAMP(3) NOT NULL,
    "totalPrice" DOUBLE PRECISION,
    "depositAmount" DOUBLE PRECISION,
    "status" "OrderStatus" NOT NULL DEFAULT 'booked',
    "pickupLocation" TEXT,
    "returnLocation" TEXT,
    "pickupSpot" TEXT,
    "returnSpot" TEXT,
    "handoverNote" TEXT,
    "paymentMethod" TEXT,
    "contractNumber" TEXT,
    "notes" TEXT,
    "sourceMetadata" TEXT,
    "createdBy" TEXT NOT NULL,
    "isArchived" BOOLEAN NOT NULL DEFAULT false,
    "hasConflict" BOOLEAN NOT NULL DEFAULT false,
    "ownerLedgerSyncedAt" TIMESTAMP(3),
    "recurringSeriesId" TEXT,
    "renterToken" TEXT,
    "depositSettledAt" TIMESTAMP(3),
    "depositRefundedAmount" DOUBLE PRECISION,
    "depositStripeRefundId" TEXT,
    "depositSettlementNote" TEXT,
    "depositCollectedVia" TEXT,
    "depositCollectedAt" TIMESTAMP(3),
    "depositRefundTo" TEXT,
    "bookedAt" TIMESTAMP(3),
    "confirmedAt" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),
    "earningBeforeCancel" DOUBLE PRECISION,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Order_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ImportBatch" (
    "workspaceId" TEXT,
    "id" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "importedBy" TEXT NOT NULL,
    "importedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "totalRows" INTEGER NOT NULL,
    "successRows" INTEGER NOT NULL,
    "failedRows" INTEGER NOT NULL,
    "notes" TEXT,
    "mapping" TEXT,
    "failures" TEXT,
    "turoAccount" TEXT,

    CONSTRAINT "ImportBatch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TuroSyncConfig" (
    "workspaceId" TEXT NOT NULL,
    "id" TEXT NOT NULL,
    "csvUrl" TEXT,
    "csvYear" INTEGER,
    "csvPath" TEXT,
    "csvAuthHeader" TEXT,
    "csvHeaders" TEXT,
    "csvMapping" TEXT,
    "createMissingVehicles" BOOLEAN NOT NULL DEFAULT true,
    "archiveMissingOrders" BOOLEAN NOT NULL DEFAULT false,
    "accountLabels" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TuroSyncConfig_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TuroCsvDisplaySetting" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "hiddenColumns" TEXT NOT NULL DEFAULT '[]',
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TuroCsvDisplaySetting_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OwnerCommissionRule" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT,
    "ownerId" TEXT NOT NULL,
    "rate" DOUBLE PRECISION NOT NULL,
    "settlement" "OwnerSettlementDirection" NOT NULL DEFAULT 'COMPANY_COLLECTS',
    "effectiveFrom" TIMESTAMP(3) NOT NULL,
    "note" TEXT,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OwnerCommissionRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VehicleCleaningFeeRule" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT,
    "vehicleId" TEXT NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL,
    "effectiveFrom" TIMESTAMP(3) NOT NULL,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "VehicleCleaningFeeRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PendingOrder" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "externalOrderId" TEXT NOT NULL,
    "renterName" TEXT NOT NULL,
    "renterPhone" TEXT,
    "pickupDatetime" TIMESTAMP(3) NOT NULL,
    "returnDatetime" TIMESTAMP(3) NOT NULL,
    "pickupLocation" TEXT,
    "status" "OrderStatus" NOT NULL DEFAULT 'booked',
    "vehicleText" TEXT NOT NULL,
    "turoAccount" TEXT,
    "matchCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PendingOrder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TuroTripSnapshot" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "reservationId" TEXT NOT NULL,
    "observedAt" TIMESTAMP(3) NOT NULL,
    "facts" TEXT NOT NULL,
    "plate" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TuroTripSnapshot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrderLedgerAdjustment" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "line" TEXT NOT NULL,
    "amount" DOUBLE PRECISION,
    "ownerShare" BOOLEAN,
    "label" TEXT,
    "updatedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OrderLedgerAdjustment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OwnerLedgerItem" (
    "workspaceId" TEXT,
    "id" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "vehicleId" TEXT,
    "orderId" TEXT,
    "kind" "OwnerLedgerKind" NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL,
    "occurredAt" TIMESTAMP(3) NOT NULL,
    "note" TEXT,
    "receiptUrl" TEXT,
    "receiptPathname" TEXT,
    "receiptFilename" TEXT,
    "receiptContentType" TEXT,
    "isAuto" BOOLEAN NOT NULL DEFAULT false,
    "recurringExpenseId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OwnerLedgerItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OwnerLedgerRecurringExpense" (
    "workspaceId" TEXT NOT NULL,
    "id" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "vehicleId" TEXT,
    "amount" DOUBLE PRECISION NOT NULL,
    "note" TEXT NOT NULL,
    "interval" TEXT NOT NULL,
    "startOn" TEXT NOT NULL,
    "lastOn" TEXT NOT NULL,
    "stoppedAt" TIMESTAMP(3),
    "stoppedReason" TEXT,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OwnerLedgerRecurringExpense_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OwnerLedgerReceipt" (
    "workspaceId" TEXT,
    "id" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "url" TEXT,
    "pathname" TEXT NOT NULL,
    "filename" TEXT,
    "contentType" TEXT,
    "size" INTEGER,
    "uploadedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OwnerLedgerReceipt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrderPhotoShare" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OrderPhotoShare_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrderAttachment" (
    "workspaceId" TEXT,
    "id" TEXT NOT NULL,
    "orderId" TEXT,
    "vehicleId" TEXT,
    "kind" "OrderAttachmentKind" NOT NULL,
    "url" TEXT,
    "pathname" TEXT NOT NULL,
    "filename" TEXT,
    "contentType" TEXT,
    "size" INTEGER,
    "isArchived" BOOLEAN NOT NULL DEFAULT false,
    "shareToken" TEXT,
    "sharedAt" TIMESTAMP(3),
    "uploadedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OrderAttachment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DirectBookingDocument" (
    "workspaceId" TEXT,
    "id" TEXT NOT NULL,
    "vehicleId" TEXT NOT NULL,
    "orderId" TEXT,
    "checkoutSessionId" TEXT,
    "draftId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "pathname" TEXT NOT NULL,
    "filename" TEXT,
    "contentType" TEXT,
    "size" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DirectBookingDocument_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StaffMember" (
    "workspaceId" TEXT,
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT,
    "email" TEXT,
    "role" TEXT,
    "color" TEXT NOT NULL DEFAULT '#3456df',
    "notes" TEXT,
    "pinnedMessage" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "shareToken" TEXT,
    "miniProgramCode" TEXT,
    "wechatOpenId" TEXT,
    "wechatNotificationEnabled" BOOLEAN NOT NULL DEFAULT false,
    "wechatSubscribedAt" TIMESTAMP(3),
    "wechatBoundAt" TIMESTAMP(3),
    "defaultTaskRate" DOUBLE PRECISION,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StaffMember_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StaffTask" (
    "workspaceId" TEXT,
    "id" TEXT NOT NULL,
    "staffId" TEXT,
    "parentTaskId" TEXT,
    "vehicleId" TEXT,
    "orderId" TEXT,
    "staffLabel" TEXT,
    "vehicleLabel" TEXT,
    "orderLabel" TEXT,
    "title" TEXT NOT NULL,
    "details" TEXT,
    "dueDatetime" TIMESTAMP(3),
    "timeWindow" TEXT,
    "status" "StaffTaskStatus" NOT NULL DEFAULT 'todo',
    "priority" "StaffTaskPriority" NOT NULL DEFAULT 'normal',
    "category" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "completedAt" TIMESTAMP(3),
    "payRate" DOUBLE PRECISION,
    "complained" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StaffTask_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StaffTaskAttachment" (
    "workspaceId" TEXT,
    "id" TEXT NOT NULL,
    "taskId" TEXT NOT NULL,
    "kind" "OrderAttachmentKind" NOT NULL DEFAULT 'photo',
    "url" TEXT,
    "pathname" TEXT NOT NULL,
    "filename" TEXT,
    "contentType" TEXT,
    "size" INTEGER,
    "isArchived" BOOLEAN NOT NULL DEFAULT false,
    "uploadedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StaffTaskAttachment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StaffTaskSuppression" (
    "workspaceId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StaffTaskSuppression_pkey" PRIMARY KEY ("orderId","category")
);

-- CreateTable
CREATE TABLE "StaffPayment" (
    "workspaceId" TEXT NOT NULL,
    "id" TEXT NOT NULL,
    "staffId" TEXT NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL,
    "paidAt" TIMESTAMP(3) NOT NULL,
    "purpose" TEXT NOT NULL DEFAULT 'TASK',
    "method" TEXT,
    "reference" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StaffPayment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StaffReimbursement" (
    "workspaceId" TEXT NOT NULL,
    "id" TEXT NOT NULL,
    "staffId" TEXT NOT NULL,
    "vehicleId" TEXT,
    "amount" DOUBLE PRECISION NOT NULL,
    "occurredAt" TIMESTAMP(3) NOT NULL,
    "note" TEXT NOT NULL,
    "ownerLedgerItemId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StaffReimbursement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StaffReimbursementReceipt" (
    "workspaceId" TEXT NOT NULL,
    "id" TEXT NOT NULL,
    "reimbursementId" TEXT NOT NULL,
    "pathname" TEXT NOT NULL,
    "filename" TEXT,
    "contentType" TEXT,
    "size" INTEGER,
    "uploadedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StaffReimbursementReceipt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StaffTaskNotificationTemplate" (
    "workspaceId" TEXT NOT NULL,
    "id" TEXT NOT NULL,
    "emailSubjectTemplate" TEXT,
    "emailBodyTemplate" TEXT,
    "smsBodyTemplate" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StaffTaskNotificationTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BookingCoupon" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "value" DOUBLE PRECISION NOT NULL,
    "note" TEXT,
    "expiresAt" TIMESTAMP(3),
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reservedSessionId" TEXT,
    "reservedUntil" TIMESTAMP(3),
    "redeemedAt" TIMESTAMP(3),
    "redeemedOrderId" TEXT,
    "voidedAt" TIMESTAMP(3),

    CONSTRAINT "BookingCoupon_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TripHandover" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "stage" TEXT NOT NULL,
    "party" TEXT NOT NULL,
    "odometerKm" INTEGER,
    "fuelLevel" TEXT,
    "note" TEXT,
    "updatedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TripHandover_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TripHandoverPhoto" (
    "id" TEXT NOT NULL,
    "handoverId" TEXT NOT NULL,
    "pathname" TEXT NOT NULL,
    "filename" TEXT NOT NULL,
    "contentType" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "sha256" TEXT NOT NULL,
    "capturedAt" TIMESTAMP(3),
    "latitude" DOUBLE PRECISION,
    "longitude" DOUBLE PRECISION,
    "uploadedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "uploadedBy" TEXT,

    CONSTRAINT "TripHandoverPhoto_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BookingAddOn" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "price" DOUBLE PRECISION NOT NULL,
    "unit" TEXT NOT NULL DEFAULT 'booking',
    "taxable" BOOLEAN NOT NULL DEFAULT true,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BookingAddOn_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RentalAgreementClauseSet" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "clauses" TEXT NOT NULL,
    "updatedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RentalAgreementClauseSet_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContractTemplate" (
    "workspaceId" TEXT,
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "pdfUrl" TEXT NOT NULL,
    "pdfPathname" TEXT NOT NULL,
    "pdfFilename" TEXT,
    "pdfContentType" TEXT,
    "pdfSize" INTEGER,
    "sourceType" TEXT NOT NULL DEFAULT 'PDF',
    "sourceUrl" TEXT,
    "sourcePathname" TEXT,
    "sourceFilename" TEXT,
    "sourceContentType" TEXT,
    "sourceSize" INTEGER,
    "editableContent" TEXT,
    "pageCount" INTEGER NOT NULL DEFAULT 1,
    "pageSizes" JSONB,
    "choices" JSONB,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ContractTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContractTemplateRecipient" (
    "id" TEXT NOT NULL,
    "templateId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "signingOrder" INTEGER NOT NULL DEFAULT 1,
    "optional" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ContractTemplateRecipient_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContractTemplateField" (
    "id" TEXT NOT NULL,
    "templateId" TEXT NOT NULL,
    "type" "ContractFieldType" NOT NULL,
    "label" TEXT NOT NULL,
    "required" BOOLEAN NOT NULL DEFAULT true,
    "recipientIndex" INTEGER,
    "page" INTEGER NOT NULL,
    "x" DOUBLE PRECISION NOT NULL,
    "y" DOUBLE PRECISION NOT NULL,
    "width" DOUBLE PRECISION NOT NULL,
    "height" DOUBLE PRECISION NOT NULL,
    "placeholder" TEXT,
    "defaultValue" TEXT,
    "fontSize" DOUBLE PRECISION,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "groupName" TEXT,
    "optionValue" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ContractTemplateField_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContractEnvelope" (
    "workspaceId" TEXT,
    "id" TEXT NOT NULL,
    "templateId" TEXT NOT NULL,
    "orderId" TEXT,
    "title" TEXT NOT NULL,
    "message" TEXT,
    "status" "ContractEnvelopeStatus" NOT NULL DEFAULT 'DRAFT',
    "signedPdfUrl" TEXT,
    "signedPdfPathname" TEXT,
    "signedPdfFilename" TEXT,
    "signedPdfContentType" TEXT,
    "signedPdfSize" INTEGER,
    "signedPdfSha256" TEXT,
    "sentAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "voidedAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3),
    "voidReason" TEXT,
    "pdfUrl" TEXT,
    "pdfPathname" TEXT,
    "pageCount" INTEGER,
    "pageSizes" JSONB,
    "fieldsSnapshot" JSONB,
    "choiceSelections" JSONB,
    "ccEmails" JSONB,
    "reminderEveryDays" INTEGER,
    "lastReminderAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ContractEnvelope_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContractRecipient" (
    "id" TEXT NOT NULL,
    "envelopeId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "signingOrder" INTEGER NOT NULL DEFAULT 1,
    "token" TEXT NOT NULL,
    "roleIndex" INTEGER,
    "status" "ContractRecipientStatus" NOT NULL DEFAULT 'PENDING',
    "viewedAt" TIMESTAMP(3),
    "signedAt" TIMESTAMP(3),
    "declinedAt" TIMESTAMP(3),
    "declineReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ContractRecipient_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContractFieldValue" (
    "id" TEXT NOT NULL,
    "envelopeId" TEXT NOT NULL,
    "fieldId" TEXT NOT NULL,
    "recipientId" TEXT,
    "value" TEXT,
    "signature" TEXT,
    "checked" BOOLEAN,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ContractFieldValue_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContractAuditLog" (
    "workspaceId" TEXT,
    "id" TEXT NOT NULL,
    "envelopeId" TEXT NOT NULL,
    "recipientId" TEXT,
    "event" "ContractAuditEvent" NOT NULL,
    "ip" TEXT,
    "userAgent" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ContractAuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContractTextPreset" (
    "workspaceId" TEXT,
    "id" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ContractTextPreset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShareLink" (
    "workspaceId" TEXT,
    "id" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "passwordHash" TEXT,
    "expiresAt" TIMESTAMP(3),
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "visibility" "ShareVisibility" NOT NULL DEFAULT 'standard',
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ShareLink_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkspaceBilling" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT,
    "freeVehicleSlots" INTEGER NOT NULL DEFAULT 5,
    "bonusVehicleSlots" INTEGER NOT NULL DEFAULT 0,
    "purchasedVehicleSlots" INTEGER NOT NULL DEFAULT 0,
    "stripeCustomerId" TEXT,
    "stripeSubscriptionId" TEXT,
    "stripeSubscriptionItemId" TEXT,
    "stripePriceId" TEXT,
    "stripePortalConfigurationId" TEXT,
    "stripeLatestCheckoutSessionId" TEXT,
    "status" "WorkspaceBillingStatus" NOT NULL DEFAULT 'inactive',
    "currentPeriodStart" TIMESTAMP(3),
    "currentPeriodEnd" TIMESTAMP(3),
    "lastCheckoutAt" TIMESTAMP(3),
    "lastPaidAt" TIMESTAMP(3),
    "stripeConnectAccountId" TEXT,
    "stripeConnectCountry" TEXT,
    "stripeConnectChargesEnabled" BOOLEAN NOT NULL DEFAULT false,
    "stripeConnectPayoutsEnabled" BOOLEAN NOT NULL DEFAULT false,
    "stripeConnectDetailsSubmitted" BOOLEAN NOT NULL DEFAULT false,
    "stripeConnectOnboardedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WorkspaceBilling_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BillingCouponRedemption" (
    "id" TEXT NOT NULL,
    "workspaceBillingId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "couponType" TEXT NOT NULL,
    "bonusVehicleSlots" INTEGER NOT NULL DEFAULT 0,
    "metadata" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BillingCouponRedemption_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EmailVerification" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "purpose" TEXT NOT NULL DEFAULT 'registration',
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "consumedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EmailVerification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ActivityLog" (
    "workspaceId" TEXT,
    "id" TEXT NOT NULL,
    "actor" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "metadata" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ActivityLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RateLimitAttempt" (
    "id" TEXT NOT NULL,
    "scope" TEXT NOT NULL,
    "identifier" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "windowStart" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RateLimitAttempt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InboundEmail" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "messageId" TEXT NOT NULL,
    "fromAddress" TEXT NOT NULL,
    "fromName" TEXT,
    "subject" TEXT NOT NULL,
    "receivedAt" TIMESTAMP(3) NOT NULL,
    "bodyText" TEXT NOT NULL,
    "kind" "InboundEmailKind" NOT NULL DEFAULT 'OTHER',
    "parsedAt" TIMESTAMP(3),
    "parsed" TEXT,
    "acknowledgedAt" TIMESTAMP(3),
    "readAt" TIMESTAMP(3),
    "pushedAt" TIMESTAMP(3),
    "guestName" TEXT,
    "turoAccount" TEXT,
    "avatarUrl" TEXT,
    "guestText" TEXT,
    "guestTextZh" TEXT,
    "summaryZh" TEXT,
    "vehicleId" TEXT,
    "turoLink" TEXT,
    "orderId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InboundEmail_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AssistantThread" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "title" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AssistantThread_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AssistantMessage" (
    "id" TEXT NOT NULL,
    "threadId" TEXT NOT NULL,
    "role" "AssistantMessageRole" NOT NULL,
    "content" TEXT NOT NULL,
    "context" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AssistantMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AssistantAlert" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "dedupeKey" TEXT NOT NULL,
    "severity" "AssistantAlertSeverity" NOT NULL DEFAULT 'INFO',
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "titleEn" TEXT,
    "bodyEn" TEXT,
    "href" TEXT,
    "resolvedAt" TIMESTAMP(3),
    "acknowledgedAt" TIMESTAMP(3),
    "notifiedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AssistantAlert_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AgentToken" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "tokenPrefix" TEXT NOT NULL,
    "scopes" TEXT NOT NULL,
    "lastUsedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdBy" TEXT NOT NULL,

    CONSTRAINT "AgentToken_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TuroTask" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "stage" TEXT,
    "title" TEXT NOT NULL,
    "brief" TEXT NOT NULL,
    "reservationId" TEXT,
    "orderId" TEXT,
    "plate" TEXT,
    "dueAt" TIMESTAMP(3),
    "severity" TEXT NOT NULL DEFAULT 'warning',
    "turoUrl" TEXT,
    "openedAt" TIMESTAMP(3) NOT NULL,
    "remindCount" INTEGER NOT NULL DEFAULT 0,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TuroTask_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TuroTaskFeed" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "lastPushAt" TIMESTAMP(3) NOT NULL,
    "generatedAt" TIMESTAMP(3),
    "openCount" INTEGER NOT NULL DEFAULT 0,
    "source" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TuroTaskFeed_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrderPickupInfo" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "templateId" TEXT,
    "lockboxCode" TEXT,
    "readyHash" TEXT,
    "readyAt" TIMESTAMP(3),
    "readyBy" TEXT,
    "sentAt" TIMESTAMP(3),
    "sentLicense" TEXT,
    "sentChannel" TEXT,
    "sentHash" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OrderPickupInfo_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TuroConversationMessage" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "reservationId" TEXT NOT NULL,
    "externalId" TEXT NOT NULL,
    "direction" "TuroMessageDirection" NOT NULL,
    "authorName" TEXT,
    "body" TEXT NOT NULL,
    "sentAt" TIMESTAMP(3) NOT NULL,
    "bodyZh" TEXT,
    "source" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TuroConversationMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MessageTemplate" (
    "workspaceId" TEXT,
    "id" TEXT NOT NULL,
    "vehicleId" TEXT,
    "label" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'reply',
    "triggers" TEXT,
    "vehicleIds" TEXT,
    "stages" TEXT,
    "locations" TEXT,
    "locationRole" TEXT,
    "validUntil" TIMESTAMP(3),
    "aiEnabled" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MessageTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InspectionSession" (
    "workspaceId" TEXT,
    "id" TEXT NOT NULL,
    "clientSessionId" TEXT NOT NULL,
    "vehicleId" TEXT,
    "orderId" TEXT,
    "vehicleLabel" TEXT NOT NULL,
    "staffId" TEXT,
    "staffLabel" TEXT NOT NULL,
    "kind" "InspectionKind" NOT NULL,
    "deviceModel" TEXT NOT NULL,
    "appVersion" TEXT NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL,
    "timeZone" TEXT NOT NULL,
    "coverageFraction" DOUBLE PRECISION,
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InspectionSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InspectionShot" (
    "workspaceId" TEXT,
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "region" TEXT NOT NULL,
    "sequence" INTEGER NOT NULL,
    "accepted" BOOLEAN NOT NULL DEFAULT true,
    "pathname" TEXT NOT NULL,
    "filename" TEXT NOT NULL,
    "byteCount" INTEGER NOT NULL,
    "sha256" TEXT NOT NULL,
    "capturedAt" TIMESTAMP(3),
    "localCaptureTime" TEXT,
    "utcOffset" TEXT,
    "latitude" DOUBLE PRECISION,
    "longitude" DOUBLE PRECISION,
    "cameraMake" TEXT,
    "cameraModel" TEXT,
    "evidenceGaps" JSONB NOT NULL,
    "clockSkewSeconds" INTEGER,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reportedSharpness" DOUBLE PRECISION,
    "reportedIssues" JSONB NOT NULL,
    "acceptedDespite" JSONB NOT NULL,
    "metadataPath" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InspectionShot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NotifyMiniProgram" (
    "id" TEXT NOT NULL,
    "appId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "secretEnvVar" TEXT NOT NULL DEFAULT 'WECHAT_MINIPROGRAM_APP_SECRET',
    "state" TEXT NOT NULL DEFAULT 'formal',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "NotifyMiniProgram_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NotifyTemplate" (
    "id" TEXT NOT NULL,
    "miniProgramId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "templateId" TEXT NOT NULL,
    "fieldMap" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "NotifyTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NotifyApp" (
    "id" TEXT NOT NULL,
    "miniProgramId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "fieldLabels" TEXT NOT NULL DEFAULT '{}',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "NotifyApp_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NotifyApiKey" (
    "id" TEXT NOT NULL,
    "appId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "tokenPrefix" TEXT NOT NULL,
    "lastUsedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "NotifyApiKey_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NotifyChannel" (
    "id" TEXT NOT NULL,
    "appId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "bindCode" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "NotifyChannel_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NotifySubscription" (
    "id" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,
    "openId" TEXT NOT NULL,
    "label" TEXT,
    "mutedUntil" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "NotifySubscription_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NotifySubscribeQuota" (
    "id" TEXT NOT NULL,
    "miniProgramId" TEXT NOT NULL,
    "openId" TEXT NOT NULL,
    "templateKey" TEXT NOT NULL,
    "remaining" INTEGER NOT NULL DEFAULT 0,
    "lastGrantedAt" TIMESTAMP(3),
    "lastSpentAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "NotifySubscribeQuota_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NotifyDelivery" (
    "id" TEXT NOT NULL,
    "appId" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,
    "openId" TEXT NOT NULL,
    "templateKey" TEXT NOT NULL,
    "dedupeKey" TEXT,
    "priority" TEXT NOT NULL DEFAULT 'normal',
    "payload" TEXT NOT NULL,
    "page" TEXT,
    "status" TEXT NOT NULL,
    "errcode" TEXT,
    "sentAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "NotifyDelivery_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CalendarNote" (
    "workspaceId" TEXT,
    "id" TEXT NOT NULL,
    "vehicleId" TEXT NOT NULL,
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3) NOT NULL,
    "text" TEXT NOT NULL,
    "isArchived" BOOLEAN NOT NULL DEFAULT false,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CalendarNote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VehicleServiceRecord" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "vehicleId" TEXT NOT NULL,
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3) NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'maintenance',
    "description" TEXT NOT NULL DEFAULT '',
    "mileage" INTEGER,
    "cost" DOUBLE PRECISION,
    "isArchived" BOOLEAN NOT NULL DEFAULT false,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "VehicleServiceRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrderPayment" (
    "workspaceId" TEXT,
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL,
    "paidAt" TIMESTAMP(3),
    "dueAt" TIMESTAMP(3),
    "payer" TEXT,
    "method" TEXT,
    "note" TEXT,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OrderPayment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CalendarFeed" (
    "workspaceId" TEXT,
    "id" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "vehicleId" TEXT,
    "label" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "lastReadAt" TIMESTAMP(3),
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CalendarFeed_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RentalSite" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "domain" TEXT,
    "isPublished" BOOLEAN NOT NULL DEFAULT false,
    "brandName" TEXT NOT NULL,
    "tagline" TEXT,
    "description" TEXT,
    "logoPathname" TEXT,
    "accentColor" TEXT,
    "contactEmail" TEXT,
    "senderEmail" TEXT,
    "contactPhone" TEXT,
    "contactAddress" TEXT,
    "footerNote" TEXT,
    "eyebrow" TEXT,
    "hours" TEXT,
    "wechatId" TEXT,
    "highlights" TEXT,
    "translations" TEXT,
    "analyticsId" TEXT,
    "adsConversionSendTo" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RentalSite_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DirectBookingEmailTemplate" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "isEnabled" BOOLEAN NOT NULL DEFAULT true,
    "subjectTemplate" TEXT,
    "bodyTemplate" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DirectBookingEmailTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BookingChangeRequest" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT,
    "orderId" TEXT NOT NULL,
    "kind" "BookingRequestKind" NOT NULL,
    "status" "BookingRequestStatus" NOT NULL DEFAULT 'PENDING',
    "requestedPickupDate" TIMESTAMP(3),
    "requestedReturnDate" TIMESTAMP(3),
    "previousPickupDate" TIMESTAMP(3),
    "previousReturnDate" TIMESTAMP(3),
    "renterNote" TEXT,
    "operatorNote" TEXT,
    "quotedRefundAmount" DOUBLE PRECISION,
    "quotedPriceDifference" DOUBLE PRECISION,
    "refundedAmount" DOUBLE PRECISION,
    "stripeRefundId" TEXT,
    "resolvedAt" TIMESTAMP(3),
    "resolvedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BookingChangeRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BookingPricingPolicy" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "weeklyDiscountPercent" DOUBLE PRECISION NOT NULL DEFAULT 30,
    "minimumRentalDays" INTEGER NOT NULL DEFAULT 1,
    "dailyKmAllowance" INTEGER NOT NULL DEFAULT 100,
    "extraKmRate" DOUBLE PRECISION NOT NULL DEFAULT 0.12,
    "suggestedRateMultiplier" DOUBLE PRECISION NOT NULL DEFAULT 1.6,
    "insuranceFee" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "insuranceFeeNonLocal" DOUBLE PRECISION,
    "depositAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "taxName" TEXT,
    "taxRate" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "taxLines" TEXT,
    "returnGraceMinutes" INTEGER NOT NULL DEFAULT 60,
    "bookingNoticeHours" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "turnaroundBufferHours" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "cancellationPolicy" TEXT NOT NULL DEFAULT 'moderate',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BookingPricingPolicy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DynamicPricingSettings" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "autoApply" BOOLEAN NOT NULL DEFAULT false,
    "horizonDays" INTEGER NOT NULL DEFAULT 90,
    "minPct" DOUBLE PRECISION NOT NULL DEFAULT 0.7,
    "maxPct" DOUBLE PRECISION NOT NULL DEFAULT 1.6,
    "maxDailyChangePct" DOUBLE PRECISION NOT NULL DEFAULT 0.25,
    "weekendPct" DOUBLE PRECISION NOT NULL DEFAULT 0.1,
    "holidayPct" DOUBLE PRECISION NOT NULL DEFAULT 0.15,
    "lastMinuteDays" INTEGER NOT NULL DEFAULT 3,
    "lastMinutePct" DOUBLE PRECISION NOT NULL DEFAULT -0.1,
    "farOutDays" INTEGER NOT NULL DEFAULT 60,
    "farOutPct" DOUBLE PRECISION NOT NULL DEFAULT 0.05,
    "targetOccupancy" DOUBLE PRECISION NOT NULL DEFAULT 0.7,
    "occupancyStrength" DOUBLE PRECISION NOT NULL DEFAULT 0.5,
    "gapMaxDays" INTEGER NOT NULL DEFAULT 2,
    "gapPct" DOUBLE PRECISION NOT NULL DEFAULT -0.15,
    "eventsJson" TEXT,
    "excludedVehicleIds" TEXT,
    "lastRunAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DynamicPricingSettings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DynamicPriceSuggestion" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "vehicleId" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "current" DOUBLE PRECISION NOT NULL,
    "suggested" DOUBLE PRECISION NOT NULL,
    "factors" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DynamicPriceSuggestion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VehiclePriceOverride" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT,
    "vehicleId" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "price" DOUBLE PRECISION NOT NULL,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "VehiclePriceOverride_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BookingLocation" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "address" TEXT,
    "fee" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BookingLocation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GuestMessageAlertSetting" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "smsPhone" TEXT,
    "enabledAt" TIMESTAMP(3),
    "lastSentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GuestMessageAlertSetting_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PushPlusSetting" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "token" TEXT,
    "topic" TEXT,
    "categories" TEXT,
    "lastSentAt" TIMESTAMP(3),
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PushPlusSetting_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PushPlusMessage" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastError" TEXT,
    "sentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PushPlusMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WebPushSubscription" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "userId" TEXT,
    "endpoint" TEXT NOT NULL,
    "p256dh" TEXT NOT NULL,
    "auth" TEXT NOT NULL,
    "label" TEXT,
    "categories" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSuccessAt" TIMESTAMP(3),
    "lastError" TEXT,

    CONSTRAINT "WebPushSubscription_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AssistantMemory" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AssistantMemory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VehicleReplyKnowledge" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "vehicleId" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "VehicleReplyKnowledge_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MessageRule" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "templateId" TEXT NOT NULL,
    "trigger" TEXT NOT NULL,
    "offsetHours" INTEGER NOT NULL DEFAULT 0,
    "source" TEXT NOT NULL DEFAULT 'all',
    "vehicleIds" TEXT,
    "autoEmail" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MessageRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MessageRuleSend" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "ruleId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "text" TEXT,
    "actor" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MessageRuleSend_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Invoice" (
    "workspaceId" TEXT NOT NULL,
    "id" TEXT NOT NULL,
    "type" TEXT NOT NULL DEFAULT 'INVOICE',
    "number" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "recipientName" TEXT,
    "recipientEmail" TEXT,
    "recipientPhone" TEXT,
    "billToAddress" TEXT,
    "issueDate" TIMESTAMP(3) NOT NULL,
    "dueDate" TIMESTAMP(3),
    "paidAt" TIMESTAMP(3),
    "currency" TEXT NOT NULL DEFAULT 'CAD',
    "subtotal" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "taxTotal" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "discountTotal" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "total" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "amountPaid" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "notes" TEXT,
    "terms" TEXT,
    "orderId" TEXT,
    "lastSentAt" TIMESTAMP(3),
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Invoice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InvoiceItem" (
    "id" TEXT NOT NULL,
    "invoiceId" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "quantity" DOUBLE PRECISION NOT NULL DEFAULT 1,
    "unitPrice" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "taxRate" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "lineTotal" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "InvoiceItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VehiclePayable" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "vehicleId" TEXT,
    "name" TEXT NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL,
    "interval" TEXT NOT NULL,
    "firstDueOn" TEXT NOT NULL,
    "remindDaysBefore" INTEGER NOT NULL DEFAULT 7,
    "note" TEXT,
    "stoppedAt" TIMESTAMP(3),
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "VehiclePayable_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VehiclePayablePayment" (
    "id" TEXT NOT NULL,
    "payableId" TEXT NOT NULL,
    "dueOn" TEXT NOT NULL,
    "paidAt" TIMESTAMP(3),
    "amount" DOUBLE PRECISION,
    "remindedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "VehiclePayablePayment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Workspace_slug_key" ON "Workspace"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE INDEX "User_workspaceId_idx" ON "User"("workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "UserInvite_token_key" ON "UserInvite"("token");

-- CreateIndex
CREATE INDEX "UserInvite_workspaceId_idx" ON "UserInvite"("workspaceId");

-- CreateIndex
CREATE INDEX "OrderView_userId_viewedAt_idx" ON "OrderView"("userId", "viewedAt");

-- CreateIndex
CREATE INDEX "Owner_workspaceId_idx" ON "Owner"("workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "Vehicle_plateNumber_key" ON "Vehicle"("plateNumber");

-- CreateIndex
CREATE INDEX "Vehicle_workspaceId_idx" ON "Vehicle"("workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "Order_renterToken_key" ON "Order"("renterToken");

-- CreateIndex
CREATE INDEX "Order_workspaceId_idx" ON "Order"("workspaceId");

-- CreateIndex
CREATE INDEX "Order_workspaceId_isArchived_idx" ON "Order"("workspaceId", "isArchived");

-- CreateIndex
CREATE INDEX "Order_vehicleId_pickupDatetime_returnDatetime_idx" ON "Order"("vehicleId", "pickupDatetime", "returnDatetime");

-- CreateIndex
CREATE INDEX "Order_source_externalOrderId_idx" ON "Order"("source", "externalOrderId");

-- CreateIndex
CREATE INDEX "Order_ownerLedgerSyncedAt_idx" ON "Order"("ownerLedgerSyncedAt");

-- CreateIndex
CREATE INDEX "ImportBatch_workspaceId_idx" ON "ImportBatch"("workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "TuroSyncConfig_workspaceId_key" ON "TuroSyncConfig"("workspaceId");

-- CreateIndex
CREATE INDEX "TuroSyncConfig_workspaceId_idx" ON "TuroSyncConfig"("workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "TuroCsvDisplaySetting_workspaceId_key" ON "TuroCsvDisplaySetting"("workspaceId");

-- CreateIndex
CREATE INDEX "OwnerCommissionRule_workspaceId_idx" ON "OwnerCommissionRule"("workspaceId");

-- CreateIndex
CREATE INDEX "OwnerCommissionRule_ownerId_effectiveFrom_idx" ON "OwnerCommissionRule"("ownerId", "effectiveFrom");

-- CreateIndex
CREATE UNIQUE INDEX "OwnerCommissionRule_ownerId_effectiveFrom_key" ON "OwnerCommissionRule"("ownerId", "effectiveFrom");

-- CreateIndex
CREATE INDEX "VehicleCleaningFeeRule_workspaceId_idx" ON "VehicleCleaningFeeRule"("workspaceId");

-- CreateIndex
CREATE INDEX "VehicleCleaningFeeRule_vehicleId_effectiveFrom_idx" ON "VehicleCleaningFeeRule"("vehicleId", "effectiveFrom");

-- CreateIndex
CREATE UNIQUE INDEX "VehicleCleaningFeeRule_vehicleId_effectiveFrom_key" ON "VehicleCleaningFeeRule"("vehicleId", "effectiveFrom");

-- CreateIndex
CREATE INDEX "PendingOrder_workspaceId_pickupDatetime_idx" ON "PendingOrder"("workspaceId", "pickupDatetime");

-- CreateIndex
CREATE UNIQUE INDEX "PendingOrder_workspaceId_externalOrderId_key" ON "PendingOrder"("workspaceId", "externalOrderId");

-- CreateIndex
CREATE INDEX "TuroTripSnapshot_workspaceId_idx" ON "TuroTripSnapshot"("workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "TuroTripSnapshot_workspaceId_reservationId_key" ON "TuroTripSnapshot"("workspaceId", "reservationId");

-- CreateIndex
CREATE INDEX "OrderLedgerAdjustment_workspaceId_idx" ON "OrderLedgerAdjustment"("workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "OrderLedgerAdjustment_orderId_line_key" ON "OrderLedgerAdjustment"("orderId", "line");

-- CreateIndex
CREATE INDEX "OwnerLedgerItem_workspaceId_idx" ON "OwnerLedgerItem"("workspaceId");

-- CreateIndex
CREATE INDEX "OwnerLedgerItem_ownerId_occurredAt_idx" ON "OwnerLedgerItem"("ownerId", "occurredAt");

-- CreateIndex
CREATE INDEX "OwnerLedgerItem_vehicleId_occurredAt_idx" ON "OwnerLedgerItem"("vehicleId", "occurredAt");

-- CreateIndex
CREATE INDEX "OwnerLedgerItem_orderId_idx" ON "OwnerLedgerItem"("orderId");

-- CreateIndex
CREATE INDEX "OwnerLedgerItem_recurringExpenseId_idx" ON "OwnerLedgerItem"("recurringExpenseId");

-- CreateIndex
CREATE INDEX "OwnerLedgerRecurringExpense_workspaceId_idx" ON "OwnerLedgerRecurringExpense"("workspaceId");

-- CreateIndex
CREATE INDEX "OwnerLedgerRecurringExpense_ownerId_idx" ON "OwnerLedgerRecurringExpense"("ownerId");

-- CreateIndex
CREATE INDEX "OwnerLedgerReceipt_workspaceId_idx" ON "OwnerLedgerReceipt"("workspaceId");

-- CreateIndex
CREATE INDEX "OwnerLedgerReceipt_itemId_idx" ON "OwnerLedgerReceipt"("itemId");

-- CreateIndex
CREATE UNIQUE INDEX "OrderPhotoShare_orderId_key" ON "OrderPhotoShare"("orderId");

-- CreateIndex
CREATE UNIQUE INDEX "OrderPhotoShare_token_key" ON "OrderPhotoShare"("token");

-- CreateIndex
CREATE INDEX "OrderPhotoShare_workspaceId_idx" ON "OrderPhotoShare"("workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "OrderAttachment_shareToken_key" ON "OrderAttachment"("shareToken");

-- CreateIndex
CREATE INDEX "OrderAttachment_workspaceId_idx" ON "OrderAttachment"("workspaceId");

-- CreateIndex
CREATE INDEX "OrderAttachment_orderId_kind_idx" ON "OrderAttachment"("orderId", "kind");

-- CreateIndex
CREATE INDEX "OrderAttachment_vehicleId_kind_idx" ON "OrderAttachment"("vehicleId", "kind");

-- CreateIndex
CREATE INDEX "OrderAttachment_isArchived_idx" ON "OrderAttachment"("isArchived");

-- CreateIndex
CREATE INDEX "OrderAttachment_uploadedAt_idx" ON "OrderAttachment"("uploadedAt");

-- CreateIndex
CREATE INDEX "DirectBookingDocument_workspaceId_idx" ON "DirectBookingDocument"("workspaceId");

-- CreateIndex
CREATE INDEX "DirectBookingDocument_vehicleId_idx" ON "DirectBookingDocument"("vehicleId");

-- CreateIndex
CREATE INDEX "DirectBookingDocument_orderId_idx" ON "DirectBookingDocument"("orderId");

-- CreateIndex
CREATE INDEX "DirectBookingDocument_checkoutSessionId_idx" ON "DirectBookingDocument"("checkoutSessionId");

-- CreateIndex
CREATE INDEX "DirectBookingDocument_draftId_idx" ON "DirectBookingDocument"("draftId");

-- CreateIndex
CREATE UNIQUE INDEX "StaffMember_miniProgramCode_key" ON "StaffMember"("miniProgramCode");

-- CreateIndex
CREATE UNIQUE INDEX "StaffMember_wechatOpenId_key" ON "StaffMember"("wechatOpenId");

-- CreateIndex
CREATE INDEX "StaffMember_workspaceId_isActive_idx" ON "StaffMember"("workspaceId", "isActive");

-- CreateIndex
CREATE INDEX "StaffMember_workspaceId_isActive_sortOrder_idx" ON "StaffMember"("workspaceId", "isActive", "sortOrder");

-- CreateIndex
CREATE INDEX "StaffMember_shareToken_idx" ON "StaffMember"("shareToken");

-- CreateIndex
CREATE INDEX "StaffMember_miniProgramCode_idx" ON "StaffMember"("miniProgramCode");

-- CreateIndex
CREATE INDEX "StaffMember_wechatOpenId_idx" ON "StaffMember"("wechatOpenId");

-- CreateIndex
CREATE INDEX "StaffTask_workspaceId_status_idx" ON "StaffTask"("workspaceId", "status");

-- CreateIndex
CREATE INDEX "StaffTask_parentTaskId_sortOrder_idx" ON "StaffTask"("parentTaskId", "sortOrder");

-- CreateIndex
CREATE INDEX "StaffTask_staffId_dueDatetime_idx" ON "StaffTask"("staffId", "dueDatetime");

-- CreateIndex
CREATE INDEX "StaffTask_vehicleId_dueDatetime_idx" ON "StaffTask"("vehicleId", "dueDatetime");

-- CreateIndex
CREATE INDEX "StaffTask_orderId_idx" ON "StaffTask"("orderId");

-- CreateIndex
CREATE INDEX "StaffTaskAttachment_workspaceId_idx" ON "StaffTaskAttachment"("workspaceId");

-- CreateIndex
CREATE INDEX "StaffTaskAttachment_taskId_kind_idx" ON "StaffTaskAttachment"("taskId", "kind");

-- CreateIndex
CREATE INDEX "StaffTaskAttachment_isArchived_idx" ON "StaffTaskAttachment"("isArchived");

-- CreateIndex
CREATE INDEX "StaffTaskAttachment_uploadedAt_idx" ON "StaffTaskAttachment"("uploadedAt");

-- CreateIndex
CREATE INDEX "StaffTaskSuppression_workspaceId_idx" ON "StaffTaskSuppression"("workspaceId");

-- CreateIndex
CREATE INDEX "StaffPayment_workspaceId_idx" ON "StaffPayment"("workspaceId");

-- CreateIndex
CREATE INDEX "StaffPayment_staffId_paidAt_idx" ON "StaffPayment"("staffId", "paidAt");

-- CreateIndex
CREATE INDEX "StaffReimbursement_workspaceId_idx" ON "StaffReimbursement"("workspaceId");

-- CreateIndex
CREATE INDEX "StaffReimbursement_staffId_occurredAt_idx" ON "StaffReimbursement"("staffId", "occurredAt");

-- CreateIndex
CREATE INDEX "StaffReimbursement_vehicleId_idx" ON "StaffReimbursement"("vehicleId");

-- CreateIndex
CREATE INDEX "StaffReimbursementReceipt_reimbursementId_idx" ON "StaffReimbursementReceipt"("reimbursementId");

-- CreateIndex
CREATE UNIQUE INDEX "StaffTaskNotificationTemplate_workspaceId_key" ON "StaffTaskNotificationTemplate"("workspaceId");

-- CreateIndex
CREATE INDEX "BookingCoupon_workspaceId_createdAt_idx" ON "BookingCoupon"("workspaceId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "BookingCoupon_workspaceId_code_key" ON "BookingCoupon"("workspaceId", "code");

-- CreateIndex
CREATE INDEX "TripHandover_workspaceId_orderId_idx" ON "TripHandover"("workspaceId", "orderId");

-- CreateIndex
CREATE UNIQUE INDEX "TripHandover_orderId_stage_party_key" ON "TripHandover"("orderId", "stage", "party");

-- CreateIndex
CREATE INDEX "TripHandoverPhoto_handoverId_uploadedAt_idx" ON "TripHandoverPhoto"("handoverId", "uploadedAt");

-- CreateIndex
CREATE INDEX "BookingAddOn_workspaceId_isActive_sortOrder_idx" ON "BookingAddOn"("workspaceId", "isActive", "sortOrder");

-- CreateIndex
CREATE UNIQUE INDEX "RentalAgreementClauseSet_workspaceId_key" ON "RentalAgreementClauseSet"("workspaceId");

-- CreateIndex
CREATE INDEX "ContractTemplate_workspaceId_active_idx" ON "ContractTemplate"("workspaceId", "active");

-- CreateIndex
CREATE INDEX "ContractTemplate_createdAt_idx" ON "ContractTemplate"("createdAt");

-- CreateIndex
CREATE INDEX "ContractTemplateRecipient_templateId_signingOrder_idx" ON "ContractTemplateRecipient"("templateId", "signingOrder");

-- CreateIndex
CREATE INDEX "ContractTemplateField_templateId_page_sortOrder_idx" ON "ContractTemplateField"("templateId", "page", "sortOrder");

-- CreateIndex
CREATE INDEX "ContractEnvelope_workspaceId_status_idx" ON "ContractEnvelope"("workspaceId", "status");

-- CreateIndex
CREATE INDEX "ContractEnvelope_orderId_idx" ON "ContractEnvelope"("orderId");

-- CreateIndex
CREATE INDEX "ContractEnvelope_createdAt_idx" ON "ContractEnvelope"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "ContractRecipient_token_key" ON "ContractRecipient"("token");

-- CreateIndex
CREATE INDEX "ContractRecipient_envelopeId_signingOrder_idx" ON "ContractRecipient"("envelopeId", "signingOrder");

-- CreateIndex
CREATE INDEX "ContractRecipient_email_idx" ON "ContractRecipient"("email");

-- CreateIndex
CREATE INDEX "ContractFieldValue_recipientId_idx" ON "ContractFieldValue"("recipientId");

-- CreateIndex
CREATE INDEX "ContractFieldValue_fieldId_idx" ON "ContractFieldValue"("fieldId");

-- CreateIndex
CREATE UNIQUE INDEX "ContractFieldValue_envelopeId_fieldId_key" ON "ContractFieldValue"("envelopeId", "fieldId");

-- CreateIndex
CREATE INDEX "ContractAuditLog_envelopeId_createdAt_idx" ON "ContractAuditLog"("envelopeId", "createdAt");

-- CreateIndex
CREATE INDEX "ContractAuditLog_workspaceId_createdAt_idx" ON "ContractAuditLog"("workspaceId", "createdAt");

-- CreateIndex
CREATE INDEX "ContractTextPreset_workspaceId_createdAt_idx" ON "ContractTextPreset"("workspaceId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "ShareLink_token_key" ON "ShareLink"("token");

-- CreateIndex
CREATE INDEX "ShareLink_workspaceId_idx" ON "ShareLink"("workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "WorkspaceBilling_workspaceId_key" ON "WorkspaceBilling"("workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "WorkspaceBilling_stripeCustomerId_key" ON "WorkspaceBilling"("stripeCustomerId");

-- CreateIndex
CREATE UNIQUE INDEX "WorkspaceBilling_stripeSubscriptionId_key" ON "WorkspaceBilling"("stripeSubscriptionId");

-- CreateIndex
CREATE UNIQUE INDEX "WorkspaceBilling_stripeConnectAccountId_key" ON "WorkspaceBilling"("stripeConnectAccountId");

-- CreateIndex
CREATE UNIQUE INDEX "BillingCouponRedemption_code_key" ON "BillingCouponRedemption"("code");

-- CreateIndex
CREATE INDEX "BillingCouponRedemption_workspaceBillingId_idx" ON "BillingCouponRedemption"("workspaceBillingId");

-- CreateIndex
CREATE INDEX "EmailVerification_email_purpose_idx" ON "EmailVerification"("email", "purpose");

-- CreateIndex
CREATE INDEX "EmailVerification_expiresAt_idx" ON "EmailVerification"("expiresAt");

-- CreateIndex
CREATE INDEX "ActivityLog_workspaceId_idx" ON "ActivityLog"("workspaceId");

-- CreateIndex
CREATE INDEX "RateLimitAttempt_windowStart_idx" ON "RateLimitAttempt"("windowStart");

-- CreateIndex
CREATE UNIQUE INDEX "RateLimitAttempt_scope_identifier_key" ON "RateLimitAttempt"("scope", "identifier");

-- CreateIndex
CREATE INDEX "InboundEmail_workspaceId_receivedAt_idx" ON "InboundEmail"("workspaceId", "receivedAt");

-- CreateIndex
CREATE INDEX "InboundEmail_workspaceId_kind_acknowledgedAt_idx" ON "InboundEmail"("workspaceId", "kind", "acknowledgedAt");

-- CreateIndex
CREATE INDEX "InboundEmail_orderId_idx" ON "InboundEmail"("orderId");

-- CreateIndex
CREATE INDEX "InboundEmail_vehicleId_idx" ON "InboundEmail"("vehicleId");

-- CreateIndex
CREATE INDEX "InboundEmail_workspaceId_kind_guestName_idx" ON "InboundEmail"("workspaceId", "kind", "guestName");

-- CreateIndex
CREATE UNIQUE INDEX "InboundEmail_workspaceId_messageId_key" ON "InboundEmail"("workspaceId", "messageId");

-- CreateIndex
CREATE INDEX "AssistantThread_workspaceId_userId_updatedAt_idx" ON "AssistantThread"("workspaceId", "userId", "updatedAt");

-- CreateIndex
CREATE INDEX "AssistantMessage_threadId_createdAt_idx" ON "AssistantMessage"("threadId", "createdAt");

-- CreateIndex
CREATE INDEX "AssistantAlert_workspaceId_resolvedAt_severity_idx" ON "AssistantAlert"("workspaceId", "resolvedAt", "severity");

-- CreateIndex
CREATE UNIQUE INDEX "AssistantAlert_workspaceId_dedupeKey_key" ON "AssistantAlert"("workspaceId", "dedupeKey");

-- CreateIndex
CREATE UNIQUE INDEX "AgentToken_tokenHash_key" ON "AgentToken"("tokenHash");

-- CreateIndex
CREATE INDEX "AgentToken_workspaceId_idx" ON "AgentToken"("workspaceId");

-- CreateIndex
CREATE INDEX "TuroTask_workspaceId_resolvedAt_idx" ON "TuroTask"("workspaceId", "resolvedAt");

-- CreateIndex
CREATE UNIQUE INDEX "TuroTask_workspaceId_code_key" ON "TuroTask"("workspaceId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "TuroTaskFeed_workspaceId_key" ON "TuroTaskFeed"("workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "OrderPickupInfo_orderId_key" ON "OrderPickupInfo"("orderId");

-- CreateIndex
CREATE INDEX "OrderPickupInfo_workspaceId_idx" ON "OrderPickupInfo"("workspaceId");

-- CreateIndex
CREATE INDEX "TuroConversationMessage_workspaceId_reservationId_sentAt_idx" ON "TuroConversationMessage"("workspaceId", "reservationId", "sentAt");

-- CreateIndex
CREATE INDEX "TuroConversationMessage_workspaceId_sentAt_idx" ON "TuroConversationMessage"("workspaceId", "sentAt");

-- CreateIndex
CREATE UNIQUE INDEX "TuroConversationMessage_workspaceId_reservationId_externalI_key" ON "TuroConversationMessage"("workspaceId", "reservationId", "externalId");

-- CreateIndex
CREATE INDEX "MessageTemplate_workspaceId_createdAt_idx" ON "MessageTemplate"("workspaceId", "createdAt");

-- CreateIndex
CREATE INDEX "MessageTemplate_vehicleId_idx" ON "MessageTemplate"("vehicleId");

-- CreateIndex
CREATE UNIQUE INDEX "InspectionSession_clientSessionId_key" ON "InspectionSession"("clientSessionId");

-- CreateIndex
CREATE INDEX "InspectionSession_workspaceId_startedAt_idx" ON "InspectionSession"("workspaceId", "startedAt");

-- CreateIndex
CREATE INDEX "InspectionSession_vehicleId_startedAt_idx" ON "InspectionSession"("vehicleId", "startedAt");

-- CreateIndex
CREATE INDEX "InspectionSession_orderId_idx" ON "InspectionSession"("orderId");

-- CreateIndex
CREATE INDEX "InspectionSession_completedAt_idx" ON "InspectionSession"("completedAt");

-- CreateIndex
CREATE INDEX "InspectionShot_workspaceId_idx" ON "InspectionShot"("workspaceId");

-- CreateIndex
CREATE INDEX "InspectionShot_sessionId_accepted_idx" ON "InspectionShot"("sessionId", "accepted");

-- CreateIndex
CREATE INDEX "InspectionShot_sessionId_region_idx" ON "InspectionShot"("sessionId", "region");

-- CreateIndex
CREATE INDEX "InspectionShot_sha256_idx" ON "InspectionShot"("sha256");

-- CreateIndex
CREATE UNIQUE INDEX "InspectionShot_sessionId_sequence_key" ON "InspectionShot"("sessionId", "sequence");

-- CreateIndex
CREATE UNIQUE INDEX "NotifyMiniProgram_appId_key" ON "NotifyMiniProgram"("appId");

-- CreateIndex
CREATE UNIQUE INDEX "NotifyTemplate_miniProgramId_key_key" ON "NotifyTemplate"("miniProgramId", "key");

-- CreateIndex
CREATE UNIQUE INDEX "NotifyApp_key_key" ON "NotifyApp"("key");

-- CreateIndex
CREATE INDEX "NotifyApp_miniProgramId_idx" ON "NotifyApp"("miniProgramId");

-- CreateIndex
CREATE UNIQUE INDEX "NotifyApiKey_tokenHash_key" ON "NotifyApiKey"("tokenHash");

-- CreateIndex
CREATE INDEX "NotifyApiKey_appId_idx" ON "NotifyApiKey"("appId");

-- CreateIndex
CREATE UNIQUE INDEX "NotifyChannel_bindCode_key" ON "NotifyChannel"("bindCode");

-- CreateIndex
CREATE INDEX "NotifyChannel_bindCode_idx" ON "NotifyChannel"("bindCode");

-- CreateIndex
CREATE UNIQUE INDEX "NotifyChannel_appId_key_key" ON "NotifyChannel"("appId", "key");

-- CreateIndex
CREATE INDEX "NotifySubscription_openId_idx" ON "NotifySubscription"("openId");

-- CreateIndex
CREATE UNIQUE INDEX "NotifySubscription_channelId_openId_key" ON "NotifySubscription"("channelId", "openId");

-- CreateIndex
CREATE INDEX "NotifySubscribeQuota_openId_idx" ON "NotifySubscribeQuota"("openId");

-- CreateIndex
CREATE UNIQUE INDEX "NotifySubscribeQuota_miniProgramId_openId_templateKey_key" ON "NotifySubscribeQuota"("miniProgramId", "openId", "templateKey");

-- CreateIndex
CREATE INDEX "NotifyDelivery_appId_dedupeKey_idx" ON "NotifyDelivery"("appId", "dedupeKey");

-- CreateIndex
CREATE INDEX "NotifyDelivery_openId_createdAt_idx" ON "NotifyDelivery"("openId", "createdAt");

-- CreateIndex
CREATE INDEX "NotifyDelivery_channelId_createdAt_idx" ON "NotifyDelivery"("channelId", "createdAt");

-- CreateIndex
CREATE INDEX "NotifyDelivery_expiresAt_idx" ON "NotifyDelivery"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "NotifyDelivery_appId_dedupeKey_openId_key" ON "NotifyDelivery"("appId", "dedupeKey", "openId");

-- CreateIndex
CREATE INDEX "CalendarNote_workspaceId_idx" ON "CalendarNote"("workspaceId");

-- CreateIndex
CREATE INDEX "CalendarNote_vehicleId_startDate_endDate_idx" ON "CalendarNote"("vehicleId", "startDate", "endDate");

-- CreateIndex
CREATE INDEX "CalendarNote_workspaceId_isArchived_idx" ON "CalendarNote"("workspaceId", "isArchived");

-- CreateIndex
CREATE INDEX "VehicleServiceRecord_workspaceId_startDate_idx" ON "VehicleServiceRecord"("workspaceId", "startDate");

-- CreateIndex
CREATE INDEX "VehicleServiceRecord_vehicleId_idx" ON "VehicleServiceRecord"("vehicleId");

-- CreateIndex
CREATE INDEX "OrderPayment_workspaceId_idx" ON "OrderPayment"("workspaceId");

-- CreateIndex
CREATE INDEX "OrderPayment_orderId_idx" ON "OrderPayment"("orderId");

-- CreateIndex
CREATE UNIQUE INDEX "CalendarFeed_token_key" ON "CalendarFeed"("token");

-- CreateIndex
CREATE INDEX "CalendarFeed_workspaceId_idx" ON "CalendarFeed"("workspaceId");

-- CreateIndex
CREATE INDEX "CalendarFeed_vehicleId_idx" ON "CalendarFeed"("vehicleId");

-- CreateIndex
CREATE UNIQUE INDEX "RentalSite_workspaceId_key" ON "RentalSite"("workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "RentalSite_slug_key" ON "RentalSite"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "RentalSite_domain_key" ON "RentalSite"("domain");

-- CreateIndex
CREATE UNIQUE INDEX "DirectBookingEmailTemplate_workspaceId_key" ON "DirectBookingEmailTemplate"("workspaceId");

-- CreateIndex
CREATE INDEX "BookingChangeRequest_workspaceId_status_idx" ON "BookingChangeRequest"("workspaceId", "status");

-- CreateIndex
CREATE INDEX "BookingChangeRequest_orderId_idx" ON "BookingChangeRequest"("orderId");

-- CreateIndex
CREATE UNIQUE INDEX "BookingPricingPolicy_workspaceId_key" ON "BookingPricingPolicy"("workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "DynamicPricingSettings_workspaceId_key" ON "DynamicPricingSettings"("workspaceId");

-- CreateIndex
CREATE INDEX "DynamicPricingSettings_workspaceId_idx" ON "DynamicPricingSettings"("workspaceId");

-- CreateIndex
CREATE INDEX "DynamicPriceSuggestion_workspaceId_vehicleId_idx" ON "DynamicPriceSuggestion"("workspaceId", "vehicleId");

-- CreateIndex
CREATE UNIQUE INDEX "DynamicPriceSuggestion_vehicleId_date_key" ON "DynamicPriceSuggestion"("vehicleId", "date");

-- CreateIndex
CREATE INDEX "VehiclePriceOverride_vehicleId_date_idx" ON "VehiclePriceOverride"("vehicleId", "date");

-- CreateIndex
CREATE INDEX "VehiclePriceOverride_workspaceId_idx" ON "VehiclePriceOverride"("workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "VehiclePriceOverride_vehicleId_date_key" ON "VehiclePriceOverride"("vehicleId", "date");

-- CreateIndex
CREATE INDEX "BookingLocation_workspaceId_isActive_sortOrder_idx" ON "BookingLocation"("workspaceId", "isActive", "sortOrder");

-- CreateIndex
CREATE UNIQUE INDEX "GuestMessageAlertSetting_workspaceId_key" ON "GuestMessageAlertSetting"("workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "PushPlusSetting_workspaceId_key" ON "PushPlusSetting"("workspaceId");

-- CreateIndex
CREATE INDEX "PushPlusMessage_workspaceId_status_nextAttemptAt_idx" ON "PushPlusMessage"("workspaceId", "status", "nextAttemptAt");

-- CreateIndex
CREATE INDEX "PushPlusMessage_workspaceId_createdAt_idx" ON "PushPlusMessage"("workspaceId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "WebPushSubscription_endpoint_key" ON "WebPushSubscription"("endpoint");

-- CreateIndex
CREATE INDEX "WebPushSubscription_workspaceId_idx" ON "WebPushSubscription"("workspaceId");

-- CreateIndex
CREATE INDEX "AssistantMemory_workspaceId_createdAt_idx" ON "AssistantMemory"("workspaceId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "VehicleReplyKnowledge_vehicleId_key" ON "VehicleReplyKnowledge"("vehicleId");

-- CreateIndex
CREATE INDEX "VehicleReplyKnowledge_workspaceId_idx" ON "VehicleReplyKnowledge"("workspaceId");

-- CreateIndex
CREATE INDEX "MessageRule_workspaceId_idx" ON "MessageRule"("workspaceId");

-- CreateIndex
CREATE INDEX "MessageRuleSend_workspaceId_idx" ON "MessageRuleSend"("workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "MessageRuleSend_ruleId_orderId_key" ON "MessageRuleSend"("ruleId", "orderId");

-- CreateIndex
CREATE INDEX "Invoice_workspaceId_issueDate_idx" ON "Invoice"("workspaceId", "issueDate");

-- CreateIndex
CREATE INDEX "Invoice_workspaceId_status_idx" ON "Invoice"("workspaceId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "Invoice_workspaceId_number_key" ON "Invoice"("workspaceId", "number");

-- CreateIndex
CREATE INDEX "InvoiceItem_invoiceId_sortOrder_idx" ON "InvoiceItem"("invoiceId", "sortOrder");

-- CreateIndex
CREATE INDEX "VehiclePayable_workspaceId_idx" ON "VehiclePayable"("workspaceId");

-- CreateIndex
CREATE INDEX "VehiclePayable_vehicleId_idx" ON "VehiclePayable"("vehicleId");

-- CreateIndex
CREATE UNIQUE INDEX "VehiclePayablePayment_payableId_dueOn_key" ON "VehiclePayablePayment"("payableId", "dueOn");

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Owner" ADD CONSTRAINT "Owner_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Vehicle" ADD CONSTRAINT "Vehicle_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Vehicle" ADD CONSTRAINT "Vehicle_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "Owner"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_importBatchId_fkey" FOREIGN KEY ("importBatchId") REFERENCES "ImportBatch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ImportBatch" ADD CONSTRAINT "ImportBatch_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TuroSyncConfig" ADD CONSTRAINT "TuroSyncConfig_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OwnerCommissionRule" ADD CONSTRAINT "OwnerCommissionRule_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OwnerCommissionRule" ADD CONSTRAINT "OwnerCommissionRule_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "Owner"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VehicleCleaningFeeRule" ADD CONSTRAINT "VehicleCleaningFeeRule_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VehicleCleaningFeeRule" ADD CONSTRAINT "VehicleCleaningFeeRule_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PendingOrder" ADD CONSTRAINT "PendingOrder_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OwnerLedgerItem" ADD CONSTRAINT "OwnerLedgerItem_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OwnerLedgerItem" ADD CONSTRAINT "OwnerLedgerItem_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "Owner"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OwnerLedgerItem" ADD CONSTRAINT "OwnerLedgerItem_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OwnerLedgerItem" ADD CONSTRAINT "OwnerLedgerItem_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OwnerLedgerRecurringExpense" ADD CONSTRAINT "OwnerLedgerRecurringExpense_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "Owner"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OwnerLedgerReceipt" ADD CONSTRAINT "OwnerLedgerReceipt_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OwnerLedgerReceipt" ADD CONSTRAINT "OwnerLedgerReceipt_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "OwnerLedgerItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderAttachment" ADD CONSTRAINT "OrderAttachment_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderAttachment" ADD CONSTRAINT "OrderAttachment_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderAttachment" ADD CONSTRAINT "OrderAttachment_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DirectBookingDocument" ADD CONSTRAINT "DirectBookingDocument_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DirectBookingDocument" ADD CONSTRAINT "DirectBookingDocument_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DirectBookingDocument" ADD CONSTRAINT "DirectBookingDocument_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffMember" ADD CONSTRAINT "StaffMember_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffTask" ADD CONSTRAINT "StaffTask_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffTask" ADD CONSTRAINT "StaffTask_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "StaffMember"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffTask" ADD CONSTRAINT "StaffTask_parentTaskId_fkey" FOREIGN KEY ("parentTaskId") REFERENCES "StaffTask"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffTask" ADD CONSTRAINT "StaffTask_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffTask" ADD CONSTRAINT "StaffTask_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffTaskAttachment" ADD CONSTRAINT "StaffTaskAttachment_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffTaskAttachment" ADD CONSTRAINT "StaffTaskAttachment_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "StaffTask"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffPayment" ADD CONSTRAINT "StaffPayment_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "StaffMember"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffReimbursement" ADD CONSTRAINT "StaffReimbursement_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "StaffMember"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffReimbursementReceipt" ADD CONSTRAINT "StaffReimbursementReceipt_reimbursementId_fkey" FOREIGN KEY ("reimbursementId") REFERENCES "StaffReimbursement"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffTaskNotificationTemplate" ADD CONSTRAINT "StaffTaskNotificationTemplate_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TripHandoverPhoto" ADD CONSTRAINT "TripHandoverPhoto_handoverId_fkey" FOREIGN KEY ("handoverId") REFERENCES "TripHandover"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContractTemplate" ADD CONSTRAINT "ContractTemplate_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContractTemplateRecipient" ADD CONSTRAINT "ContractTemplateRecipient_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "ContractTemplate"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContractTemplateField" ADD CONSTRAINT "ContractTemplateField_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "ContractTemplate"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContractEnvelope" ADD CONSTRAINT "ContractEnvelope_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContractEnvelope" ADD CONSTRAINT "ContractEnvelope_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "ContractTemplate"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContractEnvelope" ADD CONSTRAINT "ContractEnvelope_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContractRecipient" ADD CONSTRAINT "ContractRecipient_envelopeId_fkey" FOREIGN KEY ("envelopeId") REFERENCES "ContractEnvelope"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContractFieldValue" ADD CONSTRAINT "ContractFieldValue_envelopeId_fkey" FOREIGN KEY ("envelopeId") REFERENCES "ContractEnvelope"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContractFieldValue" ADD CONSTRAINT "ContractFieldValue_recipientId_fkey" FOREIGN KEY ("recipientId") REFERENCES "ContractRecipient"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContractAuditLog" ADD CONSTRAINT "ContractAuditLog_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContractAuditLog" ADD CONSTRAINT "ContractAuditLog_envelopeId_fkey" FOREIGN KEY ("envelopeId") REFERENCES "ContractEnvelope"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContractAuditLog" ADD CONSTRAINT "ContractAuditLog_recipientId_fkey" FOREIGN KEY ("recipientId") REFERENCES "ContractRecipient"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContractTextPreset" ADD CONSTRAINT "ContractTextPreset_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShareLink" ADD CONSTRAINT "ShareLink_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShareLink" ADD CONSTRAINT "ShareLink_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "Owner"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkspaceBilling" ADD CONSTRAINT "WorkspaceBilling_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BillingCouponRedemption" ADD CONSTRAINT "BillingCouponRedemption_workspaceBillingId_fkey" FOREIGN KEY ("workspaceBillingId") REFERENCES "WorkspaceBilling"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivityLog" ADD CONSTRAINT "ActivityLog_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InboundEmail" ADD CONSTRAINT "InboundEmail_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InboundEmail" ADD CONSTRAINT "InboundEmail_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InboundEmail" ADD CONSTRAINT "InboundEmail_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssistantThread" ADD CONSTRAINT "AssistantThread_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssistantMessage" ADD CONSTRAINT "AssistantMessage_threadId_fkey" FOREIGN KEY ("threadId") REFERENCES "AssistantThread"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssistantAlert" ADD CONSTRAINT "AssistantAlert_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgentToken" ADD CONSTRAINT "AgentToken_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TuroTask" ADD CONSTRAINT "TuroTask_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TuroTaskFeed" ADD CONSTRAINT "TuroTaskFeed_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderPickupInfo" ADD CONSTRAINT "OrderPickupInfo_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderPickupInfo" ADD CONSTRAINT "OrderPickupInfo_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TuroConversationMessage" ADD CONSTRAINT "TuroConversationMessage_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MessageTemplate" ADD CONSTRAINT "MessageTemplate_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MessageTemplate" ADD CONSTRAINT "MessageTemplate_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InspectionSession" ADD CONSTRAINT "InspectionSession_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InspectionSession" ADD CONSTRAINT "InspectionSession_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InspectionSession" ADD CONSTRAINT "InspectionSession_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InspectionSession" ADD CONSTRAINT "InspectionSession_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "StaffMember"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InspectionShot" ADD CONSTRAINT "InspectionShot_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "InspectionSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InspectionShot" ADD CONSTRAINT "InspectionShot_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NotifyTemplate" ADD CONSTRAINT "NotifyTemplate_miniProgramId_fkey" FOREIGN KEY ("miniProgramId") REFERENCES "NotifyMiniProgram"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NotifyApp" ADD CONSTRAINT "NotifyApp_miniProgramId_fkey" FOREIGN KEY ("miniProgramId") REFERENCES "NotifyMiniProgram"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NotifyApiKey" ADD CONSTRAINT "NotifyApiKey_appId_fkey" FOREIGN KEY ("appId") REFERENCES "NotifyApp"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NotifyChannel" ADD CONSTRAINT "NotifyChannel_appId_fkey" FOREIGN KEY ("appId") REFERENCES "NotifyApp"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NotifySubscription" ADD CONSTRAINT "NotifySubscription_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "NotifyChannel"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NotifySubscribeQuota" ADD CONSTRAINT "NotifySubscribeQuota_miniProgramId_fkey" FOREIGN KEY ("miniProgramId") REFERENCES "NotifyMiniProgram"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NotifyDelivery" ADD CONSTRAINT "NotifyDelivery_appId_fkey" FOREIGN KEY ("appId") REFERENCES "NotifyApp"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NotifyDelivery" ADD CONSTRAINT "NotifyDelivery_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "NotifyChannel"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CalendarNote" ADD CONSTRAINT "CalendarNote_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CalendarNote" ADD CONSTRAINT "CalendarNote_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderPayment" ADD CONSTRAINT "OrderPayment_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderPayment" ADD CONSTRAINT "OrderPayment_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CalendarFeed" ADD CONSTRAINT "CalendarFeed_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CalendarFeed" ADD CONSTRAINT "CalendarFeed_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RentalSite" ADD CONSTRAINT "RentalSite_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DirectBookingEmailTemplate" ADD CONSTRAINT "DirectBookingEmailTemplate_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BookingChangeRequest" ADD CONSTRAINT "BookingChangeRequest_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BookingChangeRequest" ADD CONSTRAINT "BookingChangeRequest_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BookingPricingPolicy" ADD CONSTRAINT "BookingPricingPolicy_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VehiclePriceOverride" ADD CONSTRAINT "VehiclePriceOverride_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VehiclePriceOverride" ADD CONSTRAINT "VehiclePriceOverride_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BookingLocation" ADD CONSTRAINT "BookingLocation_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InvoiceItem" ADD CONSTRAINT "InvoiceItem_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VehiclePayablePayment" ADD CONSTRAINT "VehiclePayablePayment_payableId_fkey" FOREIGN KEY ("payableId") REFERENCES "VehiclePayable"("id") ON DELETE CASCADE ON UPDATE CASCADE;

