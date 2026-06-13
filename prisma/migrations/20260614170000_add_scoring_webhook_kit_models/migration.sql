-- Scoring History
CREATE TABLE IF NOT EXISTS "ScoreHistory" (
    "id" TEXT NOT NULL,
    "oportunidadeId" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "score" DOUBLE PRECISION NOT NULL,
    "risco" TEXT NOT NULL,
    "topFatores" JSONB NOT NULL,
    "features" JSONB NOT NULL,
    "modeloVersao" TEXT NOT NULL DEFAULT 'v1_weighted_2025',
    "calculadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ScoreHistory_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "ScoreHistory_oportunidadeId_idx" ON "ScoreHistory"("oportunidadeId");
CREATE INDEX IF NOT EXISTS "ScoreHistory_usuarioId_idx" ON "ScoreHistory"("usuarioId");
CREATE INDEX IF NOT EXISTS "ScoreHistory_calculadoEm_idx" ON "ScoreHistory"("calculadoEm");

-- Rule Action Log
CREATE TABLE IF NOT EXISTS "RuleActionLog" (
    "id" TEXT NOT NULL,
    "ruleId" TEXT NOT NULL,
    "oportunidadeId" TEXT,
    "usuarioId" TEXT,
    "eventType" TEXT NOT NULL,
    "resultado" TEXT NOT NULL,
    "erro" TEXT,
    "detalhes" JSONB NOT NULL,
    "executadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "RuleActionLog_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "RuleActionLog_executadoEm_idx" ON "RuleActionLog"("executadoEm");
CREATE INDEX IF NOT EXISTS "RuleActionLog_resultado_idx" ON "RuleActionLog"("resultado");
CREATE INDEX IF NOT EXISTS "RuleActionLog_ruleId_idx" ON "RuleActionLog"("ruleId");

-- Webhook Subscription
CREATE TABLE IF NOT EXISTS "WebhookSubscription" (
    "id" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "eventosInscritos" TEXT[] NOT NULL DEFAULT '{}',
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "testedEm" TIMESTAMP(3),
    "ultimoEnvioEm" TIMESTAMP(3),
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "WebhookSubscription_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "WebhookSubscription_empresaId_idx" ON "WebhookSubscription"("empresaId");
CREATE INDEX IF NOT EXISTS "WebhookSubscription_ativo_idx" ON "WebhookSubscription"("ativo");
CREATE INDEX IF NOT EXISTS "WebhookSubscription_userId_idx" ON "WebhookSubscription"("userId");

-- Webhook Log
CREATE TABLE IF NOT EXISTS "WebhookLog" (
    "id" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "oportunidadeId" TEXT,
    "payload" JSONB,
    "statusHttp" INTEGER,
    "resposta" TEXT,
    "tentativa" INTEGER NOT NULL DEFAULT 1,
    "sucesso" BOOLEAN NOT NULL DEFAULT false,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "WebhookLog_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "WebhookLog_empresaId_idx" ON "WebhookLog"("empresaId");
CREATE INDEX IF NOT EXISTS "WebhookLog_criadoEm_idx" ON "WebhookLog"("criadoEm");
CREATE INDEX IF NOT EXISTS "WebhookLog_sucesso_idx" ON "WebhookLog"("sucesso");

-- Kit History
CREATE TABLE IF NOT EXISTS "KitHistory" (
    "id" TEXT NOT NULL,
    "kitId" TEXT NOT NULL,
    "oportunidadeId" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "checklist" JSONB NOT NULL,
    "proposta" JSONB NOT NULL,
    "fileSize" INTEGER NOT NULL,
    "fileSHA256" TEXT NOT NULL,
    "manifest" JSONB NOT NULL,
    "geradoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "downloadedEm" TIMESTAMP(3),
    "downloadCount" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "KitHistory_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "KitHistory_kitId_key" UNIQUE ("kitId")
);

CREATE INDEX IF NOT EXISTS "KitHistory_oportunidadeId_idx" ON "KitHistory"("oportunidadeId");
CREATE INDEX IF NOT EXISTS "KitHistory_usuarioId_idx" ON "KitHistory"("usuarioId");
CREATE INDEX IF NOT EXISTS "KitHistory_geradoEm_idx" ON "KitHistory"("geradoEm");
