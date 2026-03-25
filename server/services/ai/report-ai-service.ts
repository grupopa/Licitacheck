import { z } from "zod";

import type { AiReportInsight, ReportSnapshot } from "@/lib/report-snapshot";
import { serverEnv } from "@/server/config/env";
import { logger } from "@/server/logging/logger";
import { GeminiRequestError, generateGeminiJson } from "@/server/services/ai/gemini-client";
import { generateOllamaJson, OllamaRequestError } from "@/server/services/ai/ollama-client";
import type { AnalysisDetail } from "@/types/domain";

const reportAiLogger = logger.child({
  scope: "report-ai-service"
});

const reportSnippetMaxChars = 2400;
const reportContextMaxDocuments = 6;
const reportContextMaxRequirements = 20;
const reportContextMaxPublicFindings = 12;
const reportContextMaxOutputTokens = Math.min(
  Math.max(serverEnv.GEMINI_MAX_OUTPUT_TOKENS, 1400),
  2048
);
const reportGeminiTimeoutMs = Math.max(serverEnv.GEMINI_TIMEOUT_MS, 30000);
const reportOllamaTimeoutMs = Math.max(serverEnv.OLLAMA_TIMEOUT_MS, 60000);

const decisionEnumSchema = z.enum([
  "PARTICIPAR",
  "PARTICIPAR_COM_RESSALVAS",
  "PARTICIPAR_APENAS_SE_SANAR_PENDENCIAS",
  "PEDIR_ESCLARECIMENTO_ANTES_DE_DECIDIR",
  "NAO_PARTICIPAR"
]);

const difficultyEnumSchema = z.enum(["BAIXO", "MEDIO", "ALTO"]);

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

function buildAiContext(analysis: AnalysisDetail, snapshot: ReportSnapshot) {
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
    reportSnapshot: {
      reportKind: snapshot.reportKind,
      summary: snapshot.summary,
      statusCounts: snapshot.statusCounts,
      criticalFindings: snapshot.criticalFindings.slice(0, 20),
      missingDocuments: snapshot.missingDocuments.slice(0, 20),
      manualReviewItems: snapshot.manualReviewItems.slice(0, 20),
      expiredItems: snapshot.expiredItems.slice(0, 20),
      opportunity: snapshot.opportunity
    },
    opportunityContext,
    publicFindings,
    highlightedRequirements,
    documentInventory
  };
}

function buildAiPrompt(analysis: AnalysisDetail, snapshot: ReportSnapshot) {
  const context = JSON.stringify(buildAiContext(analysis, snapshot), null, 2);

  return [
    "Voce e especialista em analise de editais de licitacao no Brasil, com foco em decisao comercial, tecnica, juridica e operacional.",
    "Sua tarefa e gerar um RELATORIO EXECUTIVO DE VIABILIDADE DE PARTICIPACAO para uso empresarial.",
    "NAO invente dados. Use apenas o contexto estruturado enviado.",
    "Quando alguma informacao nao estiver clara, escreva exatamente: NAO LOCALIZADO COM CLAREZA NO EDITAL.",
    "Quando houver divergencia entre itens do contexto (ex.: edital, termo, anexos), destaque explicitamente no relatorio.",
    "Escreva sempre em portugues do Brasil, tom profissional, direto e pratico.",
    "Mostre riscos, exigencias, armadilhas e acoes imediatas.",
    "Responda SOMENTE JSON valido, sem markdown fora dos campos JSON.",
    "",
    "Estrutura obrigatoria dentro do campo full_report (usar titulos numerados de 1 a 15):",
    "1. IDENTIFICACAO GERAL DA LICITACAO",
    "2. RESUMO EXECUTIVO",
    "3. OBJETO E ESCOPO REAL DA CONTRATACAO",
    "4. ANALISE DE VIABILIDADE DE PARTICIPACAO",
    "5. EXIGENCIAS TECNICAS DO OBJETO",
    "6. DOCUMENTOS DE HABILITACAO EXIGIDOS",
    "7. EXIGENCIAS DE QUALIFICACAO TECNICA",
    "8. ANALISE DE RISCOS E ARMADILHAS DO EDITAL",
    "9. PRAZOS CRITICOS",
    "10. ANALISE CONTRATUAL",
    "11. PONTOS PARA PEDIDO DE ESCLARECIMENTO OU IMPUGNACAO",
    "12. CHECKLIST PRATICO DE PARTICIPACAO",
    "13. MATRIZ DE DECISAO",
    "14. CONCLUSAO FINAL",
    "15. RESUMO DECISORIO FINAL",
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
    '  "caution_note": "nota de cautela assistiva",',
    '  "full_report": "relatorio completo em texto organizado, com as 15 secoes"',
    "}",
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
}) {
  const result = await generateOllamaJson({
    baseUrl: serverEnv.OLLAMA_BASE_URL,
    model: serverEnv.OLLAMA_MODEL,
    system: buildAiSystemPrompt(),
    prompt: buildAiPrompt(input.analysis, input.snapshot),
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
    prompt: buildAiPrompt(input.analysis, input.snapshot),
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

export async function generateAiReportInsight(input: {
  analysis: AnalysisDetail;
  snapshot: ReportSnapshot;
}): Promise<AiReportInsight | null> {
  if (!serverEnv.AI_ANALYSIS_ENABLED) {
    return null;
  }

  try {
    const generated =
      serverEnv.AI_PROVIDER === "gemini"
        ? await generateInsightWithGemini(input)
        : await generateInsightWithOllama(input);

    if (!generated) {
      return null;
    }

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
      cautionNote: generated.data.caution_note.trim()
    };
  } catch (error) {
    reportAiLogger.warn("Failed to generate AI report insight.", {
      analysisId: input.analysis.id,
      provider: serverEnv.AI_PROVIDER,
      errorCode:
        error instanceof OllamaRequestError || error instanceof GeminiRequestError
          ? error.code
          : "unknown",
      status:
        error instanceof OllamaRequestError || error instanceof GeminiRequestError
          ? error.status
          : undefined,
      responseBody:
        error instanceof OllamaRequestError || error instanceof GeminiRequestError
          ? error.responseBody
          : undefined,
      error
    });

    return null;
  }
}
