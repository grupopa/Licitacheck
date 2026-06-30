-- Add PCA tables (Plano de Contratação Anual cache) and DOE state sources to enums.

-- Ensure OpportunitySource enum has DOE_SP and DOE_MG values
DO $$ BEGIN
  CREATE TYPE "OpportunitySource" AS ENUM ('PNCP', 'DOU', 'DOE_SP', 'DOE_MG', 'QUERIDO_DIARIO', 'LICITANET', 'PORTAL');
EXCEPTION
  WHEN duplicate_object THEN
    ALTER TYPE "OpportunitySource" ADD VALUE IF NOT EXISTS 'DOE_SP';
    ALTER TYPE "OpportunitySource" ADD VALUE IF NOT EXISTS 'DOE_MG';
END $$;

-- Ensure OfficialGazetteClippingSource has DOE_SP and DOE_MG values
-- (already covered by 20260623000000_add_official_gazette_sources, but safe to retry)
ALTER TYPE "OfficialGazetteClippingSource" ADD VALUE IF NOT EXISTS 'DOE_SP';
ALTER TYPE "OfficialGazetteClippingSource" ADD VALUE IF NOT EXISTS 'DOE_MG';

-- PCA Items: cache of PNCP Plano de Contratação Anual items
CREATE TABLE IF NOT EXISTS "pca_items" (
    "id" TEXT NOT NULL,
    "orgaoId" TEXT NOT NULL,
    "uasg" TEXT NOT NULL,
    "ano" INTEGER NOT NULL,
    "sequencialPlano" INTEGER NOT NULL,
    "pcaId" TEXT NOT NULL,
    "numeroItem" INTEGER NOT NULL,
    "itemId" TEXT NOT NULL,
    "descricao" TEXT NOT NULL,
    "descricaoDetalhada" TEXT,
    "classeCodigo" TEXT,
    "classeNome" TEXT,
    "grupoContratacaoCodigo" TEXT,
    "grupoContratacaoNome" TEXT,
    "unidadeFornecimento" TEXT,
    "quantidadeEstimada" TEXT,
    "valorUnitarioEstimado" DECIMAL(19,4),
    "valorTotalEstimado" DECIMAL(19,4),
    "criterioJulgamento" TEXT,
    "naturezaItem" TEXT,
    "categoria" TEXT,
    "estrategiaContratacao" TEXT,
    "dataPublicacaoPncp" TIMESTAMP(3),
    "cnpjOrgao" TEXT,
    "nomeOrgao" TEXT,
    "status" TEXT NOT NULL DEFAULT 'planejado',
    "linkedOpportunityId" TEXT,
    "rawData" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "pca_items_pkey" PRIMARY KEY ("id")
);

-- PCA Sync Logs: track synchronization jobs
CREATE TABLE IF NOT EXISTS "pca_sync_logs" (
    "id" TEXT NOT NULL,
    "orgaoId" TEXT NOT NULL,
    "ano" INTEGER NOT NULL,
    "sequencial" INTEGER,
    "status" TEXT NOT NULL,
    "sourceUrl" TEXT NOT NULL,
    "itemsRead" INTEGER NOT NULL DEFAULT 0,
    "itemsSaved" INTEGER NOT NULL DEFAULT 0,
    "itemsUpdated" INTEGER NOT NULL DEFAULT 0,
    "errorMessage" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "pca_sync_logs_pkey" PRIMARY KEY ("id")
);

-- Indexes for pca_items
CREATE UNIQUE INDEX IF NOT EXISTS "pca_items_itemId_key" ON "pca_items"("itemId");
CREATE INDEX IF NOT EXISTS "pca_items_orgaoId_ano_idx" ON "pca_items"("orgaoId", "ano");
CREATE INDEX IF NOT EXISTS "pca_items_uasg_ano_idx" ON "pca_items"("uasg", "ano");
CREATE INDEX IF NOT EXISTS "pca_items_numeroItem_idx" ON "pca_items"("numeroItem");
CREATE INDEX IF NOT EXISTS "pca_items_descricao_idx" ON "pca_items"("descricao");
CREATE INDEX IF NOT EXISTS "pca_items_status_idx" ON "pca_items"("status");
CREATE INDEX IF NOT EXISTS "pca_items_naturezaItem_idx" ON "pca_items"("naturezaItem");
CREATE INDEX IF NOT EXISTS "pca_items_linkedOpportunityId_idx" ON "pca_items"("linkedOpportunityId");
CREATE INDEX IF NOT EXISTS "pca_items_createdAt_idx" ON "pca_items"("createdAt");

-- Indexes for pca_sync_logs
CREATE INDEX IF NOT EXISTS "pca_sync_logs_orgaoId_ano_idx" ON "pca_sync_logs"("orgaoId", "ano");
CREATE INDEX IF NOT EXISTS "pca_sync_logs_status_idx" ON "pca_sync_logs"("status");
CREATE INDEX IF NOT EXISTS "pca_sync_logs_startedAt_idx" ON "pca_sync_logs"("startedAt");
