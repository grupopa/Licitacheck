-- Add official gazette sources to preserve DOE state-specific provenance.
ALTER TYPE "OfficialGazetteClippingSource" ADD VALUE IF NOT EXISTS 'DOE_SP';
ALTER TYPE "OfficialGazetteClippingSource" ADD VALUE IF NOT EXISTS 'DOE_MG';
