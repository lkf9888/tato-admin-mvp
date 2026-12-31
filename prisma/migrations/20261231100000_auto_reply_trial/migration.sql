-- CreateTable
CREATE TABLE "AutoReplySetting" (
    "workspaceId" TEXT NOT NULL,
    "mode" TEXT NOT NULL DEFAULT 'off',
    "since" TIMESTAMP(3),
    "updatedBy" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AutoReplySetting_pkey" PRIMARY KEY ("workspaceId")
);

-- CreateTable
CREATE TABLE "AutoReplyRun" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "batch" TEXT NOT NULL,
    "turnId" TEXT NOT NULL,
    "messageIds" TEXT[],
    "answerId" TEXT,
    "reservationId" TEXT,
    "vehicleId" TEXT,
    "askedAt" TIMESTAMP(3) NOT NULL,
    "outcome" TEXT NOT NULL,
    "reasons" TEXT[],
    "topic" TEXT,
    "draft" TEXT,
    "sources" JSONB NOT NULL DEFAULT '[]',
    "problem" TEXT,
    "missing" TEXT,
    "compared" TEXT,
    "comparedNote" TEXT,
    "verdict" TEXT,
    "verdictBy" TEXT,
    "verdictAt" TIMESTAMP(3),
    "used" TEXT,
    "usedBy" TEXT,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AutoReplyRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MemoryGap" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "vehicleIds" TEXT[],
    "turnIds" TEXT[],
    "occasions" TEXT[],
    "firstAt" TIMESTAMP(3) NOT NULL,
    "lastAt" TIMESTAMP(3) NOT NULL,
    "closedAt" TIMESTAMP(3),
    "closedBy" TEXT,

    CONSTRAINT "MemoryGap_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AutoReplyRun_workspaceId_batch_askedAt_idx" ON "AutoReplyRun"("workspaceId", "batch", "askedAt");

-- CreateIndex
CREATE UNIQUE INDEX "AutoReplyRun_workspaceId_batch_turnId_key" ON "AutoReplyRun"("workspaceId", "batch", "turnId");

-- CreateIndex
CREATE UNIQUE INDEX "MemoryGap_workspaceId_subject_key" ON "MemoryGap"("workspaceId", "subject");

-- AddForeignKey
ALTER TABLE "AutoReplySetting" ADD CONSTRAINT "AutoReplySetting_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AutoReplyRun" ADD CONSTRAINT "AutoReplyRun_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemoryGap" ADD CONSTRAINT "MemoryGap_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- What the schema cannot say. "on" is left out on purpose: until sending is
-- approved and built, the database itself refuses it.
ALTER TABLE "AutoReplySetting"
    ADD CONSTRAINT "AutoReplySetting_mode_check" CHECK ("mode" IN ('off', 'draft'));
ALTER TABLE "AutoReplyRun"
    ADD CONSTRAINT "AutoReplyRun_batch_check" CHECK ("batch" IN ('live', 'replay')),
    ADD CONSTRAINT "AutoReplyRun_outcome_check" CHECK ("outcome" IN ('would_send', 'handoff', 'no_reply')),
    ADD CONSTRAINT "AutoReplyRun_compared_check" CHECK ("compared" IS NULL OR "compared" IN ('same', 'differs', 'contradicts')),
    ADD CONSTRAINT "AutoReplyRun_verdict_check" CHECK ("verdict" IS NULL OR "verdict" IN ('ok', 'minor', 'severe')),
    ADD CONSTRAINT "AutoReplyRun_used_check" CHECK ("used" IS NULL OR "used" IN ('as_is', 'edited'));
