-- Local CATMAT/CATSER cache and synchronization logs.
-- Search indexes use normalized text so API search can stay local and fast.

CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE TABLE IF NOT EXISTS "catalog_materials" (
    "id" TEXT NOT NULL,
    "code" INTEGER NOT NULL,
    "description" TEXT NOT NULL,
    "groupCode" INTEGER,
    "groupName" TEXT,
    "classCode" INTEGER,
    "className" TEXT,
    "pdmCode" INTEGER,
    "pdmName" TEXT,
    "status" BOOLEAN,
    "sustainable" BOOLEAN,
    "ncmCode" TEXT,
    "ncmDescription" TEXT,
    "normalizedSearchText" TEXT NOT NULL,
    "rawData" JSONB NOT NULL DEFAULT '{}',
    "sourceUpdatedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "catalog_materials_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "catalog_service_items" (
    "id" TEXT NOT NULL,
    "code" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "sectionCode" INTEGER,
    "sectionName" TEXT,
    "divisionCode" INTEGER,
    "divisionName" TEXT,
    "groupCode" INTEGER,
    "groupName" TEXT,
    "classCode" INTEGER,
    "className" TEXT,
    "subclassCode" INTEGER,
    "subclassName" TEXT,
    "cpcCode" INTEGER,
    "centralPurchasingOnly" BOOLEAN,
    "status" BOOLEAN,
    "normalizedSearchText" TEXT NOT NULL,
    "rawData" JSONB NOT NULL DEFAULT '{}',
    "sourceUpdatedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "catalog_service_items_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "catalog_sync_logs" (
    "id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "sourceUrl" TEXT NOT NULL,
    "page" INTEGER,
    "recordsRead" INTEGER NOT NULL DEFAULT 0,
    "recordsSaved" INTEGER NOT NULL DEFAULT 0,
    "errorMessage" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "catalog_sync_logs_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "catalog_materials_code_key" ON "catalog_materials"("code");
CREATE UNIQUE INDEX IF NOT EXISTS "catalog_service_items_code_key" ON "catalog_service_items"("code");

CREATE INDEX IF NOT EXISTS "catalog_materials_code_idx" ON "catalog_materials"("code");
CREATE INDEX IF NOT EXISTS "catalog_materials_groupCode_idx" ON "catalog_materials"("groupCode");
CREATE INDEX IF NOT EXISTS "catalog_materials_classCode_idx" ON "catalog_materials"("classCode");
CREATE INDEX IF NOT EXISTS "catalog_materials_pdmCode_idx" ON "catalog_materials"("pdmCode");
CREATE INDEX IF NOT EXISTS "catalog_materials_updatedAt_idx" ON "catalog_materials"("updatedAt");
CREATE INDEX IF NOT EXISTS "catalog_materials_normalized_search_trgm_idx"
  ON "catalog_materials" USING GIN ("normalizedSearchText" gin_trgm_ops);

CREATE INDEX IF NOT EXISTS "catalog_service_items_code_idx" ON "catalog_service_items"("code");
CREATE INDEX IF NOT EXISTS "catalog_service_items_groupCode_idx" ON "catalog_service_items"("groupCode");
CREATE INDEX IF NOT EXISTS "catalog_service_items_classCode_idx" ON "catalog_service_items"("classCode");
CREATE INDEX IF NOT EXISTS "catalog_service_items_subclassCode_idx" ON "catalog_service_items"("subclassCode");
CREATE INDEX IF NOT EXISTS "catalog_service_items_updatedAt_idx" ON "catalog_service_items"("updatedAt");
CREATE INDEX IF NOT EXISTS "catalog_service_items_normalized_search_trgm_idx"
  ON "catalog_service_items" USING GIN ("normalizedSearchText" gin_trgm_ops);

CREATE INDEX IF NOT EXISTS "catalog_sync_logs_type_idx" ON "catalog_sync_logs"("type");
CREATE INDEX IF NOT EXISTS "catalog_sync_logs_status_idx" ON "catalog_sync_logs"("status");
CREATE INDEX IF NOT EXISTS "catalog_sync_logs_startedAt_idx" ON "catalog_sync_logs"("startedAt");
