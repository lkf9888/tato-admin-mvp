-- CreateTable
CREATE TABLE "Memory" (
    "workspaceId" TEXT NOT NULL,
    "id" TEXT NOT NULL,
    "scope" TEXT NOT NULL,
    "groupId" TEXT,
    "kind" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'active',
    "title" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "triggers" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "stages" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "locations" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "locationRole" TEXT,
    "validFrom" TIMESTAMP(3),
    "validUntil" TIMESTAMP(3),
    "audience" TEXT NOT NULL DEFAULT 'all',
    "aiEnabled" BOOLEAN NOT NULL DEFAULT true,
    "locked" BOOLEAN NOT NULL DEFAULT false,
    "overridesId" TEXT,
    "basis" TEXT,
    "source" TEXT NOT NULL,
    "writer" TEXT,
    "proposal" TEXT,
    "targetId" TEXT,
    "targetVersion" INTEGER,
    "version" INTEGER NOT NULL DEFAULT 1,
    "legacyTable" TEXT,
    "deletedAt" TIMESTAMP(3),
    "deletedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Memory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MemoryVehicle" (
    "memoryId" TEXT NOT NULL,
    "vehicleId" TEXT NOT NULL,

    CONSTRAINT "MemoryVehicle_pkey" PRIMARY KEY ("memoryId","vehicleId")
);

-- CreateTable
CREATE TABLE "MemoryRevision" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "memoryId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "action" TEXT NOT NULL,
    "snapshot" JSONB NOT NULL,
    "actor" TEXT NOT NULL,
    "ownerSaid" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MemoryRevision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VehicleGroup" (
    "workspaceId" TEXT NOT NULL,
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "brand" TEXT,
    "model" TEXT,
    "yearFrom" INTEGER,
    "yearTo" INTEGER,
    "createdBy" TEXT,
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "VehicleGroup_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VehicleGroupMember" (
    "groupId" TEXT NOT NULL,
    "vehicleId" TEXT NOT NULL,

    CONSTRAINT "VehicleGroupMember_pkey" PRIMARY KEY ("groupId","vehicleId")
);

-- CreateTable
CREATE TABLE "MemorySetting" (
    "workspaceId" TEXT NOT NULL,
    "reader" TEXT NOT NULL DEFAULT 'legacy',
    "mirrorLegacy" BOOLEAN NOT NULL DEFAULT true,
    "switchedAt" TIMESTAMP(3),
    "switchedBy" TEXT,
    "oldApiUsedAt" TIMESTAMP(3),
    "oldApiUsedBy" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MemorySetting_pkey" PRIMARY KEY ("workspaceId")
);

-- CreateIndex
CREATE INDEX "Memory_workspaceId_status_deletedAt_idx" ON "Memory"("workspaceId", "status", "deletedAt");

-- CreateIndex
CREATE INDEX "Memory_groupId_idx" ON "Memory"("groupId");

-- CreateIndex
CREATE INDEX "MemoryVehicle_vehicleId_idx" ON "MemoryVehicle"("vehicleId");

-- CreateIndex
CREATE INDEX "MemoryRevision_workspaceId_createdAt_idx" ON "MemoryRevision"("workspaceId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "MemoryRevision_memoryId_version_key" ON "MemoryRevision"("memoryId", "version");

-- CreateIndex
CREATE UNIQUE INDEX "VehicleGroup_id_workspaceId_key" ON "VehicleGroup"("id", "workspaceId");

-- CreateIndex
CREATE INDEX "VehicleGroup_workspaceId_idx" ON "VehicleGroup"("workspaceId");

-- CreateIndex
CREATE INDEX "VehicleGroupMember_vehicleId_idx" ON "VehicleGroupMember"("vehicleId");

-- AddForeignKey
ALTER TABLE "Memory" ADD CONSTRAINT "Memory_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Memory" ADD CONSTRAINT "Memory_groupId_workspaceId_fkey" FOREIGN KEY ("groupId", "workspaceId") REFERENCES "VehicleGroup"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemoryVehicle" ADD CONSTRAINT "MemoryVehicle_memoryId_fkey" FOREIGN KEY ("memoryId") REFERENCES "Memory"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemoryVehicle" ADD CONSTRAINT "MemoryVehicle_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemoryRevision" ADD CONSTRAINT "MemoryRevision_memoryId_fkey" FOREIGN KEY ("memoryId") REFERENCES "Memory"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VehicleGroup" ADD CONSTRAINT "VehicleGroup_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VehicleGroupMember" ADD CONSTRAINT "VehicleGroupMember_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "VehicleGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VehicleGroupMember" ADD CONSTRAINT "VehicleGroupMember_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemorySetting" ADD CONSTRAINT "MemorySetting_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- What an entry covers is always stated and never contradicts itself. A
-- scope the reader does not know would otherwise be a guess. (Prisma cannot
-- write CHECK constraints in the schema and ignores them when diffing.)
ALTER TABLE "Memory"
    ADD CONSTRAINT "Memory_scope_check" CHECK ("scope" IN ('fleet', 'group', 'vehicles')),
    ADD CONSTRAINT "Memory_group_check" CHECK (("scope" = 'group') = ("groupId" IS NOT NULL)),
    ADD CONSTRAINT "Memory_kind_check" CHECK ("kind" IN ('reply', 'fact', 'rule', 'message', 'lesson')),
    ADD CONSTRAINT "Memory_status_check" CHECK ("status" IN ('active', 'pending')),
    ADD CONSTRAINT "Memory_audience_check" CHECK ("audience" IN ('all', 'internal')),
    ADD CONSTRAINT "Memory_limits_check" CHECK ("stages" IS NOT NULL AND "locations" IS NOT NULL AND "stages" <@ ARRAY['before_pickup', 'during', 'after_return']),
    ADD CONSTRAINT "Memory_locationRole_check" CHECK ("locationRole" IS NULL OR "locationRole" IN ('pickup', 'return', 'either')),
    ADD CONSTRAINT "Memory_proposal_check" CHECK ("proposal" IS NULL OR ("proposal" IN ('update', 'delete') AND "targetId" IS NOT NULL AND "status" = 'pending'));

ALTER TABLE "VehicleGroup"
    ADD CONSTRAINT "VehicleGroup_rule_check" CHECK (("brand" IS NULL) = ("model" IS NULL) AND ("model" IS NOT NULL OR ("yearFrom" IS NULL AND "yearTo" IS NULL)));

ALTER TABLE "MemorySetting"
    ADD CONSTRAINT "MemorySetting_reader_check" CHECK ("reader" IN ('legacy', 'memory'));
