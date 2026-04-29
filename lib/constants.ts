export const APP_NAME = process.env.NEXT_PUBLIC_APP_NAME || "LicitaCheck";
export const DEFAULT_USER_ID = "demo-user";
export const DEFAULT_DASHBOARD_PATH = "/dashboard";

export const PLAN_KEY_LABELS = {
  FREE_TRIAL: "Teste grátis 7 dias",
  STARTER: "Essencial",
  PRO: "Profissional",
  ENTERPRISE: "Empresa"
} as const;

export type AppPlanKey = keyof typeof PLAN_KEY_LABELS;

export const PLAN_LINKED_CNPJ_LIMITS: Record<AppPlanKey, number> = {
  FREE_TRIAL: 1,
  STARTER: 1,
  PRO: 1,
  ENTERPRISE: 2
};

export const MAX_SELF_SERVICE_LINKED_CNPJS = 2;

export function getPlanLinkedCnpjLimit(planKey: string | null | undefined) {
  if (!planKey) {
    return PLAN_LINKED_CNPJ_LIMITS.FREE_TRIAL;
  }

  if (planKey in PLAN_LINKED_CNPJ_LIMITS) {
    return PLAN_LINKED_CNPJ_LIMITS[planKey as AppPlanKey];
  }

  return PLAN_LINKED_CNPJ_LIMITS.FREE_TRIAL;
}

export function getPlanAdditionalCnpjLimit(planKey: string | null | undefined) {
  return Math.max(0, getPlanLinkedCnpjLimit(planKey) - 1);
}

export function getPlanKeyLabel(planKey: string | null | undefined) {
  if (!planKey) {
    return PLAN_KEY_LABELS.FREE_TRIAL;
  }

  if (planKey in PLAN_KEY_LABELS) {
    return PLAN_KEY_LABELS[planKey as AppPlanKey];
  }

  return PLAN_KEY_LABELS.FREE_TRIAL;
}

export const USER_ROLE_LABELS = {
  ADMIN: "Administrador",
  CUSTOMER: "Cliente"
} as const;

export const REQUIREMENT_CATEGORY_LABELS = {
  HABILITACAO_JURIDICA: "Habilitação jurídica",
  REGULARIDADE_FISCAL_TRABALHISTA: "Regularidade fiscal e trabalhista",
  QUALIFICACAO_ECONOMICO_FINANCEIRA: "Qualificação econômico-financeira",
  QUALIFICACAO_TECNICA: "Qualificação técnica",
  DECLARACOES: "Declarações",
  OUTROS: "Outros"
} as const;

export const DOCUMENT_CATEGORY_LABELS = {
  CARTAO_CNPJ: "Cartão CNPJ / cadastro empresarial",
  CERTIDAO_FEDERAL: "Certidão federal",
  CERTIDAO_ESTADUAL: "Certidão estadual",
  CERTIDAO_MUNICIPAL: "Certidão municipal",
  FGTS: "FGTS",
  CNDT: "CNDT",
  FALENCIA_CONCORDATA: "Falência / concordata",
  ATESTADO_CAPACIDADE_TECNICA: "Atestado de capacidade técnica",
  DECLARACAO: "Declaração",
  CONTRATO_SOCIAL: "Contrato social",
  BALANCO_PATRIMONIAL: "Balanço patrimonial",
  EDITAL: "Edital",
  TERMO_REFERENCIA: "Termo de referência",
  PROPOSTA_CATALOGO: "Proposta / catálogo",
  UNKNOWN: "Não identificado"
} as const;
