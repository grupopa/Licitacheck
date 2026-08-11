-- AlterTable
ALTER TABLE "RadarOpportunityIndex"
ADD COLUMN "segments" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

-- CreateIndex
CREATE INDEX IF NOT EXISTS "RadarOpportunityIndex_segments_idx" ON "RadarOpportunityIndex" USING GIN ("segments");
