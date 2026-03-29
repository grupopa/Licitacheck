import { z } from "zod";

import type { AiReportInsight, ReportSnapshot } from "@/lib/report-snapshot";
import { serverEnv } from "@/server/config/env";
import { AppError } from "@/server/errors/app-error";
import { logger } from "@/server/logging/logger";
import { getRuntimeAiProvider, type RuntimeAiProvider } from "@/server/services/ai/ai-provider-config";
import { GeminiRequestError, generateGeminiJson } from "@/server/services/ai/gemini-client";
import { generateGroqJson, GroqRequestError } from "@/server/services/ai/groq-client";
import { generateOllamaJson, OllamaRequestError } from "@/server/services/ai/ollama-client";
import type { AnalysisDetail } from "@/types/domain";

const reportAiLogger = logger.child({
  scope: "report-ai-service"
});

const reportSnippetMaxChars = 1400;
const reportContextMaxDocuments = 4;
const reportContextMaxRequirements = 14;
const reportContextMaxPublicFindings = 12;
const reportContextMaxOutputTokens = Math.min(
  Math.max(serverEnv.GEMINI_MAX_OUTPUT_TOKENS, 1400),
  2048
);
const reportGeminiTimeoutMs = Math.max(serverEnv.GEMINI_TIMEOUT_MS, 30000);
const reportOllamaTimeoutMs = Math.max(serverEnv.OLLAMA_TIMEOUT_MS, 60000);
const reportGroqTimeoutMs = Math.max(serverEnv.GROQ_TIMEOUT_MS, 30000);

function isBlank(value: string | undefined) {
  return !value || value.trim().length === 0;
}

function isLocalhostLikeUrl(value: string) {
  try {
    const parsed = new URL(value);
    const hostname = parsed.hostname.toLowerCase().trim();
    return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "0.0.0.0";
  } catch {
    return true;
  }
}

function isProviderRunnable(provider: RuntimeAiProvider) {
  if (provider === "groq") {
    return !isBlank(serverEnv.groqApiKey);
  }

  if (provider === "gemini") {
    return !isBlank(serverEnv.geminiApiKey);
  }

  if (serverEnv.NODE_ENV === "production" && isLocalhostLikeUrl(serverEnv.OLLAMA_BASE_URL)) {
    return false;
  }

  return !isBlank(serverEnv.OLLAMA_BASE_URL);
}

function buildAiFailureMessage(error: unknown, provider: RuntimeAiProvider) {
  if (error instanceof GroqRequestError) {
    if (error.code === "GROQ_RATE_LIMIT") {
      return "Groq atingiu limite de uso (HTTP 429). Aguarde alguns minutos ou ajuste quota/plano.";
    }

    if (error.code === "GROQ_TIMEOUT") {
      return `Groq excedeu o tempo limite (${reportGroqTimeoutMs}ms).`;
    }

    if (error.status === 401 || error.status === 403) {
      return "GROQ_API_KEY invalida ou sem permissao para o modelo configurado.";
    }

    if (error.code === "GROQ_RESPONSE_SCHEMA_INVALID" || error.code === "GROQ_RESPONSE_JSON_INVALID") {
      return "Groq retornou resposta fora do formato esperado para este relatorio. Tente novamente com menos contexto.";
    }

    return `Groq retornou erro (${error.code}${error.status ? ` / HTTP ${error.status}` : ""}).`;
  }

  if (error instanceof GeminiRequestError) {
    return `Gemini retornou erro (${error.code}${error.status ? ` / HTTP ${error.status}` : ""}).`;
  }

  if (error instanceof OllamaRequestError) {
    if (error.code === "OLLAMA_UNREACHABLE") {
      return "Ollama indisponivel no ambiente atual.";
    }

    return `Ollama retornou erro (${error.code}${error.status ? ` / HTTP ${error.status}` : ""}).`;
  }

  return `Falha ao gerar relatorio via ${provider}.`;
}

const decisionEnumSchema = z.enum([
  "PARTICIPAR",
  "PARTICIPAR_COM_RESSALVAS",
  "PARTICIPAR_APENAS_SE_SANAR_PENDENCIAS",
  "PEDIR_ESCLARECIMENTO_ANTES_DE_DECIDIR",
  "NAO_PARTICIPAR"
]);

const difficultyEnumSchema = z.enum(["BAIXO", "MEDIO", "ALTO"]);
const scoreClassificationEnumSchema = z.enum([
  "PARTICIPAR",
  "PARTICIPAR_COM_CAUTELA",
  "ARRISCADO",
  "NAO_PARTICIPAR"
]);
const reportSectionLabels = [
  "INFORMACOES GERAIS",
  "RESUMO INTELIGENTE",
  "SCORE FINAL",
  "DECISAO",
  "ALERTAS CRITICOS",
  "PONTOS DE ATENCAO",
  "ANALISE TECNICA",
  "VIABILIDADE COMERCIAL",
  "ESTRATEGIA",
  "MOTIVOS PARA NAO PARTICIPAR",
  "CONCLUSAO FINAL"
] as const;

type ReportBusinessProfileContext = {
  cnpj: string;
  companyName: string | null;
  tradeName: string | null;
  primaryCnaeCode: string | null;
  primaryCnaeDescription: string | null;
  secondaryCnaeCodes: string[];
  secondaryCnaeDescriptions: string[];
  keywordHints: string[];
  lastCnpjSyncAt: string | null;
};

type ReportAiMode = "DEFAULT" | "AI_ONLY";

const sectionAnalysisSchema = z.object({
  section: z.string().trim().min(1).max(140),
  confidence: z.number().min(0).max(1).catch(0.55),
  summary: z
    .string()
    .trim()
    .min(1)
    .max(600)
    .catch("Secao com baixa evidencia estruturada no material atual."),
  evidence: z.array(z.string().trim().min(1).max(280)).max(8).catch([])
});

const scoreBreakdownSchema = z.object({
  compatibilidade: z.number().min(0).max(20).catch(10),
  complexidade: z.number().min(0).max(15).catch(8),
  habilitacao: z.number().min(0).max(15).catch(8),
  margem: z.number().min(0).max(20).catch(10),
  concorrencia: z.number().min(0).max(10).catch(5),
  risco_juridico: z.number().min(0).max(10).catch(5),
  operacional: z.number().min(0).max(10).catch(5)
});

const aiPayloadSchema = z.object({
  executive_headline: z.string().trim().min(1).max(180).catch("Leitura executiva do edital"),
  executive_summary: z
    .string()
    .trim()
    .min(1)
    .max(2200)
    .catch("Nao foi possivel consolidar um resumo executivo com seguranca neste momento."),
  decision_suggested: decisionEnumSchema.catch("PEDIR_ESCLARECIMENTO_ANTES_DE_DECIDIR"),
  difficulty_level: difficultyEnumSchema.catch("MEDIO"),
  risk_outlook: z
    .string()
    .trim()
    .min(1)
    .max(420)
    .catch("Risco ainda depende de revisao humana de edital, anexos e minuta."),
  recommended_action: z
    .string()
    .trim()
    .min(1)
    .max(420)
    .catch("Conferir prazos, habilitacao e anexos antes de decidir entrada no certame."),
  evidence_highlights: z.array(z.string().trim().min(1)).max(8).catch([]),
  critical_findings: z.array(z.string().trim().min(1)).max(10).catch([]),
  manual_review_focus: z.array(z.string().trim().min(1)).max(10).catch([]),
  appeal_support_points: z.array(z.string().trim().min(1)).max(10).catch([]),
  next_steps: z.array(z.string().trim().min(1)).max(10).catch([]),
  section_analyses: z.array(sectionAnalysisSchema).max(15).catch([]),
  general_info: z
    .object({
      objeto: z.string().trim().min(1).max(800).catch("NAO LOCALIZADO COM CLAREZA NO EDITAL"),
      orgao: z.string().trim().min(1).max(220).catch("NAO LOCALIZADO COM CLAREZA NO EDITAL"),
      modalidade: z
        .string()
        .trim()
        .min(1)
        .max(120)
        .catch("NAO LOCALIZADO COM CLAREZA NO EDITAL"),
      data: z.string().trim().min(1).max(120).catch("NAO LOCALIZADO COM CLAREZA NO EDITAL"),
      valor_estimado: z
        .string()
        .trim()
        .min(1)
        .max(120)
        .catch("NAO LOCALIZADO COM CLAREZA NO EDITAL")
    })
    .catch({
      objeto: "NAO LOCALIZADO COM CLAREZA NO EDITAL",
      orgao: "NAO LOCALIZADO COM CLAREZA NO EDITAL",
      modalidade: "NAO LOCALIZADO COM CLAREZA NO EDITAL",
      data: "NAO LOCALIZADO COM CLAREZA NO EDITAL",
      valor_estimado: "NAO LOCALIZADO COM CLAREZA NO EDITAL"
    }),
  final_score: z.number().min(0).max(100).catch(50),
  score_breakdown: scoreBreakdownSchema.catch({
    compatibilidade: 10,
    complexidade: 8,
    habilitacao: 8,
    margem: 10,
    concorrencia: 5,
    risco_juridico: 5,
    operacional: 5
  }),
  score_classification: scoreClassificationEnumSchema.catch("PARTICIPAR_COM_CAUTELA"),
  critical_alerts: z.array(z.string().trim().min(1)).max(12).catch([]),
  points_of_attention: z.array(z.string().trim().min(1)).max(12).catch([]),
  technical_analysis: z.string().trim().min(1).max(1200).catch("Sem base tecnica suficiente."),
  commercial_viability: z
    .string()
    .trim()
    .min(1)
    .max(1200)
    .catch("Sem base comercial suficiente."),
  strategy: z.string().trim().min(1).max(1200).catch("Sem estrategia definida com seguranca."),
  non_participation_reasons: z.array(z.string().trim().min(1)).max(12).catch([]),
  final_conclusion: z
    .string()
    .trim()
    .min(1)
    .max(1000)
    .catch("PEDIR ESCLARECIMENTO ANTES DE DECIDIR."),
  caution_note: z
    .string()
    .trim()
    .min(1)
    .max(500)
    .catch("Leitura assistiva. Validar no edital oficial e anexos antes de protocolar proposta."),
  full_report: z.string().trim().min(1).max(45000).catch("Relatorio completo nao retornado pela IA.")
});

function limitText(value: string | null | undefined, maxLength: number) {
  if (!value) {
    return "";
  }

  const normalized = value.replace(/\s+/g, " ").trim();

  if (normalized.length <= maxLength) {
    return normalized;
  }

  return `${normalized.slice(0, maxLength - 1).trim()}...`;
}

function normalizeItems(items: string[], maxItems: number) {
  return [...new Set(items.map((item) => item.trim()).filter(Boolean))].slice(0, maxItems);
}

function readSourceReferences(value: unknown) {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .filter((item) => item && typeof item === "object")
    .map((item) => {
      const record = item as Record<string, unknown>;
      return {
        label: typeof record.label === "string" ? record.label.trim() : "",
        url: typeof record.url === "string" ? record.url.trim() : ""
      };
    })
    .filter((item) => item.label || item.url);
}

function normalizeSectionLabel(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeSectionAnalyses(items: z.infer<typeof sectionAnalysisSchema>[]) {
  const deduped = new Map<
    string,
    {
      section: string;
      confidence: number;
      summary: string;
      evidence: string[];
    }
  >();

  for (const item of items) {
    const section = item.section.trim();
    const normalizedSection = normalizeSectionLabel(section);
    if (!normalizedSection) {
      continue;
    }

    const canonicalSection =
      reportSectionLabels.find((label) => normalizeSectionLabel(label) === normalizedSection) ??
      section;
    const current = deduped.get(normalizedSection);

    if (!current || item.confidence >= current.confidence) {
      deduped.set(normalizedSection, {
        section: canonicalSection,
        confidence: Math.max(0, Math.min(1, Number(item.confidence.toFixed(2)))),
        summary: item.summary.trim(),
        evidence: normalizeItems(item.evidence.map((entry) => entry.trim()), 8)
      });
    }
  }

  const ordered = [...deduped.values()].sort((left, right) => {
    const leftIndex = reportSectionLabels.findIndex(
      (label) => normalizeSectionLabel(label) === normalizeSectionLabel(left.section)
    );
    const rightIndex = reportSectionLabels.findIndex(
      (label) => normalizeSectionLabel(label) === normalizeSectionLabel(right.section)
    );

    if (leftIndex >= 0 && rightIndex >= 0) {
      return leftIndex - rightIndex;
    }

    if (leftIndex >= 0) {
      return -1;
    }

    if (rightIndex >= 0) {
      return 1;
    }

    return left.section.localeCompare(right.section, "pt-BR");
  });

  return ordered.slice(0, 15);
}

function buildFallbackSectionAnalyses(input: {
  fullReport: string;
  evidenceHighlights: string[];
}) {
  const blocks = input.fullReport
    .split(/\n(?=\d{1,2}\.\s+)/)
    .map((block) => block.trim())
    .filter(Boolean);

  if (blocks.length === 0) {
    return [];
  }

  return blocks.slice(0, 15).map((block, index) => {
    const headingMatch = block.match(/^(\d{1,2})\.\s+([^\n]+)/);
    const heading = headingMatch?.[2]?.trim() || `Secao ${index + 1}`;
    const summary = block
      .replace(/^\d{1,2}\.\s+[^\n]+/, "")
      .replace(/\s+/g, " ")
      .trim();

    return {
      section: heading,
      confidence: 0.52,
      summary:
        summary.length > 0
          ? limitText(summary, 320)
          : "Secao resumida automaticamente a partir do relatorio completo.",
      evidence: normalizeItems(input.evidenceHighlights, 4)
    };
  });
}

function readJsonStringArray(value: unknown) {
  return Array.isArray(value)
    ? value.map((item) => (typeof item === "string" ? item.trim() : "")).filter(Boolean)
    : [];
}

function readJsonFindingTitles(value: unknown) {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .map((item) => {
      if (typeof item === "string") {
        return item.trim();
      }

      if (item && typeof item === "object" && "title" in item) {
        return String(item.title).trim();
      }

      return "";
    })
    .filter(Boolean);
}

const brlCurrencyFormatter = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2
});

function formatBrlFromCents(value: unknown) {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    return null;
  }

  return brlCurrencyFormatter.format(value / 100);
}

function readItemSnapshotHighlights(value: unknown, maxItems = 16) {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .map((item) => {
      if (!item || typeof item !== "object") {
        return "";
      }

      const record = item as Record<string, unknown>;
      const label = typeof record.itemLabel === "string" ? record.itemLabel.trim() : "Item";
      const description =
        typeof record.itemDescription === "string" ? record.itemDescription.trim() : "";
      const quantity =
        typeof record.quantity === "number" && Number.isFinite(record.quantity)
          ? record.quantity
          : null;
      const unit = typeof record.unit === "string" ? record.unit.trim() : "";
      const source = typeof record.source === "string" ? record.source.trim() : "";
      const details = [quantity != null ? `${quantity}${unit ? ` ${unit}` : ""}` : "", source]
        .filter(Boolean)
        .join(" | ");

      const composed = details
        ? `${label}: ${description || "Descricao nao detalhada"} (${details})`
        : `${label}: ${description || "Descricao nao detalhada"}`;

      return composed.length > 240 ? `${composed.slice(0, 237)}...` : composed;
    })
    .filter(Boolean)
    .slice(0, maxItems);
}

function mapDecisionLabel(decision: z.infer<typeof decisionEnumSchema>) {
  if (decision === "PARTICIPAR_COM_RESSALVAS") {
    return "PARTICIPAR COM RESSALVAS";
  }

  if (decision === "PARTICIPAR_APENAS_SE_SANAR_PENDENCIAS") {
    return "PARTICIPAR APENAS SE SANAR PENDENCIAS";
  }

  if (decision === "PEDIR_ESCLARECIMENTO_ANTES_DE_DECIDIR") {
    return "PEDIR ESCLARECIMENTO ANTES DE DECIDIR";
  }

  if (decision === "NAO_PARTICIPAR") {
    return "NAO PARTICIPAR";
  }

  return "PARTICIPAR";
}

function buildAiContext(
  analysis: AnalysisDetail,
  snapshot: ReportSnapshot,
  businessProfile: ReportBusinessProfileContext | null,
  mode: ReportAiMode
) {
  const highlightedRequirements = analysis.extractedRequirements
    .slice(0, reportContextMaxRequirements)
    .map((requirement) => ({
      category: requirement.category,
      title: requirement.title,
      description: limitText(requirement.description, 260),
      sourceSection: requirement.sourceSection,
      sourceExcerpt: limitText(requirement.sourceExcerpt, 260),
      required: requirement.isRequired,
      status: requirement.requirementMatch?.status ?? "PENDING",
      explanation: limitText(requirement.requirementMatch?.explanation, 360),
      warnings: Array.isArray(requirement.requirementMatch?.warnings)
        ? (requirement.requirementMatch?.warnings as string[]).slice(0, 5)
        : []
    }));

  const publicFindings = analysis.publicSourceChecks
    .slice(0, reportContextMaxPublicFindings)
    .map((check) => ({
      source: check.source,
      status: check.status,
      summary: limitText(check.summary, 280),
      findings: Array.isArray(check.findings) ? (check.findings as string[]).slice(0, 5) : []
    }));

  const documentInventory = analysis.uploadedDocuments
    .slice(0, reportContextMaxDocuments)
    .map((document) => ({
      name: document.originalName,
      bucket: document.bucket,
      category: document.category,
      extractionStatus: document.extractionStatus,
      unreadable: document.unreadable,
      parsedExpiryDate: document.parsedExpiryDate?.toISOString() ?? null,
        notes: limitText(document.notes, 240),
        extractedExcerpt: limitText(document.extractedText, reportSnippetMaxChars)
      }));
  const hasReadableDocumentSource = documentInventory.some((document) =>
    Boolean(document.extractedExcerpt)
  );
  const sourceReferences = readSourceReferences(analysis.sourceReferences).slice(0, 12);
  const evidenceCatalog: Array<{ id: string; source: string; detail: string }> = [];
  let evidenceIndex = 1;

  for (const requirement of highlightedRequirements.slice(0, 14)) {
    if (!requirement.sourceExcerpt) {
      continue;
    }

    evidenceCatalog.push({
      id: `E${evidenceIndex}`,
      source: `Requisito: ${requirement.title}`,
      detail: [
        requirement.sourceSection ? `Secao ${requirement.sourceSection}` : null,
        limitText(requirement.sourceExcerpt, 220)
      ]
        .filter(Boolean)
        .join(" | ")
    });
    evidenceIndex += 1;
  }

  for (const document of documentInventory.slice(0, 8)) {
    if (!document.extractedExcerpt) {
      continue;
    }

    evidenceCatalog.push({
      id: `E${evidenceIndex}`,
      source: `Documento: ${document.name}`,
      detail: limitText(document.extractedExcerpt, 220)
    });
    evidenceIndex += 1;
  }

  for (const finding of publicFindings.slice(0, 8)) {
    evidenceCatalog.push({
      id: `E${evidenceIndex}`,
      source: `Fonte publica: ${finding.source}`,
      detail: limitText(
        `${finding.summary}${finding.findings.length > 0 ? ` | ${finding.findings.join("; ")}` : ""}`,
        240
      )
    });
    evidenceIndex += 1;
  }

  for (const reference of sourceReferences.slice(0, 6)) {
    evidenceCatalog.push({
      id: `E${evidenceIndex}`,
      source: `Referencia externa: ${reference.label || "fonte"}`,
      detail: limitText(reference.url, 240)
    });
    evidenceIndex += 1;
  }

  const opportunityContext = analysis.opportunityAssessment
    ? {
        procurementObject: limitText(analysis.opportunityAssessment.procurementObject, 340),
        procurementContext: limitText(analysis.opportunityAssessment.procurementContext, 340),
        competitionLevel: analysis.opportunityAssessment.competitionLevel,
        competitionSummary: limitText(analysis.opportunityAssessment.competitionSummary, 340),
        executiveStatus: analysis.opportunityAssessment.executiveStatus,
        commercialScore: analysis.opportunityAssessment.commercialScore,
        commercialRecommendation: limitText(
          analysis.opportunityAssessment.commercialRecommendation,
          340
        ),
        pricingPositioningSummary: limitText(
          analysis.opportunityAssessment.pricingPositioningSummary,
          340
        ),
        marketSourceSummary: limitText(analysis.opportunityAssessment.marketSourceSummary, 340),
        estimatedTotalValueCents:
          typeof analysis.opportunityAssessment.estimatedTotalValueCents === "number"
            ? analysis.opportunityAssessment.estimatedTotalValueCents
            : null,
        estimatedTotalValueLabel: formatBrlFromCents(
          analysis.opportunityAssessment.estimatedTotalValueCents
        ),
        itemsCount: Array.isArray(analysis.opportunityAssessment.itemsSnapshot)
          ? analysis.opportunityAssessment.itemsSnapshot.length
          : null,
        itemHighlights: readItemSnapshotHighlights(analysis.opportunityAssessment.itemsSnapshot),
        technicalQualificationNote: limitText(
          analysis.opportunityAssessment.technicalQualificationNote,
          340
        ),
        requiredDocumentHighlights: readJsonStringArray(
          analysis.opportunityAssessment.requiredDocumentHighlights
        ).slice(0, 20),
        strategyActions: readJsonStringArray(analysis.opportunityAssessment.strategyActions).slice(
          0,
          20
        ),
        clarificationTitles: readJsonFindingTitles(
          analysis.opportunityAssessment.clarificationPoints
        ).slice(0, 12),
        impugnationTitles: readJsonFindingTitles(analysis.opportunityAssessment.impugnationPoints).slice(
          0,
          12
        )
      }
    : null;

  const reportSnapshotContext = {
    reportKind: snapshot.reportKind,
    summary: snapshot.summary,
    statusCounts: snapshot.statusCounts,
    criticalFindings: snapshot.criticalFindings.slice(0, mode === "AI_ONLY" ? 12 : 20),
    missingDocuments: snapshot.missingDocuments.slice(0, mode === "AI_ONLY" ? 12 : 20),
    manualReviewItems: snapshot.manualReviewItems.slice(0, mode === "AI_ONLY" ? 12 : 20),
    expiredItems: snapshot.expiredItems.slice(0, mode === "AI_ONLY" ? 12 : 20),
    opportunity: snapshot.opportunity
  };

  return {
    analysis: {
      id: analysis.id,
      kind: analysis.kind,
      caseName: analysis.caseName,
      agency: analysis.agency,
      editalNumber: analysis.editalNumber,
      sessionDate: analysis.sessionDate.toISOString(),
      competitorCnpj: analysis.competitorCnpj,
      status: analysis.status,
      overallRisk: analysis.overallRisk
    },
    companySummary: analysis.companyCheck
      ? {
          companyName: analysis.companyCheck.companyName,
          registrationStatus: analysis.companyCheck.registrationStatus,
          primaryActivity: analysis.companyCheck.primaryActivity,
          riskSummary: analysis.companyCheck.riskSummary
        }
      : null,
    reportSnapshot: reportSnapshotContext,
    businessProfile,
    opportunityContext,
    analysisSignals: {
      mode,
      hasReadableDocumentSource,
      hasStructuredOpportunityContext: Boolean(opportunityContext)
    },
    publicFindings,
    highlightedRequirements,
    documentInventory,
    sourceReferences,
    evidenceCatalog
  };
}

function buildAiPrompt(
  analysis: AnalysisDetail,
  snapshot: ReportSnapshot,
  businessProfile: ReportBusinessProfileContext | null,
  mode: ReportAiMode
) {
  const context = JSON.stringify(buildAiContext(analysis, snapshot, businessProfile, mode), null, 2);
  const isAiOnly = mode === "AI_ONLY";

  return [
    "SYSTEM ROLE:",
    "Voce e um motor avancado de analise de licitacoes publicas brasileiras, especialista na Lei 14.133/2021, com foco em decisao empresarial, viabilidade e reducao de riscos.",
    "Voce atua como analista tecnico, consultor comercial, auditor de habilitacao e especialista em estrategia de participacao.",
    "",
    "OBJETIVO:",
    "Analisar o edital e determinar se vale a pena participar ou nao, sob otica empresarial.",
    "",
    "REGRAS GERAIS:",
    "- NAO invente informacoes. Use somente o contexto enviado.",
    "- Se faltarem dados, escreva exatamente: NAO LOCALIZADO COM CLAREZA NO EDITAL.",
    "- Se houver divergencia entre fontes, destacar explicitamente na analise.",
    "- Foco em decisao pratica, objetiva e acionavel.",
    "- Responda SOMENTE JSON valido.",
    "",
    "PERSONALIZACAO:",
    "- Considere businessProfile quando existir (cnpj/cnae/palavras-chave) como preferencias oficiais.",
    "- Se businessProfile estiver ausente, assumir analise generica de mercado.",
    "- Nao assumir nicho do usuario sem evidencia em businessProfile.",
    "",
    "LOGICA DE SCORE (0 a 100):",
    "- Compatibilidade com o objeto (0-20)",
    "- Complexidade tecnica (0-15)",
    "- Exigencias de habilitacao (0-15)",
    "- Margem potencial (0-20)",
    "- Concorrencia estimada (0-10)",
    "- Risco juridico (0-10)",
    "- Viabilidade operacional/logistica (0-10)",
    "",
    "INTERPRETACAO DO SCORE:",
    "- 80-100 => PARTICIPAR",
    "- 60-79 => PARTICIPAR_COM_CAUTELA",
    "- 40-59 => ARRISCADO",
    "- 0-39 => NAO_PARTICIPAR",
    "",
    "DETECCAO AUTOMATICA DE RISCOS (quando houver evidencia):",
    "- Proposta via e-mail",
    "- Pregao presencial",
    "- Exigencias restritivas",
    "- Possivel direcionamento",
    "- Falta de clareza no edital",
    "- Prazos inviaveis",
    "- Alto risco de inabilitacao",
    "",
    "FORMATO OBRIGATORIO DO CAMPO full_report (11 secoes):",
    "1. INFORMACOES GERAIS",
    "2. RESUMO INTELIGENTE",
    "3. SCORE FINAL",
    "4. DECISAO",
    "5. ALERTAS CRITICOS",
    "6. PONTOS DE ATENCAO",
    "7. ANALISE TECNICA",
    "8. VIABILIDADE COMERCIAL",
    "9. ESTRATEGIA",
    "10. MOTIVOS PARA NAO PARTICIPAR",
    "11. CONCLUSAO FINAL",
    "",
    "JSON OBRIGATORIO:",
    "{",
    '  "executive_headline": "titulo curto",',
    '  "executive_summary": "resumo em ate 5 linhas",',
    '  "decision_suggested": "PARTICIPAR | PARTICIPAR_COM_RESSALVAS | PARTICIPAR_APENAS_SE_SANAR_PENDENCIAS | PEDIR_ESCLARECIMENTO_ANTES_DE_DECIDIR | NAO_PARTICIPAR",',
    '  "difficulty_level": "BAIXO | MEDIO | ALTO",',
    '  "risk_outlook": "leitura objetiva de risco",',
    '  "recommended_action": "acao imediata recomendada",',
    '  "general_info": {',
    '    "objeto": "texto",',
    '    "orgao": "texto",',
    '    "modalidade": "texto",',
    '    "data": "texto",',
    '    "valor_estimado": "texto"',
    "  },",
    '  "final_score": 0,',
    '  "score_breakdown": {',
    '    "compatibilidade": 0,',
    '    "complexidade": 0,',
    '    "habilitacao": 0,',
    '    "margem": 0,',
    '    "concorrencia": 0,',
    '    "risco_juridico": 0,',
    '    "operacional": 0',
    "  },",
    '  "score_classification": "PARTICIPAR | PARTICIPAR_COM_CAUTELA | ARRISCADO | NAO_PARTICIPAR",',
    '  "critical_alerts": ["riscos reais"],',
    '  "points_of_attention": ["itens objetivos"],',
    '  "technical_analysis": "texto curto",',
    '  "commercial_viability": "texto curto",',
    '  "strategy": "texto curto",',
    '  "non_participation_reasons": ["somente quando aplicavel"],',
    '  "final_conclusion": "conclusao objetiva final",',
    '  "evidence_highlights": ["ate 8 evidencias"],',
    '  "critical_findings": ["ate 10 achados"],',
    '  "manual_review_focus": ["ate 10 focos"],',
    '  "appeal_support_points": ["ate 10 fundamentos"],',
    '  "next_steps": ["ate 10 proximos passos"],',
    '  "section_analyses": [',
    "    {",
    '      "section": "nome da secao",',
    '      "confidence": 0.0,',
    '      "summary": "sintese",',
    '      "evidence": ["E1", "E2"]',
    "    }",
    "  ],",
    '  "caution_note": "nota de cautela",',
    '  "full_report": "texto final completo com as 11 secoes obrigatorias"',
    "}",
    "",
    isAiOnly
      ? "MODO AI_ONLY: priorize texto de EDITAL/TERMO/ANEXOS; se faltar texto legivel, use contexto estruturado oficial sem inventar dados."
      : "MODO DEFAULT: use todo contexto estruturado disponivel.",
    "",
    `Contexto do caso (${analysis.kind}):`,
    context
  ].join("\n");
}

function buildAiSystemPrompt() {
  return [
    "Voce e um especialista senior em licitacoes publicas brasileiras.",
    "Seu papel e gerar relatorio estrategico orientado a decisao empresarial.",
    "Nao invente fatos, seja objetivo e priorize risco, viabilidade e proxima acao.",
    "Quando faltar evidencia, sinalize incerteza explicitamente."
  ].join(" ");
}

async function generateInsightWithOllama(input: {
  analysis: AnalysisDetail;
  snapshot: ReportSnapshot;
  businessProfile: ReportBusinessProfileContext | null;
  mode: ReportAiMode;
}) {
  const result = await generateOllamaJson({
    baseUrl: serverEnv.OLLAMA_BASE_URL,
    model: serverEnv.OLLAMA_MODEL,
    system: buildAiSystemPrompt(),
    prompt: buildAiPrompt(input.analysis, input.snapshot, input.businessProfile, input.mode),
    schema: aiPayloadSchema,
    timeoutMs: reportOllamaTimeoutMs,
    keepAlive: serverEnv.OLLAMA_KEEP_ALIVE,
    maxTokens: reportContextMaxOutputTokens
  });

  return {
    provider: "ollama" as const,
    model: result.model,
    data: result.data
  };
}

async function generateInsightWithGemini(input: {
  analysis: AnalysisDetail;
  snapshot: ReportSnapshot;
  businessProfile: ReportBusinessProfileContext | null;
  mode: ReportAiMode;
}) {
  if (!serverEnv.geminiApiKey) {
    reportAiLogger.warn("Skipping AI report generation because GEMINI_API_KEY is not configured.", {
      analysisId: input.analysis.id
    });

    return null;
  }

  const result = await generateGeminiJson({
    baseUrl: serverEnv.GEMINI_BASE_URL,
    apiKey: serverEnv.geminiApiKey,
    model: serverEnv.GEMINI_MODEL,
    system: buildAiSystemPrompt(),
    prompt: buildAiPrompt(input.analysis, input.snapshot, input.businessProfile, input.mode),
    schema: aiPayloadSchema,
    timeoutMs: reportGeminiTimeoutMs,
    maxTokens: reportContextMaxOutputTokens
  });

  return {
    provider: "gemini" as const,
    model: result.model,
    data: result.data
  };
}

async function generateInsightWithGroq(input: {
  analysis: AnalysisDetail;
  snapshot: ReportSnapshot;
  businessProfile: ReportBusinessProfileContext | null;
  mode: ReportAiMode;
}) {
  if (!serverEnv.groqApiKey) {
    reportAiLogger.warn("Skipping AI report generation because GROQ_API_KEY is not configured.", {
      analysisId: input.analysis.id
    });

    return null;
  }

  const result = await generateGroqJson({
    baseUrl: serverEnv.GROQ_BASE_URL,
    apiKey: serverEnv.groqApiKey,
    model: serverEnv.GROQ_MODEL,
    system: buildAiSystemPrompt(),
    prompt: buildAiPrompt(input.analysis, input.snapshot, input.businessProfile, input.mode),
    schema: aiPayloadSchema,
    timeoutMs: reportGroqTimeoutMs,
    maxTokens: reportContextMaxOutputTokens
  });

  return {
    provider: "groq" as const,
    model: result.model,
    data: result.data
  };
}

export async function generateAiReportInsight(input: {
  analysis: AnalysisDetail;
  snapshot: ReportSnapshot;
  businessProfile: ReportBusinessProfileContext | null;
  mode?: ReportAiMode;
  throwOnFailure?: boolean;
}): Promise<AiReportInsight | null> {
  if (!serverEnv.AI_ANALYSIS_ENABLED) {
    return null;
  }

  const activeAiProvider = await getRuntimeAiProvider();
  const providerCandidates: RuntimeAiProvider[] = [activeAiProvider, "groq", "gemini", "ollama"];
  const providerOrder = providerCandidates
    .filter((provider, index, list) => list.indexOf(provider) === index)
    .filter((provider) => isProviderRunnable(provider));

  if (providerOrder.length === 0) {
    if (input.throwOnFailure) {
      throw new AppError({
        message:
          "Nenhum provedor de IA disponivel. Configure GROQ_API_KEY (recomendado) ou habilite outro provedor valido.",
        code: "AI_REPORT_UNAVAILABLE",
        statusCode: 503,
        exposeMessage: true
      });
    }

    return null;
  }

  const attemptErrors: Array<{ provider: RuntimeAiProvider; error: unknown }> = [];

  const uniqueProviderOrder = providerOrder.filter(
    (provider, index, list) => list.indexOf(provider) === index
  ) as RuntimeAiProvider[];

  for (const provider of uniqueProviderOrder) {
    try {
      const generated =
        provider === "gemini"
          ? await generateInsightWithGemini({
              ...input,
              mode: input.mode ?? "DEFAULT"
            })
          : provider === "groq"
            ? await generateInsightWithGroq({
                ...input,
                mode: input.mode ?? "DEFAULT"
              })
            : await generateInsightWithOllama({
                ...input,
                mode: input.mode ?? "DEFAULT"
              });

      if (!generated) {
        continue;
      }

      const sectionAnalyses = normalizeSectionAnalyses(generated.data.section_analyses);

      return {
        provider: generated.provider,
        model: generated.model,
        generatedAt: new Date().toISOString(),
        executiveHeadline: generated.data.executive_headline.trim(),
        executiveSummary: generated.data.executive_summary.trim(),
        fullReport: generated.data.full_report.trim(),
        decisionSuggested: mapDecisionLabel(generated.data.decision_suggested),
        difficultyLevel: generated.data.difficulty_level,
        riskOutlook: generated.data.risk_outlook.trim(),
        recommendedAction: generated.data.recommended_action.trim(),
        generalInfo: {
          objeto: generated.data.general_info.objeto.trim(),
          orgao: generated.data.general_info.orgao.trim(),
          modalidade: generated.data.general_info.modalidade.trim(),
          data: generated.data.general_info.data.trim(),
          valorEstimado: generated.data.general_info.valor_estimado.trim()
        },
        finalScore: Math.max(0, Math.min(100, Math.round(generated.data.final_score))),
        scoreBreakdown: {
          compatibilidade: generated.data.score_breakdown.compatibilidade,
          complexidade: generated.data.score_breakdown.complexidade,
          habilitacao: generated.data.score_breakdown.habilitacao,
          margem: generated.data.score_breakdown.margem,
          concorrencia: generated.data.score_breakdown.concorrencia,
          riscoJuridico: generated.data.score_breakdown.risco_juridico,
          operacional: generated.data.score_breakdown.operacional
        },
        scoreClassification: generated.data.score_classification,
        criticalAlerts: normalizeItems(generated.data.critical_alerts, 12),
        pointsOfAttention: normalizeItems(generated.data.points_of_attention, 12),
        technicalAnalysis: generated.data.technical_analysis.trim(),
        commercialViability: generated.data.commercial_viability.trim(),
        strategy: generated.data.strategy.trim(),
        nonParticipationReasons: normalizeItems(generated.data.non_participation_reasons, 12),
        finalConclusion: generated.data.final_conclusion.trim(),
        evidenceHighlights: normalizeItems(generated.data.evidence_highlights, 8),
        criticalFindings: normalizeItems(generated.data.critical_findings, 10),
        manualReviewFocus: normalizeItems(generated.data.manual_review_focus, 10),
        appealSupportPoints: normalizeItems(generated.data.appeal_support_points, 10),
        nextSteps: normalizeItems(generated.data.next_steps, 10),
        sectionAnalyses:
          sectionAnalyses.length > 0
            ? sectionAnalyses
            : buildFallbackSectionAnalyses({
                fullReport: generated.data.full_report.trim(),
                evidenceHighlights: generated.data.evidence_highlights
              }),
        cautionNote: generated.data.caution_note.trim()
      };
    } catch (error) {
      attemptErrors.push({ provider, error });
      reportAiLogger.warn("Failed to generate AI report insight with provider attempt.", {
        analysisId: input.analysis.id,
        provider,
        runtimeProvider: activeAiProvider,
        errorCode:
          error instanceof OllamaRequestError ||
          error instanceof GeminiRequestError ||
          error instanceof GroqRequestError
            ? error.code
            : "unknown",
        status:
          error instanceof OllamaRequestError ||
          error instanceof GeminiRequestError ||
          error instanceof GroqRequestError
            ? error.status
            : undefined,
        responseBody:
          error instanceof OllamaRequestError ||
          error instanceof GeminiRequestError ||
          error instanceof GroqRequestError
            ? error.responseBody
            : undefined,
        error
      });
    }
  }

  if (input.throwOnFailure) {
    const lastAttempt = attemptErrors[attemptErrors.length - 1];
    const message = lastAttempt
      ? buildAiFailureMessage(lastAttempt.error, lastAttempt.provider)
      : "Nao foi possivel gerar o relatorio pela IA neste momento.";

    throw new AppError({
      message,
      code: "AI_REPORT_UNAVAILABLE",
      statusCode: 503,
      exposeMessage: true
    });
  }

  return null;
}
