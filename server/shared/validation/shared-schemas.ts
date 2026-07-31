/**
 * Shared Validation Schemas — Reusable Zod schemas for common patterns.
 *
 * Only schemas used by 2+ modules (frontend + backend) should live here.
 * Route-specific or simple schemas should remain inline.
 *
 * Usage:
 *   import { emailSchema, passwordSchema } from "@/server/shared/validation/shared-schemas";
 */

import { z } from "zod";
import {
  EMAIL_MAX_LENGTH,
  EMAIL_MIN_LENGTH,
  PASSWORD_MIN_LENGTH,
  PASSWORD_MAX_LENGTH,
  NAME_MIN_LENGTH,
  NAME_MAX_LENGTH,
  CNPJ_MIN_LENGTH,
  CNPJ_MAX_LENGTH,
} from "./constraints";
import {
  INVALID_EMAIL,
  EMAIL_REQUIRED,
  PASSWORD_REQUIRED,
  PASSWORD_MIN_HINT,
  PASSWORD_MAX_HINT,
  NAME_REQUIRED,
} from "./messages";
import { isValidCnpj } from "@/lib/cnpj";

/**
 * Email validation — used by login, register, forgot, resend, contact, admin
 */
export const emailSchema = z
  .string()
  .trim()
  .min(EMAIL_MIN_LENGTH, EMAIL_REQUIRED)
  .max(EMAIL_MAX_LENGTH, `Use até ${EMAIL_MAX_LENGTH} caracteres no e-mail.`)
  .email(INVALID_EMAIL);

/**
 * Password validation — used by login, register, reset, change password
 */
export const passwordSchema = z
  .string()
  .min(PASSWORD_MIN_LENGTH, PASSWORD_MIN_HINT)
  .max(PASSWORD_MAX_LENGTH, PASSWORD_MAX_HINT);

/**
 * Name validation — used by register, account profile, admin users
 */
export const nameSchema = z
  .string()
  .trim()
  .min(NAME_MIN_LENGTH, NAME_REQUIRED)
  .max(NAME_MAX_LENGTH, `Use até ${NAME_MAX_LENGTH} caracteres no nome.`);

/**
 * CNPJ validation — used by analysis, proposals, qualification, admin
 */
export const cnpjSchema = z
  .string()
  .trim()
  .min(CNPJ_MIN_LENGTH, "Informe um CNPJ válido.")
  .max(CNPJ_MAX_LENGTH, "Use até 18 caracteres no CNPJ.")
  .refine((value) => isValidCnpj(value), "Informe um CNPJ válido.");

/**
 * Optional CNPJ (for fields that may be empty)
 */
export const optionalCnpjSchema = z
  .string()
  .trim()
  .optional()
  .refine((value) => !value || isValidCnpj(value), "Informe um CNPJ válido.");

/**
 * CNPJ list validation (comma-separated)
 */
export const cnpjListSchema = z
  .string()
  .trim()
  .refine((value) => {
    if (!value) return true;
    const entries = value.split(",").map((c) => c.trim());
    return entries.every((c) => isValidCnpj(c));
  }, "Informe CNPJs válidos separados por vírgula.");

/**
 * Date validation (ISO string)
 */
export const dateStringSchema = z
  .string()
  .trim()
  .refine((value) => !Number.isNaN(new Date(value).getTime()), "Informe uma data válida.");

/**
 * Optional date string
 */
export const optionalDateStringSchema = z
  .string()
  .trim()
  .optional()
  .nullable()
  .refine((value) => value == null || value === "" || !Number.isNaN(new Date(value).getTime()), "Data inválida.");

/**
 * Short text (max 240 chars)
 */
export const shortTextSchema = z
  .string()
  .trim()
  .max(240, "Use até 240 caracteres.");

/**
 * Medium text (max 1000 chars)
 */
export const mediumTextSchema = z
  .string()
  .trim()
  .max(1000, "Use até 1.000 caracteres.");

/**
 * Long text (max 10000 chars)
 */
export const longTextSchema = z
  .string()
  .trim()
  .max(10000, "Use até 10.000 caracteres.");

/**
 * URL validation
 */
export const urlSchema = z
  .string()
  .trim()
  .url("URL inválida.")
  .max(2000, "URL muito longa.");

/**
 * Optional URL
 */
export const optionalUrlSchema = z
  .string()
  .trim()
  .optional()
  .nullable()
  .refine((value) => !value || z.string().url().safeParse(value).success, "URL inválida.");

/**
 * Positive integer
 */
export const positiveIntSchema = z
  .number()
  .int("Deve ser um número inteiro.")
  .positive("Deve ser um número positivo.");

/**
 * Non-negative integer
 */
export const nonNegativeIntSchema = z
  .number()
  .int("Deve ser um número inteiro.")
  .min(0, "Deve ser um número não negativo.");

/**
 * Money in cents (non-negative)
 */
export const moneyCentsSchema = z
  .number()
  .int("Valor deve ser em centavos (inteiro).")
  .min(0, "Valor não pode ser negativo.");
