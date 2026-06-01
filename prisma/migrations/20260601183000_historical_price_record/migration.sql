-- Create storage for radar historical price intelligence cache.

DO $$ BEGIN
  CREATE TYPE "HistoricalPriceSource" AS ENUM ('PNCP', 'COMPRAS_GOV', 'MANUAL', 'OTHER');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "HistoricalPriceRecord" (
  "id" TEXT NOT NULL,
  "source" "HistoricalPriceSource" NOT NULL,
  "sourceUrl" TEXT,
  "procurementId" TEXT,
  "pncpControlNumber" TEXT,
  "agencyName" TEXT,
  "agencyCnpj" TEXT,
  "city" TEXT,
  "state" TEXT,
  "modality" TEXT,
  "object" TEXT,
  "itemDescription" TEXT,
  "normalizedItemDescription" TEXT,
  "catmatCode" TEXT,
  "catserCode" TEXT,
  "quantity" DECIMAL(15,4),
  "unit" TEXT,
  "estimatedUnitValue" DECIMAL(15,4),
  "homologatedUnitValue" DECIMAL(15,4),
  "totalValue" DECIMAL(15,2),
  "supplierName" TEXT,
  "supplierCnpj" TEXT,
  "resultDate" TIMESTAMP(3),
  "homologationDate" TIMESTAMP(3),
  "publicationDate" TIMESTAMP(3),
  "similarityScore" DECIMAL(5,4),
  "itemSignature" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "HistoricalPriceRecord_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "HistoricalPriceRecord_itemSignature_idx"
  ON "HistoricalPriceRecord"("itemSignature");

CREATE INDEX IF NOT EXISTS "HistoricalPriceRecord_normalizedItemDescription_idx"
  ON "HistoricalPriceRecord"("normalizedItemDescription");

CREATE INDEX IF NOT EXISTS "HistoricalPriceRecord_agencyCnpj_idx"
  ON "HistoricalPriceRecord"("agencyCnpj");

CREATE INDEX IF NOT EXISTS "HistoricalPriceRecord_catmatCode_idx"
  ON "HistoricalPriceRecord"("catmatCode");

CREATE INDEX IF NOT EXISTS "HistoricalPriceRecord_catserCode_idx"
  ON "HistoricalPriceRecord"("catserCode");

CREATE INDEX IF NOT EXISTS "HistoricalPriceRecord_source_idx"
  ON "HistoricalPriceRecord"("source");

CREATE INDEX IF NOT EXISTS "HistoricalPriceRecord_homologationDate_idx"
  ON "HistoricalPriceRecord"("homologationDate");
