ALTER TABLE "Proposal"
  ALTER COLUMN "template" SET DEFAULT 'COMPLETE';

UPDATE "Proposal"
SET "template" = 'COMPLETE'
WHERE "template" IS NULL OR "template" <> 'COMPLETE';
