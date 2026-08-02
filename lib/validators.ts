import { z } from "zod";

import { ADMIN_PERMISSION_VALUES } from "@/lib/admin-permissions";
import { isValidCnpj } from "@/lib/cnpj";
import { parseCnpjListInput } from "@/lib/cnpj-list";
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
    .min(3, "Informe um nome para a licitacao.")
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

const proposalTextField = z.string().trim().max(10000).optional().or(z.literal(""));
const proposalShortField = z.string().trim().max(240).optional().nullable().or(z.literal(""));
const proposalOptionalDate = z
  .string()
  .trim()
  .refine((value) => value.length === 0 || !Number.isNaN(new Date(value).getTime()), "Data inválida.")
  .optional()
  .nullable()
  .or(z.literal(""));

export const proposalProfileSchema = z.object({
  legalName: z.string().trim().min(2, "Informe a razão social.").max(180),
  cnpj: z.string().trim().min(14, "Informe um CNPJ válido.").max(18),
  address: z.string().trim().min(5, "Informe o endereço.").max(320),
  phone: z.string().trim().min(6, "Informe o telefone.").max(40),
  email: z.string().trim().email("Informe um e-mail válido.").max(180),
  responsibleName: z.string().trim().min(2, "Informe o responsável.").max(140),
  stateRegistration: proposalShortField,
  responsibleCpf: proposalShortField,
  responsibleRg: proposalShortField,
  responsibleRole: proposalShortField,
  bankDetails: proposalTextField,
  bankName: proposalShortField,
  bankCode: proposalShortField,
  bankAgency: proposalShortField,
  bankAccount: proposalShortField,
  pixKey: proposalShortField,
  simplesNational: z.boolean().optional().nullable(),
  icmsHighlight: z.boolean().optional().nullable(),
  defaultValidity: z.string().trim().min(2, "Informe a validade padrão.").max(240),
  defaultDeliveryDeadline: z.string().trim().min(2, "Informe o prazo de entrega padrão.").max(240),
  defaultWarranty: z.string().trim().min(2, "Informe a garantia padrão.").max(240),
  defaultPaymentTerms: z.string().trim().min(2, "Informe as condições de pagamento.").max(400),
  logoUrl: z.string().trim().max(2_000_000).optional().or(z.literal(""))
});

export const proposalItemSchema = z.object({
  id: z.string().trim().optional(),
  sourceItemId: z.string().trim().optional().nullable(),
  itemNumber: z.string().trim().max(120).optional().or(z.literal("")),
  description: z.string().trim().min(2, "Informe a descrição do item."),
  originalDescription: z.string().trim().optional().nullable().or(z.literal("")),
  unit: z.string().trim().max(120).optional().or(z.literal("")),
  quantity: z.coerce.number().min(0).max(1_000_000_000).default(1),
  brand: z.string().trim().max(120).optional().or(z.literal("")),
  model: z.string().trim().max(160).optional().or(z.literal("")),
  unitPrice: z.coerce.number().int().min(0).max(10_000_000_000).default(0),
  totalPrice: z.coerce.number().int().min(0).max(100_000_000_000).default(0),
  technicalNotes: proposalTextField,
  technicalComplement: proposalTextField,
  isService: z.boolean().default(false)
});

export const proposalSaveSchema = z.object({
  proposalId: z.string().trim().optional().nullable(),
  variantName: z.string().trim().max(80).optional().nullable().or(z.literal("")),
  strategyNotes: z.string().trim().max(2000).optional().nullable().or(z.literal("")),
  editalCompatibilityMode: z.boolean().default(false),
  template: z.literal("COMPLETE").default("COMPLETE"),
  proposalDate: proposalOptionalDate,
  biddingIdentityLabel: proposalShortField,
  biddingModality: proposalShortField,
  buyingUnit: proposalShortField,
  location: proposalShortField,
  pncpControlNumber: proposalShortField,
  administrativeProcess: proposalShortField,
  proposalDeadline: proposalOptionalDate,
  disputeMode: proposalShortField,
  priceRegistration: z.boolean().optional().nullable(),
  estimatedValue: z.coerce.number().int().min(0).max(100_000_000_000).optional().nullable(),
  freight: proposalShortField,
  deliveryLocation: proposalShortField,
  contractContact: proposalShortField,
  customDeclarations: z.array(z.string().trim().max(800)).max(12).optional().default([]),
  simplesNational: z.boolean().optional().nullable(),
  icmsHighlight: z.boolean().optional().nullable(),
  validity: z.string().trim().min(1).max(240),
  deliveryDeadline: z.string().trim().min(1).max(240),
  warranty: z.string().trim().min(1).max(240),
  paymentTerms: z.string().trim().min(1).max(400),
  observations: proposalTextField,
  items: z.array(proposalItemSchema).max(200).default([])
});

export const proposalDuplicateSchema = z.object({
  proposalId: z.string().trim().optional().nullable(),
  variantName: z
    .enum(["Agressiva", "Segura", "Marca alternativa", "Personalizada"])
    .or(z.string().trim().min(2).max(80)),
  strategyNotes: z.string().trim().max(2000).optional().nullable().or(z.literal("")),
  draft: proposalSaveSchema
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
  email: z.string().trim().email("Informe um e-mail válido.")
});

export const resetPasswordSchema = z.object({
  token: z.string().trim().min(32, "Token de recuperacao inválido."),
  password: z
    .string()
    .min(8, PASSWORD_POLICY_HINT)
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
      .max(18, "Informe um CNPJ válido.")
      .default("")
      .refine((value) => value.length === 0 || isValidCnpj(value), "Informe um CNPJ válido."),
    email: z.string().trim().email("Informe um e-mail válido."),
    password: z
      .string()
      .min(8, PASSWORD_POLICY_HINT)
      .max(120, "Use até 120 caracteres na senha."),
    confirmPassword: z.string().min(1, "Confirme sua senha.").max(120),
    acceptTerms: z.boolean().default(false),
    acceptPrivacyPolicy: z.boolean().default(false),
    marketingEmailConsent: z.boolean().default(false),
    radarPersonalizationConsent: z.boolean().default(false),
    website: z.string().trim().max(0, "").default("")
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

    if (data.password !== data.confirmPassword) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["confirmPassword"],
        message: "As senhas informadas não conferem."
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
  aiProvider: z.enum(["openai", "deepseek", "groq", "gemini", "ollama"])
});

export const adminUpdateUserSchema = z.object({
  role: z.enum(["ADMIN", "CUSTOMER"]),
  planKey: z.enum(["FREE_TRIAL", "STARTER", "PRO", "ENTERPRISE"])
});

const adminPermissionSchema = z.enum(ADMIN_PERMISSION_VALUES);

export const adminCreatePortalUserSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(3, "Informe o nome do administrador.")
      .max(120, "Use até 120 caracteres no nome."),
    email: z.string().trim().email("Informe um e-mail válido."),
    password: z
      .string()
      .min(8, PASSWORD_POLICY_HINT)
      .max(120, "Use até 120 caracteres na senha."),
    permissions: z.array(adminPermissionSchema).min(1).max(ADMIN_PERMISSION_VALUES.length)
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

export const adminManagedPageKeySchema = z.enum([
  "landing",
  "pricing",
  "terms",
  "privacy"
]);

export const adminManagedPageUpdateSchema = z.object({
  pageKey: adminManagedPageKeySchema,
  html: z
    .string()
    .trim()
    .max(120000, "O HTML deve ter no máximo 120.000 caracteres."),
  isPublished: z.boolean()
});

const editableInternalTextSchema = z.string().trim().min(1).max(500);

export const adminInternalContentUpdateSchema = z.object({
  onboarding: z.object({
    eyebrow: editableInternalTextSchema,
    title: editableInternalTextSchema,
    essentialDescription: editableInternalTextSchema,
    advancedDescription: editableInternalTextSchema,
    activationEssentialTitle: editableInternalTextSchema,
    activationAdvancedTitle: editableInternalTextSchema,
    activationEssentialSubtitle: editableInternalTextSchema,
    activationAdvancedSubtitle: editableInternalTextSchema,
    showActivation: z.boolean(),
    checklistTitle: editableInternalTextSchema,
    checklistEssentialSubtitle: editableInternalTextSchema,
    checklistAdvancedSubtitle: editableInternalTextSchema,
    showChecklist: z.boolean(),
    nextActionTitle: editableInternalTextSchema,
    nextActionSubtitle: editableInternalTextSchema,
    nextActionFooter: editableInternalTextSchema,
    showNextAction: z.boolean()
  }),
  sidebar: z.object({
    operationLabel: editableInternalTextSchema,
    accountLabel: editableInternalTextSchema,
    dashboardLabel: editableInternalTextSchema,
    radarLabel: editableInternalTextSchema,
    mapLabel: editableInternalTextSchema,
    monitoringLabel: editableInternalTextSchema,
    competitorLabel: editableInternalTextSchema,
    qualificationLabel: editableInternalTextSchema,
    pipelineLabel: editableInternalTextSchema,
    biddingLabel: editableInternalTextSchema,
    reportsLabel: editableInternalTextSchema,
    toolsLabel: editableInternalTextSchema,
    adminLabel: editableInternalTextSchema,
    privacyLabel: editableInternalTextSchema,
    settingsLabel: editableInternalTextSchema,
    plansLabel: editableInternalTextSchema,
    footerTitle: editableInternalTextSchema,
    footerText: editableInternalTextSchema,
    showFooter: z.boolean()
  })
});

export const adminUpdatePortalUserPermissionsSchema = z.object({
  permissions: z.array(adminPermissionSchema).min(1).max(ADMIN_PERMISSION_VALUES.length)
});

export const adminUserLifecycleActionSchema = z
  .object({
    action: z.enum([
      "BLOCK",
      "UNBLOCK",
      "FORCE_LOGOUT",
      "RESET_PASSWORD",
      "DELETE",
      "IMPERSONATE"
    ]),
    newPassword: z
      .string()
      .trim()
      .min(8, PASSWORD_POLICY_HINT)
      .max(120, "Use até 120 caracteres na nova senha.")
      .optional()
      .or(z.literal(""))
  })
  .superRefine((data, context) => {
    if (data.action !== "RESET_PASSWORD" && data.newPassword && data.newPassword.length > 0) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["newPassword"],
        message: "A senha manual só pode ser informada na ação de reset."
      });
    }
  });

export const adminUpdateSubscriptionSchema = z.object({
  planKey: z.enum(["FREE_TRIAL", "STARTER", "PRO", "ENTERPRISE"]).optional(),
  status: z.enum(["TRIALING", "ACTIVE", "PAST_DUE", "CANCELED"]).optional(),
  currentPeriodEnd: z
    .string()
    .trim()
    .optional()
    .or(z.literal(""))
    .refine(
      (value) => !value || !Number.isNaN(new Date(value).getTime()),
      "Informe uma data de fim de período válida."
    )
});

export const adminUpdateCompanyProfileSchema = z.object({
  companyName: z.string().trim().max(160).optional().or(z.literal("")),
  tradeName: z.string().trim().max(160).optional().or(z.literal("")),
  primaryCnaeCode: z.string().trim().max(20).optional().or(z.literal("")),
  primaryCnaeDescription: z.string().trim().max(260).optional().or(z.literal("")),
  secondaryCnaeCodes: z.array(z.string().trim().min(1).max(20)).max(50).default([]),
  secondaryCnaeDescriptions: z.array(z.string().trim().min(1).max(260)).max(50).default([]),
  keywordHints: z.array(z.string().trim().min(1).max(120)).max(80).default([])
});

export const adminUpdateBidProfileSchema = z
  .object({
    mode: z.enum(["DISABLED", "ASSISTED", "AUTO_DRY_RUN", "AUTO_LIVE"]),
    isEnabled: z.boolean(),
    minBidCents: z.coerce.number().int().min(0).max(10_000_000_000).nullable().optional(),
    maxBidCents: z.coerce.number().int().min(0).max(10_000_000_000).nullable().optional(),
    decrementStepCents: z.coerce.number().int().min(0).max(10_000_000).nullable().optional(),
    maxRounds: z.coerce.number().int().min(1).max(500),
    targetWinRate: z.coerce.number().int().min(1).max(100).nullable().optional()
  })
  .superRefine((data, context) => {
    if (
      typeof data.minBidCents === "number" &&
      typeof data.maxBidCents === "number" &&
      data.minBidCents > data.maxBidCents
    ) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["minBidCents"],
        message: "O piso não pode ser maior que o teto."
      });
    }
  });

export const adminUpdateAiRuntimeSchema = z.object({
  provider: z.enum(["openai", "deepseek", "groq", "gemini", "ollama"])
});

export const adminUpdateAnalysisSchema = z
  .object({
    status: z.enum(["OPEN", "PENDING_REVIEW", "COMPLETED"]).optional(),
    overallRisk: z.enum(["LOW", "MEDIUM", "HIGH"]).optional(),
    opportunityPipelineStage: z
      .enum([
        "NOVA_OPORTUNIDADE",
        "EM_TRIAGEM",
        "EM_ANALISE",
        "APROVADA",
        "DESCARTADA",
        "ACOMPANHAMENTO",
        "GANHA"
      ])
      .nullable()
      .optional()
  })
  .refine(
    (value) =>
      typeof value.status === "string" ||
      typeof value.overallRisk === "string" ||
      value.opportunityPipelineStage !== undefined,
    "Informe ao menos um campo para atualização."
  );

export const adminUpdateMonitoringItemSchema = z
  .object({
    status: z.enum(["ACTIVE", "PAUSED", "ERROR", "EXPIRED", "ARCHIVED"]).optional(),
    priority: z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]).optional(),
    alertChannels: z.array(z.enum(["INAPP", "EMAIL", "WHATSAPP"])).max(3).optional()
  })
  .refine(
    (value) =>
      typeof value.status === "string" ||
      typeof value.priority === "string" ||
      Array.isArray(value.alertChannels),
    "Informe ao menos um campo para atualização."
  );

export const adminRunMonitoringItemSchema = z.object({
  maxEvents: z.coerce.number().int().min(1).max(200).optional()
});

export const adminUpdateBillingSessionSchema = z.object({
  status: z.enum(["PENDING", "APPROVED", "REJECTED", "CANCELED"]),
  paidAt: z
    .string()
    .trim()
    .optional()
    .or(z.literal(""))
    .refine(
      (value) => !value || !Number.isNaN(new Date(value).getTime()),
      "Informe uma data de pagamento válida."
    )
});

export const accountProfileSchema = z.object({
  name: z.string().trim().min(3, "Informe o nome do responsável.").max(120),
  email: z.string().trim().email("Informe um e-mail de acesso válido."),
  phone: z.string().trim().max(40, "Use até 40 caracteres no telefone.").optional().or(z.literal("")),
  whatsappNumber: z.string().trim().max(40, "Use até 40 caracteres no WhatsApp.").optional().or(z.literal("")),
  whatsappOptIn: z.boolean().optional(),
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
  additionalBusinessCnpjs: z
    .string()
    .trim()
    .max(1000, "Use ate 1.000 caracteres para CNPJs adicionais.")
    .optional()
    .or(z.literal(""))
    .refine(
      (value) => parseCnpjListInput(value).invalidEntries.length === 0,
      "Informe apenas CNPJs adicionais validos, separados por virgula ou quebra de linha."
    )
    .refine(
      (value) => parseCnpjListInput(value).normalizedCnpjs.length <= 6,
      "Informe ate 6 CNPJs adicionais por vez."
    ),
  opportunityDigestEnabled: z.boolean().default(true),
  dailyOpportunityDigestEnabled: z.boolean().default(false),
  agendaReminderEnabled: z.boolean().default(true),
  opportunityDigestEmail: z
    .string()
    .trim()
    .email("Informe um e-mail válido para o digest.")
    .optional()
    .or(z.literal(""))
});

export const accountChangePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "Informe sua senha atual."),
    newPassword: z.string().min(8, PASSWORD_POLICY_HINT).max(120, "Use ate 120 caracteres na senha."),
    confirmNewPassword: z.string().min(1, "Confirme a nova senha.")
  })
  .superRefine((data, context) => {
    if (data.newPassword !== data.confirmNewPassword) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["confirmNewPassword"],
        message: "As senhas nao conferem."
      });
    }

    if (data.currentPassword === data.newPassword) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["newPassword"],
        message: "A nova senha precisa ser diferente da senha atual."
      });
    }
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

export const qualificationDocumentsQuerySchema = z.object({
  analysisId: z.string().trim().max(120).optional().or(z.literal("")),
  category: z
    .enum([
      "ALL",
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
      "BALANCO_PATRIMONIAL"
    ])
    .optional()
    .default("ALL"),
  status: z
    .enum(["ALL", "OK", "ATENCAO", "VENCIDO", "FALTANTE"])
    .optional()
    .default("ALL"),
  expiryWindow: z
    .enum(["ALL", "HOJE", "PROXIMOS_7_DIAS", "VENCIDAS"])
    .optional()
    .default("ALL"),
  search: z.string().trim().max(160).optional().or(z.literal(""))
});

export const qualificationDocumentUpdateSchema = z
  .object({
    validationStatus: z.enum(["PENDENTE", "VALIDADO", "REJEITADO"]).optional(),
    internalNote: z.string().trim().max(1000).optional().or(z.literal("")),
    issueDate: z
      .string()
      .trim()
      .optional()
      .or(z.literal(""))
      .refine((value) => !value || !Number.isNaN(new Date(value).getTime()), "Data de emissao invalida."),
    expiryDate: z
      .string()
      .trim()
      .optional()
      .or(z.literal(""))
      .refine(
        (value) => !value || !Number.isNaN(new Date(value).getTime()),
        "Data de vencimento invalida."
      )
  })
  .refine(
    (value) =>
      typeof value.validationStatus === "string" ||
      value.internalNote !== undefined ||
      value.issueDate !== undefined ||
      value.expiryDate !== undefined,
    "Informe ao menos um campo para atualizacao."
  );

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
  query: z.string().trim().max(600).optional(),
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
  catalogCode: z.string().trim().regex(/^\d{1,12}$/, "Código CATMAT/CATSER inválido.").optional(),
  catalogType: z.enum(["CATMAT", "CATSER"]).optional(),
  catalogDescription: z.string().trim().max(600).optional(),
  catalogTerms: z.array(z.string().trim().min(2).max(120)).max(20).optional(),
  somenteAbertas: z.boolean().default(false),
  closingSoon: z.boolean().default(false),
  daysBack: z.coerce.number().int().min(1).max(365).default(45),
  page: z.coerce.number().int().min(1).max(100).default(1),
  pageSize: z.coerce.number().int().min(6).max(60).default(12)
});

export const radarPreferencesSchema = z.object({
  keywords: z.preprocess(
    (value) => {
      if (typeof value !== "string") {
        return "";
      }

      return value.trim().slice(0, 600);
    },
    z.string().max(600)
  ),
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
  city: z.preprocess(
    (value) => {
      if (typeof value !== "string") {
        return "";
      }

      return value.trim().slice(0, 120);
    },
    z.string().max(120)
  ),
  daysBack: z.coerce.number().int().min(1).max(365).default(7)
});

export const radarImportSchema = z.object({
  numeroControlePncp: z
    .string()
    .trim()
    .min(8, "Informe um número de controle PNCP válido.")
    .max(80),
  notes: z.string().trim().max(1500).optional()
});

export const analysisStartSchema = z.object({
  editalId: z
    .string()
    .trim()
    .min(8, "Informe um edital válido para análise.")
    .max(120)
    .optional(),
  numeroControlePNCP: z
    .string()
    .trim()
    .min(8, "Informe um edital válido para análise.")
    .max(120)
    .optional(),
  pncpId: z.string().trim().min(14).max(18).optional(),
  ano: z.coerce.number().int().min(2000).max(2100).optional(),
  sequencialCompra: z.coerce.number().int().positive().optional(),
  sequencialArquivo: z.coerce.number().int().positive().optional(),
  reanalyze: z.boolean().optional().default(false)
})
  .superRefine((value, ctx) => {
    if (!value.numeroControlePNCP?.trim() && !value.editalId?.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Informe um edital válido para análise.",
        path: ["numeroControlePNCP"]
      });
    }
  })
  .transform((value) => ({
    numeroControlePNCP: (value.numeroControlePNCP ?? value.editalId ?? "").trim(),
    pncpId: value.pncpId?.trim() || undefined,
    ano: value.ano,
    sequencialCompra: value.sequencialCompra,
    sequencialArquivo: value.sequencialArquivo,
    reanalyze: value.reanalyze
  }));

export const pricingJobCreateSchema = z.object({
  analysisId: z.string().trim().min(1, "Informe a oportunidade para precificação."),
  editalItemId: z.string().trim().min(1).optional().nullable(),
  force: z.boolean().optional().default(false)
});

export const pricingSupplierQuoteSchema = z.object({
  editalItemId: z.string().trim().min(1, "Informe o item do edital."),
  supplierName: z.string().trim().min(2, "Informe o fornecedor.").max(160),
  quoteTitle: z.string().trim().max(220).optional().nullable(),
  quotedUnitPriceCents: z.coerce.number().int().min(1).max(10_000_000_000),
  quantity: z.coerce.number().min(0).max(1_000_000_000).optional().nullable(),
  url: z.string().trim().url().optional().nullable().or(z.literal("")),
  notes: z.string().trim().max(1000).optional().nullable().or(z.literal("")),
  validUntil: z
    .string()
    .trim()
    .optional()
    .nullable()
    .refine(
      (value) => !value || !Number.isNaN(new Date(value).getTime()),
      "Informe uma data de validade válida."
    )
});

export const pricingCostProfileSchema = z.object({
  defaultFreightCents: z.coerce.number().int().min(0).max(10_000_000_000).default(0),
  defaultTaxPercent: z.coerce.number().min(0).max(95).default(0),
  defaultOperationalPercent: z.coerce.number().min(0).max(95).default(0),
  minimumMarginPercent: z.coerce.number().min(0).max(95).default(8),
  targetMarginPercent: z.coerce.number().min(0).max(95).default(18),
  preferredSourceGroup: z
    .enum(["MANUAL_QUOTE", "RETAIL_INTERNET", "COMPRASGOV", "PNCP_PUBLIC", "INTERNAL_HISTORY"])
    .optional()
    .nullable()
});

export const opportunityBidProfileUpdateSchema = z.object({
  mode: z.enum(["DISABLED", "ASSISTED", "AUTO_DRY_RUN", "AUTO_LIVE"]),
  isEnabled: z.boolean().default(false),
  initialBidCents: z.coerce.number().int().min(0).max(10_000_000_000).nullable(),
  minBidCents: z.coerce.number().int().min(0).max(10_000_000_000).nullable(),
  maxBidCents: z.coerce.number().int().min(0).max(10_000_000_000).nullable(),
  decrementStepCents: z.coerce.number().int().min(50).max(1_000_000_000).nullable(),
  maxRounds: z.coerce.number().int().min(3).max(30),
  targetWinRate: z.coerce.number().int().min(1).max(99).nullable(),
  strategyNotes: z.array(z.string().trim().min(3).max(240)).max(12).default([])
});

export const opportunityBidSimulationSchema = z.object({
  rounds: z.coerce.number().int().min(3).max(30).optional()
});

export const pipelineAiChatSchema = z.object({
  message: z
    .string()
    .trim()
    .min(4, "Digite uma pergunta com pelo menos 4 caracteres.")
    .max(4000, "Use no maximo 4.000 caracteres na pergunta."),
  history: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().trim().max(4000)
      })
    )
    .max(12)
    .default([])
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

