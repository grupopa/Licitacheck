-- Convert monetary Float? fields to Int? (cents).
-- Multiply existing reais values by 100 and round to preserve precision.

-- RadarOpportunityIndex.valorTotalEstimado
UPDATE "RadarOpportunityIndex"
SET "valorTotalEstimado" = ROUND("valorTotalEstimado" * 100)
WHERE "valorTotalEstimado" IS NOT NULL;

-- RadarOpportunityIndex.normalizedItemsEstimatedTotalValue
UPDATE "RadarOpportunityIndex"
SET "normalizedItemsEstimatedTotalValue" = ROUND("normalizedItemsEstimatedTotalValue" * 100)
WHERE "normalizedItemsEstimatedTotalValue" IS NOT NULL;

-- RadarOpportunityItem.estimatedUnitValue
UPDATE "RadarOpportunityItem"
SET "estimatedUnitValue" = ROUND("estimatedUnitValue" * 100)
WHERE "estimatedUnitValue" IS NOT NULL;

-- RadarOpportunityItem.estimatedTotalValue
UPDATE "RadarOpportunityItem"
SET "estimatedTotalValue" = ROUND("estimatedTotalValue" * 100)
WHERE "estimatedTotalValue" IS NOT NULL;

-- OpportunityAgendaItem.estimatedValue
UPDATE "OpportunityAgendaItem"
SET "estimatedValue" = ROUND("estimatedValue" * 100)
WHERE "estimatedValue" IS NOT NULL;

-- Alter column types from Float to Int
ALTER TABLE "RadarOpportunityIndex" ALTER COLUMN "valorTotalEstimado" SET DATA TYPE INTEGER;
ALTER TABLE "RadarOpportunityIndex" ALTER COLUMN "normalizedItemsEstimatedTotalValue" SET DATA TYPE INTEGER;
ALTER TABLE "RadarOpportunityItem" ALTER COLUMN "estimatedUnitValue" SET DATA TYPE INTEGER;
ALTER TABLE "RadarOpportunityItem" ALTER COLUMN "estimatedTotalValue" SET DATA TYPE INTEGER;
ALTER TABLE "OpportunityAgendaItem" ALTER COLUMN "estimatedValue" SET DATA TYPE INTEGER;
