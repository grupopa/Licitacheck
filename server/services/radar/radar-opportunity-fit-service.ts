const fitTokenStopWords = new Set([
  "de",
  "da",
  "do",
  "das",
  "dos",
  "e",
  "em",
  "com",
  "para",
  "por",
  "sob",
  "ou",
  "na",
  "no",
  "nas",
  "nos",
  "a",
  "o",
  "as",
  "os",
  "servico",
  "servicos",
  "atividade",
  "atividades",
  "licitacao",
  "licitacoes",
  "pregao",
  "eletronico"
]);

export type RadarOpportunityFitContext = {
  keywords: string[];
  preferenceKeywords: string[];
  preferenceKeywordPhrases: string[];
  primaryCnaeKeywords: string[];
  secondaryCnaeKeywords: string[];
  preferredUfs: string[];
  preferredCity: string | null;
  preferredModalities: string[];
  preferenceSegments: string[];
  hasSignals: boolean;
};

export type RadarOpportunityFitInput = {
  caseName?: string | null;
  objectSummary?: string | null;
  modality?: string | null;
  uf?: string | null;
  city?: string | null;
  openingAt?: string | Date | null;
  estimatedValue?: number | null;
  distanceFromReferenceKm?: number | null;
  opportunitySegments?: string[] | null;
};

export type RadarOpportunityFitTier = "HIGH" | "MEDIUM" | "LOW";

export type RadarOpportunityFitResult = {
  score: number;
  tier: RadarOpportunityFitTier;
  reasons: string[];
  matchedKeywords: string[];
};

export type RadarOpportunityDecisionAction = "PRIORIZAR" | "ANALISAR" | "MONITORAR" | "SEM_PERFIL";

export type RadarOpportunityDecisionResult = {
  confidence: number;
  action: RadarOpportunityDecisionAction;
  reasons: string[];
  audit: {
    model: "decision-layer-v3";
    layers: {
      baseline: number;
      fit: number;
      ai: number;
      history: number;
      distance: number;
      timing: number;
    };
    inputs: {
      fitScore: number | null;
      aiRelevanceScore: number | null;
      historyScore: number | null;
      distanceFromReferenceKm: number | null;
      openingAt: string | null;
      hasProfileSignals: boolean;
    };
  };
};

export function normalizeRadarLooseText(value: string | null | undefined) {
  return (value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function uniqueByNormalized(values: string[]) {
  const seen = new Set<string>();
  const output: string[] = [];

  for (const value of values) {
    const trimmed = value.trim();
    if (!trimmed) {
      continue;
    }

    const normalized = normalizeRadarLooseText(trimmed);
    if (!normalized || seen.has(normalized)) {
      continue;
    }

    seen.add(normalized);
    output.push(normalized);
  }

  return output;
}

function extractRadarKeywordPhrases(value: string | null | undefined, maxItems = 24) {
  const phrases = String(value ?? "")
    .split(/[,\n;]+/)
    .map((item) => normalizeRadarLooseText(item))
    .filter((item) => item.length >= 6);

  return uniqueByNormalized(phrases).slice(0, maxItems);
}

export function extractRadarFitTokens(value: string | null | undefined, maxTokens = 36) {
  const normalized = normalizeRadarLooseText(value);
  if (!normalized) {
    return [] as string[];
  }

  const tokens = normalized
    .split(" ")
    .map((token) => token.trim())
    .filter((token) => token.length >= 4 && !fitTokenStopWords.has(token));

  return uniqueByNormalized(tokens).slice(0, maxTokens);
}

function normalizeModality(value: string | null | undefined) {
  return normalizeRadarLooseText(value);
}

export function buildRadarOpportunityFitContext(input: {
  preferenceKeywords?: string | null;
  keywordHints?: string[] | null;
  primaryCnaeDescription?: string | null;
  secondaryCnaeDescriptions?: string[] | null;
  ufs?: string[] | null;
  city?: string | null;
  modalities?: string[] | null;
  cnaeSegments?: string[] | null;
}) {
  const preferenceKeywords = extractRadarFitTokens(input.preferenceKeywords);
  const preferenceKeywordPhrases = extractRadarKeywordPhrases(input.preferenceKeywords);
  const keywordHints = uniqueByNormalized(
    (input.keywordHints ?? []).map((value) => normalizeRadarLooseText(value))
  );
  const primaryCnaeKeywords = extractRadarFitTokens(input.primaryCnaeDescription, 18);
  const secondaryCnaeKeywords = extractRadarFitTokens(
    (input.secondaryCnaeDescriptions ?? []).join(" "),
    40
  );
  const keywords = uniqueByNormalized([
    ...preferenceKeywords,
    ...keywordHints,
    ...primaryCnaeKeywords,
    ...secondaryCnaeKeywords
  ]).slice(0, 64);
  const preferredUfs = uniqueByNormalized((input.ufs ?? []).map((value) => value.toUpperCase()))
    .map((value) => value.toUpperCase())
    .filter((value) => /^[A-Z]{2}$/.test(value))
    .slice(0, 27);
  const preferredCity = normalizeRadarLooseText(input.city);
  const preferredModalities = uniqueByNormalized(
    (input.modalities ?? []).map((value) => normalizeModality(value))
  ).slice(0, 20);
  const hasSignals =
    keywords.length > 0 ||
    preferredUfs.length > 0 ||
    preferredCity.length > 0 ||
    preferredModalities.length > 0 ||
    (input.cnaeSegments ?? []).length > 0;

  return {
    keywords,
    preferenceKeywords,
    preferenceKeywordPhrases,
    primaryCnaeKeywords,
    secondaryCnaeKeywords,
    preferredUfs,
    preferredCity: preferredCity || null,
    preferredModalities,
    preferenceSegments: uniqueByNormalized((input.cnaeSegments ?? []).map((value) => value.toLowerCase())),
    hasSignals
  } satisfies RadarOpportunityFitContext;
}

function parseOpeningTimestamp(value: string | Date | null | undefined) {
  if (!value) {
    return null;
  }

  const date = value instanceof Date ? value : new Date(value);
  const timestamp = date.getTime();
  return Number.isFinite(timestamp) ? timestamp : null;
}

export function evaluateRadarOpportunityFit(
  input: RadarOpportunityFitInput,
  context: RadarOpportunityFitContext,
  referenceDate = new Date()
): RadarOpportunityFitResult {
  if (!context.hasSignals) {
    return {
      score: 0,
      tier: "LOW",
      reasons: [],
      matchedKeywords: []
    };
  }

  let score = 0;
  const reasons: string[] = [];
  const searchable = normalizeRadarLooseText(`${input.caseName ?? ""} ${input.objectSummary ?? ""}`);

  const matchedPreferencePhrases = context.preferenceKeywordPhrases.filter(
    (phrase) => phrase.length >= 6 && searchable.includes(phrase)
  );
  const matchedPreferenceTokens = context.preferenceKeywords.filter((keyword) => searchable.includes(keyword));
  const matchedKeywords = context.keywords.filter((keyword) => searchable.includes(keyword));
  const matchedPrimaryKeywords = context.primaryCnaeKeywords.filter((keyword) => searchable.includes(keyword));
  const matchedSecondaryKeywords = context.secondaryCnaeKeywords.filter((keyword) =>
    searchable.includes(keyword)
  );
  const matchedPrimarySet = new Set(matchedPrimaryKeywords);
  const matchedSecondarySet = new Set(matchedSecondaryKeywords);

  if (matchedPreferencePhrases.length > 0) {
    score += Math.min(30, matchedPreferencePhrases.length * 12);
    reasons.push(
      `Preferencias salvas alinhadas: ${matchedPreferencePhrases.slice(0, 2).join(", ")}`
    );
  }

  if (matchedKeywords.length > 0) {
    let keywordScore = 0;
    for (const keyword of matchedKeywords.slice(0, 10)) {
      if (keyword.length >= 10) {
        keywordScore += 9;
      } else if (keyword.length >= 7) {
        keywordScore += 7;
      } else {
        keywordScore += 5;
      }

      if (matchedPrimarySet.has(keyword)) {
        keywordScore += 4;
      } else if (matchedSecondarySet.has(keyword)) {
        keywordScore += 2;
      } else if (matchedPreferenceTokens.includes(keyword)) {
        keywordScore += 6;
      }
    }

    score += Math.min(58, keywordScore);
    if (matchedPrimaryKeywords.length > 0) {
      reasons.push(`CNAE principal alinhado: ${matchedPrimaryKeywords.slice(0, 2).join(", ")}`);
    }
    if (matchedSecondaryKeywords.length > 0) {
      reasons.push(`CNAEs secundarios alinhados: ${matchedSecondaryKeywords.slice(0, 3).join(", ")}`);
    }

    const profileKeywords = matchedKeywords.filter(
      (keyword) => !matchedPrimarySet.has(keyword) && !matchedSecondarySet.has(keyword)
    );
    if (profileKeywords.length > 0) {
      const preferredProfileKeywords = profileKeywords.filter((keyword) =>
        matchedPreferenceTokens.includes(keyword)
      );
      if (preferredProfileKeywords.length > 0) {
        reasons.push(
          `Termos salvos pelo cliente encontrados: ${preferredProfileKeywords.slice(0, 3).join(", ")}`
        );
      } else {
        reasons.push(`Termos do perfil encontrados: ${profileKeywords.slice(0, 3).join(", ")}`);
      }
    }
  }

  const normalizedModality = normalizeModality(input.modality);
  if (normalizedModality && context.preferredModalities.includes(normalizedModality)) {
    score += 18;
    reasons.push("Modalidade alinhada com as preferencias salvas.");
  }

  // Segmentos: o RadarOpportunityIndex já vem tagueado. Match entre segmentos
  // da oportunidade e segmentos do perfil = sinal forte, independente de keyword.
  const opportunitySegments = (input.opportunitySegments ?? []).map((value) => value.toLowerCase());
  if (opportunitySegments.length > 0 && context.preferenceSegments.length > 0) {
    const opportunitySet = new Set(opportunitySegments);
    const matchedSegments = context.preferenceSegments.filter((segment) => opportunitySet.has(segment));
    if (matchedSegments.length > 0) {
      const segmentScore = Math.min(40, matchedSegments.length * 14);
      score += segmentScore;
      reasons.push(
        `Segmento(s) do perfil encontrado(s): ${matchedSegments.slice(0, 3).join(", ")}`
      );
    }
  }

  const normalizedUf = (input.uf ?? "").trim().toUpperCase();
  const normalizedCity = normalizeRadarLooseText(input.city);
  if (
    context.preferredCity &&
    normalizedCity &&
    (normalizedCity.includes(context.preferredCity) || context.preferredCity.includes(normalizedCity))
  ) {
    score += 18;
    reasons.push("Mesma cidade configurada pelo cliente.");
  } else if (
    normalizedUf &&
    /^[A-Z]{2}$/.test(normalizedUf) &&
    context.preferredUfs.includes(normalizedUf)
  ) {
    score += 12;
    reasons.push(`UF ${normalizedUf} dentro da base salva do cliente.`);
  }

  if (
    typeof input.distanceFromReferenceKm === "number" &&
    Number.isFinite(input.distanceFromReferenceKm) &&
    input.distanceFromReferenceKm >= 0
  ) {
    if (input.distanceFromReferenceKm <= 80) {
      score += 14;
      reasons.push("Muito proxima da sua base geografica.");
    } else if (input.distanceFromReferenceKm <= 250) {
      score += 9;
      reasons.push("Proxima da sua base geografica.");
    } else if (input.distanceFromReferenceKm <= 600) {
      score += 5;
      reasons.push("Distancia ainda viavel para operacao.");
    }
  }

  const openingTimestamp = parseOpeningTimestamp(input.openingAt);
  if (openingTimestamp != null) {
    const diffMs = openingTimestamp - referenceDate.getTime();
    if (diffMs >= 0) {
      const days = diffMs / (1000 * 60 * 60 * 24);
      if (days <= 7) {
        score += 10;
        reasons.push("Abertura muito proxima: janela comercial imediata.");
      } else if (days <= 21) {
        score += 6;
        reasons.push("Abertura proxima para planejamento.");
      }
    }
  }

  if (
    typeof input.estimatedValue === "number" &&
    Number.isFinite(input.estimatedValue) &&
    input.estimatedValue > 0
  ) {
    score += 2;
  }

  const normalizedScore = Math.max(0, Math.min(100, Math.round(score)));
  const tier: RadarOpportunityFitTier =
    normalizedScore >= 65 ? "HIGH" : normalizedScore >= 35 ? "MEDIUM" : "LOW";

  return {
    score: normalizedScore,
    tier,
    reasons: reasons.slice(0, 4),
    matchedKeywords: matchedKeywords.slice(0, 6)
  };
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

function normalizeDecisionReason(reason: string | null | undefined) {
  const normalized = String(reason ?? "").trim().replace(/\s+/g, " ");
  return normalized.length > 0 ? normalized : null;
}

function pushDecisionReason(reasons: string[], reason: string | null | undefined) {
  const normalized = normalizeDecisionReason(reason);
  if (!normalized) {
    return;
  }

  const key = normalizeRadarLooseText(normalized);
  if (!key) {
    return;
  }

  for (const existing of reasons) {
    if (normalizeRadarLooseText(existing) === key) {
      return;
    }
  }

  reasons.push(normalized);
}

function resolveDistanceConfidenceSignal(distanceFromReferenceKm: number | null | undefined) {
  if (
    typeof distanceFromReferenceKm !== "number" ||
    !Number.isFinite(distanceFromReferenceKm) ||
    distanceFromReferenceKm < 0
  ) {
    return {
      bonus: 0,
      reason: null
    };
  }

  if (distanceFromReferenceKm <= 80) {
    return {
      bonus: 0.08,
      reason: "Operacao muito proxima da sua base."
    };
  }

  if (distanceFromReferenceKm <= 250) {
    return {
      bonus: 0.05,
      reason: "Distancia boa para sua operacao."
    };
  }

  if (distanceFromReferenceKm <= 600) {
    return {
      bonus: 0.02,
      reason: "Distancia ainda viavel para atendimento."
    };
  }

  return {
    bonus: 0,
    reason: null
  };
}

function resolveOpeningConfidenceSignal(openingAt: string | Date | null | undefined, referenceDate: Date) {
  const openingTimestamp = parseOpeningTimestamp(openingAt);
  if (openingTimestamp == null) {
    return {
      bonus: 0,
      reason: null
    };
  }

  const diffDays = (openingTimestamp - referenceDate.getTime()) / (1000 * 60 * 60 * 24);
  if (diffDays < 0) {
    return {
      bonus: 0,
      reason: "Janela de abertura ja passou; exige validacao rapida."
    };
  }

  if (diffDays <= 3) {
    return {
      bonus: 0.1,
      reason: "Abertura muito proxima: alta prioridade comercial."
    };
  }

  if (diffDays <= 10) {
    return {
      bonus: 0.06,
      reason: "Abertura proxima para acao da equipe."
    };
  }

  if (diffDays <= 21) {
    return {
      bonus: 0.03,
      reason: "Janela de abertura no curto prazo."
    };
  }

  return {
    bonus: 0,
    reason: null
  };
}

/** Normaliza valor de confiança para intervalo 0-1 (clamped, 2 decimais). */
function toNormalizedConfidence(value: number) {
  return Number(clamp(value, 0, 1).toFixed(2));
}

function resolveDecisionAction(confidence: number): RadarOpportunityDecisionAction {
  if (confidence >= 0.75) {
    return "PRIORIZAR";
  }

  if (confidence >= 0.5) {
    return "ANALISAR";
  }

  return "MONITORAR";
}

export function buildRadarOpportunityDecision(input: {
  fitScore: number | null | undefined;
  fitReasons: string[] | null | undefined;
  aiRelevanceScore: number | null | undefined;
  aiJustification: string | null | undefined;
  historyScore?: number | null | undefined;
  historyReasons?: string[] | null | undefined;
  distanceFromReferenceKm: number | null | undefined;
  openingAt: string | Date | null | undefined;
  hasProfileSignals: boolean;
  referenceDate?: Date;
}): RadarOpportunityDecisionResult {
  const now = input.referenceDate ?? new Date();
  const normalizedFit =
    typeof input.fitScore === "number" && Number.isFinite(input.fitScore)
      ? clamp(input.fitScore, 0, 100) / 100
      : null;
  const normalizedAi =
    typeof input.aiRelevanceScore === "number" && Number.isFinite(input.aiRelevanceScore)
      ? clamp(input.aiRelevanceScore, 0, 10) / 10
      : null;
  const normalizedHistory =
    typeof input.historyScore === "number" && Number.isFinite(input.historyScore)
      ? clamp(input.historyScore, 0, 1)
      : null;

  // Sem CNPJ/perfil comercial cadastrado, não há base real para calcular
  // aderência. Não aplicar baseline/IA/distância/tempo como se fossem sinais
  // de compatibilidade — isso gerava "aderência média" artificial para
  // qualquer usuário sem perfil configurado.
  if (!input.hasProfileSignals) {
    return {
      confidence: 0,
      action: "SEM_PERFIL",
      reasons: ["Cadastre um CNPJ no seu perfil para receber análise de aderência."],
      audit: {
        model: "decision-layer-v3",
        layers: { baseline: 0, fit: 0, ai: 0, history: 0, distance: 0, timing: 0 },
        inputs: {
          fitScore: null,
          aiRelevanceScore: null,
          historyScore: null,
          distanceFromReferenceKm: null,
          openingAt: null,
          hasProfileSignals: false
        }
      }
    };
  }

  const fitLayer = (normalizedFit ?? 0) * 0.48;
  const aiLayer = normalizedAi != null ? normalizedAi * 0.24 : 0;
  const historyLayer = normalizedHistory != null ? normalizedHistory * 0.18 : 0;

  const distanceSignal = resolveDistanceConfidenceSignal(input.distanceFromReferenceKm);
  const openingSignal = resolveOpeningConfidenceSignal(input.openingAt, now);
  const distanceLayer = distanceSignal.bonus;
  const timingLayer = openingSignal.bonus;
  const confidence = fitLayer + aiLayer + historyLayer + distanceLayer + timingLayer;

  const normalizedConfidence = toNormalizedConfidence(confidence);
  const action = resolveDecisionAction(normalizedConfidence);

  const reasons: string[] = [];
  for (const reason of input.fitReasons ?? []) {
    pushDecisionReason(reasons, reason);
  }
  pushDecisionReason(reasons, input.aiJustification ? `Sinal IA: ${input.aiJustification}` : null);
  for (const reason of input.historyReasons ?? []) {
    pushDecisionReason(reasons, `Histórico: ${reason}`);
  }
  pushDecisionReason(reasons, openingSignal.reason);
  pushDecisionReason(reasons, distanceSignal.reason);

  if (reasons.length === 0) {
    reasons.push("Sinais limitados para decisao automatica; manter acompanhamento.");
  }

  return {
    confidence: normalizedConfidence,
    action,
    reasons: reasons.slice(0, 4),
    audit: {
      model: "decision-layer-v3",
      layers: {
        baseline: 0,
        fit: toNormalizedConfidence(fitLayer),
        ai: toNormalizedConfidence(aiLayer),
        history: toNormalizedConfidence(historyLayer),
        distance: toNormalizedConfidence(distanceLayer),
        timing: toNormalizedConfidence(timingLayer)
      },
      inputs: {
        fitScore: normalizedFit != null ? Number((normalizedFit * 100).toFixed(0)) : null,
        aiRelevanceScore: normalizedAi != null ? Number((normalizedAi * 10).toFixed(1)) : null,
        historyScore: normalizedHistory != null ? toNormalizedConfidence(normalizedHistory) : null,
        distanceFromReferenceKm:
          typeof input.distanceFromReferenceKm === "number" && Number.isFinite(input.distanceFromReferenceKm)
            ? Number(input.distanceFromReferenceKm.toFixed(2))
            : null,
        openingAt:
          input.openingAt instanceof Date
            ? input.openingAt.toISOString()
            : typeof input.openingAt === "string"
              ? input.openingAt
              : null,
        hasProfileSignals: input.hasProfileSignals
      }
    }
  };
}
