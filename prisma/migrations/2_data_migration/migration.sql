-- CreateTable
CREATE TABLE "DataMigration" (
    "id" TEXT NOT NULL,
    "verifiedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "source" TEXT NOT NULL,
    "rowCount" INTEGER NOT NULL,

    CONSTRAINT "DataMigration_pkey" PRIMARY KEY ("id")
);

