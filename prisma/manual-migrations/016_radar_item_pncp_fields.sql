-- Add PNCP-specific fields to RadarOpportunityItem for proper CATMAT/CATSER
-- extraction from PNCP item API payloads.
--
-- Fields added:
--   materialOuServico       → "M" (material) or "S" (servico)
--   materialOuServicoNome   → "Material" or "Servico"
--   catalogCode             → generic catalog code (CATMAT or CATSER)
--   catalogType             → "CATMAT" or "CATSER"
--   catalogName             → catalog name from PNCP
--   categoryName            → category/subclass from PNCP
--   nomeMaterial            → standardized name (CATMAT)
--   nomeServico             → standardized name (CATSER)
--   informacaoComplementar  → additional info from PNCP item
--   rawPncpItem             → raw item payload preserved for debugging
--
-- Indexes:
--   catalogCode             → B-tree for exact lookups
--   catalogType + catalogCode → composite for typed searches

ALTER TABLE "RadarOpportunityItem"
  ADD COLUMN IF NOT EXISTS "materialOuServico" TEXT,
  ADD COLUMN IF NOT EXISTS "materialOuServicoNome" TEXT,
  ADD COLUMN IF NOT EXISTS "catalogCode" TEXT,
  ADD COLUMN IF NOT EXISTS "catalogType" TEXT,
  ADD COLUMN IF NOT EXISTS "catalogName" TEXT,
  ADD COLUMN IF NOT EXISTS "categoryName" TEXT,
  ADD COLUMN IF NOT EXISTS "nomeMaterial" TEXT,
  ADD COLUMN IF NOT EXISTS "nomeServico" TEXT,
  ADD COLUMN IF NOT EXISTS "informacaoComplementar" TEXT,
  ADD COLUMN IF NOT EXISTS "rawPncpItem" JSONB;

CREATE INDEX CONCURRENTLY IF NOT EXISTS "radar_opportunity_item_catalog_code_idx"
  ON "RadarOpportunityItem" ("catalogCode");

CREATE INDEX CONCURRENTLY IF NOT EXISTS "radar_opportunity_item_catalog_type_code_idx"
  ON "RadarOpportunityItem" ("catalogType", "catalogCode");
