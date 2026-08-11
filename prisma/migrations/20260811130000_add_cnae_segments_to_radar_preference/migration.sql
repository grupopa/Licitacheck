-- Add cnaeSegments to RadarPreference
ALTER TABLE "RadarPreference" ADD COLUMN "cnaeSegments" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
