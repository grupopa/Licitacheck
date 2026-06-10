-- Migration: Drop aiLabApiKey column from User table
-- This column was used for AI Lab integration which is being re-implemented

ALTER TABLE "User" DROP COLUMN IF EXISTS "aiLabApiKey";
