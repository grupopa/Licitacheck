-- Adds the user preference used by agenda reminder queries.
-- Safe to rerun.
ALTER TABLE "UserBusinessProfile"
  ADD COLUMN IF NOT EXISTS "agendaReminderEnabled" BOOLEAN NOT NULL DEFAULT true;
