ALTER TABLE "RadarOpportunityIndex"
  ADD COLUMN IF NOT EXISTS "publicBiddingLabel" TEXT,
  ADD COLUMN IF NOT EXISTS "publicBiddingNumber" TEXT,
  ADD COLUMN IF NOT EXISTS "publicBiddingYear" TEXT,
  ADD COLUMN IF NOT EXISTS "publicBiddingModality" TEXT,
  ADD COLUMN IF NOT EXISTS "publicBiddingIdentitySource" TEXT,
  ADD COLUMN IF NOT EXISTS "publicBiddingIdentityConfidence" TEXT,
  ADD COLUMN IF NOT EXISTS "pncpControlNumber" TEXT,
  ADD COLUMN IF NOT EXISTS "pncpVisibleTitle" TEXT,
  ADD COLUMN IF NOT EXISTS "pncpEstimatedValue" DECIMAL,
  ADD COLUMN IF NOT EXISTS "pncpProposalStartAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "pncpProposalEndAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "pncpDisputeMode" TEXT,
  ADD COLUMN IF NOT EXISTS "pncpPriceRegistration" BOOLEAN;

ALTER TABLE "Analysis"
  ADD COLUMN IF NOT EXISTS "publicBiddingLabel" TEXT,
  ADD COLUMN IF NOT EXISTS "publicBiddingNumber" TEXT,
  ADD COLUMN IF NOT EXISTS "publicBiddingYear" TEXT,
  ADD COLUMN IF NOT EXISTS "publicBiddingModality" TEXT,
  ADD COLUMN IF NOT EXISTS "publicBiddingIdentitySource" TEXT,
  ADD COLUMN IF NOT EXISTS "publicBiddingIdentityConfidence" TEXT,
  ADD COLUMN IF NOT EXISTS "pncpControlNumber" TEXT,
  ADD COLUMN IF NOT EXISTS "pncpVisibleTitle" TEXT,
  ADD COLUMN IF NOT EXISTS "pncpEstimatedValue" DECIMAL,
  ADD COLUMN IF NOT EXISTS "pncpProposalStartAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "pncpProposalEndAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "pncpDisputeMode" TEXT,
  ADD COLUMN IF NOT EXISTS "pncpPriceRegistration" BOOLEAN;

CREATE INDEX IF NOT EXISTS "RadarOpportunityIndex_publicBiddingIdentity_idx"
  ON "RadarOpportunityIndex" ("publicBiddingIdentityConfidence", "publicBiddingIdentitySource");

CREATE INDEX IF NOT EXISTS "Analysis_publicBiddingIdentity_idx"
  ON "Analysis" ("publicBiddingIdentityConfidence", "publicBiddingIdentitySource");
