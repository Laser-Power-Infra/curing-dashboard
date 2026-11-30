-- CreateTable
CREATE TABLE "sfg_production" (
    "id" TEXT NOT NULL,
    "vrNo" TEXT NOT NULL,
    "slNo" TEXT NOT NULL,
    "vrDate" DATE NOT NULL,
    "godownCode" TEXT NOT NULL,
    "line" TEXT NOT NULL,
    "itemCode" TEXT NOT NULL,
    "itemName" TEXT NOT NULL,
    "batchNo" TEXT,
    "qtyKm" DECIMAL(10,3) NOT NULL,
    "userCode" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "sfg_production_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "sfg_production_vrNo_slNo_key" ON "sfg_production"("vrNo", "slNo");

-- CreateIndex
CREATE INDEX "sfg_production_vrDate_idx" ON "sfg_production"("vrDate");
