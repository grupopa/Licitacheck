import type {
  DecisionEngineInput,
  DecisionEngineOutput
} from "@/src/modules/decision-engine/domain/decision.types";
import type { DecisionAiEnrichmentResponse } from "@/src/modules/decision-engine/ai/ai-response.parser";
import {
  normalizeComparableText,
  normalizeStringArray,
  normalizeText
} from "@/src/modules/decision-engine/utils/normalize";

export type DecisionAiGuardResult =
  | {
      ok: true;
      value: DecisionAiEnrichmentResponse;
    }
  | {
      ok: false;
      reason: string;
    };

const GENERIC_PATTERNS = [
  /^validar documenta[cç][aã]o\.?$/i,
  /^verificar requisitos\.?$/i,
  /^revisar edital\.?$/i,
  /^analisar riscos\.?$/i,
  /^check requirements\.?$/i,
  /^validate documentation\.?$/i,
  /^review technical aspects\.?$/i,
  /informa[cç][oõ]es insuficientes sem detalhamento/i,
  /validar os pontos necess[aá]rios/i
];

const SOFT_LANGUAGE_PATTERNS = [
  /\bpode(m)?\b/i,
  /\bpoderia(m)?\b/i,
  /\btalvez\b/i,
  /\bpossivelmente\b/i,
  /\bposs[ií]vel\b/i,
  /\bpossivel\b/i,
  /\bmight\b/i,
  /\bcould\b/i,
  /\bpossibly\b/i,
  /\bshould be checked\b/i,
  /\brecomenda-se\b/i
];

function isGenericText(value: string) {
  const normalized = normalizeText(value);

  if (normalized.length < 18) {
    return true;
  }

  return GENERIC_PATTERNS.some((pattern) => pattern.test(normalized));
}

function hasSoftLanguage(value: string) {
  return SOFT_LANGUAGE_PATTERNS.some((pattern) => pattern.test(normalizeText(value)));
}

function tokenize(value: string) {
  return normalizeComparableText(value)
    .split(/[^a-z0-9]+/g)
    .filter((token) => token.length >= 4 && !/^\d+$/.test(token));
}

function buildAnchorTokens(input: {
  source: DecisionEngineInput;
  output: DecisionEngineOutput;
}) {
  const anchorText = [
    input.source.objectDescription,
    input.source.summary,
    ...(input.source.extractedRequirements ?? []),
    ...(input.source.extractedDocuments ?? []),
    ...(input.source.extractedRisks ?? []),
    ...input.output.actionableChecks,
    ...input.output.risks.map((risk) => `${risk.title} ${risk.description}`)
  ]
    .map((item) => normalizeText(item))
    .filter(Boolean)
    .join(" ");

  return [...new Set(tokenize(anchorText))].slice(0, 120);
}

function hasAnchorTerm(input: {
  response: DecisionAiEnrichmentResponse;
  source: DecisionEngineInput;
  output: DecisionEngineOutput;
}) {
  const anchors = buildAnchorTokens({
    source: input.source,
    output: input.output
  });

  if (anchors.length === 0) {
    return false;
  }

  const responseText = normalizeComparableText(
    [
      input.response.executiveMessageRefined,
      input.response.subheadlineRefined,
      ...input.response.additionalInsights,
      ...input.response.riskHighlights
    ].join(" ")
  );

  return anchors.some((token) => responseText.includes(token));
}

export function guardDecisionAiEnrichment(input: {
  response: DecisionAiEnrichmentResponse;
  source: DecisionEngineInput;
  output: DecisionEngineOutput;
}): DecisionAiGuardResult {
  const textValues = [
    input.response.executiveMessageRefined,
    input.response.subheadlineRefined,
    ...input.response.additionalInsights,
    ...input.response.riskHighlights
  ];

  if (textValues.some((value) => !normalizeText(value))) {
    return {
      ok: false,
      reason: "empty-field"
    };
  }

  if (textValues.some(isGenericText)) {
    return {
      ok: false,
      reason: "generic-content"
    };
  }

  if (textValues.some(hasSoftLanguage)) {
    return {
      ok: false,
      reason: "soft-language"
    };
  }

  if (!hasAnchorTerm(input)) {
    return {
      ok: false,
      reason: "anchor-term-missing"
    };
  }

  const blockedEnumLeakTerms = normalizeStringArray([
    "PARTICIPAR_COM_RESSALVAS",
    "NAO_PARTICIPAR",
    "REVISAR_MANUALMENTE",
    "OPORTUNIDADE_FORTE",
    "OPORTUNIDADE_COM_RISCO_CONTROLAVEL",
    "OPORTUNIDADE_DUVIDOSA"
  ]);
  const comparableResponse = normalizeComparableText(textValues.join(" "));

  if (blockedEnumLeakTerms.some((term) => comparableResponse.includes(normalizeComparableText(term)))) {
    return {
      ok: false,
      reason: "internal-enum-leak"
    };
  }

  return {
    ok: true,
    value: {
      executiveMessageRefined: normalizeText(input.response.executiveMessageRefined),
      subheadlineRefined: normalizeText(input.response.subheadlineRefined),
      additionalInsights: normalizeStringArray(input.response.additionalInsights, 6),
      riskHighlights: normalizeStringArray(input.response.riskHighlights, 6)
    }
  };
}
