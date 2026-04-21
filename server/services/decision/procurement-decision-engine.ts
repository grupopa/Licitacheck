import type {
  ExtractedRequirement,
  OpportunityCompetitionLevel,
  OpportunityExecutiveStatus
} from "@prisma/client";

import { normalizeSearchText } from "@/lib/text";
import { logger } from "@/server/logging/logger";
import type { ParsedDocument, ParsedField, ParsedRequirement } from "@/server/services/parser/types";

export type ProcurementDecision = "PARTICIPAR" | "DESCARTAR";

type RequirementSeverity = "moderate" | "strong";

type RequirementSignal = {
  severity: RequirementSeverity;
  alert: string;
  blocker: string | null;
  sourceText: string;
};

export type PublicProcurementDecision = {
  decision: ProcurementDecision;
  summary: string;
  favorPoints: string[];
  attentionPoints: string[];
  basicInfo: {
    objeto: string | null;
    orgao: string | null;
    dataSessao: string | null;
    valorEstimado: string | null;
  };
  sourceVersion: "v2";
};

export type OpportunityDecisionSignalInput = {
  competitionLevel?: string | null;
  clarificationCount?: number | null;
  impugnationCount?: number | null;
  missingQuantityCount?: number | null;
  technicalRequirementCount?: number | null;
  hasRealMarketEvidence?: boolean | null;
  hasDenseMarketEvidence?: boolean | null;
  hasHomologatedMarketEvidence?: boolean | null;
  hasUnitPriceEvidence?: boolean | null;
  objectReadabilityLevel?: "HIGH" | "MEDIUM" | "LOW" | string | null;
  objectClarityScore?: number | null;
  objectRiskCount?: number | null;
};

type InternalDecisionEvaluation = {
  objectAlignment: number;
  valueAttractiveness: number;
  competition: number;
  restrictions: number;
  ambiguity: number;
  triggeredRules: string[];
  requirementSignals: RequirementSignal[];
};

const decisionLogger = logger.child({
  scope: "procurement-decision-engine"
});

const STANDARD_REQUIREMENT_PATTERN =
  /(certidao federal|certidao estadual|certidao municipal|fgts|cndt|trabalhista|balanco patrimonial|regularidade fiscal|fazenda federal|fazenda estadual|fazenda municipal)/i;

const NON_STANDARD_REQUIREMENT_RULES: Array<{
  pattern: RegExp;
  severity: RequirementSeverity;
  alert: string;
  blocker: string | null;
}> = [
  {
    pattern: /\b(crea|cau|crq|crm|conselho profissional|registro em conselho|registro no crea)\b/i,
    severity: "strong",
    alert: "Este edital exige registro em conselho profissional",
    blocker: "Este edital exige registro no CREA ou em conselho profissional"
  },
  {
    pattern: /responsavel tecnico|respons[aá]vel t[eé]cnico/i,
    severity: "strong",
    alert: "Pode ser necessário responsável técnico",
    blocker: "Pode ser necessário responsável técnico obrigatório"
  },
  {
    pattern: /alvara sanitario|alvar[aá] sanit[aá]rio/i,
    severity: "strong",
    alert: "Há exigência de alvará sanitário",
    blocker: "Este edital exige alvará sanitário"
  },
  {
    pattern: /licen[cç]a ambiental|licenciamento ambiental/i,
    severity: "strong",
    alert: "Há exigência de licença ambiental",
    blocker: "Este edital exige licença ambiental"
  },
  {
    pattern: /certifica[cç][aã]o|iso\b|nbr\s*iso/i,
    severity: "moderate",
    alert: "Pode haver exigência de certificação específica",
    blocker: null
  },
  {
    pattern: /qualifica[cç][aã]o t[eé]cnica|atestado de capacidade t[eé]cnica|atestado t[eé]cnico/i,
    severity: "moderate",
    alert: "Exige comprovação técnica específica",
    blocker: null
  },
  {
    pattern: /equipe t[eé]cnica m[ií]nima|equipe m[ií]nima|profissional(is)? qualificado/i,
    severity: "strong",
    alert: "Pode exigir estrutura técnica que nem toda empresa possui",
    blocker: "Pode exigir equipe técnica mínima"
  },
  {
    pattern: /registro em [oó]rg[aã]o espec[ií]fico|cadastro em [oó]rg[aã]o|autoriza[cç][aã]o espec[ií]fica/i,
    severity: "strong",
    alert: "Pode exigir registro em órgão específico",
    blocker: "Pode ser necessário registro em órgão específico"
  }
];

function unique(items: string[]) {
  const seen = new Set<string>();
  const result: string[] = [];

  for (const item of items) {
    const cleaned = item.replace(/\s+/g, " ").trim();
    const key = normalizeSearchText(cleaned);

    if (!cleaned || seen.has(key)) {
      continue;
    }

    seen.add(key);
    result.push(cleaned);
  }

  return result;
}

export function computeOpportunityCommercialScore(input: OpportunityDecisionSignalInput): number {
  let score = 72;

  if (input.competitionLevel === "HIGH") {
    score -= 12;
  } else if (input.competitionLevel === "MEDIUM") {
    score -= 4;
  } else if (input.competitionLevel === "LOW") {
    score += 6;
  } else {
    score -= 6;
  }

  score -= Math.min(28, Math.max(0, input.impugnationCount ?? 0) * 14);
  score -= Math.min(18, Math.max(0, input.clarificationCount ?? 0) * 6);
  score -= Math.min(12, Math.max(0, input.missingQuantityCount ?? 0) * 5);
  score -= Math.min(
    12,
    Math.max(0, input.technicalRequirementCount ?? 0) > 0
      ? 4 + Math.max(0, input.technicalRequirementCount ?? 0) * 2
      : 0
  );

  if (input.hasRealMarketEvidence) {
    score += 8;
  } else {
    score -= 6;
  }

  if (input.hasDenseMarketEvidence) score += 4;
  if (input.hasHomologatedMarketEvidence) score += 4;
  if (input.hasUnitPriceEvidence) score += 2;

  if (input.objectReadabilityLevel === "HIGH") {
    score += 4;
  } else if (input.objectReadabilityLevel === "LOW") {
    score -= 8;
  } else if ((input.objectClarityScore ?? 100) < 58) {
    score -= 2;
  }

  score -= Math.min(8, Math.max(0, input.objectRiskCount ?? 0) * 2);

  return Math.max(18, Math.min(96, Math.round(score)));
}

export function evaluateOpportunityDecisionV2(input: {
  analysisId: string;
  procurementObject: string | null;
  agency?: string | null;
  sessionDate?: string | Date | null;
  estimatedValueLabel?: string | null;
  scoreSignals: OpportunityDecisionSignalInput;
  favorPoints: string[];
  attentionPoints: string[];
}) {
  const commercialScore = computeOpportunityCommercialScore(input.scoreSignals);
  const criticalAttentionCount =
    (input.scoreSignals.impugnationCount ?? 0) +
    Math.max(0, (input.scoreSignals.objectRiskCount ?? 0) - 1);
  const decision: ProcurementDecision =
    commercialScore >= 60 &&
    criticalAttentionCount === 0 &&
    input.scoreSignals.objectReadabilityLevel !== "LOW"
      ? "PARTICIPAR"
      : "DESCARTAR";
  const summary =
    decision === "PARTICIPAR"
      ? "Edital recomendado para participação. A leitura comercial atual mostra alinhamento suficiente, sem bloqueios relevantes."
      : "Edital não recomendado para participação agora. Existem pontos de atenção ou risco comercial que precisam ser resolvidos antes de avançar.";

  const finalDecision: PublicProcurementDecision = {
    decision,
    summary,
    favorPoints: unique(input.favorPoints).slice(0, 6),
    attentionPoints: unique(input.attentionPoints).slice(0, 8),
    basicInfo: {
      objeto: input.procurementObject,
      orgao: input.agency ?? null,
      dataSessao: input.sessionDate instanceof Date ? input.sessionDate.toISOString() : input.sessionDate ?? null,
      valorEstimado: input.estimatedValueLabel ?? null
    },
    sourceVersion: "v2"
  };

  decisionLogger.info("Opportunity decision v2 evaluated.", {
    analysisId: input.analysisId,
    decision,
    commercialScore,
    attentionPointCount: finalDecision.attentionPoints.length
  });

  return {
    finalDecision,
    commercialScore
  };
}

function getField(parsedDocument: ParsedDocument, key: keyof ParsedDocument["fields"]): ParsedField | null {
  const field = parsedDocument.fields[key];
  return field ?? null;
}

function extractedText(field: ParsedField | null) {
  return field && field.status === "extracted" ? String(field.displayValue) : "";
}

function extractedNumber(field: ParsedField | null) {
  return field && field.status === "extracted" && typeof field.normalizedValue === "number"
    ? field.normalizedValue
    : null;
}

function hasCriticalAmbiguity(parsedDocument: ParsedDocument) {
  const critical = new Set(["session_datetime", "proposal_deadline", "estimated_total_value"]);
  return parsedDocument.ambiguities.some((ambiguity) => critical.has(ambiguity.field));
}

function collectRequirementTexts(parsedDocument: ParsedDocument, requirements: ExtractedRequirement[]) {
  const parsedRequirements = Object.values(parsedDocument.requirements)
    .flat()
    .map((requirement: ParsedRequirement) => ({
      text: `${requirement.title} ${requirement.description} ${requirement.sourceTextSnippet}`,
      source: requirement.sourceTextSnippet || requirement.description || requirement.title
    }));

  const storedRequirements = requirements.map((requirement) => ({
    text: `${requirement.title} ${requirement.description} ${requirement.sourceExcerpt ?? ""}`,
    source: requirement.sourceExcerpt || requirement.description || requirement.title
  }));

  return [...parsedRequirements, ...storedRequirements];
}

export function detectNonStandardHabilitationRequirements(input: {
  parsedDocument: ParsedDocument;
  requirements: ExtractedRequirement[];
}) {
  const signals: RequirementSignal[] = [];

  for (const requirement of collectRequirementTexts(input.parsedDocument, input.requirements)) {
    const normalized = normalizeSearchText(requirement.text);

    if (!normalized || STANDARD_REQUIREMENT_PATTERN.test(normalized)) {
      continue;
    }

    for (const rule of NON_STANDARD_REQUIREMENT_RULES) {
      if (!rule.pattern.test(normalized)) {
        continue;
      }

      signals.push({
        severity: rule.severity,
        alert: rule.alert,
        blocker: rule.blocker,
        sourceText: requirement.source
      });
    }
  }

  return unique(signals.map((signal) => `${signal.severity}|${signal.alert}|${signal.blocker ?? ""}`))
    .map((fingerprint) => {
      const [, alert, blocker] = fingerprint.split("|");
      return signals.find((signal) => signal.alert === alert && (signal.blocker ?? "") === blocker);
    })
    .filter((signal): signal is RequirementSignal => Boolean(signal));
}

function evaluateInternally(input: {
  parsedDocument: ParsedDocument;
  requirements: ExtractedRequirement[];
}): InternalDecisionEvaluation {
  const object = getField(input.parsedDocument, "main_object");
  const estimatedValue = extractedNumber(getField(input.parsedDocument, "estimated_total_value"));
  const requirementSignals = detectNonStandardHabilitationRequirements(input);
  const strongRestrictions = requirementSignals.filter((signal) => signal.severity === "strong").length;
  const moderateRestrictions = requirementSignals.filter((signal) => signal.severity === "moderate").length;
  const criticalAmbiguity = hasCriticalAmbiguity(input.parsedDocument);
  const triggeredRules: string[] = [];

  const objectAlignment = object?.status === "extracted" ? 55 : object?.status === "ambiguous" ? 20 : 10;
  const valueAttractiveness =
    estimatedValue == null
      ? 10
      : estimatedValue >= 10_000_000
        ? 30
        : estimatedValue >= 2_000_000
          ? 22
          : estimatedValue >= 500_000
            ? 14
            : 5;
  const competition = input.parsedDocument.items.length > 1 ? 8 : 4;
  const restrictions = strongRestrictions * 18 + moderateRestrictions * 7;
  const ambiguity = criticalAmbiguity ? 22 : input.parsedDocument.ambiguities.length > 0 ? 10 : 0;

  if (object?.status !== "extracted") triggeredRules.push("object_not_clear");
  if (estimatedValue == null) triggeredRules.push("estimated_value_not_clear");
  if (estimatedValue != null && estimatedValue < 500_000) triggeredRules.push("low_estimated_value");
  if (criticalAmbiguity) triggeredRules.push("critical_ambiguity");
  if (strongRestrictions > 0) triggeredRules.push("strong_non_standard_habilitation");
  if (moderateRestrictions > 0) triggeredRules.push("moderate_non_standard_habilitation");

  return {
    objectAlignment,
    valueAttractiveness,
    competition,
    restrictions,
    ambiguity,
    triggeredRules,
    requirementSignals
  };
}

function decide(input: {
  evaluation: InternalDecisionEvaluation;
  parsedDocument: ParsedDocument;
}): ProcurementDecision {
  const estimatedValue = extractedNumber(getField(input.parsedDocument, "estimated_total_value"));
  const hasCriticalDataAmbiguity = hasCriticalAmbiguity(input.parsedDocument);
  const strongRestrictionCount = input.evaluation.requirementSignals.filter(
    (signal) => signal.severity === "strong"
  ).length;

  if (
    input.evaluation.objectAlignment <= 20 ||
    (estimatedValue != null && estimatedValue < 500_000 && strongRestrictionCount > 0) ||
    (strongRestrictionCount >= 3 && input.evaluation.valueAttractiveness <= 14)
  ) {
    return "DESCARTAR";
  }

  if (
    hasCriticalDataAmbiguity ||
    estimatedValue == null ||
    strongRestrictionCount > 0 ||
    input.evaluation.requirementSignals.length > 0 ||
    input.parsedDocument.requiresOcr
  ) {
    return "DESCARTAR";
  }

  return "PARTICIPAR";
}

function buildHumanOutput(input: {
  decision: ProcurementDecision;
  parsedDocument: ParsedDocument;
  evaluation: InternalDecisionEvaluation;
}): PublicProcurementDecision {
  const object = extractedText(getField(input.parsedDocument, "main_object"));
  const estimatedValue = extractedNumber(getField(input.parsedDocument, "estimated_total_value"));
  const criticalAmbiguity = hasCriticalAmbiguity(input.parsedDocument);
  const strongBlockers = input.evaluation.requirementSignals
    .filter((signal) => signal.severity === "strong" && signal.blocker)
    .map((signal) => signal.blocker as string);

  const favorPoints = unique([
    object ? "Objeto compatível o bastante para uma análise comercial" : "",
    estimatedValue != null && estimatedValue >= 2_000_000 ? "Valor estimado interessante" : "",
    input.parsedDocument.items.length > 0 ? "Itens ou lotes foram identificados no edital" : "",
    input.evaluation.requirementSignals.length === 0 ? "Não apareceu exigência fora do comum na habilitação" : ""
  ]).slice(0, 3);

  const attentionPoints = unique([
    ...strongBlockers,
    criticalAmbiguity ? "Tem dado importante ambíguo. Melhor conferir no edital antes de decidir" : "",
    input.parsedDocument.requiresOcr ? "O texto do edital veio com baixa leitura. Vale conferir os pontos principais manualmente" : "",
    ...input.evaluation.requirementSignals.map((signal) => signal.alert),
    "Confira a validade dos documentos de habilitação antes de entrar",
    "Antes da disputa, confirme se a pasta de habilitação está atualizada"
  ]).slice(0, 5);

  const summaryByDecision: Record<ProcurementDecision, string> = {
    PARTICIPAR:
      "Vale a pena seguir com essa oportunidade. O edital tem dados principais claros e não apareceu nenhum ponto forte que atrapalhe a entrada.",
    DESCARTAR:
      "Melhor não priorizar esse edital agora. O esforço, as incertezas ou as exigências parecem altos demais para seguir sem nova revisão."
  };

  return {
    decision: input.decision,
    summary: summaryByDecision[input.decision],
    favorPoints: favorPoints.length > 0 ? favorPoints : ["Há informações suficientes para uma primeira triagem"],
    attentionPoints,
    basicInfo: {
      objeto: object || null,
      orgao: extractedText(getField(input.parsedDocument, "organ")) || null,
      dataSessao: extractedText(getField(input.parsedDocument, "session_datetime")) || null,
      valorEstimado: extractedText(getField(input.parsedDocument, "estimated_total_value")) || null
    },
    sourceVersion: "v2"
  };
}

export function evaluateProcurementDecision(input: {
  analysisId: string;
  parsedDocument: ParsedDocument;
  requirements: ExtractedRequirement[];
  companyProfile?: unknown;
}) {
  const evaluation = evaluateInternally({
    parsedDocument: input.parsedDocument,
    requirements: input.requirements
  });
  const decision = decide({
    evaluation,
    parsedDocument: input.parsedDocument
  });
  const output = buildHumanOutput({
    decision,
    parsedDocument: input.parsedDocument,
    evaluation
  });

  decisionLogger.info("Procurement decision evaluated.", {
    analysisId: input.analysisId,
    documentId: input.parsedDocument.documentId,
    decision: output.decision,
    internal: {
      objectAlignment: evaluation.objectAlignment,
      valueAttractiveness: evaluation.valueAttractiveness,
      competition: evaluation.competition,
      restrictions: evaluation.restrictions,
      ambiguity: evaluation.ambiguity,
      triggeredRules: evaluation.triggeredRules,
      nonStandardRequirementCount: evaluation.requirementSignals.length
    }
  });

  return {
    output,
    internal: evaluation
  };
}

export function mapPublicDecisionToExecutiveStatus(
  decision: ProcurementDecision
): OpportunityExecutiveStatus {
  if (decision === "PARTICIPAR") {
    return "PRIORIZAR";
  }

  return "NAO_PRIORIZAR";
}

export function mapDecisionCompetitionLevel(
  signalCount: number
): OpportunityCompetitionLevel {
  if (signalCount >= 2) {
    return "HIGH";
  }

  if (signalCount === 1) {
    return "MEDIUM";
  }

  return "MANUAL_REVIEW";
}
