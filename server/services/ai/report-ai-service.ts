import { z } from "zod";

import { type FinalDecisionV2 } from "@/lib/final-decision";
import type { AiReportInsight, ReportSnapshot } from "@/lib/report-snapshot";
import { serverEnv } from "@/server/config/env";
import { AppError } from "@/server/errors/app-error";
import { logger } from "@/server/logging/logger";
import {
  getRuntimeAiProvider,
  isRuntimeAiProviderRunnable,
  type RuntimeAiProvider
} from "@/server/services/ai/ai-provider-config";
import { recordAiProviderOutcome } from "@/server/services/ai/ai-orchestration-metrics";
import { GeminiRequestError, generateGeminiJson } from "@/server/services/ai/gemini-client";
import { generateGroqJson, GroqRequestError } from "@/server/services/ai/groq-client";
import { generateOllamaJson, OllamaRequestError } from "@/server/services/ai/ollama-client";
import { generateOpenAiJson, OpenAIRequestError } from "@/server/services/ai/openai-client";
import type { AnalysisDetail } from "@/types/domain";

const reportAiLogger = logger.child({
  scope: "report-ai-service"
});

const reportSnippetMaxChars = 520;
const reportContextMaxDocuments = 3;
const reportContextMaxRequirements = 10;
const reportContextMaxPublicFindings = 8;
const reportContextMaxOutputTokens = Math.min(
  Math.max(serverEnv.GEMINI_MAX_OUTPUT_TOKENS, 900),
  1536
);
const reportGeminiTimeoutMs = Math.max(serverEnv.GEMINI_TIMEOUT_MS, 30000);
const reportOllamaTimeoutMs = Math.max(serverEnv.OLLAMA_TIMEOUT_MS, 60000);
const reportGroqTimeoutMs = Math.max(serverEnv.GROQ_TIMEOUT_MS, 30000);
const reportOpenAiTimeoutMs = Math.max(serverEnv.OPENAI_TIMEOUT_MS, 30000);
const reportOllamaCooldownMs = 3 * 60 * 1000;
const reportGeminiCooldownMs = 5 * 60 * 1000;
const reportGroqCooldownMs = 3 * 60 * 1000;
const reportOpenAiCooldownMs = 3 * 60 * 1000;
let reportOllamaCooldownUntil = 0;
let reportGeminiCooldownUntil = 0;
let reportGroqCooldownUntil = 0;
let reportOpenAiCooldownUntil = 0;

function providerLabel(provider: RuntimeAiProvider) {
  if (provider === "openai") {
    return "OpenAI-compatible";
  }

  if (provider === "gemini") {
    return "Gemini";
  }

  if (provider === "groq") {
    return "Groq";
  }

  return "Ollama";
}

function getProviderCooldownRemainingMs(provider: RuntimeAiProvider) {
  const now = Date.now();

  if (provider === "openai") {
    return Math.max(0, reportOpenAiCooldownUntil - now);
  }

  if (provider === "ollama") {
    return Math.max(0, reportOllamaCooldownUntil - now);
  }

  if (provider === "gemini") {
    return Math.max(0, reportGeminiCooldownUntil - now);
  }

  return Math.max(0, reportGroqCooldownUntil - now);
}

function clearProviderCooldown(provider: RuntimeAiProvider) {
  if (provider === "openai") {
    reportOpenAiCooldownUntil = 0;
    return;
  }

  if (provider === "ollama") {
    reportOllamaCooldownUntil = 0;
    return;
  }

  if (provider === "gemini") {
    reportGeminiCooldownUntil = 0;
    return;
  }

  reportGroqCooldownUntil = 0;
}

function registerProviderCooldown(provider: RuntimeAiProvider, error: unknown) {
  if (provider === "openai") {
    if (!(error instanceof OpenAIRequestError)) {
      return;
    }

    if (error.code === "OPENAI_TIMEOUT" || error.code === "OPENAI_UNREACHABLE") {
      reportOpenAiCooldownUntil = Date.now() + reportOpenAiCooldownMs;
      return;
    }

    if (error.code === "OPENAI_RATE_LIMIT") {
      reportOpenAiCooldownUntil =
        Date.now() +
        (error.retryAfterMs && error.retryAfterMs > 0 ? error.retryAfterMs : reportOpenAiCooldownMs);
    }
    return;
  }

  if (provider === "ollama") {
    if (error instanceof OllamaRequestError && error.code === "OLLAMA_TIMEOUT") {
      reportOllamaCooldownUntil = Date.now() + reportOllamaCooldownMs;
    }
    return;
  }

  if (provider === "gemini") {
    if (error instanceof GeminiRequestError) {
      if (error.code === "GEMINI_TIMEOUT") {
        reportGeminiCooldownUntil = Date.now() + reportGeminiCooldownMs;
        return;
      }

      if (error.code === "GEMINI_RATE_LIMIT") {
        reportGeminiCooldownUntil =
          Date.now() +
          (error.retryAfterMs && error.retryAfterMs > 0 ? error.retryAfterMs : reportGeminiCooldownMs);
      }
    }
    return;
  }

  if (!(error instanceof GroqRequestError)) {
    return;
  }

  if (error.code === "GROQ_TIMEOUT") {
    reportGroqCooldownUntil = Date.now() + reportGroqCooldownMs;
    return;
  }

  if (error.code === "GROQ_RATE_LIMIT") {
    reportGroqCooldownUntil =
      Date.now() +
      (error.retryAfterMs && error.retryAfterMs > 0 ? error.retryAfterMs : reportGroqCooldownMs);
  }
}

function buildAiFailureMessage(error: unknown, provider: RuntimeAiProvider) {
  if (error instanceof OpenAIRequestError) {
    if (error.code === "OPENAI_RATE_LIMIT") {
      return "OpenAI-compatible atingiu limite de uso (HTTP 429). Aguarde alguns minutos ou ajuste quota/plano.";
    }

    if (error.code === "OPENAI_TIMEOUT") {
      return `OpenAI-compatible excedeu o tempo limite (${reportOpenAiTimeoutMs}ms).`;
    }

    if (error.status === 401 || error.status === 403) {
      return "OPENAI_API_KEY invalida ou sem permissao para o modelo configurado.";
    }

    if (
      error.code === "OPENAI_RESPONSE_SCHEMA_INVALID" ||
      error.code === "OPENAI_RESPONSE_JSON_INVALID"
    ) {
      return "OpenAI-compatible retornou resposta fora do formato esperado para este relatorio.";
    }

    return `OpenAI-compatible retornou erro (${error.code}${error.status ? ` / HTTP ${error.status}` : ""}).`;
  }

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

const decisionEnumSchema = z.enum(["PARTICIPAR", "DESCARTAR"]);
const impactEnumSchema = z.enum(["low", "medium", "high"]);
const opportunityLevelEnumSchema = z.enum(["high", "medium", "low"]);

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
type PromptStrictness = "STANDARD" | "STRICT_RETRY";
const keyFactorSchema = z
  .object({
    factor: z.string().trim().min(1).max(140),
    impact: impactEnumSchema,
    effect_on_decision: z.string().trim().min(1).max(220)
  })
  .strict();

const extractionSignalsSchema = z
  .object({
    object_summary: z.string().trim().min(1).max(420),
    technical_complexity: opportunityLevelEnumSchema,
    critical_requirements: z.array(z.string().trim().min(1).max(220)).max(20).catch([]),
    deadlines: z.array(z.string().trim().min(1).max(180)).max(20).catch([]),
    qualification_risks: z.array(z.string().trim().min(1).max(220)).max(20).catch([]),
    operational_risks: z.array(z.string().trim().min(1).max(220)).max(20).catch([]),
    legal_risks: z.array(z.string().trim().min(1).max(220)).max(20).catch([]),
    targeting_signals: z.array(z.string().trim().min(1).max(220)).max(20).catch([]),
    estimated_margin: opportunityLevelEnumSchema,
    estimated_competition: opportunityLevelEnumSchema
  })
  .strict();

const decisionOutputSchema = z
  .object({
    decision: decisionEnumSchema,
    main_reason: z.string().trim().min(1).max(300),
    key_factors: z.array(keyFactorSchema).min(1).max(5),
    critical_risks: z.array(z.string().trim().min(1).max(200)).max(12).catch([]),
    opportunity: z
      .object({
        margin: opportunityLevelEnumSchema,
        competition: opportunityLevelEnumSchema,
        attractiveness: opportunityLevelEnumSchema
      })
      .strict(),
    final_summary: z.string().trim().min(1).max(500)
  })
  .strict();

type ExtractionSignals = z.infer<typeof extractionSignalsSchema>;
type DecisionOutput = z.infer<typeof decisionOutputSchema>;
type GeneratedProviderResult<T> = {
  provider: RuntimeAiProvider;
  model: string;
  data: T;
};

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

function normalizeItems(items: string[], maxItems: number, maxChars = 220) {
  return [
    ...new Set(
      items
        .map((item) => limitText(item, maxChars))
        .map((item) => item.trim())
        .filter(Boolean)
    )
  ].slice(0, maxItems);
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

const genericFillerPatterns = [
  /\bdepende de analise\b/i,
  /\banalise adicional\b/i,
  /\bavaliar com cautela\b/i,
  /\brevisao humana\b/i,
  /\bsem base suficiente\b/i
];
const englishSignalPattern =
  /\b(the|and|or|with|without|recommended|participation|competition|need|manual|review|critical|requirements|estimated|margin|entry|avoid|risk|due|because|should|must|opportunity|summary|decision|high|medium|low)\b/gi;

function normalizeToken(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function isGenericOrLowValueText(value: string) {
  const normalized = normalizeToken(value);
  if (!normalized) {
    return true;
  }

  if (normalized.split(" ").length < 4) {
    return true;
  }

  return genericFillerPatterns.some((pattern) => pattern.test(normalized));
}

function hasStrongEnglishSignal(value: string) {
  const normalized = value.trim();
  if (!normalized) {
    return false;
  }

  const matches = normalized.match(englishSignalPattern);
  return (matches?.length ?? 0) >= 3;
}

function dedupeByMeaning(items: string[], maxItems: number, maxChars = 220) {
  const seen = new Set<string>();
  const result: string[] = [];

  for (const item of items) {
    const trimmed = limitText(item, maxChars).trim();
    if (!trimmed || isGenericOrLowValueText(trimmed)) {
      continue;
    }

    const fingerprint = normalizeToken(trimmed)
      .split(" ")
      .slice(0, 9)
      .join(" ");

    if (!fingerprint || seen.has(fingerprint)) {
      continue;
    }

    seen.add(fingerprint);
    result.push(trimmed);

    if (result.length >= maxItems) {
      break;
    }
  }

  return result;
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
  return decision;
}

function mapOpportunityLevelLabel(level: z.infer<typeof opportunityLevelEnumSchema>) {
  if (level === "high") {
    return "alto";
  }

  if (level === "medium") {
    return "medio";
  }

  return "baixo";
}

function classifyScore(input: {
  decision: z.infer<typeof decisionEnumSchema>;
  opportunity: {
    margin: z.infer<typeof opportunityLevelEnumSchema>;
    competition: z.infer<typeof opportunityLevelEnumSchema>;
    attractiveness: z.infer<typeof opportunityLevelEnumSchema>;
  };
  highImpactFactors: number;
  criticalRisks: number;
}) {
  const baseByDecision: Record<z.infer<typeof decisionEnumSchema>, number> = {
    PARTICIPAR: 82,
    DESCARTAR: 28
  };

  const levelWeight: Record<z.infer<typeof opportunityLevelEnumSchema>, number> = {
    high: 8,
    medium: 0,
    low: -8
  };

  const opportunityBalance =
    levelWeight[input.opportunity.margin] +
    levelWeight[input.opportunity.attractiveness] -
    levelWeight[input.opportunity.competition];
  const impactAdjustment = Math.min(input.highImpactFactors * 2, 8);
  const riskPenalty = Math.min(input.criticalRisks * 4, 16);

  const finalScore = Math.max(
    0,
    Math.min(100, Math.round(baseByDecision[input.decision] + opportunityBalance + impactAdjustment - riskPenalty))
  );

  return { finalScore };
}

function buildCompactSection(title: string, lines: string[]) {
  const validLines = normalizeItems(lines, 3, 240);
  if (validLines.length === 0) {
    return `${title}\n- NAO LOCALIZADO COM CLAREZA NO EDITAL`;
  }

  return `${title}\n${validLines.map((line) => `- ${line}`).join("\n")}`;
}

function buildCompactFullReport(input: {
  decisionLabel: string;
  mainReason: string;
  keyFactors: Array<{
    factor: string;
    impact: z.infer<typeof impactEnumSchema>;
    effectOnDecision: string;
  }>;
  criticalRisks: string[];
  opportunity: {
    margin: z.infer<typeof opportunityLevelEnumSchema>;
    competition: z.infer<typeof opportunityLevelEnumSchema>;
    attractiveness: z.infer<typeof opportunityLevelEnumSchema>;
  };
  generalInfo: {
    objeto: string;
    orgao: string;
    modalidade: string;
    data: string;
    valorEstimado: string;
  };
  executiveSummary: string;
  finalScore: number;
  finalSummary: string;
}) {
  return [
    buildCompactSection("1. INFORMACOES GERAIS", [
      `Objeto: ${input.generalInfo.objeto}`,
      `Orgao: ${input.generalInfo.orgao}`,
      `Modalidade/Data: ${input.generalInfo.modalidade} | ${input.generalInfo.data}`,
      `Valor estimado: ${input.generalInfo.valorEstimado}`
    ]),
    buildCompactSection("2. RESUMO INTELIGENTE", [input.executiveSummary]),
    buildCompactSection("3. SCORE FINAL", [
      `${input.finalScore}/100`,
      `Decisao: ${input.decisionLabel}`
    ]),
    buildCompactSection("4. DECISAO", [
      `Classificacao: ${input.decisionLabel}`,
      `Motivo principal: ${input.mainReason}`
    ]),
    buildCompactSection(
      "5. FATORES CHAVE",
      input.keyFactors.map((item) => `${item.factor} (${item.impact}): ${item.effectOnDecision}`)
    ),
    buildCompactSection("6. ALERTAS CRITICOS", input.criticalRisks),
    buildCompactSection("7. VIABILIDADE", [
      `Margem: ${mapOpportunityLevelLabel(input.opportunity.margin)}`,
      `Concorrencia: ${mapOpportunityLevelLabel(input.opportunity.competition)}`,
      `Atratividade: ${mapOpportunityLevelLabel(input.opportunity.attractiveness)}`
    ]),
    buildCompactSection("8. CONCLUSAO FINAL", [input.finalSummary])
  ].join("\n\n");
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

  const decisionSignalCandidates = [
    ...highlightedRequirements.map((requirement) => {
      if (requirement.required && requirement.status === "NOT_MATCHED") {
        return `Exigencia obrigatoria sem comprovacao: ${requirement.title}`;
      }

      if (requirement.required && requirement.status === "PENDING") {
        return `Exigencia obrigatoria pendente de validacao: ${requirement.title}`;
      }

      if (requirement.warnings.length > 0) {
        return `Alerta documental: ${requirement.warnings[0]}`;
      }

      return "";
    }),
    ...publicFindings.map((finding) => {
      if (finding.status === "ALERT") {
        return `Risco em fonte publica (${finding.source}): ${finding.summary}`;
      }

      return "";
    }),
    ...(snapshot.missingDocuments ?? []).map((item) => `Documento faltante: ${item}`),
    ...(snapshot.manualReviewItems ?? []).map((item) => `Revisao humana necessaria: ${item}`),
    opportunityContext
      ? `Competicao ${opportunityContext.competitionLevel}; recomendacao comercial ${opportunityContext.executiveStatus ?? "manual_review"}`
      : "",
    ...(snapshot.opportunity?.objectDiagnostics?.risks ?? []).map(
      (risk) => `Risco no objeto: ${risk}`
    ),
    ...(snapshot.opportunity?.sectionAnalyses ?? []).map(
      (section) => `${section.section}: ${section.summary}`
    ),
    snapshot.opportunity?.estimatedTotalValueCents
      ? `Valor estimado consolidado: ${formatBrlFromCents(snapshot.opportunity.estimatedTotalValueCents) ?? "nao informado"}`
      : ""
  ];

  const decisionSignals = dedupeByMeaning(decisionSignalCandidates, 10, 180).map((signal) => {
    const normalized = normalizeToken(signal);
    const highRisk =
      normalized.includes("faltante") ||
      normalized.includes("sem comprovacao") ||
      normalized.includes("alerta") ||
      normalized.includes("risco");
    const mediumRisk =
      normalized.includes("pendente") || normalized.includes("revisao") || normalized.includes("competicao");

    return {
      signal,
      impact: highRisk ? "high" : mediumRisk ? "medium" : "low"
    };
  });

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
    evidenceCatalog,
    decisionSignals
  };
}

function normalizeExtractionSignals(payload: ExtractionSignals): ExtractionSignals {
  return {
    object_summary: limitText(payload.object_summary, 420) || "Objeto nao localizado com clareza.",
    technical_complexity: payload.technical_complexity,
    critical_requirements: dedupeByMeaning(payload.critical_requirements, 12, 220),
    deadlines: dedupeByMeaning(payload.deadlines, 10, 180),
    qualification_risks: dedupeByMeaning(payload.qualification_risks, 10, 220),
    operational_risks: dedupeByMeaning(payload.operational_risks, 10, 220),
    legal_risks: dedupeByMeaning(payload.legal_risks, 10, 220),
    targeting_signals: dedupeByMeaning(payload.targeting_signals, 8, 220),
    estimated_margin: payload.estimated_margin,
    estimated_competition: payload.estimated_competition
  };
}

function buildExtractionPrompt(
  analysis: AnalysisDetail,
  snapshot: ReportSnapshot,
  businessProfile: ReportBusinessProfileContext | null,
  mode: ReportAiMode,
  strictness: PromptStrictness = "STANDARD"
) {
  const contextData = buildAiContext(analysis, snapshot, businessProfile, mode);
  const context = JSON.stringify(contextData, null, 2);
  const strictRetry = strictness === "STRICT_RETRY";
  const modeLabel =
    mode === "AI_ONLY"
      ? "MODE=AI_ONLY: prioritize editable/document evidence; use structured metadata only when needed."
      : "MODE=DEFAULT: use full structured evidence set.";

  return [
    "You are an internal extraction engine.",
    "Read the tender content and extract only structured decision-relevant signals.",
    "Do not generate user-facing analysis.",
    "Do not explain.",
    "Do not summarize extensively.",
    "Write extracted text values in Brazilian Portuguese (pt-BR).",
    "Return internal JSON only:",
    "{",
    '  "object_summary": "",',
    '  "technical_complexity": "low | medium | high",',
    '  "critical_requirements": [],',
    '  "deadlines": [],',
    '  "qualification_risks": [],',
    '  "operational_risks": [],',
    '  "legal_risks": [],',
    '  "targeting_signals": [],',
    '  "estimated_margin": "low | medium | high",',
    '  "estimated_competition": "low | medium | high"',
    "}",
    modeLabel,
    strictRetry
      ? "STRICT RETRY MODE: remove weak signals, keep only high-impact extraction signals."
      : "STANDARD MODE: concise extraction.",
    "",
    `Case context (${analysis.kind}):`,
    context
  ].join("\n");
}

function buildExtractionSystemPrompt(strictness: PromptStrictness = "STANDARD") {
  return [
    "You are an internal extraction engine for Brazilian public procurement.",
    "Return only structured extraction signals in JSON.",
    "No commentary, no markdown, no prose outside JSON.",
    "Output text fields in Brazilian Portuguese (pt-BR).",
    strictness === "STRICT_RETRY"
      ? "Strict mode: keep only high-impact and non-generic signals."
      : "Default mode: concise extraction."
  ].join(" ");
}

function buildDecisionPrompt(input: {
  analysis: AnalysisDetail;
  snapshot: ReportSnapshot;
  businessProfile: ReportBusinessProfileContext | null;
  mode: ReportAiMode;
  extractedSignals: ExtractionSignals;
  strictness?: PromptStrictness;
}) {
  const strictRetry = input.strictness === "STRICT_RETRY";
  const decisionContext = {
    analysis: {
      id: input.analysis.id,
      kind: input.analysis.kind,
      caseName: limitText(input.analysis.caseName, 220),
      agency: limitText(input.analysis.agency, 180),
      editalNumber: limitText(input.analysis.editalNumber, 80),
      sessionDate: input.analysis.sessionDate.toISOString()
    },
    mode: input.mode,
    businessProfile: input.businessProfile
      ? {
          cnpj: input.businessProfile.cnpj,
          companyName: input.businessProfile.companyName,
          primaryCnaeCode: input.businessProfile.primaryCnaeCode,
          keywordHints: input.businessProfile.keywordHints.slice(0, 20)
        }
      : null,
    opportunitySignals: {
      editalData: input.snapshot.opportunity?.structuredAnalysis ?? null,
      competitionLevel: input.snapshot.opportunity?.competitionLevel ?? null,
      executiveStatus: input.snapshot.opportunity?.executiveStatus ?? null,
      estimatedTotalValueLabel: formatBrlFromCents(input.snapshot.opportunity?.estimatedTotalValueCents),
      missingDocuments: input.snapshot.missingDocuments.slice(0, 12),
      manualReviewItems: input.snapshot.manualReviewItems.slice(0, 12),
      criticalFindings: input.snapshot.criticalFindings.slice(0, 12)
    },
    extractedSignals: input.extractedSignals
  };

  return [
    "You are an executive bid decision engine specialized in Brazilian public procurement.",
    "You are not a summarizer.",
    "You are not a general assistant.",
    "You are evaluated by decision quality.",
    "Prioritize decision over explanation.",
    "Too much information is considered an error.",
    "Only include information that changes the participation decision.",
    "If more than 10 relevant findings exist, select only the top 5 by business impact.",
    "Precision is more important than completeness.",
    "All user-facing fields MUST be in Brazilian Portuguese (pt-BR). English output is invalid.",
    "Do not invent legal grounds.",
    "If uncertain, use conservative and practical judgment.",
    "",
    "Return valid JSON only with this exact shape:",
    "{",
    '  "decision": "PARTICIPAR | DESCARTAR",',
    '  "main_reason": "string, max 300 chars",',
    '  "key_factors": [',
    '    {',
    '      "factor": "string",',
    '      "impact": "low | medium | high",',
    '      "effect_on_decision": "string"',
    "    }",
    "  ],",
    '  "critical_risks": ["string"],',
    '  "opportunity": {',
    '    "margin": "high | medium | low",',
    '    "competition": "high | medium | low",',
    '    "attractiveness": "high | medium | low"',
    "  },",
    '  "final_summary": "string, max 500 chars"',
    "}",
    "",
    "Rules:",
    "- No markdown, no comments, no extra keys.",
    "- Never use generic phrases. Every item must cite a concrete edital datum, risk, deadline, requirement or missing field from Decision context JSON.",
    "- Do not decide if core edital data is absent; list the missing data as a critical risk and be conservative.",
    "- Do not treat proposal start as session date. Use session date first; if absent, use proposal end only as a deadline fallback.",
    "- key_factors max 5.",
    "- No repeated points.",
    "- Portuguese only (pt-BR) for main_reason, key_factors, critical_risks and final_summary.",
    strictRetry
      ? "- STRICT RETRY: shorten fields aggressively, remove all low-value details."
      : "- Keep answer concise and decision-focused.",
    "",
    "Decision context JSON:",
    JSON.stringify(decisionContext, null, 2)
  ].join("\n");
}

function buildDecisionSystemPrompt(strictness: PromptStrictness = "STANDARD") {
  return [
    "You are an executive bid decision engine specialized in Brazilian public procurement.",
    "You are not a summarizer and not a general assistant.",
    "Prioritize decision quality over completeness.",
    "Use only high-impact evidence for participation decision.",
    "All user-facing output must be in Brazilian Portuguese (pt-BR).",
    strictness === "STRICT_RETRY"
      ? "Ultra-compact mode enabled: keep only decisive and high-impact findings."
      : "Compact decision mode enabled."
  ].join(" ");
}

function isMeaningfullyDifferent(a: string, b: string) {
  const na = normalizeToken(a);
  const nb = normalizeToken(b);
  if (!na || !nb) {
    return false;
  }

  if (na === nb) {
    return false;
  }

  const aTokens = new Set(na.split(" ").filter(Boolean));
  const bTokens = new Set(nb.split(" ").filter(Boolean));
  const overlap = [...aTokens].filter((token) => bTokens.has(token)).length;
  const unionSize = new Set([...aTokens, ...bTokens]).size;

  return unionSize > 0 ? overlap / unionSize < 0.78 : false;
}

function validateDecisionPayload(payload: z.infer<typeof decisionOutputSchema>) {
  if (!payload.decision) {
    return { valid: false, reason: "Decision ausente." };
  }

  if (!Array.isArray(payload.key_factors) || payload.key_factors.length === 0) {
    return { valid: false, reason: "key_factors vazio." };
  }

  if (payload.key_factors.length > 5) {
    return { valid: false, reason: "key_factors excede limite." };
  }

  if (payload.main_reason.trim().length > 300 || payload.main_reason.trim().length < 20) {
    return { valid: false, reason: "main_reason fora do tamanho esperado." };
  }

  if (payload.final_summary.trim().length > 500 || payload.final_summary.trim().length < 30) {
    return { valid: false, reason: "final_summary fora do tamanho esperado." };
  }

  if (isGenericOrLowValueText(payload.main_reason) || isGenericOrLowValueText(payload.final_summary)) {
    return { valid: false, reason: "Texto generico detectado." };
  }

  const userFacingTexts = [
    payload.main_reason,
    payload.final_summary,
    ...payload.key_factors.flatMap((factor) => [factor.factor, factor.effect_on_decision]),
    ...payload.critical_risks
  ];
  const hasEnglishOutput = userFacingTexts.some((text) => hasStrongEnglishSignal(text));
  if (hasEnglishOutput) {
    return { valid: false, reason: "Idioma invalido detectado (ingles)." };
  }

  return { valid: true as const };
}

function normalizeDecisionPayload(payload: DecisionOutput, extractedSignals: ExtractionSignals) {
  let keyFactors = payload.key_factors
    .map((factor) => ({
      factor: limitText(factor.factor, 140),
      impact: factor.impact,
      effect_on_decision: limitText(factor.effect_on_decision, 220)
    }))
    .filter(
      (factor) =>
        !isGenericOrLowValueText(factor.factor) && !isGenericOrLowValueText(factor.effect_on_decision)
    )
    .filter((factor, index, list) => {
      const normalized = normalizeToken(`${factor.factor} ${factor.effect_on_decision}`);
      return (
        normalized.length > 0 &&
        list.findIndex((item) => normalizeToken(`${item.factor} ${item.effect_on_decision}`) === normalized) ===
          index
      );
    })
    .slice(0, 5);

  keyFactors = keyFactors.map((factor, index) => {
    if (!hasStrongEnglishSignal(`${factor.factor} ${factor.effect_on_decision}`)) {
      return factor;
    }

    const fallbackFactor =
      extractedSignals.critical_requirements[index] ??
      extractedSignals.qualification_risks[index] ??
      extractedSignals.operational_risks[index] ??
      extractedSignals.legal_risks[index] ??
      `Ponto critico ${index + 1}`;

    return {
      factor: limitText(fallbackFactor, 140),
      impact: factor.impact,
      effect_on_decision: "Validar este ponto antes da decisao final."
    };
  });

  if (keyFactors.length === 0) {
    const fallbackFactorCandidates = dedupeByMeaning(
      [
        ...extractedSignals.critical_requirements,
        ...extractedSignals.qualification_risks,
        ...extractedSignals.operational_risks,
        ...extractedSignals.legal_risks
      ],
      5,
      200
    );
    keyFactors = fallbackFactorCandidates.map((factor) => ({
      factor: limitText(factor, 140),
      impact: "medium" as const,
      effect_on_decision: "Validar este ponto antes de confirmar participacao."
    }));
  }

  const criticalRisksRaw = dedupeByMeaning(
    [
      ...payload.critical_risks,
      ...extractedSignals.qualification_risks,
      ...extractedSignals.operational_risks,
      ...extractedSignals.legal_risks,
      ...extractedSignals.targeting_signals
    ],
    8,
    200
  );
  const criticalRisks = criticalRisksRaw.filter((risk) => !hasStrongEnglishSignal(risk)).slice(0, 8);
  let mainReason = limitText(payload.main_reason, 300);
  let finalSummary = limitText(payload.final_summary, 500);

  if (isGenericOrLowValueText(mainReason) || hasStrongEnglishSignal(mainReason)) {
    mainReason = limitText(
      [
        extractedSignals.object_summary,
        extractedSignals.critical_requirements[0],
        extractedSignals.qualification_risks[0] ?? extractedSignals.operational_risks[0]
      ]
        .filter(Boolean)
        .join(" | "),
      300
    );
  }

  if (isGenericOrLowValueText(finalSummary) || hasStrongEnglishSignal(finalSummary)) {
    finalSummary = limitText(
      `${mainReason}. Decisao final: ${payload.decision}.`,
      500
    );
  }

  const fallbackCriticalRisks =
    criticalRisks.length > 0
      ? criticalRisks
      : dedupeByMeaning(
          [
            ...extractedSignals.qualification_risks,
            ...extractedSignals.operational_risks,
            ...extractedSignals.legal_risks,
            ...extractedSignals.targeting_signals
          ],
          5,
          200
        );

  const cleanedSummary = isMeaningfullyDifferent(mainReason, finalSummary)
    ? finalSummary
    : `${finalSummary}. Foco na decisao: ${mainReason}`.slice(0, 500);

  return {
    decision: payload.decision,
    main_reason: mainReason,
    key_factors: keyFactors,
    critical_risks: fallbackCriticalRisks,
    opportunity: payload.opportunity,
    final_summary: cleanedSummary
  };
}

async function runProviderJson<T>(input: {
  provider: RuntimeAiProvider;
  analysisId: string;
  system: string;
  prompt: string;
  schema: z.ZodType<T>;
}): Promise<GeneratedProviderResult<T> | null> {
  if (input.provider === "openai") {
    if (!serverEnv.openaiApiKey) {
      reportAiLogger.warn("Skipping AI report generation because OPENAI_API_KEY is not configured.", {
        analysisId: input.analysisId
      });
      return null;
    }

    const result = await generateOpenAiJson({
      baseUrl: serverEnv.OPENAI_BASE_URL,
      apiKey: serverEnv.openaiApiKey,
      model: serverEnv.OPENAI_MODEL,
      system: input.system,
      prompt: input.prompt,
      schema: input.schema,
      timeoutMs: reportOpenAiTimeoutMs,
      maxTokens: reportContextMaxOutputTokens,
      extraHeaders: {
        "HTTP-Referer": serverEnv.APP_BASE_URL,
        "X-OpenRouter-Title": "LicitaCheck"
      }
    });

    return {
      provider: "openai",
      model: result.model,
      data: result.data
    };
  }

  if (input.provider === "gemini") {
    if (!serverEnv.geminiApiKey) {
      reportAiLogger.warn("Skipping AI report generation because GEMINI_API_KEY is not configured.", {
        analysisId: input.analysisId
      });
      return null;
    }

    const result = await generateGeminiJson({
      baseUrl: serverEnv.GEMINI_BASE_URL,
      apiKey: serverEnv.geminiApiKey,
      model: serverEnv.GEMINI_MODEL,
      system: input.system,
      prompt: input.prompt,
      schema: input.schema,
      timeoutMs: reportGeminiTimeoutMs,
      maxTokens: reportContextMaxOutputTokens
    });

    return {
      provider: "gemini",
      model: result.model,
      data: result.data
    };
  }

  if (input.provider === "groq") {
    if (!serverEnv.groqApiKey) {
      reportAiLogger.warn("Skipping AI report generation because GROQ_API_KEY is not configured.", {
        analysisId: input.analysisId
      });
      return null;
    }

    const result = await generateGroqJson({
      baseUrl: serverEnv.GROQ_BASE_URL,
      apiKey: serverEnv.groqApiKey,
      model: serverEnv.GROQ_MODEL,
      system: input.system,
      prompt: input.prompt,
      schema: input.schema,
      timeoutMs: reportGroqTimeoutMs,
      maxTokens: reportContextMaxOutputTokens
    });

    return {
      provider: "groq",
      model: result.model,
      data: result.data
    };
  }

  const result = await generateOllamaJson({
    baseUrl: serverEnv.OLLAMA_BASE_URL,
    model: serverEnv.OLLAMA_MODEL,
    system: input.system,
    prompt: input.prompt,
    schema: input.schema,
    timeoutMs: reportOllamaTimeoutMs,
    keepAlive: serverEnv.OLLAMA_KEEP_ALIVE,
    maxTokens: reportContextMaxOutputTokens
  });

  return {
    provider: "ollama",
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
  const providerCandidates: RuntimeAiProvider[] = [
    activeAiProvider,
    "openai",
    "groq",
    "gemini",
    "ollama"
  ];
  const providerOrder = providerCandidates
    .filter((provider, index, list) => list.indexOf(provider) === index)
    .filter((provider) => isRuntimeAiProviderRunnable(provider));

  if (providerOrder.length === 0) {
    if (input.throwOnFailure) {
      throw new AppError({
        message:
          "Nenhum provedor de IA disponivel. Configure OPENAI_API_KEY/GROQ_API_KEY (recomendado) ou habilite outro provedor valido.",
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
    const cooldownRemainingMs = getProviderCooldownRemainingMs(provider);

    if (cooldownRemainingMs > 0) {
      recordAiProviderOutcome({
        scope: "report",
        provider,
        outcome: "cooldown_skip",
        cooldownMs: cooldownRemainingMs
      });
      reportAiLogger.info("Skipping provider in cooldown for report generation.", {
        analysisId: input.analysis.id,
        provider,
        runtimeProvider: activeAiProvider,
        cooldownRemainingMs
      });
      continue;
    }

    try {
      const strictnessOrder: PromptStrictness[] = ["STANDARD", "STRICT_RETRY"];

      for (const strictness of strictnessOrder) {
        const mode = input.mode ?? "DEFAULT";

        const extracted = await runProviderJson({
          provider,
          analysisId: input.analysis.id,
          system: buildExtractionSystemPrompt(strictness),
          prompt: buildExtractionPrompt(
            input.analysis,
            input.snapshot,
            input.businessProfile,
            mode,
            strictness
          ),
          schema: extractionSignalsSchema
        });

        if (!extracted) {
          continue;
        }

        const extractedSignals = normalizeExtractionSignals(extracted.data);

        const generated = await runProviderJson({
          provider,
          analysisId: input.analysis.id,
          system: buildDecisionSystemPrompt(strictness),
          prompt: buildDecisionPrompt({
            analysis: input.analysis,
            snapshot: input.snapshot,
            businessProfile: input.businessProfile,
            mode,
            extractedSignals,
            strictness
          }),
          schema: decisionOutputSchema
        });

        if (!generated) {
          continue;
        }

        const normalizedPayload = normalizeDecisionPayload(generated.data, extractedSignals);
        const quality = validateDecisionPayload(normalizedPayload);

        if (!quality.valid) {
          reportAiLogger.warn("AI decision payload failed quality validation.", {
            analysisId: input.analysis.id,
            provider,
            strictness,
            reason: quality.reason
          });

          if (strictness === "STRICT_RETRY") {
            throw new AppError({
              message: "A resposta da IA voltou generica ou fora do padrao decisorio.",
              code: "AI_REPORT_INVALID_PAYLOAD",
              statusCode: 502,
              exposeMessage: true
            });
          }

          continue;
        }

        const decisionSuggested = mapDecisionLabel(normalizedPayload.decision);
        const highImpactFactors = normalizedPayload.key_factors.filter(
          (factor) => factor.impact === "high"
        ).length;
        const scoreMeta = classifyScore({
          decision: normalizedPayload.decision,
          opportunity: normalizedPayload.opportunity,
          highImpactFactors,
          criticalRisks: normalizedPayload.critical_risks.length
        });
        const finalScore = scoreMeta.finalScore;
        const objectSummary =
          limitText(extractedSignals.object_summary, 420) ||
          limitText(input.snapshot.opportunity?.procurementObject, 420) ||
          limitText(input.analysis.caseName, 420);
        const valueLabel =
          formatBrlFromCents(input.snapshot.opportunity?.estimatedTotalValueCents) ??
          "NAO LOCALIZADO COM CLAREZA NO EDITAL";
        const generalInfo = {
          objeto: objectSummary || "NAO LOCALIZADO COM CLAREZA NO EDITAL",
          orgao: limitText(input.analysis.agency, 180) || "NAO LOCALIZADO COM CLAREZA NO EDITAL",
          modalidade:
            input.analysis.kind === "OPPORTUNITY_SCOUT" ? "Licitacao" : "Analise documental",
          data: input.analysis.sessionDate.toLocaleString("pt-BR"),
          valorEstimado: valueLabel
        };

        const criticalAlerts = dedupeByMeaning(normalizedPayload.critical_risks, 8, 200);
        const pointsOfAttention = dedupeByMeaning(
          normalizedPayload.key_factors.map(
            (factor) => `${factor.factor}: ${factor.effect_on_decision}`
          ),
          5,
          220
        );
        const favorPoints = dedupeByMeaning(
          [
            ...normalizedPayload.key_factors
              .filter((factor) => factor.impact !== "high")
              .map((factor) => factor.factor),
            input.snapshot.opportunity?.competitionSummary,
            input.snapshot.opportunity?.pricingPositioningSummary,
            input.snapshot.opportunity?.marketSourceSummary
          ].filter((item): item is string => Boolean(item)),
          6,
          220
        );
        const finalDecision: FinalDecisionV2 = {
          decision: normalizedPayload.decision,
          summary: normalizedPayload.final_summary,
          favorPoints,
          attentionPoints: dedupeByMeaning([...criticalAlerts, ...pointsOfAttention], 8, 220),
          basicInfo: {
            objeto: generalInfo.objeto,
            orgao: generalInfo.orgao,
            dataSessao: generalInfo.data,
            valorEstimado: generalInfo.valorEstimado
          },
          sourceVersion: "v2"
        };
        const executiveHeadline = limitText(decisionSuggested, 110);
        const executiveSummary = limitText(normalizedPayload.final_summary, 500);
        const riskOutlook = limitText(normalizedPayload.main_reason, 240);
        const technicalAnalysis = limitText(
          normalizedPayload.key_factors
            .filter((factor) => factor.impact !== "low")
            .map((factor) => `${factor.factor}: ${factor.effect_on_decision}`)
            .join(" | "),
          520
        );
        const baseStructuredAnalysis = input.snapshot.opportunity?.structuredAnalysis;
        const structuredAnalysis = baseStructuredAnalysis
          ? {
              ...baseStructuredAnalysis,
              execucao:
                technicalAnalysis ||
                baseStructuredAnalysis.execucao ||
                "Execução não localizada com clareza no edital.",
              analise: {
                pontos_criticos:
                  finalDecision.attentionPoints.length > 0
                    ? finalDecision.attentionPoints
                    : baseStructuredAnalysis.analise.pontos_criticos,
                pontos_favoraveis:
                  finalDecision.favorPoints.length > 0
                    ? finalDecision.favorPoints
                    : baseStructuredAnalysis.analise.pontos_favoraveis,
                lacunas:
                  baseStructuredAnalysis.analise.lacunas.length > 0
                    ? baseStructuredAnalysis.analise.lacunas
                    : ["Sem lacunas adicionais localizadas além dos campos estruturados."]
              },
              decisao: finalDecision
            }
          : undefined;
        const commercialViability = limitText(
          `Margem ${mapOpportunityLevelLabel(normalizedPayload.opportunity.margin)}, atratividade ${mapOpportunityLevelLabel(normalizedPayload.opportunity.attractiveness)}, concorrencia ${mapOpportunityLevelLabel(normalizedPayload.opportunity.competition)}.`,
          520
        );
        const strategy = limitText(
          normalizedPayload.decision === "PARTICIPAR"
            ? "Preparar proposta e conferir pontos de atenção antes do envio."
            : "Não avançar antes de resolver os pontos de atenção identificados.",
          520
        );
        const nonParticipationReasons =
          normalizedPayload.decision === "DESCARTAR"
            ? dedupeByMeaning(
                [
                  ...normalizedPayload.critical_risks,
                  ...normalizedPayload.key_factors.map((factor) => factor.effect_on_decision)
                ],
                5,
                220
              )
            : [];
        const finalConclusion = limitText(normalizedPayload.final_summary, 420);
        const evidenceHighlights = dedupeByMeaning(
          normalizedPayload.key_factors.map((factor) => factor.factor),
          5,
          180
        );
        const criticalFindings = criticalAlerts;
        const manualReviewFocus = dedupeByMeaning(
          normalizedPayload.key_factors
            .filter((factor) => factor.impact !== "low")
            .map((factor) => factor.factor),
          5,
          180
        );
        const appealSupportPoints = dedupeByMeaning(
          normalizedPayload.critical_risks,
          5,
          180
        );
        const nextSteps = dedupeByMeaning(
          [strategy, ...normalizedPayload.key_factors.map((factor) => factor.effect_on_decision)],
          5,
          180
        );

        const scoreBreakdown = {
          compatibilidade: normalizedPayload.decision === "PARTICIPAR" ? 18 : 6,
          complexidade:
            normalizedPayload.opportunity.competition === "high"
              ? 6
              : normalizedPayload.opportunity.competition === "medium"
                ? 9
                : 12,
          habilitacao: Math.max(3, 15 - Math.min(criticalAlerts.length, 6) * 2),
          margem:
            normalizedPayload.opportunity.margin === "high"
              ? 18
              : normalizedPayload.opportunity.margin === "medium"
                ? 12
                : 6,
          concorrencia:
            normalizedPayload.opportunity.competition === "high"
              ? 3
              : normalizedPayload.opportunity.competition === "medium"
                ? 6
                : 9,
          riscoJuridico: Math.max(2, 10 - Math.min(criticalAlerts.length, 4) * 2),
          operacional:
            normalizedPayload.opportunity.attractiveness === "high"
              ? 8
              : normalizedPayload.opportunity.attractiveness === "medium"
                ? 6
                : 4
        };

        const sectionAnalyses = normalizedPayload.key_factors.map((factor, index) => ({
          section: `Fator ${index + 1}`,
          confidence: factor.impact === "high" ? 0.82 : factor.impact === "medium" ? 0.7 : 0.58,
          summary: factor.effect_on_decision,
          evidence: [factor.factor]
        }));

        const compactFullReport = buildCompactFullReport({
          decisionLabel: decisionSuggested,
          mainReason: normalizedPayload.main_reason,
          keyFactors: normalizedPayload.key_factors.map((factor) => ({
            factor: factor.factor,
            impact: factor.impact,
            effectOnDecision: factor.effect_on_decision
          })),
          criticalRisks: criticalAlerts,
          opportunity: normalizedPayload.opportunity,
          generalInfo,
          executiveSummary,
          finalScore,
          finalSummary: normalizedPayload.final_summary
        });

        const difficultyLevel =
          normalizedPayload.opportunity.competition === "high" || criticalAlerts.length >= 4
            ? "ALTO"
            : normalizedPayload.opportunity.competition === "medium" || criticalAlerts.length >= 2
              ? "MEDIO"
              : "BAIXO";

        clearProviderCooldown(provider);
        recordAiProviderOutcome({
          scope: "report",
          provider,
          outcome: "success"
        });

        return {
          provider: generated.provider,
          model: generated.model,
          generatedAt: new Date().toISOString(),
          executiveHeadline,
          executiveSummary,
          fullReport: compactFullReport,
          structuredAnalysis,
          finalDecision,
          difficultyLevel,
          riskOutlook,
          generalInfo,
          finalScore,
          scoreBreakdown,
          criticalAlerts,
          pointsOfAttention,
          technicalAnalysis,
          commercialViability,
          strategy,
          nonParticipationReasons,
          finalConclusion,
          evidenceHighlights,
          criticalFindings,
          manualReviewFocus,
          appealSupportPoints,
          nextSteps,
          sectionAnalyses,
          cautionNote:
            "Analise sintetica para decisao rapida. Confirmar anexos e edital oficial antes de protocolar proposta.",
          extractedSignals: {
            objectSummary: extractedSignals.object_summary,
            technicalComplexity: extractedSignals.technical_complexity,
            criticalRequirements: extractedSignals.critical_requirements,
            deadlines: extractedSignals.deadlines,
            qualificationRisks: extractedSignals.qualification_risks,
            operationalRisks: extractedSignals.operational_risks,
            legalRisks: extractedSignals.legal_risks,
            targetingSignals: extractedSignals.targeting_signals,
            estimatedMargin: extractedSignals.estimated_margin,
            estimatedCompetition: extractedSignals.estimated_competition
          }
        };
      }
    } catch (error) {
      registerProviderCooldown(provider, error);
      const errorCode =
        error instanceof OpenAIRequestError ||
        error instanceof OllamaRequestError ||
        error instanceof GeminiRequestError ||
        error instanceof GroqRequestError
          ? error.code
          : "unknown";
      recordAiProviderOutcome({
        scope: "report",
        provider,
        outcome: "failure",
        errorCode,
        cooldownMs: getProviderCooldownRemainingMs(provider)
      });
      attemptErrors.push({ provider, error });
      reportAiLogger.warn("Failed to generate AI report insight with provider attempt.", {
        analysisId: input.analysis.id,
        provider,
        runtimeProvider: activeAiProvider,
        cooldownRemainingMs: getProviderCooldownRemainingMs(provider),
        errorCode,
        status:
          error instanceof OpenAIRequestError ||
          error instanceof OllamaRequestError ||
          error instanceof GeminiRequestError ||
          error instanceof GroqRequestError
            ? error.status
            : undefined,
        responseBody:
          error instanceof OpenAIRequestError ||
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
