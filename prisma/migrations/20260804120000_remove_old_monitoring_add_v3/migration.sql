-- Remove old monitoring tables and enums
-- Create new monitoring v3 tables and enums

-- Drop old foreign key constraints first
ALTER TABLE IF EXISTS "MonitoringItem" DROP CONSTRAINT IF EXISTS "MonitoringItem_portalConnectionId_fkey";
ALTER TABLE IF EXISTS "MonitoringItem" DROP CONSTRAINT IF EXISTS "MonitoringItem_userId_fkey";
ALTER TABLE IF EXISTS "MonitoringEvent" DROP CONSTRAINT IF EXISTS "MonitoringEvent_monitoringItemId_fkey";
ALTER TABLE IF EXISTS "MonitoringEvent" DROP CONSTRAINT IF EXISTS "MonitoringEvent_userId_fkey";
ALTER TABLE IF EXISTS "MonitoringAlertDelivery" DROP CONSTRAINT IF EXISTS "MonitoringAlertDelivery_monitoringEventId_fkey";
ALTER TABLE IF EXISTS "MonitoringAlertDelivery" DROP CONSTRAINT IF EXISTS "MonitoringAlertDelivery_userId_fkey";
ALTER TABLE IF EXISTS "MonitoringRunLog" DROP CONSTRAINT IF EXISTS "MonitoringRunLog_monitoringItemId_fkey";
ALTER TABLE IF EXISTS "MonitoringRunLog" DROP CONSTRAINT IF EXISTS "MonitoringRunLog_userId_fkey";
ALTER TABLE IF EXISTS "MonitoringConnection" DROP CONSTRAINT IF EXISTS "MonitoringConnection_userId_fkey";
ALTER TABLE IF EXISTS "MonitoredMessage" DROP CONSTRAINT IF EXISTS "MonitoredMessage_userId_fkey";
ALTER TABLE IF EXISTS "MonitoredMessage" DROP CONSTRAINT IF EXISTS "MonitoredMessage_deviceId_fkey";

-- Drop old tables
DROP TABLE IF EXISTS "MonitoringAlertDelivery" CASCADE;
DROP TABLE IF EXISTS "MonitoringRunLog" CASCADE;
DROP TABLE IF EXISTS "MonitoringItem" CASCADE;
DROP TABLE IF EXISTS "MonitoringEvent" CASCADE;
DROP TABLE IF EXISTS "MonitoringConnection" CASCADE;
DROP TABLE IF EXISTS "MonitoredMessage" CASCADE;

-- Drop old enums
DROP TYPE IF EXISTS "MonitoringWorkerType" CASCADE;
DROP TYPE IF EXISTS "MonitoringAlertDeliveryStatus" CASCADE;
DROP TYPE IF EXISTS "MonitoringAlertChannel" CASCADE;
DROP TYPE IF EXISTS "MonitoringItemPriority" CASCADE;
DROP TYPE IF EXISTS "MonitoringItemStatus" CASCADE;
DROP TYPE IF EXISTS "MonitoringConnectionStatus" CASCADE;
DROP TYPE IF EXISTS "MonitoringConnectionProvider" CASCADE;
DROP TYPE IF EXISTS "MonitoringSeverity" CASCADE;
DROP TYPE IF EXISTS "MonitoringDetectionType" CASCADE;
DROP TYPE IF EXISTS "MonitoringEventSource" CASCADE;
DROP TYPE IF EXISTS "MonitoringEventType" CASCADE;

-- Create new enums
CREATE TYPE "MonitoringProvider" AS ENUM ('COMPRASGOV', 'BLL', 'BNC', 'COMPRASMG', 'PORTALCOMPRASPUBLICAS', 'LICITANET', 'LICITARDIGITAL');
CREATE TYPE "MonitoringStatus" AS ENUM ('ACTIVE', 'PAUSED', 'ERROR', 'SYNCING');
CREATE TYPE "MonitoringEventType" AS ENUM ('NEW_DOCUMENT', 'NEW_ATTACHMENT', 'STATUS_CHANGED', 'DATE_CHANGED', 'RESULT_PUBLISHED', 'NOTICE_UPDATED', 'SUSPENDED', 'REVOKED', 'HOMOLOGATED', 'ERROR');
CREATE TYPE "MonitoringEventSeverity" AS ENUM ('CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'INFO');

-- Create new tables
CREATE TABLE "Monitoring" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "provider" "MonitoringProvider" NOT NULL,
    "status" "MonitoringStatus" NOT NULL DEFAULT 'ACTIVE',
    "url" TEXT NOT NULL,
    "title" TEXT,
    "description" TEXT,
    "externalId" TEXT,
    "processId" TEXT,
    "portalData" JSONB,
    "lastSyncAt" TIMESTAMPTZ(6),
    "nextSyncAt" TIMESTAMPTZ(6),
    "lastEventAt" TIMESTAMPTZ(6),
    "syncErrorCount" INTEGER NOT NULL DEFAULT 0,
    "lastError" TEXT,
    "syncIntervalMs" INTEGER NOT NULL DEFAULT 3600000,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "Monitoring_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "MonitoringEvent" (
    "id" TEXT NOT NULL,
    "monitoringId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "eventType" "MonitoringEventType" NOT NULL,
    "severity" "MonitoringEventSeverity" NOT NULL DEFAULT 'MEDIUM',
    "title" TEXT NOT NULL,
    "description" TEXT,
    "message" TEXT NOT NULL,
    "sourceUrl" TEXT,
    "externalEventId" TEXT,
    "rawData" JSONB,
    "readAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MonitoringEvent_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "MonitoringLog" (
    "id" TEXT NOT NULL,
    "monitoringId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "details" JSONB,
    "durationMs" INTEGER,
    "error" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MonitoringLog_pkey" PRIMARY KEY ("id")
);

-- Create indexes
CREATE INDEX "Monitoring_userId_status_idx" ON "Monitoring"("userId", "status");
CREATE INDEX "Monitoring_userId_provider_idx" ON "Monitoring"("userId", "provider");
CREATE INDEX "Monitoring_nextSyncAt_status_idx" ON "Monitoring"("nextSyncAt", "status");
CREATE INDEX "Monitoring_externalId_idx" ON "Monitoring"("externalId");

CREATE INDEX "MonitoringEvent_monitoringId_createdAt_idx" ON "MonitoringEvent"("monitoringId", "createdAt");
CREATE INDEX "MonitoringEvent_userId_createdAt_idx" ON "MonitoringEvent"("userId", "createdAt");
CREATE INDEX "MonitoringEvent_userId_readAt_idx" ON "MonitoringEvent"("userId", "readAt");
CREATE INDEX "MonitoringEvent_eventType_createdAt_idx" ON "MonitoringEvent"("eventType", "createdAt");

CREATE INDEX "MonitoringLog_monitoringId_createdAt_idx" ON "MonitoringLog"("monitoringId", "createdAt");
CREATE INDEX "MonitoringLog_userId_createdAt_idx" ON "MonitoringLog"("userId", "createdAt");

-- Add foreign keys
ALTER TABLE "Monitoring" ADD CONSTRAINT "Monitoring_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MonitoringEvent" ADD CONSTRAINT "MonitoringEvent_monitoringId_fkey" FOREIGN KEY ("monitoringId") REFERENCES "Monitoring"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MonitoringEvent" ADD CONSTRAINT "MonitoringEvent_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MonitoringLog" ADD CONSTRAINT "MonitoringLog_monitoringId_fkey" FOREIGN KEY ("monitoringId") REFERENCES "Monitoring"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MonitoringLog" ADD CONSTRAINT "MonitoringLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Remove old monitoredMessages relation from AgentDevice
-- (The column was already removed from schema, just need to drop if exists)
-- ALTER TABLE "AgentDevice" DROP COLUMN IF EXISTS "monitoredMessages";
