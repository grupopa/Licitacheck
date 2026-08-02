/**
 * Validation Constraints — Centralized limits for all schemas.
 *
 * All length limits, numeric ranges, and format constraints
 * should be defined here to ensure consistency across the application.
 *
 * Usage:
 *   import { EMAIL_MAX_LENGTH, NAME_MAX_LENGTH } from "@/server/shared/validation/constraints";
 */

// ─── Auth ────────────────────────────────────────────────────────────────────

export const EMAIL_MIN_LENGTH = 1;
export const EMAIL_MAX_LENGTH = 180; // padronizado (era 160 em login, 180 em register)

export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 120;

export const NAME_MIN_LENGTH = 1;
export const NAME_MAX_LENGTH = 180;

export const PHONE_MIN_LENGTH = 6;
export const PHONE_MAX_LENGTH = 40;

export const TOKEN_MIN_LENGTH = 32;

// ─── Business ────────────────────────────────────────────────────────────────

export const CNPJ_MIN_LENGTH = 14;
export const CNPJ_MAX_LENGTH = 18;

export const COMPANY_NAME_MAX_LENGTH = 180;

export const ADDRESS_MIN_LENGTH = 5;
export const ADDRESS_MAX_LENGTH = 320;

export const JOB_TITLE_MAX_LENGTH = 120;

// ─── Analysis ────────────────────────────────────────────────────────────────

export const CASE_NAME_MIN_LENGTH = 3;
export const CASE_NAME_MAX_LENGTH = 160;

export const AGENCY_MIN_LENGTH = 3;
export const AGENCY_MAX_LENGTH = 160;

export const EDITAL_NUMBER_MIN_LENGTH = 2;
export const EDITAL_NUMBER_MAX_LENGTH = 60;

export const NOTES_MAX_LENGTH = 4000;

// ─── Proposals ───────────────────────────────────────────────────────────────

export const PROPOSAL_TEXT_MAX_LENGTH = 10000;
export const PROPOSAL_SHORT_MAX_LENGTH = 240;
export const PROPOSAL_FIELD_MAX_LENGTH = 500;

// ─── Radar ───────────────────────────────────────────────────────────────────

export const SEARCH_QUERY_MAX_LENGTH = 200;
export const KEYWORD_MAX_LENGTH = 120;
export const KEYWORD_MIN_LENGTH = 2;

// ─── Admin ───────────────────────────────────────────────────────────────────

export const ADMIN_NAME_MAX_LENGTH = 160;
export const ADMIN_DESCRIPTION_MAX_LENGTH = 500;
export const ADMIN_SLUG_MAX_LENGTH = 120;

// ─── General ─────────────────────────────────────────────────────────────────

export const SHORT_TEXT_MAX_LENGTH = 240;
export const MEDIUM_TEXT_MAX_LENGTH = 1000;
export const LONG_TEXT_MAX_LENGTH = 10000;

export const URL_MAX_LENGTH = 2000;
