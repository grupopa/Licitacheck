import { z } from "zod";

import { isValidCnpj } from "@/lib/cnpj";
import {
  getPasswordPolicyIssues,
  PASSWORD_POLICY_HINT
} from "@/lib/security/password-policy";

export const newAnalysisSchema = z.object({
  caseName: z
    .string()
    .trim()
    .min(3, "Informe um nome para o caso.")
    .max(160, "Use atÃ© 160 caracteres no nome do caso."),
  agency: z
    .string()
    .trim()
    .min(3, "Informe o Ã³rgÃ£o.")
    .max(160, "Use atÃ© 160 caracteres no nome do Ã³rgÃ£o."),
  editalNumber: z
    .string()
    .trim()
    .min(2, "Informe o nÃºmero do edital.")
    .max(60, "Use atÃ© 60 caracteres no nÃºmero do edital."),
  sessionDate: z
    .string()
    .trim()
    .min(1, "Informe a data da sessÃ£o.")
    .refine(
      (value) => !Number.isNaN(new Date(value).getTime()),
      "Informe uma data de sessÃ£o vÃ¡lida."
    ),
  competitorCnpj: z
    .string()
    .trim()
    .refine((value) => isValidCnpj(value), "Informe um CNPJ vÃ¡lido."),
  notes: z
    .string()
    .trim()
    .max(4000, "Use atÃ© 4.000 caracteres nas observaÃ§Ãµes.")
    .optional()
    .or(z.literal(""))
});

export const newOpportunityAnalysisSchema = z.object({
  caseName: z
    .string()
    .trim()
    .min(3, "Informe um nome para a oportunidade.")
    .max(160, "Use atÃ© 160 caracteres no nome do caso."),
  agency: z
    .string()
    .trim()
    .min(3, "Informe o Ã³rgÃ£o.")
    .max(160, "Use atÃ© 160 caracteres no nome do Ã³rgÃ£o."),
  editalNumber: z
    .string()
    .trim()
    .min(2, "Informe o nÃºmero do edital.")
    .max(60, "Use atÃ© 60 caracteres no nÃºmero do edital."),
  sessionDate: z
    .string()
    .trim()
    .min(1, "Informe a data da sessÃ£o.")
    .refine(
      (value) => !Number.isNaN(new Date(value).getTime()),
      "Informe uma data de sessÃ£o vÃ¡lida."
    ),
  notes: z
    .string()
    .trim()
    .max(4000, "Use atÃ© 4.000 caracteres nas observaÃ§Ãµes.")
    .optional()
    .or(z.literal(""))
});

export const opportunityQuickIntakeSchema = z.object({
  caseName: z
    .string()
    .trim()
    .max(160, "Use atÃ© 160 caracteres no nome do caso.")
    .optional()
    .or(z.literal("")),
  agency: z
    .string()
    .trim()
    .max(160, "Use atÃ© 160 caracteres no nome do Ã³rgÃ£o.")
    .optional()
    .or(z.literal("")),
  editalNumber: z
    .string()
    .trim()
    .max(60, "Use atÃ© 60 caracteres no nÃºmero do edital.")
    .optional()
    .or(z.literal("")),
  sessionDate: z
    .string()
    .trim()
    .refine(
      (value) => value.length === 0 || !Number.isNaN(new Date(value).getTime()),
      "Informe uma data de sessÃ£o vÃ¡lida."
    )
    .optional()
    .or(z.literal("")),
  notes: z
    .string()
    .trim()
    .max(4000, "Use atÃ© 4.000 caracteres nas observaÃ§Ãµes.")
    .optional()
    .or(z.literal(""))
});

export const loginSchema = z.object({
  email: z.string().trim().email("Informe um e-mail vÃ¡lido."),
  password: z.string().min(1, "Informe sua senha.")
});

export const registerSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(3, "Informe seu nome.")
      .max(120, "Use atÃ© 120 caracteres no nome."),
    email: z.string().trim().email("Informe um e-mail vÃ¡lido."),
    password: z
      .string()
      .min(12, PASSWORD_POLICY_HINT)
      .max(120, "Use atÃ© 120 caracteres na senha.")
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
  });

export const resendVerificationSchema = z.object({
  email: z.string().trim().email("Informe um e-mail vÃ¡lido.")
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
  marketingHighlights: z.array(z.string().trim().min(3).max(180)).min(3).max(8)
});

export const adminUpdateUserSchema = z.object({
  role: z.enum(["ADMIN", "CUSTOMER"]),
  planKey: z.enum(["FREE_TRIAL", "STARTER", "PRO", "ENTERPRISE"])
});

export const accountProfileSchema = z.object({
  name: z.string().trim().min(3, "Informe o nome do responsÃ¡vel.").max(120),
  email: z.string().trim().email("Informe um e-mail de acesso vÃ¡lido."),
  phone: z.string().trim().max(40, "Use atÃ© 40 caracteres no telefone.").optional().or(z.literal("")),
  companyName: z
    .string()
    .trim()
    .max(160, "Use atÃ© 160 caracteres no nome da empresa.")
    .optional()
    .or(z.literal("")),
  jobTitle: z
    .string()
    .trim()
    .max(120, "Use atÃ© 120 caracteres no cargo.")
    .optional()
    .or(z.literal("")),
  billingEmail: z
    .string()
    .trim()
    .email("Informe um e-mail de faturamento vÃ¡lido.")
    .optional()
    .or(z.literal("")),
  billingDocument: z
    .string()
    .trim()
    .max(32, "Use atÃ© 32 caracteres no documento de faturamento.")
    .optional()
    .or(z.literal("")),
  billingAddress: z
    .string()
    .trim()
    .max(240, "Use atÃ© 240 caracteres nas observaÃ§Ãµes de faturamento.")
    .optional()
    .or(z.literal("")),
  businessCnpj: z
    .string()
    .trim()
    .optional()
    .or(z.literal(""))
    .refine((value) => !value || isValidCnpj(value), "Informe um CNPJ vÃ¡lido."),
  opportunityDigestEnabled: z.boolean().default(false),
  opportunityDigestEmail: z
    .string()
    .trim()
    .email("Informe um e-mail vÃ¡lido para o digest.")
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
    .min(3, "Informe um tÃ­tulo para o requisito.")
    .max(220, "Use atÃ© 220 caracteres no tÃ­tulo."),
  description: z
    .string()
    .trim()
    .min(3, "Informe uma descriÃ§Ã£o para o requisito.")
    .max(4000, "Use atÃ© 4.000 caracteres na descriÃ§Ã£o."),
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
    .regex(/^[A-Z]{2}$/, "UF invÃ¡lida.")
    .optional(),
  ufs: z
    .array(
      z
        .string()
        .trim()
        .toUpperCase()
        .regex(/^[A-Z]{2}$/, "UF invÃ¡lida.")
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
        .regex(/^[A-Z]{2}$/, "UF invÃ¡lida.")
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
    .min(8, "Informe um nÃºmero de controle PNCP vÃ¡lido.")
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

export const notificationsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(200).default(1),
  pageSize: z.coerce.number().int().min(5).max(50).default(20)
});

