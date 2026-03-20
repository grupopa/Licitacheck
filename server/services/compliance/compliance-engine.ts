import type {
  ComplianceStatus,
  ExtractedRequirement,
  UploadedDocument
} from "@prisma/client";

import { countSignalHits, extractMeaningfulTokens, normalizeSearchText } from "@/lib/text";
import {
  FALLBACK_DOCUMENT_CATEGORIES_BY_REQUIREMENT,
  REQUIREMENT_RULES
} from "@/server/services/procurement/procurement-rules";
import type { ComplianceEvaluation } from "@/types/domain";

type DocumentLike = Pick<
  UploadedDocument,
  | "id"
  | "category"
  | "classificationConfidence"
  | "parsedExpiryDate"
  | "parsedIssueDate"
  | "unreadable"
  | "extractionStatus"
  | "extractedText"
  | "originalName"
>;

type RankedDocument = {
  document: DocumentLike;
  score: number;
  signalHits: number;
  tokenHits: number;
  specificSignalHits: number;
  lacksSpecificContent: boolean;
};

const warningMissingRequiredDocument = "Missing required document.";
const warningNoMatchingUpload =
  "Requirement found in edital but no matching document uploaded.";
const warningUnreadableFile = "Unreadable file.";
const warningLowConfidence = "Low confidence classification.";
const warningPossibleExpired = "Possible expired document relative to session date.";
const warningWeakTechnicalProof = "Weak technical proof indicators detected.";
const warningSpecificContentNotValidated =
  "Requirement-specific content was not found in document text.";

const requirementTokenStopwords = new Set([
  "para",
  "com",
  "sem",
  "dos",
  "das",
  "nos",
  "nas",
  "por",
  "uma",
  "que",
  "ser",
  "sera",
  "devera",
  "devera",
  "deverao",
  "licitante",
  "licitacao",
  "empresa",
  "apresentar",
  "apresentacao",
  "comprovar",
  "comprovacao",
  "documento",
  "documentos",
  "valida",
  "validade",
  "sessao",
  "publica",
  "objeto",
  "compativel",
  "prova",
  "emitida",
  "expedida",
  "registro",
  "requisito"
]);

const declarationSpecificRuleKeys = new Set([
  "declaracao_fato_impeditivo",
  "declaracao_trabalho_menor"
]);
const genericDeclarationSignals = new Set(["declaracao", "declaro"]);

const technicalWeaknessPattern =
  /(inferior|reduzid|parcial|insuficient|menor que|apenas|limitad|nao comprova|escopo reduzido|quantitativo[^.]{0,30}inferior|objeto semelhante)/;

export function evaluateCompliance(input: {
  mode?: "COMPETITOR" | "OPPORTUNITY";
  requirements: ExtractedRequirement[];
  documents: DocumentLike[];
  sessionDate: Date;
}): ComplianceEvaluation[] {
  return input.requirements.map((requirement) => {
    const mode = input.mode ?? "COMPETITOR";
    const evaluation = evaluateRequirement({
      mode,
      requirement,
      documents: input.documents,
      sessionDate: input.sessionDate
    });

    return adjustForOpportunityMode(mode, evaluation);
  });
}

function evaluateRequirement(input: {
  mode: "COMPETITOR" | "OPPORTUNITY";
  requirement: ExtractedRequirement;
  documents: DocumentLike[];
  sessionDate: Date;
}): ComplianceEvaluation {
  const normalizedRequirementText = normalizeSearchText(
    `${input.requirement.title} ${input.requirement.description} ${
      input.requirement.sourceExcerpt ?? ""
    }`
  );
  const matchedRules = REQUIREMENT_RULES.filter(
    (rule) => countSignalHits(normalizedRequirementText, rule.editalSignals) > 0
  );
  const expectedCategories = [
    ...new Set(
      (
        matchedRules.flatMap((rule) => rule.expectedCategories).length > 0
          ? matchedRules.flatMap((rule) => rule.expectedCategories)
          : FALLBACK_DOCUMENT_CATEGORIES_BY_REQUIREMENT[input.requirement.category]
      ).filter(Boolean)
    )
  ];
  const documentSignals = [
    ...new Set(matchedRules.flatMap((rule) => rule.documentSignals))
  ];
  const specificSignals = [
    ...new Set(
      matchedRules
        .filter((rule) => declarationSpecificRuleKeys.has(rule.key))
        .flatMap((rule) =>
          rule.documentSignals.filter((signal) => !genericDeclarationSignals.has(signal))
        )
    )
  ];
  const requirementTokens = extractMeaningfulTokens(
    `${input.requirement.title} ${input.requirement.description} ${
      input.requirement.sourceExcerpt ?? ""
    }`,
    requirementTokenStopwords
  );
  const validityWindowDays = extractMaximumAgeDays(normalizedRequirementText);
  const rankedDocuments = rankDocuments({
    documents: input.documents,
    requirement: input.requirement,
    expectedCategories,
    documentSignals,
    requirementTokens,
    specificSignals
  });
  const candidateDocuments = rankedDocuments.filter((item) => item.score >= 0.48);

  if (candidateDocuments.length === 0) {
    return buildEvaluation(input.requirement.id, "NON_COMPLIANT", [], [
      warningMissingRequiredDocument,
      warningNoMatchingUpload
    ], 0.9, [
      "Possível inconsistência: o requisito foi identificado no edital, mas nenhum arquivo potencialmente correspondente foi localizado na carga atual."
    ]);
  }

  const primaryDocuments = selectPrimaryDocuments(candidateDocuments);
  const warnings: string[] = [];
  const unreadableDocuments = primaryDocuments.filter(
    ({ document }) => document.unreadable || document.extractionStatus === "FAILED"
  );
  const lowConfidenceDocuments = primaryDocuments.filter(
    ({ document }) => document.classificationConfidence < 0.7
  );
  const documentsMissingSpecificContent = primaryDocuments.filter(
    (item) => item.lacksSpecificContent
  );
  const weakTechnicalDocuments = primaryDocuments.filter(({ document }) =>
    hasWeakTechnicalSignals(document, input.requirement.category)
  );
  const expiredDocuments = primaryDocuments.filter(({ document }) =>
    isApparentlyExpired(document, input.sessionDate, validityWindowDays)
  );
  const validDocuments = primaryDocuments.filter(
    (item) =>
      !expiredDocuments.includes(item) &&
      !unreadableDocuments.includes(item) &&
      item.document.classificationConfidence >= 0.7 &&
      !item.lacksSpecificContent &&
      !weakTechnicalDocuments.includes(item)
  );

  if (unreadableDocuments.length > 0) {
    warnings.push(warningUnreadableFile);
  }

  if (lowConfidenceDocuments.length > 0) {
    warnings.push(warningLowConfidence);
  }

  if (documentsMissingSpecificContent.length > 0) {
    warnings.push(warningSpecificContentNotValidated);
  }

  if (expiredDocuments.length > 0) {
    warnings.push(warningPossibleExpired);
  }

  if (weakTechnicalDocuments.length > 0) {
    warnings.push(warningWeakTechnicalProof);
  }

  const matchedDocumentIds = primaryDocuments.map(({ document }) => document.id);
  const primaryNames = joinDocumentNames(primaryDocuments.map(({ document }) => document));

  if (expiredDocuments.length === primaryDocuments.length && validDocuments.length === 0) {
    return buildEvaluation(input.requirement.id, "NON_COMPLIANT", matchedDocumentIds, warnings, 0.87, [
      buildExpiredExplanation(primaryNames, validityWindowDays)
    ]);
  }

  if (unreadableDocuments.length > 0) {
    return buildEvaluation(input.requirement.id, "MANUAL_REVIEW", matchedDocumentIds, warnings, 0.61, [
      `Requer revisão manual: há arquivo potencialmente relacionado (${primaryNames}), mas a extração automática não permitiu confirmar o conteúdo com segurança.`
    ]);
  }

  if (weakTechnicalDocuments.length > 0) {
    return buildEvaluation(input.requirement.id, "MANUAL_REVIEW", matchedDocumentIds, warnings, 0.68, [
      `Requer revisão manual: o atestado potencialmente relacionado (${primaryNames}) contém sinais de escopo reduzido, quantitativo inferior ou aderência técnica incompleta.`
    ]);
  }

  if (documentsMissingSpecificContent.length > 0 && validDocuments.length === 0) {
    return buildEvaluation(input.requirement.id, "MANUAL_REVIEW", matchedDocumentIds, warnings, 0.64, [
      `Requer revisão manual: foi localizado arquivo da categoria esperada (${primaryNames}), porém o texto disponível não confirmou de forma clara o conteúdo específico exigido pelo edital.`
    ]);
  }

  if (lowConfidenceDocuments.length > 0 && validDocuments.length === 0) {
    return buildEvaluation(input.requirement.id, "MANUAL_REVIEW", matchedDocumentIds, warnings, 0.63, [
      `Requer revisão manual: a identificação automática do documento (${primaryNames}) ocorreu com confiança limitada.`
    ]);
  }

  if (validDocuments.length > 0 && warnings.length > 0) {
    return buildEvaluation(
      input.requirement.id,
      "PARTIALLY_COMPLIANT",
      validDocuments.map(({ document }) => document.id),
      warnings,
      0.72,
      [
        `Há documento potencialmente aderente (${joinDocumentNames(
          validDocuments.map(({ document }) => document)
        )}), mas permanecem alertas automáticos no conjunto apresentado.`
      ]
    );
  }

  return buildEvaluation(
    input.requirement.id,
    "COMPLIANT",
    validDocuments.length > 0
      ? validDocuments.map(({ document }) => document.id)
      : matchedDocumentIds,
    warnings,
    0.88,
    [
      `Atendimento preliminar identificado: o arquivo ${joinDocumentNames(
        (validDocuments.length > 0 ? validDocuments : primaryDocuments).map(({ document }) => document)
      )} apresenta sinais textuais compatíveis com o requisito e não há alerta automático crítico de validade ou legibilidade.`
    ]
  );
}

function rankDocuments(input: {
  requirement: ExtractedRequirement;
  documents: DocumentLike[];
  expectedCategories: string[];
  documentSignals: string[];
  requirementTokens: string[];
  specificSignals: string[];
}) {
  return input.documents
    .map((document) => {
      const normalizedDocumentText = normalizeSearchText(
        `${document.originalName} ${document.extractedText ?? ""}`
      );
      const expectedCategoryHit = input.expectedCategories.includes(document.category);
      const broadCategoryHit =
        !expectedCategoryHit &&
        FALLBACK_DOCUMENT_CATEGORIES_BY_REQUIREMENT[input.requirement.category].includes(
          document.category
        );
      const signalHits = countSignalHits(normalizedDocumentText, input.documentSignals);
      const tokenHits = input.requirementTokens.filter((token) =>
        normalizedDocumentText.includes(token)
      ).length;
      const specificSignalHits =
        input.specificSignals.length > 0
          ? countSignalHits(normalizedDocumentText, input.specificSignals)
          : 0;
      const lacksSpecificContent =
        input.specificSignals.length > 0 &&
        specificSignalHits === 0 &&
        document.category === "DECLARACAO";

      let score = 0;

      if (expectedCategoryHit) {
        score += 0.58;
      } else if (broadCategoryHit) {
        score += 0.24;
      }

      score += Math.min(signalHits * 0.11, 0.28);
      score += Math.min(tokenHits * 0.025, 0.12);
      score += Math.min(document.classificationConfidence * 0.16, 0.16);

      if (!document.extractedText) {
        score -= 0.08;
      }

      if (document.unreadable || document.extractionStatus === "FAILED") {
        score -= 0.18;
      }

      if (document.category === "UNKNOWN") {
        score -= 0.12;
      }

      if (lacksSpecificContent) {
        score -= 0.16;
      }

      return {
        document,
        score,
        signalHits,
        tokenHits,
        specificSignalHits,
        lacksSpecificContent
      } satisfies RankedDocument;
    })
    .sort((left, right) => right.score - left.score);
}

function selectPrimaryDocuments(rankedDocuments: RankedDocument[]) {
  const bestScore = rankedDocuments[0]?.score ?? 0;
  const threshold = Math.max(0.62, bestScore - 0.08);

  return rankedDocuments.filter((item) => item.score >= threshold);
}

function extractMaximumAgeDays(normalizedRequirementText: string) {
  const contextualPatterns = [
    /emitid[ao]s?\s+h[aá]\s+no\s+m[aá]ximo\s+(\d{1,3})\s+dias/,
    /expedid[ao]s?\s+h[aá]\s+no\s+m[aá]ximo\s+(\d{1,3})\s+dias/,
    /emitid[ao]s?\s+nos?\s+ultimos?\s+(\d{1,3})\s+dias/,
    /com\s+validade\s+de\s+(\d{1,3})\s+dias/,
    /prazo\s+m[aá]ximo\s+de\s+(\d{1,3})\s+dias/
  ];

  for (const pattern of contextualPatterns) {
    const match = normalizedRequirementText.match(pattern);

    if (match) {
      return Number(match[1]);
    }
  }

  if (/falencia|certidao/.test(normalizedRequirementText)) {
    const genericMatch = normalizedRequirementText.match(/\b(\d{1,3})\s+dias\b/);

    if (genericMatch) {
      return Number(genericMatch[1]);
    }
  }

  return undefined;
}

function isApparentlyExpired(
  document: DocumentLike,
  sessionDate: Date,
  validityWindowDays?: number
) {
  if (document.parsedExpiryDate) {
    return document.parsedExpiryDate.getTime() < sessionDate.getTime();
  }

  if (validityWindowDays && document.parsedIssueDate) {
    const inferredExpiry = new Date(document.parsedIssueDate);
    inferredExpiry.setUTCDate(inferredExpiry.getUTCDate() + validityWindowDays);
    return inferredExpiry.getTime() < sessionDate.getTime();
  }

  return false;
}

function hasWeakTechnicalSignals(
  document: DocumentLike,
  requirementCategory: ExtractedRequirement["category"]
) {
  if (requirementCategory !== "QUALIFICACAO_TECNICA") {
    return false;
  }

  const normalizedText = normalizeSearchText(document.extractedText ?? "");
  return technicalWeaknessPattern.test(normalizedText);
}

function buildExpiredExplanation(primaryNames: string, validityWindowDays?: number) {
  if (validityWindowDays) {
    return `Possível inconsistência: o arquivo ${primaryNames} foi relacionado ao requisito, porém a data de emissão aparente supera a janela de ${validityWindowDays} dias mencionada no edital.`;
  }

  return `Possível inconsistência: o arquivo ${primaryNames} foi relacionado ao requisito, porém a validade aparente é anterior à sessão informada.`;
}

function joinDocumentNames(documents: DocumentLike[]) {
  return documents.map((document) => document.originalName).join(", ");
}

function adjustForOpportunityMode(
  mode: "COMPETITOR" | "OPPORTUNITY",
  evaluation: ComplianceEvaluation
) {
  if (mode !== "OPPORTUNITY") {
    return evaluation;
  }

  if (evaluation.status !== "NON_COMPLIANT") {
    return evaluation;
  }

  const warnings = [
    ...evaluation.warnings,
    "Requirement found in edital but no matching document uploaded."
  ];
  const uniqueWarnings = [...new Set(warnings)];

  return {
    ...evaluation,
    status: "MANUAL_REVIEW",
    confidenceScore: Math.min(evaluation.confidenceScore, 0.68),
    warnings: uniqueWarnings,
    explanation:
      "Checklist de oportunidade: requisito identificado no edital para preparo da habilitação. " +
      "Como ainda não houve carga de documentos do licitante, o item fica em revisão manual e não representa conclusão de não conformidade."
  } satisfies ComplianceEvaluation;
}

function buildEvaluation(
  requirementId: string,
  status: ComplianceStatus,
  matchedDocumentIds: string[],
  warnings: string[],
  confidenceScore: number,
  explanationParts: string[]
): ComplianceEvaluation {
  return {
    requirementId,
    status,
    matchedDocumentIds,
    explanation: explanationParts.join(" "),
    confidenceScore,
    warnings
  };
}
