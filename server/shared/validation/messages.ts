/**
 * Validation Messages — Centralized error messages for all schemas.
 *
 * All user-facing validation messages should be defined here
 * to ensure consistency and enable future i18n support.
 *
 * Usage:
 *   import { INVALID_EMAIL, REQUIRED_FIELD } from "@/server/shared/validation/messages";
 */

// ─── Auth Messages ───────────────────────────────────────────────────────────

export const INVALID_EMAIL = "Informe um e-mail válido.";
export const EMAIL_REQUIRED = "Informe seu e-mail.";
export const PASSWORD_REQUIRED = "Informe sua senha.";
export const PASSWORD_MIN_HINT = "Use pelo menos 8 caracteres na senha.";
export const PASSWORD_MAX_HINT = "Use até 120 caracteres na senha.";
export const PASSWORD_MISMATCH = "As senhas não coincidem.";
export const PASSWORD_POLICY_HINT = "A senha deve ter pelo menos 8 caracteres, incluindo maiúscula, minúscula e número.";

export const NAME_REQUIRED = "Informe seu nome.";
export const TOKEN_INVALID = "Token de recuperação inválido.";

export const CURRENT_PASSWORD_REQUIRED = "Informe sua senha atual.";
export const NEW_PASSWORD_REQUIRED = "Informe a nova senha.";

// ─── Business Messages ───────────────────────────────────────────────────────

export const INVALID_CNPJ = "Informe um CNPJ válido.";
export const CNPJ_REQUIRED = "Informe o CNPJ.";

export const COMPANY_NAME_REQUIRED = "Informe a razão social.";
export const ADDRESS_REQUIRED = "Informe o endereço.";
export const PHONE_REQUIRED = "Informe o telefone.";

// ─── Analysis Messages ───────────────────────────────────────────────────────

export const CASE_NAME_REQUIRED = "Informe um nome para o caso.";
export const CASE_NAME_TOO_SHORT = "O nome do caso deve ter pelo menos 3 caracteres.";

export const AGENCY_REQUIRED = "Informe o órgão.";
export const AGENCY_TOO_SHORT = "O nome do órgão deve ter pelo menos 3 caracteres.";

export const EDITAL_NUMBER_REQUIRED = "Informe o número do edital.";
export const EDITAL_NUMBER_TOO_SHORT = "O número do edital deve ter pelo menos 2 caracteres.";

export const SESSION_DATE_REQUIRED = "Informe a data da sessão.";
export const SESSION_DATE_INVALID = "Informe uma data de sessão válida.";

export const COMPETITOR_CNPJ_REQUIRED = "Informe o CNPJ do concorrente.";

export const NOTES_TOO_LONG = "Use até 4.000 caracteres nas observações.";

// ─── General Messages ────────────────────────────────────────────────────────

export const REQUIRED_FIELD = "Este campo é obrigatório.";
export const INVALID_FORMAT = "Formato inválido.";
export const VALUE_TOO_SHORT = "Valor muito curto.";
export const VALUE_TOO_LONG = "Valor muito longo.";
export const INVALID_DATE = "Data inválida.";
export const INVALID_URL = "URL inválida.";
export const INVALID_NUMBER = "Número inválido.";
