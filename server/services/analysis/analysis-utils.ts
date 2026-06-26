import type { AnalysisStatus, OpportunityPipelineStage } from "@prisma/client";
import { canAccessWorkspaceModule } from "@/lib/tool-suite-access";
import { AppError } from "@/server/errors/app-error";
import type { ParsedDocument } from "@/server/services/parser/parse-document";
import { runDecisionLlm } from "@/server/services/analysis/run-decision-llm";
import { computeFeedbackScoreDelta } from "@/server/services/business-intelligence/adaptive-intelligence";
import type { GoNoGoScore } from "@/server/services/business-intelligence/types";
import type { AiAnalysisInsight } from "@/lib/analysis-snapshot";
import type { buildAnalysisSnapshot } from "@/server/services/analysis-snapshot-service";

const FREE_TRIAL_PLAN_KEY = "FREE_TRIAL";

export async function mapWithConcurrency<TInput, TOutput>(
  items: readonly TInput[],
  concurrency: number,
  worker: (item: TInput, index: number) => Promise<TOutput>
) {
  if (items.length === 0) {
    return [] as TOutput[];
  }

  const safeConcurrency = Math.max(1, Math.trunc(concurrency));
  const results = new Array<TOutput>(items.length);
  let cursor = 0;

  await Promise.all(
    Array.from({ length: Math.min(safeConcurrency, items.length) }, async () => {
      while (true) {
        const index = cursor;
        cursor += 1;

        if (index >= items.length) {
          return;
        }

        results[index] = await worker(items[index], index);
      }
    })
  );

  return results;
}

export function assertCompetitorModuleAllowed(planKey: string) {
  if (canAccessWorkspaceModule(planKey, "COMPETITOR_ANALYSIS")) {
    return;
  }

  throw new AppError({
    message:
      "Seu plano atual não inclui análise de concorrente. Faça upgrade para o plano Profissional ou Empresa.",
    code: "PLAN_COMPETITOR_ANALYSIS_BLOCKED",
    statusCode: 403,
    exposeMessage: true
  });
}

export function assertSubscriptionWindowAllowsNewAnalysis(input: {
  planKey: string;
  currentPeriodEnd: Date;
}) {
  if (input.currentPeriodEnd > new Date()) {
    return;
  }

  if (input.planKey === FREE_TRIAL_PLAN_KEY) {
    throw new AppError({
      message: "Periodo gratis de 7 dias encerrado. Escolha um plano para continuar.",
      code: "FREE_TRIAL_EXPIRED",
      statusCode: 403,
      exposeMessage: true
    });
  }

  throw new AppError({
    message: "Seu periodo atual terminou. Ajuste o plano para seguir com novas analises.",
    code: "SUBSCRIPTION_PERIOD_ENDED",
    statusCode: 403,
    exposeMessage: true
  });
}

export function buildAnalysisLimitMessage(planKey: string) {
  if (planKey === FREE_TRIAL_PLAN_KEY) {
    return "Teste grátis de 7 dias permite até 3 análises. Escolha um plano pago para continuar.";
  }

  return "Seu plano atingiu o limite mensal de análises. Ajuste o plano para seguir com novos casos.";
}

export function getAllowedTransitions(current: OpportunityPipelineStage): OpportunityPipelineStage[] {
  const transitions: Record<OpportunityPipelineStage, OpportunityPipelineStage[]> = {
    NOVA_OPORTUNIDADE: ["EM_TRIAGEM", "EM_ANALISE", "DESCARTADA"],
    EM_TRIAGEM: ["EM_ANALISE", "APROVADA", "DESCARTADA"],
    EM_ANALISE: ["APROVADA", "DESCARTADA", "ACOMPANHAMENTO"],
    APROVADA: ["PROPOSTA_ENVIADA", "DESCARTADA", "ACOMPANHAMENTO"],
    DESCARTADA: ["NOVA_OPORTUNIDADE"],
    ACOMPANHAMENTO: ["APROVADA", "PROPOSTA_ENVIADA", "DESCARTADA"],
    GANHA: ["CONTRATADA", "FINALIZADA"],
    FAILED: ["NOVA_OPORTUNIDADE"],
    PROPOSTA_ENVIADA: ["RESULTADO_LICITACAO", "APROVADA"],
    RESULTADO_LICITACAO: ["EM_ENTREGA", "PERDIDA", "CONTRATADA"],
    EM_ENTREGA: ["CONTRATADA", "HOMOLOGADA"],
    CONTRATADA: ["HOMOLOGADA", "FINALIZADA"],
    HOMOLOGADA: ["FINALIZADA"],
    FINALIZADA: [],
    PERDIDA: ["NOVA_OPORTUNIDADE"],
  };
  return transitions[current] ?? [];
}

export function hasUsableOpportunityAssessment(
  assessment:
    | {
        procurementObject?: string | null;
        procurementContext?: string | null;
        estimatedTotalValueCents?: number | null;
        itemsSnapshot?: unknown;
        pricingInsights?: unknown;
        competitionSummary?: string | null;
        executiveStatus?: string | null;
      }
    | null
    | undefined
) {
  return Boolean(
    assessment &&
      ((assessment.procurementObject ?? "").trim().length > 0 ||
        (assessment.procurementContext ?? "").trim().length > 0 ||
        (typeof assessment.estimatedTotalValueCents === "number" &&
          assessment.estimatedTotalValueCents > 0) ||
        (Array.isArray(assessment.itemsSnapshot) && assessment.itemsSnapshot.length > 0) ||
        (Array.isArray(assessment.pricingInsights) && assessment.pricingInsights.length > 0) ||
        (assessment.competitionSummary ?? "").trim().length > 0 ||
        Boolean(assessment.executiveStatus))
  );
}

export function resolveCompetitorOutcome(input: {
  overallRisk: "LOW" | "MEDIUM" | "HIGH";
  requirementCount: number;
  evaluations: Array<{
    status: "COMPLIANT" | "PARTIALLY_COMPLIANT" | "NON_COMPLIANT" | "MANUAL_REVIEW";
  }>;
}) {
  const nonCompliantCount = input.evaluations.filter(
    (evaluation) => evaluation.status === "NON_COMPLIANT"
  ).length;
  const manualReviewCount = input.evaluations.filter(
    (evaluation) => evaluation.status === "MANUAL_REVIEW"
  ).length;
  const hasRequirements = input.requirementCount > 0;

  return {
    overallRisk:
      !hasRequirements
        ? input.overallRisk
        : nonCompliantCount >= 2 || manualReviewCount >= 3
          ? "HIGH"
          : nonCompliantCount > 0 || manualReviewCount > 0
            ? "MEDIUM"
            : "LOW",
    status:
      !hasRequirements
        ? "OPEN"
        : nonCompliantCount > 0 || manualReviewCount > 0
          ? "PENDING_REVIEW"
          : "COMPLETED"
  } satisfies {
    overallRisk: "LOW" | "MEDIUM" | "HIGH";
    status: AnalysisStatus;
  };
}

export function resolveOpportunityOutcome(input: {
  overallRisk: "LOW" | "MEDIUM" | "HIGH";
  requirementCount: number;
  hasQualificationUploads: boolean;
  evaluations: Array<{
    status: "COMPLIANT" | "PARTIALLY_COMPLIANT" | "NON_COMPLIANT" | "MANUAL_REVIEW";
  }>;
  opportunityResult: Awaited<ReturnType<typeof runDecisionLlm>>;
  referenceText: string;
}) {
  const nonCompliantCount = input.hasQualificationUploads
    ? input.evaluations.filter((evaluation) => evaluation.status === "NON_COMPLIANT").length
    : 0;
  const manualReviewCount = input.hasQualificationUploads
    ? input.evaluations.filter((evaluation) => evaluation.status === "MANUAL_REVIEW").length
    : 0;
  const clarificationCount = input.opportunityResult.clarificationPoints.length;
  const impugnationCount = input.opportunityResult.impugnationPoints.length;
  const hasRequirements = input.requirementCount > 0;
  const hasSourceText = input.referenceText.trim().length > 0;
  const objectClarityScore = input.opportunityResult.objectDiagnostics.clarityScore;
  const lowObjectClarity =
    input.opportunityResult.objectDiagnostics.readabilityLevel === "LOW" || objectClarityScore < 42;
  const mediumObjectClarity =
    !lowObjectClarity && objectClarityScore < 58;

  const overallRisk =
    !hasSourceText && !hasRequirements
      ? input.overallRisk
      : impugnationCount > 0 ||
          nonCompliantCount >= 2 ||
          manualReviewCount >= 3 ||
          lowObjectClarity ||
          input.opportunityResult.executiveStatus === "NAO_PRIORIZAR" ||
          input.opportunityResult.commercialScore < 45
        ? "HIGH"
        : clarificationCount > 0 ||
            nonCompliantCount > 0 ||
            manualReviewCount > 0 ||
            mediumObjectClarity ||
            input.opportunityResult.executiveStatus === "ENTRAR_COM_CAUTELA" ||
            input.opportunityResult.commercialScore < 60
          ? "MEDIUM"
          : "LOW";

  const status: AnalysisStatus =
    !hasSourceText && !hasRequirements
      ? "OPEN"
      : impugnationCount > 0 ||
          clarificationCount > 0 ||
          lowObjectClarity ||
          (input.hasQualificationUploads &&
            (nonCompliantCount > 0 || manualReviewCount > 0))
        ? "PENDING_REVIEW"
        : "COMPLETED";

  return {
    overallRisk,
    status
  };
}

export function readExtractionField(parsedDocument: ParsedDocument | null | undefined, section: string, field: string): string | null {
  if (!parsedDocument?.extractionJson || typeof parsedDocument.extractionJson !== "object") return null;
  const json = parsedDocument.extractionJson as Record<string, unknown>;
  const sectionData = json[section];
  if (!sectionData || typeof sectionData !== "object") return null;
  const value = (sectionData as Record<string, unknown>)[field];
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}

export function resolveSubmissionMethod(parsedDocument: ParsedDocument | null | undefined): "ONLINE" | "EMAIL" | "IN_PERSON" | "UNKNOWN" {
  const method = readExtractionField(parsedDocument, "submission", "method");
  if (method === "EMAIL" || method === "ONLINE" || method === "IN_PERSON") return method;
  return "UNKNOWN";
}

export function resolveSubmissionUrl(parsedDocument: ParsedDocument | null | undefined): string | null {
  return readExtractionField(parsedDocument, "submission", "url");
}

export function resolveSubmissionEmail(parsedDocument: ParsedDocument | null | undefined): string | null {
  return readExtractionField(parsedDocument, "submission", "email");
}

export function resolveSubmissionInstructions(parsedDocument: ParsedDocument | null | undefined): string | null {
  const platform = readExtractionField(parsedDocument, "identification", "sourcePortal");
  const method = resolveSubmissionMethod(parsedDocument);
  const email = resolveSubmissionEmail(parsedDocument);
  const url = resolveSubmissionUrl(parsedDocument);

  const parts: string[] = [];
  if (method === "EMAIL" && email) {
    parts.push(`Enviar proposta por email para: ${email}`);
  } else if (method === "ONLINE" && url) {
    parts.push(`Enviar proposta via portal: ${url}`);
  } else if (method === "ONLINE" && platform) {
    parts.push(`Enviar proposta via ${platform}`);
  } else if (method === "IN_PERSON") {
    parts.push("Entregar proposta presencialmente no local indicado no edital");
  }

  return parts.length > 0 ? parts.join(". ") : null;
}

export function enforceCanonicalReportDecision(
  aiInsight: AiAnalysisInsight | null,
  snapshot: ReturnType<typeof buildAnalysisSnapshot>
) {
  const canonicalFinalDecision = snapshot.opportunity?.finalDecision;

  if (!aiInsight || !canonicalFinalDecision) {
    return aiInsight;
  }

  return {
    ...aiInsight,
    finalDecision: canonicalFinalDecision,
    structuredAnalysis: aiInsight.structuredAnalysis
      ? {
          ...aiInsight.structuredAnalysis,
          decisao: canonicalFinalDecision
        }
      : aiInsight.structuredAnalysis
  } satisfies AiAnalysisInsight;
}

export function goNoGoTierFromTotal(total: number): "alto" | "medio" | "baixo" {
  if (total >= 70) return "alto";
  if (total >= 40) return "medio";
  return "baixo";
}

export function adjustGoNoGoScoreWithFeedback(
  base: GoNoGoScore | null,
  feedbackHistory: Array<{
    objectSummary: string;
    agency: string | null;
    participated: boolean;
    result: "ganhou" | "perdeu" | "sem_resultado" | "nao_participou";
  }>,
  objectSummary: string,
  agency: string | null
): GoNoGoScore | null {
  if (!base) {
    return null;
  }

  if (feedbackHistory.length === 0) {
    return base;
  }

  const delta = computeFeedbackScoreDelta({
    feedbackHistory,
    objectSummary,
    agency
  });

  if (delta === 0) {
    return base;
  }

  const adjustment = Math.round(delta * 100);
  const newTotal = Math.max(0, Math.min(100, base.total + adjustment));

  return {
    ...base,
    total: newTotal,
    tier: goNoGoTierFromTotal(newTotal)
  };
}
