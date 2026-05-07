-- Migration 006: Add POSTPONED and SUSPENDED to OpportunityAgendaStatus enum
-- These values support the "Adiado" (with new date) and "Suspenso" actions on agenda cards.

ALTER TYPE "OpportunityAgendaStatus" ADD VALUE IF NOT EXISTS 'POSTPONED';
ALTER TYPE "OpportunityAgendaStatus" ADD VALUE IF NOT EXISTS 'SUSPENDED';
