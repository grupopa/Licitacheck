import { z } from "zod";

import type { AiReportInsight, ReportSnapshot } from "@/lib/report-snapshot";
import { serverEnv } from "@/server/config/env";
import { logger } from "@/server/logging/logger";
import { generateOllamaJson } from "@/server/services/ai/ollama-client";
import type { AnalysisDetail } from "@/types/domain";

const reportAiLogger = logger.child({
  scope: "report-ai-service",
  provider: "ollama"
});

const aiPayloadSchema = z.object({
  executive_headline: z.string().min(1).max(180),
  executive_summary: z.string().min(1).max(1200),
  risk_outlook: z.string().min(1).max(260),
  recommended_action: z.string().min(1).max(260),
  evidence_highlights: z.array(z.string().min(1)).max(4),
  critical_findings: z.array(z.string().min(1)).max(5),
  manual_review_focus: z.array(z.string().min(1)).max(5),
  appeal_support_points: z.array(z.string().min(1)).max(5),
  next_steps: z.array(z.string().min(1)).max(5),
  caution_note: z.string().min(1).max(400)
});

function limitText(value: string | null | undefined, maxLength: number) {
  if (!value) {
    return "";
  }

  return value.length > maxLength ? `${value.slice(0, maxLength - 1).trim()}...` : value;
}

function normalizeItems(items: string[], maxItems: number) {
  return [...new Set(items.map((item) => item.trim()).filter(Boolean))].slice(0, maxItems);
}

function buildAiContext(analysis: AnalysisDetail, snapshot: ReportSnapshot) {
  const highlightedRequirements = analysis.extractedRequirements
    .filter(
      (requirement) =>
        requirement.requirementMatch?.status === "NON_COMPLIANT" ||
        requirement.requirementMatch?.status === "MANUAL_REVIEW" ||
        requirement.requirementMatch?.status === "PARTIALLY_COMPLIANT"
    )
    .slice(0, 10)
    .map((requirement) => ({
      category: requirement.category,
      title: requirement.title,
      description: limitText(requirement.description, 280),
      sourceSection: requirement.sourceSection,
      status: requirement.requirementMatch?.status ?? "PENDING",
      explanation: limitText(requirement.requirementMatch?.explanation, 360),
      warnings: Array.isArray(requirement.requirementMatch?.warnings)
        ? (requirement.requirementMatch?.warnings as string[]).slice(0, 4)
        : []
    }));

  const publicFindings = analysis.publicSourceChecks.map((check) => ({
    source: check.source,
    status: check.status,
    summary: limitText(check.summary, 260),
    findings: Array.isArray(check.findings) ? (check.findings as string[]).slice(0, 4) : []
  }));

  const documentInventory = analysis.uploadedDocuments.slice(0, 16).map((document) => ({
    name: document.originalName,
    bucket: document.bucket,
    category: document.category,
    extractionStatus: document.extractionStatus,
    unreadable: document.unreadable,
    parsedExpiryDate: document.parsedExpiryDate?.toISOString() ?? null,
    notes: limitText(document.notes, 220)
  }));

  return {
    caseName: analysis.caseName,
    agency: analysis.agency,
    editalNumber: analysis.editalNumber,
    sessionDate: analysis.sessionDate.toISOString(),
    competitorCnpj: analysis.competitorCnpj,
    status: analysis.status,
    overallRisk: analysis.overallRisk,
    companySummary: {
      companyName: analysis.companyCheck?.companyName ?? "Não localizada",
      registrationStatus: analysis.companyCheck?.registrationStatus ?? "Não informada",
      primaryActivity: analysis.companyCheck?.primaryActivity ?? "Não informada",
      riskSummary: analysis.companyCheck?.riskSummary ?? "Sem síntese empresarial disponível."
    },
    deterministicSummary: snapshot.summary,
    complianceTotals: snapshot.statusCounts,
    missingDocuments: snapshot.missingDocuments.slice(0, 8),
    expiredItems: snapshot.expiredItems.slice(0, 8),
    manualReviewItems: snapshot.manualReviewItems.slice(0, 8),
    publicFindings,
    highlightedRequirements,
    documentInventory
  };
}

function buildAiPrompt(analysis: AnalysisDetail, snapshot: ReportSnapshot) {
  const context = JSON.stringify(buildAiContext(analysis, snapshot), null, 2);

  return [
    "Analise os dados estruturados abaixo e produza um parecer assistivo para uso interno em licitações públicas brasileiras.",
    "Escreva em português do Brasil, com tom executivo, claro e sóbrio.",
    "Use linguagem conservadora e segura.",
    "Nunca faça afirmações legais definitivas e não invente fatos ausentes do contexto.",
    'Prefira expressões como "há indícios", "aparente", "possível inconsistência" e "requer revisão manual".',
    "O resumo executivo deve ser mais útil do que uma contagem simples: explique o cenário, o peso dos achados e o que merece atenção imediata.",
    "Quando faltarem elementos suficientes, diga isso com clareza.",
    "Responda apenas com JSON válido.",
    "",
    "Formato esperado:",
    "{",
    '  "executive_headline": "uma manchete executiva curta, de até 110 caracteres",',
    '  "executive_summary": "2 parágrafos curtos com leitura consolidada do caso, sem juridiquês excessivo",',
    '  "risk_outlook": "1 frase objetiva sobre a leitura de risco atual",',
    '  "recommended_action": "1 frase objetiva com o encaminhamento sugerido",',
    '  "evidence_highlights": ["até 4 sinais que sustentam o resumo executivo"],',
    '  "critical_findings": ["até 5 achados prioritários"],',
    '  "manual_review_focus": ["até 5 pontos que exigem revisão humana"],',
    '  "appeal_support_points": ["até 5 pontos que podem sustentar aprofundamento administrativo"],',
    '  "next_steps": ["até 5 próximos passos práticos"],',
    '  "caution_note": "nota curta reforçando que a saída é assistiva e não conclusiva"',
    "}",
    "",
    "Contexto da análise:",
    context
  ].join("\n");
}

export async function generateAiReportInsight(input: {
  analysis: AnalysisDetail;
  snapshot: ReportSnapshot;
}): Promise<AiReportInsight | null> {
  if (!serverEnv.AI_ANALYSIS_ENABLED || input.analysis.kind !== "COMPETITOR_REVIEW") {
    return null;
  }

  try {
    const result = await generateOllamaJson({
      baseUrl: serverEnv.OLLAMA_BASE_URL,
      model: serverEnv.OLLAMA_MODEL,
      system: [
        "Você é um assistente local de análise de licitações.",
        "Sua função é sintetizar os achados já estruturados pelo sistema.",
        "Você não substitui a análise jurídica nem o motor determinístico de conformidade.",
        "Seu papel é resumir, priorizar e sugerir encaminhamentos de revisão."
      ].join(" "),
      prompt: buildAiPrompt(input.analysis, input.snapshot),
      schema: aiPayloadSchema,
      timeoutMs: serverEnv.OLLAMA_TIMEOUT_MS,
      keepAlive: serverEnv.OLLAMA_KEEP_ALIVE
    });

    return {
      provider: "ollama",
      model: result.model,
      generatedAt: new Date().toISOString(),
      executiveHeadline: result.data.executive_headline.trim(),
      executiveSummary: result.data.executive_summary.trim(),
      riskOutlook: result.data.risk_outlook.trim(),
      recommendedAction: result.data.recommended_action.trim(),
      evidenceHighlights: normalizeItems(result.data.evidence_highlights, 4),
      criticalFindings: normalizeItems(result.data.critical_findings, 5),
      manualReviewFocus: normalizeItems(result.data.manual_review_focus, 5),
      appealSupportPoints: normalizeItems(result.data.appeal_support_points, 5),
      nextSteps: normalizeItems(result.data.next_steps, 5),
      cautionNote: result.data.caution_note.trim()
    };
  } catch (error) {
    reportAiLogger.warn("Failed to generate AI report insight.", {
      analysisId: input.analysis.id,
      error
    });

    return null;
  }
}
