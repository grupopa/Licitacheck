import { z } from "zod";

import { isValidCnpj } from "@/lib/cnpj";
import { OPPORTUNITY_PIPELINE_STAGES } from "@/lib/opportunity-pipeline";
import {
  getPasswordPolicyIssues,
  PASSWORD_POLICY_HINT
} from "@/lib/security/password-policy";

export const newAnalysisSchema = z.object({
  caseName: z
    .string()
    .trim()
    .min(3, "Informe um nome para o caso.")
    .max(160, "Use até 160 caracteres no nome do caso."),
  agency: z
    .string()
    .trim()
    .min(3, "Informe o órgão.")
    .max(160, "Use até 160 caracteres no nome do órgão."),
  editalNumber: z
    .string()
    .trim()
    .min(2, "Informe o número do edital.")
    .max(60, "Use até 60 caracteres no número do edital."),
  sessionDate: z
    .string()
    .trim()
    .min(1, "Informe a data da sessão.")
    .refine(
      (value) => !Number.isNaN(new Date(value).getTime()),
      "Informe uma data de sessão válida."
    ),
  competitorCnpj: z
    .string()
    .trim()
    .refine((value) => isValidCnpj(value), "Informe um CNPJ válido."),
  notes: z
    .string()
    .trim()
    .max(4000, "Use até 4.000 caracteres nas observações.")
    .optional()
    .or(z.literal(""))
});

export const newOpportunityAnalysisSchema = z.object({
  caseName: z
    .string()
    .trim()
    .min(3, "Informe um nome para a oportunidade.")
    .max(160, "Use até 160 caracteres no nome do caso."),
  agency: z
    .string()
    .trim()
    .min(3, "Informe o órgão.")
    .max(160, "Use até 160 caracteres no nome do órgão."),
  editalNumber: z
    .string()
    .trim()
    .min(2, "Informe o número do edital.")
    .max(60, "Use até 60 caracteres no número do edital."),
  sessionDate: z
    .string()
    .trim()
    .min(1, "Informe a data da sessão.")
    .refine(
      (value) => !Number.isNaN(new Date(value).getTime()),
      "Informe uma data de sessão válida."
    ),
  notes: z
    .string()
    .trim()
    .max(4000, "Use até 4.000 caracteres nas observações.")
    .optional()
    .or(z.literal(""))
});

export const opportunityPipelineStageSchema = z.enum(OPPORTUNITY_PIPELINE_STAGES);

export const updateOpportunityPipelineStageSchema = z.object({
  stage: opportunityPipelineStageSchema
});

export const opportunityQuickIntakeSchema = z.object({
  caseName: z
    .string()
    .trim()
    .max(160, "Use até 160 caracteres no nome do caso.")
    .optional()
    .or(z.literal("")),
  agency: z
    .string()
    .trim()
    .max(160, "Use até 160 caracteres no nome do órgão.")
    .optional()
    .or(z.literal("")),
  editalNumber: z
    .string()
    .trim()
    .max(60, "Use até 60 caracteres no número do edital.")
    .optional()
    .or(z.literal("")),
  sessionDate: z
    .string()
    .trim()
    .refine(
      (value) => value.length === 0 || !Number.isNaN(new Date(value).getTime()),
      "Informe uma data de sessão válida."
    )
    .optional()
    .or(z.literal("")),
  notes: z
    .string()
    .trim()
    .max(4000, "Use até 4.000 caracteres nas observações.")
    .optional()
    .or(z.literal(""))
});

export const loginSchema = z.object({
  email: z.string().trim().email("Informe um e-mail válido."),
  password: z.string().min(1, "Informe sua senha.")
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email("Informe um e-mail valido.")
});

export const resetPasswordSchema = z.object({
  token: z.string().trim().min(32, "Token de recuperacao invalido."),
  password: z
    .string()
    .min(12, PASSWORD_POLICY_HINT)
    .max(120, "Use ate 120 caracteres na senha.")
});
export const registerSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(3, "Informe seu nome.")
      .max(120, "Use até 120 caracteres no nome."),
    companyName: z
      .string()
      .trim()
      .min(2, "Informe o nome da empresa.")
      .max(160, "Use até 160 caracteres no nome da empresa."),
    businessCnpj: z
      .string()
      .trim()
      .min(14, "Informe um CNPJ válido.")
      .max(18, "Informe um CNPJ válido.")
      .refine((value) => isValidCnpj(value), "Informe um CNPJ válido."),
    email: z.string().trim().email("Informe um e-mail válido."),
    password: z
      .string()
      .min(12, PASSWORD_POLICY_HINT)
      .max(120, "Use até 120 caracteres na senha."),
    acceptTerms: z.boolean().default(false),
    acceptPrivacyPolicy: z.boolean().default(false),
    marketingEmailConsent: z.boolean().default(false),
    radarPersonalizationConsent: z.boolean().default(false)
  })
  .superRefine((data, context) => {
    const issues = getPasswordPolicyIssues(data.password, {
      email: data.email,
      name: data.name
    });

    for (const issue of issues) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["password"],
        message: issue
      });
    }

    if (!data.acceptTerms) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["acceptTerms"],
        message: "Voce precisa aceitar os Termos de Uso."
      });
    }

    if (!data.acceptPrivacyPolicy) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["acceptPrivacyPolicy"],
        message: "Voce precisa aceitar a Politica de Privacidade."
      });
    }
  });

export const resendVerificationSchema = z.object({
  email: z.string().trim().email("Informe um e-mail válido.")
});

export const updatePlanSchema = z.object({
  planKey: z.enum(["FREE_TRIAL", "STARTER", "PRO", "ENTERPRISE"])
});

export const adminUpdatePlanSchema = z.object({
  id: z.string().trim().min(1),
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().min(3).max(400),
  priceMonthlyCents: z.coerce.number().int().min(0).max(10000000),
  analysesPerMonth: z.coerce.number().int().min(1).max(100000),
  aiEnabled: z.boolean(),
  exportEnabled: z.boolean(),
  prioritySupport: z.boolean(),
  teamSeats: z.coerce.number().int().min(1).max(1000),
  displayOrder: z.coerce.number().int().min(0).max(100),
  isActive: z.boolean()
});

export const adminUpdateSiteSettingsSchema = z.object({
  marketingHeroTitle: z.string().trim().min(3).max(160),
  marketingHeroSubtitle: z.string().trim().min(10).max(600),
  pricingFootnote: z.string().trim().min(10).max(400),
  marketingHighlights: z.array(z.string().trim().min(3).max(180)).min(3).max(8),
  aiProvider: z.enum(["ollama", "gemini", "groq"])
});

export const adminUpdateUserSchema = z.object({
  role: z.enum(["ADMIN", "CUSTOMER"]),
  planKey: z.enum(["FREE_TRIAL", "STARTER", "PRO", "ENTERPRISE"])
});

export const accountProfileSchema = z.object({
  name: z.string().trim().min(3, "Informe o nome do responsável.").max(120),
  email: z.string().trim().email("Informe um e-mail de acesso válido."),
  phone: z.string().trim().max(40, "Use até 40 caracteres no telefone.").optional().or(z.literal("")),
  companyName: z
    .string()
    .trim()
    .max(160, "Use até 160 caracteres no nome da empresa.")
    .optional()
    .or(z.literal("")),
  jobTitle: z
    .string()
    .trim()
    .max(120, "Use até 120 caracteres no cargo.")
    .optional()
    .or(z.literal("")),
  billingEmail: z
    .string()
    .trim()
    .email("Informe um e-mail de faturamento válido.")
    .optional()
    .or(z.literal("")),
  billingDocument: z
    .string()
    .trim()
    .max(32, "Use até 32 caracteres no documento de faturamento.")
    .optional()
    .or(z.literal("")),
  billingAddress: z
    .string()
    .trim()
    .max(240, "Use até 240 caracteres nas observações de faturamento.")
    .optional()
    .or(z.literal("")),
  businessCnpj: z
    .string()
    .trim()
    .optional()
    .or(z.literal(""))
    .refine((value) => !value || isValidCnpj(value), "Informe um CNPJ válido."),
  opportunityDigestEnabled: z.boolean().default(false),
  opportunityDigestEmail: z
    .string()
    .trim()
    .email("Informe um e-mail válido para o digest.")
    .optional()
    .or(z.literal(""))
});

export const uploadDocumentSchema = z.object({
  bucket: z.enum(["EDITAL", "TERMO_REFERENCIA", "QUALIFICACAO", "PROPOSTA_CATALOGO"])
});

export const updateDocumentSchema = z.object({
  category: z.enum([
    "CARTAO_CNPJ",
    "CERTIDAO_FEDERAL",
    "CERTIDAO_ESTADUAL",
    "CERTIDAO_MUNICIPAL",
    "FGTS",
    "CNDT",
    "FALENCIA_CONCORDATA",
    "ATESTADO_CAPACIDADE_TECNICA",
    "DECLARACAO",
    "CONTRATO_SOCIAL",
    "BALANCO_PATRIMONIAL",
    "EDITAL",
    "TERMO_REFERENCIA",
    "PROPOSTA_CATALOGO",
    "UNKNOWN"
  ])
});

export const updateRequirementSchema = z.object({
  title: z
    .string()
    .trim()
    .min(3, "Informe um título para o requisito.")
    .max(220, "Use até 220 caracteres no título."),
  description: z
    .string()
    .trim()
    .min(3, "Informe uma descrição para o requisito.")
    .max(4000, "Use até 4.000 caracteres na descrição."),
  category: z.enum([
    "HABILITACAO_JURIDICA",
    "REGULARIDADE_FISCAL_TRABALHISTA",
    "QUALIFICACAO_ECONOMICO_FINANCEIRA",
    "QUALIFICACAO_TECNICA",
    "DECLARACOES",
    "OUTROS"
  ]),
  isRequired: z.boolean().default(true)
});

export const radarSearchSchema = z.object({
  query: z.string().trim().max(200).optional(),
  uf: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2}$/, "UF inválida.")
    .optional(),
  ufs: z
    .array(
      z
        .string()
        .trim()
        .toUpperCase()
        .regex(/^[A-Z]{2}$/, "UF inválida.")
    )
    .max(27)
    .optional(),
  city: z.string().trim().max(120).optional(),
  modality: z.string().trim().max(120).optional(),
  modalities: z.array(z.string().trim().min(2).max(120)).max(20).optional(),
  codigoModoDisputa: z.coerce.number().int().min(1).max(6).optional(),
  cnpj: z.string().trim().min(14).max(18).optional(),
  codigoUnidadeAdministrativa: z.string().trim().min(1).max(30).optional(),
  idUsuario: z.coerce.number().int().min(1).optional(),
  somenteAbertas: z.boolean().default(true),
  daysBack: z.coerce.number().int().min(1).max(365).default(365),
  page: z.coerce.number().int().min(1).max(100).default(1),
  pageSize: z.coerce.number().int().min(6).max(60).default(12)
});

export const radarPreferencesSchema = z.object({
  keywords: z.string().trim().max(220).optional().or(z.literal("")),
  ufs: z
    .array(
      z
        .string()
        .trim()
        .toUpperCase()
        .regex(/^[A-Z]{2}$/, "UF inválida.")
    )
    .max(27),
  modalities: z.array(z.string().trim().min(2).max(120)).max(20),
  city: z.string().trim().max(120).optional().or(z.literal("")),
  daysBack: z.coerce.number().int().min(1).max(365).default(365)
});

export const radarImportSchema = z.object({
  numeroControlePncp: z
    .string()
    .trim()
    .min(8, "Informe um número de controle PNCP válido.")
    .max(80),
  notes: z.string().trim().max(1500).optional()
});

export const analysisAssistantPromptSchema = z.object({
  question: z
    .string()
    .trim()
    .min(8, "Descreva melhor a pergunta para gerar uma resposta util.")
    .max(2400, "Use no maximo 2.400 caracteres na pergunta."),
  mode: z.enum(["checklist", "proposal"]).optional().default("checklist")
});

export const chatSessionCreateSchema = z.object({
  title: z
    .string()
    .trim()
    .max(120, "Use no maximo 120 caracteres no titulo da sessao.")
    .optional()
    .or(z.literal(""))
});

export const chatSessionsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(30)
});

export const chatMessagesQuerySchema = z.object({
  sessionId: z
    .string()
    .trim()
    .min(1, "Informe a sessao de chat.")
    .max(100, "Sessao de chat invalida."),
  limit: z.coerce.number().int().min(1).max(200).default(100)
});

export const chatSendMessageSchema = z.object({
  sessionId: z.string().trim().max(100).optional().or(z.literal("")),
  mode: z
    .enum([
      "general",
      "summary",
      "participation_decision",
      "decision",
      "checklist",
      "risks",
      "qualification_analysis",
      "competitor_analysis",
      "appeal_analysis",
      "draft_generation"
    ])
    .optional()
    .default("general"),
  message: z
    .string()
    .trim()
    .min(4, "Digite uma pergunta com pelo menos 4 caracteres.")
    .max(4000, "Use no maximo 4.000 caracteres na pergunta.")
});

export const notificationsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(200).default(1),
  pageSize: z.coerce.number().int().min(5).max(50).default(20)
});

export const accountPrivacyPreferencesSchema = z.object({
  marketingEmail: z.boolean().default(false),
  radarPersonalization: z.boolean().default(false),
  acceptRequired: z.boolean().optional().default(false)
});

export const dataSubjectRequestCreateSchema = z.object({
  type: z.enum([
    "ACCESS",
    "CORRECTION",
    "DELETION",
    "PORTABILITY",
    "CONSENT_REVOCATION",
    "OPPOSITION",
    "INCIDENT_INFORMATION",
    "OTHER"
  ]),
  requestText: z
    .string()
    .trim()
    .min(12, "Descreva a solicitacao com no minimo 12 caracteres.")
    .max(2400, "Use no maximo 2.400 caracteres na solicitacao.")
});

export const adminDataSubjectRequestQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(500).default(1),
  pageSize: z.coerce.number().int().min(10).max(100).default(20),
  status: z
    .enum(["OPEN", "IN_REVIEW", "IN_PROGRESS", "COMPLETED", "REJECTED", "CANCELED"])
    .optional()
});

export const adminUpdateDataSubjectRequestSchema = z.object({
  status: z.enum(["OPEN", "IN_REVIEW", "IN_PROGRESS", "COMPLETED", "REJECTED", "CANCELED"]),
  responseText: z.string().trim().max(4000).optional().or(z.literal(""))
});

export const adminCreatePrivacyIncidentSchema = z.object({
  title: z.string().trim().min(3).max(180),
  description: z.string().trim().max(5000).optional().or(z.literal("")),
  severity: z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]),
  affectedSubjectsEstimate: z.coerce.number().int().min(0).max(100000000).optional(),
  affectedDataCategories: z.array(z.string().trim().min(2).max(80)).max(20).optional().default([])
});

export const adminUpdatePrivacyIncidentSchema = z.object({
  status: z.enum(["OPEN", "INVESTIGATING", "NOTIFIED", "CLOSED"]),
  description: z.string().trim().max(5000).optional().or(z.literal(""))
});



