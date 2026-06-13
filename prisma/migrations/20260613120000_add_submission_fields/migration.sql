-- CreateEnum
CREATE TYPE "OpportunitySubmissionMethod" AS ENUM ('ONLINE', 'EMAIL', 'IN_PERSON', 'UNKNOWN');

-- AlterTable
ALTER TABLE "OpportunityAssessment" ADD COLUMN "submissionMethod" "OpportunitySubmissionMethod" DEFAULT 'UNKNOWN';
ALTER TABLE "OpportunityAssessment" ADD COLUMN "submissionUrl" TEXT;
ALTER TABLE "OpportunityAssessment" ADD COLUMN "submissionEmail" TEXT;
ALTER TABLE "OpportunityAssessment" ADD COLUMN "submissionInstructions" TEXT;
