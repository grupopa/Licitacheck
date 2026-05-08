-- Migration 008: AI Lab per-user API key
--
-- Stores the AI Lab API key provisioned for each LicitaCheck user. The key is
-- used only server-side when calling the external AI Lab service.

ALTER TABLE "User"
  ADD COLUMN IF NOT EXISTS "aiLabApiKey" TEXT;
