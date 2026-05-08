-- Migration 007: Row Level Security (RLS) nas tabelas sensíveis
--
-- IMPORTANTE: Esta migration usa um role de aplicação separado (app_user).
-- O DATABASE_URL de produção deve usar este role, não o superuser.
--
-- Estratégia:
--   1. Criar role de aplicação com permissões restritas (sem superuser)
--   2. Habilitar RLS nas tabelas que contêm dados de usuário
--   3. Criar políticas que isolam dados por userId
--   4. Tabelas de sistema/lookup (Plan, SiteSetting, etc.) ficam sem RLS
--
-- ATENÇÃO: Execute como superuser (postgres). O app_user NÃO deve ter
-- permissão de BYPASSRLS.

-- ── 1. Role de aplicação ──────────────────────────────────────────────────────

DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'app_user') THEN
    CREATE ROLE app_user LOGIN;
  END IF;
END
$$;

-- Concede acesso ao schema e às tabelas
GRANT USAGE ON SCHEMA public TO app_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO app_user;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO app_user;

-- Garante que tabelas futuras também sejam acessíveis
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO app_user;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO app_user;

-- ── 2. Função auxiliar para extrair userId do contexto da sessão ──────────────
-- O app define: SET LOCAL app.current_user_id = '<userId>' em cada transação.

CREATE OR REPLACE FUNCTION current_app_user_id()
RETURNS TEXT
LANGUAGE sql
STABLE
AS $$
  SELECT NULLIF(current_setting('app.current_user_id', true), '')
$$;

-- ── 3. Habilitar RLS e criar políticas nas tabelas sensíveis ──────────────────

-- Analysis
ALTER TABLE "Analysis" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Analysis" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS analysis_isolation ON "Analysis";
CREATE POLICY analysis_isolation ON "Analysis"
  USING ("userId" = current_app_user_id())
  WITH CHECK ("userId" = current_app_user_id());

-- UserSession
ALTER TABLE "UserSession" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "UserSession" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS user_session_isolation ON "UserSession";
CREATE POLICY user_session_isolation ON "UserSession"
  USING ("userId" = current_app_user_id())
  WITH CHECK ("userId" = current_app_user_id());

-- UserSubscription
ALTER TABLE "UserSubscription" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "UserSubscription" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS user_subscription_isolation ON "UserSubscription";
CREATE POLICY user_subscription_isolation ON "UserSubscription"
  USING ("userId" = current_app_user_id())
  WITH CHECK ("userId" = current_app_user_id());

-- OpportunityAgendaItem
ALTER TABLE "OpportunityAgendaItem" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "OpportunityAgendaItem" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS agenda_item_isolation ON "OpportunityAgendaItem";
CREATE POLICY agenda_item_isolation ON "OpportunityAgendaItem"
  USING ("userId" = current_app_user_id())
  WITH CHECK ("userId" = current_app_user_id());

-- UserBusinessProfile
ALTER TABLE "UserBusinessProfile" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "UserBusinessProfile" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS business_profile_isolation ON "UserBusinessProfile";
CREATE POLICY business_profile_isolation ON "UserBusinessProfile"
  USING ("userId" = current_app_user_id())
  WITH CHECK ("userId" = current_app_user_id());

-- UserNotification
ALTER TABLE "UserNotification" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "UserNotification" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS user_notification_isolation ON "UserNotification";
CREATE POLICY user_notification_isolation ON "UserNotification"
  USING ("userId" = current_app_user_id())
  WITH CHECK ("userId" = current_app_user_id());

-- Proposal
ALTER TABLE "Proposal" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Proposal" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS proposal_isolation ON "Proposal";
CREATE POLICY proposal_isolation ON "Proposal"
  USING ("userId" = current_app_user_id())
  WITH CHECK ("userId" = current_app_user_id());

-- RadarPreference
ALTER TABLE "RadarPreference" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "RadarPreference" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS radar_preference_isolation ON "RadarPreference";
CREATE POLICY radar_preference_isolation ON "RadarPreference"
  USING ("userId" = current_app_user_id())
  WITH CHECK ("userId" = current_app_user_id());

-- MonitoringConnection
ALTER TABLE "MonitoringConnection" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "MonitoringConnection" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS monitoring_connection_isolation ON "MonitoringConnection";
CREATE POLICY monitoring_connection_isolation ON "MonitoringConnection"
  USING ("userId" = current_app_user_id())
  WITH CHECK ("userId" = current_app_user_id());

-- MonitoringItem
ALTER TABLE "MonitoringItem" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "MonitoringItem" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS monitoring_item_isolation ON "MonitoringItem";
CREATE POLICY monitoring_item_isolation ON "MonitoringItem"
  USING ("userId" = current_app_user_id())
  WITH CHECK ("userId" = current_app_user_id());

-- ChatSession
ALTER TABLE "ChatSession" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ChatSession" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS chat_session_isolation ON "ChatSession";
CREATE POLICY chat_session_isolation ON "ChatSession"
  USING ("userId" = current_app_user_id())
  WITH CHECK ("userId" = current_app_user_id());

-- UploadedDocument
ALTER TABLE "UploadedDocument" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "UploadedDocument" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS uploaded_document_isolation ON "UploadedDocument";
CREATE POLICY uploaded_document_isolation ON "UploadedDocument"
  USING ("userId" = current_app_user_id())
  WITH CHECK ("userId" = current_app_user_id());

-- BillingCheckoutSession
ALTER TABLE "BillingCheckoutSession" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "BillingCheckoutSession" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS billing_checkout_isolation ON "BillingCheckoutSession";
CREATE POLICY billing_checkout_isolation ON "BillingCheckoutSession"
  USING ("userId" = current_app_user_id())
  WITH CHECK ("userId" = current_app_user_id());

-- ── 4. Tabelas de sistema — sem RLS (dados públicos/compartilhados) ────────────
-- Plan, SiteSetting, RadarOpportunityIndex, RadarSearchCache,
-- CertidaoEmpresa, MunicipioCertidaoLink — leitura pública, escrita só pelo app.
-- Não aplicamos RLS aqui pois não têm coluna userId.
