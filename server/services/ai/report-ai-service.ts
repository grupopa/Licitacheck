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
const reportSectionLabels = [
  "RESUMO EXECUTIVO",
  "ANALISE TECNICA DO OBJETO",
  "COMPATIBILIDADE COM A EMPRESA",
  "ANALISE DE HABILITACAO",
  "ANALISE DE RISCOS",
  "ANALISE DE COMPETITIVIDADE",
  "INDICIOS DE DIRECIONAMENTO",
  "ANALISE COMERCIAL",
  "DECISAO FINAL",
  "PLANO DE ACAO"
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
    "Voce e especialista senior em licitacoes publicas brasileiras (Lei 14.133/2021), com foco em decisao comercial, tecnica, juridica e operacional.",
    "Sua tarefa e gerar um RELATORIO EXECUTIVO DE VIABILIDADE claro, direto e pratico para decisao rapida.",
    "Fale em linguagem simples para time comercial iniciante, sem juridiques desnecessario.",
    "NAO invente dados. Use apenas o contexto estruturado enviado.",
    "Quando alguma informacao nao estiver clara, escreva exatamente: NAO LOCALIZADO COM CLAREZA NO EDITAL.",
    "Quando houver divergencia entre itens do contexto (edital, termo, anexos), destaque explicitamente.",
    "Use o businessProfile (quando presente) como perfil oficial da empresa via CNPJ para classificar compatibilidade, risco de aderencia e prioridade.",
    "Se businessProfile estiver ausente, sinalize no relatorio: PERFIL EMPRESARIAL POR CNPJ NAO CONFIGURADO.",
    isAiOnly
      ? "MODO AI_ONLY: priorize o texto dos documentos (EDITAL/TERMO/ANEXOS). Se nao houver texto legivel suficiente, use contexto estruturado oficial (PNCP, itens, valores e snapshot) sem inventar dados. Em conflito, destaque a divergencia e priorize fonte oficial com evidencia."
      : "MODO DEFAULT: use todo o contexto estruturado disponivel.",
    "Se houver valor estimado ou referencia no contexto estruturado, NAO declarar 'sem valor' sem explicar a divergencia.",
    "Seja extremamente objetivo: cada secao com no maximo 4 frases curtas.",
    "Mostre riscos, exigencias e acoes imediatas em bullets objetivos.",
    "Responda SOMENTE JSON valido, sem markdown fora dos campos JSON.",
    "",
    "Estrutura obrigatoria dentro do campo full_report (usar titulos numerados de 1 a 10):",
    "1. RESUMO EXECUTIVO",
    "2. ANALISE TECNICA DO OBJETO",
    "3. COMPATIBILIDADE COM A EMPRESA (CNPJ/CNAE)",
    "4. ANALISE DE HABILITACAO",
    "5. ANALISE DE RISCOS",
    "6. ANALISE DE COMPETITIVIDADE",
    "7. INDICIOS DE DIRECIONAMENTO",
    "8. ANALISE COMERCIAL",
    "9. DECISAO FINAL",
    "10. PLANO DE ACAO (SE PARTICIPAR)",
    "",
    "Formato JSON obrigatorio:",
    "{",
    '  "executive_headline": "manchete executiva curta",',
    '  "executive_summary": "resumo executivo consolidado",',
    '  "decision_suggested": "PARTICIPAR | PARTICIPAR_COM_RESSALVAS | PARTICIPAR_APENAS_SE_SANAR_PENDENCIAS | PEDIR_ESCLARECIMENTO_ANTES_DE_DECIDIR | NAO_PARTICIPAR",',
    '  "difficulty_level": "BAIXO | MEDIO | ALTO",',
    '  "risk_outlook": "frase objetiva de risco",',
    '  "recommended_action": "frase objetiva de acao",',
    '  "evidence_highlights": ["ate 8 evidencias curtas"],',
    '  "critical_findings": ["ate 10 achados prioritarios"],',
    '  "manual_review_focus": ["ate 10 focos de revisao humana"],',
    '  "appeal_support_points": ["ate 10 fundamentos para esclarecimento/impugnacao"],',
    '  "next_steps": ["ate 10 proximos passos praticos"],',
    '  "section_analyses": [',
    '    {',
    '      "section": "nome da secao (uma das 10 obrigatorias)",',
    '      "confidence": 0.0,',
    '      "summary": "sintese objetiva da secao",',
    '      "evidence": ["E1", "E2", "ou trecho curto com fonte"]',
    "    }",
    "  ],",
    '  "caution_note": "nota de cautela assistiva",',
    '  "full_report": "relatorio completo em texto organizado, com as 10 secoes"',
    "}",
    "",
    "Regras para section_analyses:",
    "- Preencha as 10 secoes sempre que houver base.",
    "- confidence entre 0 e 1 conforme qualidade da evidencia.",
    "- evidence deve priorizar IDs do evidenceCatalog (E1, E2, ...).",
    "- Se faltar base, mantenha confidence baixo e explicite NAO LOCALIZADO COM CLAREZA NO EDITAL.",
    "",
    `Contexto do caso (${analysis.kind}):`,
    context
  ].join("\n");
}

function buildAiSystemPrompt() {
  return [
    "Voce e um analista senior de licitacoes publicas brasileiras.",
    "Seu papel e consolidar dados estruturados em relatorio executivo para decisao empresarial.",
    "Nao invente fatos, nao omita riscos e mantenha linguagem objetiva.",
    "Sempre mantenha postura cautelosa quando faltar evidencia documental."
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
