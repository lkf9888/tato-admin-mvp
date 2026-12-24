-- CreateTable
CREATE TABLE "CarManagerLink" (
    "id" TEXT NOT NULL,
    "cmTenantId" TEXT NOT NULL,
    "cmSub" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CarManagerLink_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CarManagerSession" (
    "id" TEXT NOT NULL,
    "cmTenantId" TEXT NOT NULL,
    "cmSub" TEXT NOT NULL,
    "cmSid" TEXT NOT NULL,
    "userId" TEXT,
    "email" TEXT,
    "mods" TEXT NOT NULL DEFAULT '[]',
    "checkedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CarManagerSession_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CarManagerLink_cmTenantId_cmSub_key" ON "CarManagerLink"("cmTenantId", "cmSub");

-- CreateIndex
CREATE UNIQUE INDEX "CarManagerLink_cmTenantId_userId_key" ON "CarManagerLink"("cmTenantId", "userId");

-- CreateIndex
CREATE INDEX "CarManagerSession_userId_idx" ON "CarManagerSession"("userId");

-- CreateIndex
CREATE INDEX "CarManagerSession_expiresAt_idx" ON "CarManagerSession"("expiresAt");

-- AddForeignKey
ALTER TABLE "CarManagerLink" ADD CONSTRAINT "CarManagerLink_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
