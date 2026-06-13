-- CreateEnum
CREATE TYPE "OpportunitySubmissionMethod" AS ENUM ('ONLINE', 'EMAIL', 'IN_PERSON', 'UNKNOWN');

-- CreateEnum
CREATE TYPE "RadarAlertFrequency" AS ENUM ('IMMEDIATE', 'DAILY', 'WEEKLY');

-- CreateEnum
CREATE TYPE "RadarAlertChannel" AS ENUM ('EMAIL', 'WHATSAPP');

-- CreateEnum
CREATE TYPE "OfficialGazetteClippingSource" AS ENUM ('QUERIDO_DIARIO', 'DOU_INLABS', 'OTHER');

-- CreateEnum
CREATE TYPE "OfficialGazetteAlertStatus" AS ENUM ('NEW', 'SEEN', 'DISMISSED');

-- CreateEnum
CREATE TYPE "AgentPairingTokenStatus" AS ENUM ('PENDING', 'USED', 'EXPIRED', 'REVOKED');

-- CreateEnum
CREATE TYPE "AgentDeviceStatus" AS ENUM ('ACTIVE', 'REVOKED');

-- AlterTable
ALTER TABLE "User" ADD COLUMN "whatsappNumber" TEXT;
ALTER TABLE "User" ADD COLUMN "whatsappOptIn" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "UserBusinessProfile" ADD COLUMN "agendaReminderEnabled" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "OpportunityAssessment" ADD COLUMN "submissionMethod" "OpportunitySubmissionMethod" DEFAULT 'UNKNOWN';
ALTER TABLE "OpportunityAssessment" ADD COLUMN "submissionUrl" TEXT;
ALTER TABLE "OpportunityAssessment" ADD COLUMN "submissionEmail" TEXT;
ALTER TABLE "OpportunityAssessment" ADD COLUMN "submissionInstructions" TEXT;

-- CreateTable
CREATE TABLE "AdminMfaToken" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AdminMfaToken_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AgentPairingToken" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "status" "AgentPairingTokenStatus" NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AgentPairingToken_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AgentDevice" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "deviceName" TEXT NOT NULL,
    "machineId" TEXT NOT NULL,
    "os" TEXT NOT NULL,
    "appVersion" TEXT NOT NULL,
    "deviceTokenHash" TEXT NOT NULL,
    "status" "AgentDeviceStatus" NOT NULL DEFAULT 'ACTIVE',
    "lastSeenAt" TIMESTAMP(3),
    "currentPhase" TEXT,
    "portalsStatus" JSONB,
    "lastCycleSummary" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revokedAt" TIMESTAMP(3),

    CONSTRAINT "AgentDevice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MonitoredMessage" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "deviceId" TEXT NOT NULL,
    "portal" TEXT NOT NULL,
    "jobId" TEXT,
    "cnpj" TEXT NOT NULL,
    "compraId" TEXT NOT NULL,
    "sourceUrl" TEXT,
    "fingerprint" TEXT NOT NULL,
    "sender" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "rawDate" TEXT,
    "parsedDate" TIMESTAMP(3),
    "isHighPriority" BOOLEAN NOT NULL DEFAULT false,
    "highPriorityReason" TEXT,
    "matchedClientCnpj" TEXT,
    "matchedClientName" TEXT,
    "readAt" TIMESTAMP(3),
    "collectedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "rawJson" JSONB,

    CONSTRAINT "MonitoredMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RadarSearchAlert" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT,
    "filtersJson" JSONB NOT NULL,
    "frequency" "RadarAlertFrequency" NOT NULL DEFAULT 'DAILY',
    "channel" "RadarAlertChannel" NOT NULL DEFAULT 'EMAIL',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "lastSentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RadarSearchAlert_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OfficialGazetteMonitor" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "name" TEXT NOT NULL,
    "source" "OfficialGazetteClippingSource" NOT NULL DEFAULT 'QUERIDO_DIARIO',
    "terms" JSONB NOT NULL,
    "territoryIds" JSONB,
    "publicationTypes" JSONB,
    "startDate" TEXT,
    "endDate" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "lastRunAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OfficialGazetteMonitor_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OfficialGazettePublication" (
    "id" TEXT NOT NULL,
    "source" "OfficialGazetteClippingSource" NOT NULL,
    "sourceRawId" TEXT,
    "sourceUrl" TEXT,
    "publicationDate" TEXT,
    "diaryName" TEXT,
    "city" TEXT,
    "state" TEXT,
    "title" TEXT,
    "text" TEXT NOT NULL,
    "publicationType" TEXT NOT NULL DEFAULT 'OTHER',
    "matchedTerms" JSONB NOT NULL,
    "relatedCnpjs" JSONB,
    "relatedCompanyNames" JSONB,
    "rawPayload" JSONB,
    "contentHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OfficialGazettePublication_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OfficialGazetteAlert" (
    "id" TEXT NOT NULL,
    "monitorId" TEXT NOT NULL,
    "publicationId" TEXT NOT NULL,
    "userId" TEXT,
    "matchedTerm" TEXT NOT NULL,
    "publicationType" TEXT NOT NULL DEFAULT 'OTHER',
    "status" "OfficialGazetteAlertStatus" NOT NULL DEFAULT 'NEW',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OfficialGazetteAlert_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AdminMfaToken_userId_code_key" ON "AdminMfaToken"("userId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "AgentPairingToken_tokenHash_key" ON "AgentPairingToken"("tokenHash");

-- CreateIndex
CREATE INDEX "AgentPairingToken_userId_createdAt_idx" ON "AgentPairingToken"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "AgentPairingToken_expiresAt_idx" ON "AgentPairingToken"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "AgentDevice_deviceTokenHash_key" ON "AgentDevice"("deviceTokenHash");

-- CreateIndex
CREATE INDEX "AgentDevice_userId_status_idx" ON "AgentDevice"("userId", "status");

-- CreateIndex
CREATE INDEX "AgentDevice_machineId_idx" ON "AgentDevice"("machineId");

-- CreateIndex
CREATE UNIQUE INDEX "MonitoredMessage_userId_portal_fingerprint_key" ON "MonitoredMessage"("userId", "portal", "fingerprint");

-- CreateIndex
CREATE INDEX "MonitoredMessage_userId_createdAt_idx" ON "MonitoredMessage"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "MonitoredMessage_userId_readAt_idx" ON "MonitoredMessage"("userId", "readAt");

-- CreateIndex
CREATE INDEX "MonitoredMessage_compraId_idx" ON "MonitoredMessage"("compraId");

-- CreateIndex
CREATE INDEX "MonitoredMessage_deviceId_idx" ON "MonitoredMessage"("deviceId");

-- CreateIndex
CREATE INDEX "RadarSearchAlert_userId_active_idx" ON "RadarSearchAlert"("userId", "active");

-- CreateIndex
CREATE INDEX "OfficialGazetteMonitor_userId_isActive_idx" ON "OfficialGazetteMonitor"("userId", "isActive");

-- CreateIndex
CREATE INDEX "OfficialGazetteMonitor_source_isActive_idx" ON "OfficialGazetteMonitor"("source", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "OfficialGazettePublication_source_contentHash_key" ON "OfficialGazettePublication"("source", "contentHash");

-- CreateIndex
CREATE INDEX "OfficialGazettePublication_source_publicationDate_idx" ON "OfficialGazettePublication"("source", "publicationDate");

-- CreateIndex
CREATE INDEX "OfficialGazettePublication_publicationType_idx" ON "OfficialGazettePublication"("publicationType");

-- CreateIndex
CREATE INDEX "OfficialGazettePublication_contentHash_idx" ON "OfficialGazettePublication"("contentHash");

-- CreateIndex
CREATE UNIQUE INDEX "OfficialGazetteAlert_monitorId_publicationId_matchedTerm_key" ON "OfficialGazetteAlert"("monitorId", "publicationId", "matchedTerm");

-- CreateIndex
CREATE INDEX "OfficialGazetteAlert_userId_status_idx" ON "OfficialGazetteAlert"("userId", "status");

-- CreateIndex
CREATE INDEX "OfficialGazetteAlert_monitorId_status_idx" ON "OfficialGazetteAlert"("monitorId", "status");

-- AddForeignKey
ALTER TABLE "AdminMfaToken" ADD CONSTRAINT "AdminMfaToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgentPairingToken" ADD CONSTRAINT "AgentPairingToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgentDevice" ADD CONSTRAINT "AgentDevice_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MonitoredMessage" ADD CONSTRAINT "MonitoredMessage_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MonitoredMessage" ADD CONSTRAINT "MonitoredMessage_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "AgentDevice"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RadarSearchAlert" ADD CONSTRAINT "RadarSearchAlert_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OfficialGazetteMonitor" ADD CONSTRAINT "OfficialGazetteMonitor_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OfficialGazetteAlert" ADD CONSTRAINT "OfficialGazetteAlert_monitorId_fkey" FOREIGN KEY ("monitorId") REFERENCES "OfficialGazetteMonitor"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OfficialGazetteAlert" ADD CONSTRAINT "OfficialGazetteAlert_publicationId_fkey" FOREIGN KEY ("publicationId") REFERENCES "OfficialGazettePublication"("id") ON DELETE CASCADE ON UPDATE CASCADE;
