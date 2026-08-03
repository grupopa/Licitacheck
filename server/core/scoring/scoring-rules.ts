import type {
  OpportunityScoreConfidence,
  OpportunityScoreInput,
  OpportunityScoreUserProfile
} from "./scoring-types";

export const scoreWeights = {
  commercialFit: 0.35,
  qualificationRisk: 0.2,
  deadlineFeasibility: 0.2,
  competitionAgency: 0.15,
  strategicRelevance: 0.1
} as const;

export function clampScore(value: number) {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value)));
}

export function normalizeScoreText(value: string | null | undefined) {
  return (value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9/+\s.-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function splitScoreKeywords(values: Array<string | null | undefined>) {
  const seen = new Set<string>();
  const output: string[] = [];

  for (const value of values) {
    for (const part of String(value ?? "").split(/[,\n;|]+/)) {
      const normalized = normalizeScoreText(part);
      if (normalized.length < 3 || seen.has(normalized)) continue;
      seen.add(normalized);
      output.push(normalized);
    }
  }

  return output;
}

export function hasProfileSignals(profile: OpportunityScoreUserProfile | null | undefined) {
  if (!profile) return false;
  return (
    profile.businessSegments.length > 0 ||
    profile.positiveKeywords.length > 0 ||
    profile.negativeKeywords.length > 0 ||
    profile.preferredStates.length > 0 ||
    profile.excludedCategories.length > 0 ||
    profile.preferredCategories.length > 0
  );
}

export function parseScoreDate(value: string | Date | null | undefined) {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  const timestamp = date.getTime();
  return Number.isFinite(timestamp) ? timestamp : null;
}

export function getOpportunityDeadlineTimestamp(opportunity: OpportunityScoreInput) {
  return parseScoreDate(opportunity.closingAt) ?? parseScoreDate(opportunity.openingAt);
}

export function getDaysUntilDeadline(opportunity: OpportunityScoreInput, now = new Date()) {
  const timestamp = getOpportunityDeadlineTimestamp(opportunity);
  if (timestamp == null) return null;
  return (timestamp - now.getTime()) / 86_400_000;
}

export function detectHardBlock(
  opportunity: OpportunityScoreInput,
  profile: OpportunityScoreUserProfile | null | undefined,
  now = new Date()
) {
  const status = normalizeScoreText(opportunity.status);
  const days = getDaysUntilDeadline(opportunity, now);
  const category = normalizeScoreText(opportunity.normalizedObjectCategory ?? opportunity.category);
  const excludedCategories = new Set((profile?.excludedCategories ?? []).map(normalizeScoreText));
  const hasObject = normalizeScoreText(
    `${opportunity.displayTitle} ${opportunity.rawObject ?? ""} ${opportunity.fullObject ?? ""}`
  ).length > 0;

  if (/(cancelad|revogad|suspens|encerrad|anulad|fracassad)/.test(status)) {
    return { isHardBlock: true, reason: status.includes("suspens") ? "Suspensa" : "Situação não permite proposta" };
  }

  if (days != null && days < 0) {
    return { isHardBlock: true, reason: "Prazo encerrado" };
  }

  if (category && excludedCategories.has(category)) {
    return { isHardBlock: true, reason: "Fora do foco configurado" };
  }

  if (!hasObject && opportunity.editalAvailable === false) {
    return { isHardBlock: true, reason: "Dados insuficientes" };
  }

  return { isHardBlock: false, reason: null };
}

export function scoreAdherence(input: {
  opportunity: OpportunityScoreInput;
  profile?: OpportunityScoreUserProfile | null;
}) {
  const { opportunity, profile } = input;
  const text = normalizeScoreText(
    [
      opportunity.displayTitle,
      opportunity.displaySubtitle,
      opportunity.objectText,
      opportunity.rawObject,
      opportunity.fullObject,
      opportunity.itemDescription,
      opportunity.lotDescription,
      opportunity.portalSummary,
      opportunity.category,
      opportunity.normalizedObjectCategory
    ].filter(Boolean).join(" ")
  );
  const positiveSignals: string[] = [];
  const attentionSignals: string[] = [];
  const precomputed =
    typeof opportunity.precomputedAdherenceScore === "number" && Number.isFinite(opportunity.precomputedAdherenceScore)
      ? clampScore(opportunity.precomputedAdherenceScore)
      : null;

  if (!hasProfileSignals(profile)) {
    const score = precomputed ?? 50;
    if (precomputed != null) positiveSignals.push("Aderência pré-calculada pelo perfil salvo");
    else attentionSignals.push("Perfil comercial ainda pouco configurado");
    return { score, positiveSignals, attentionSignals, matchedPositive: [], matchedNegative: [] };
  }

  const positiveKeywords = splitScoreKeywords([
    ...(profile?.positiveKeywords ?? []),
    ...(profile?.businessSegments ?? []),
    ...(profile?.preferredCategories ?? [])
  ]);
  const negativeKeywords = splitScoreKeywords(profile?.negativeKeywords ?? []);
  const matchedPositive = positiveKeywords.filter((keyword) => text.includes(keyword));
  const matchedNegative = negativeKeywords.filter((keyword) => text.includes(keyword));
  let score = 42;

  if (precomputed != null) {
    score = Math.max(score, precomputed * 0.72);
  }

  score += Math.min(42, matchedPositive.length * 14);
  score -= Math.min(42, matchedNegative.length * 18);

  const category = normalizeScoreText(opportunity.normalizedObjectCategory ?? opportunity.category);
  const preferredCategories = new Set((profile?.preferredCategories ?? []).map(normalizeScoreText));
  const excludedCategories = new Set((profile?.excludedCategories ?? []).map(normalizeScoreText));
  if (category && preferredCategories.has(category)) score += 16;
  if (category && excludedCategories.has(category)) score = Math.min(score, 12);

  if (matchedPositive.length > 0) {
    positiveSignals.push(`Objeto compatível com o perfil: ${matchedPositive.slice(0, 3).join(", ")}`);
  }
  if (matchedNegative.length > 0) {
    attentionSignals.push(`Fora do foco principal: ${matchedNegative.slice(0, 3).join(", ")}`);
  }
  for (const reason of opportunity.precomputedAdherenceReasons ?? []) {
    if (reason.trim()) positiveSignals.push(reason.trim());
  }

  if (matchedPositive.length === 0 && precomputed == null) {
    attentionSignals.push("Sem termos fortes do perfil no objeto");
  }

  return {
    score: clampScore(score),
    positiveSignals,
    attentionSignals,
    matchedPositive,
    matchedNegative
  };
}

export function scoreCommercialAttractiveness(
  opportunity: OpportunityScoreInput,
  adherenceScore: number,
  profile?: OpportunityScoreUserProfile | null
) {
  const value = opportunity.estimatedValue;
  const positiveSignals: string[] = [];
  const attentionSignals: string[] = [];
  let score = 50;

  if (typeof value === "number" && Number.isFinite(value) && value > 0) {
    if (value < 1_000) {
      score = 28;
      attentionSignals.push("Valor estimado muito baixo para o esforço comercial");
    } else if (value < 10_000) {
      score = 42;
      attentionSignals.push("Valor estimado baixo: validar esforço operacional");
    } else if (value < 50_000) {
      score = 64;
      positiveSignals.push("Valor estimado dentro de faixa comercial relevante");
    } else if (value < 200_000) {
      score = 78;
      positiveSignals.push("Valor estimado atrativo");
    } else {
      score = 88;
      positiveSignals.push("Alto potencial comercial");
    }

    if (profile?.preferredTicketMin && value < profile.preferredTicketMin) {
      score -= adherenceScore >= 75 ? 6 : 16;
      attentionSignals.push("Valor abaixo do mínimo comercial configurado");
    }
  } else {
    attentionSignals.push("Valor estimado ausente");
  }

  const text = normalizeScoreText(opportunity.objectText);
  if (/continuad|mensal|assinatura|subscricao|suporte|licenca|saas|registro de preco/.test(text)) {
    score += 7;
    positiveSignals.push("Possível recorrência ou relacionamento futuro");
  }

  if (adherenceScore >= 78 && score < 45) {
    score = 45;
  }

  return { score: clampScore(score), positiveSignals, attentionSignals };
}

export function scoreUrgency(opportunity: OpportunityScoreInput, now = new Date()) {
  const days = getDaysUntilDeadline(opportunity, now);
  const positiveSignals: string[] = [];
  const attentionSignals: string[] = [];
  let score = 52;

  if (days == null) {
    attentionSignals.push("Prazo não identificado");
  } else if (days < 0) {
    score = 5;
    attentionSignals.push("Prazo encerrado");
  } else if (days < 1) {
    score = 34;
    attentionSignals.push("Menos de 24h para agir");
  } else if (days <= 3) {
    score = 52;
    attentionSignals.push("Prazo curto: validar hoje");
  } else if (days <= 7) {
    score = 72;
    positiveSignals.push("Prazo ainda utilizável");
  } else {
    score = 86;
    positiveSignals.push("Prazo confortável para preparação");
  }

  if (opportunity.editalAvailable === false) {
    score -= 10;
    attentionSignals.push("Edital ainda não disponível");
  }

  return { score: clampScore(score), daysUntilDeadline: days, positiveSignals, attentionSignals };
}

export function scorePreliminaryRisk(opportunity: OpportunityScoreInput, profile?: OpportunityScoreUserProfile | null) {
  const text = normalizeScoreText(opportunity.objectText);
  const attentionSignals: string[] = [];
  let risk = 18;

  const riskRules: Array<[RegExp, number, string]> = [
    [/marca|modelo|fabricante|exclusiv|original|genuin/, 18, "Validar marca/modelo aceitos"],
    [/atestado|capacidade tecnica|qualificacao tecnica|comprovacao tecnica/, 16, "Validar exigências de habilitação"],
    [/visita tecnica|vistoria/, 18, "Verificar visita técnica"],
    [/\bcrea\b|\bcau\b|responsavel tecnico/, 20, "Exigência técnica pode elevar risco"],
    [/certificacao|inmetro|anatel|iso|abnt/, 12, "Certificações específicas exigem validação"],
    [/garantia\s+(?:minima\s+)?(?:de\s+)?\d{2,}|garantia extensa/, 10, "Garantia pode impactar custo"],
    [/continuad|manutencao|suporte presencial|servico continuo/, 12, "Serviço contínuo exige operação"],
    [/registro de preco|registro de precos|\bsrp\b|ata de registro/, 10, "SRP pode ter esforço maior e resultado incerto"],
    [/entrega imediata|prazo de entrega curto|24 horas|48 horas/, 12, "Prazo de entrega pode ser apertado"],
    [/regional|sede no municipio|distancia maxima/, 16, "Exigência regional merece revisão"]
  ];

  for (const [pattern, points, signal] of riskRules) {
    if (pattern.test(text)) {
      risk += points;
      attentionSignals.push(signal);
    }
  }

  if (opportunity.isWeakObjectTitle) {
    risk += 18;
    attentionSignals.push("Objeto pouco detalhado no portal");
  }

  if ((opportunity.normalizedItemCount ?? 0) >= 12) {
    risk += 10;
    attentionSignals.push("Muitos itens/lotes para validar");
  }

  if (opportunity.editalAvailable === false) {
    risk += 14;
    attentionSignals.push("Edital/documentos indisponíveis");
  }

  if (profile?.riskTolerance === "low") risk += 8;
  if (profile?.riskTolerance === "high") risk -= 6;

  return { score: clampScore(risk), attentionSignals };
}

export function scoreExecutionComplexity(
  opportunity: OpportunityScoreInput,
  profile?: OpportunityScoreUserProfile | null
) {
  const text = normalizeScoreText(opportunity.objectText);
  const attentionSignals: string[] = [];
  const positiveSignals: string[] = [];
  let complexity = 38;

  if (/licenca|software|saas|assinatura|subscricao/.test(text)) {
    complexity = 24;
    positiveSignals.push("Execução potencialmente simples/digital");
  }

  const complexRules: Array<[RegExp, number, string]> = [
    [/implantacao|integracao|customizacao|migracao/, 18, "Pode exigir implantação ou integração"],
    [/instalacao|instalar|montagem/, 16, "Instalação obrigatória"],
    [/treinamento|capacitacao/, 10, "Treinamento previsto"],
    [/suporte presencial|manutencao continuada|assistencia tecnica/, 16, "Suporte/manutenção elevam esforço"],
    [/obra|construcao|reforma|engenharia/, 28, "Execução de obra/engenharia"],
    [/multiplos locais|diversas unidades|logistica|transporte/, 16, "Logística pode ser complexa"]
  ];

  for (const [pattern, points, signal] of complexRules) {
    if (pattern.test(text)) {
      complexity += points;
      attentionSignals.push(signal);
    }
  }

  if (!profile?.canHandleInstallation && /instalacao|montagem/.test(text)) complexity += 14;
  if (!profile?.canHandleSupport && /suporte|manutencao/.test(text)) complexity += 14;
  if (!profile?.canHandleRecurringContracts && /continuad|mensal|assinatura|srp/.test(text)) complexity += 10;

  return { score: clampScore(complexity), positiveSignals, attentionSignals };
}

export function scoreCompetitiveSignals(opportunity: OpportunityScoreInput) {
  const text = normalizeScoreText(`${opportunity.objectText} ${opportunity.modality ?? ""}`);
  const modality = normalizeScoreText(opportunity.modality);
  const positiveSignals: string[] = [];
  const attentionSignals: string[] = [];
  let score = 48;

  if (/dispensa/.test(modality)) {
    score += 14;
    positiveSignals.push("Dispensa pode ter ciclo comercial mais curto");
  } else if (/pregao/.test(modality)) {
    score += 2;
  }

  if (/registro de preco|registro de precos|\bsrp\b|ata de registro/.test(text)) {
    score -= 8;
    attentionSignals.push("SRP pode exigir esforço sem demanda garantida");
  }

  if (/marca|modelo|fabricante|microsoft|google workspace|arcserve|autodesk|adobe/.test(text)) {
    score += 6;
    attentionSignals.push("Validar direcionamento por marca/modelo");
  }

  if ((opportunity.normalizedItemCount ?? 0) > 20) {
    score -= 8;
    attentionSignals.push("Muitos itens podem aumentar competição operacional");
  }

  return { score: clampScore(score), positiveSignals, attentionSignals };
}

export function resolveScoreConfidence(input: {
  opportunity: OpportunityScoreInput;
  hasProfile: boolean;
  missingFields: string[];
}) {
  const category = normalizeScoreText(input.opportunity.normalizedObjectCategory);
  const editalAnalyzed = input.opportunity.analysisStatus === "ANALYZED";
  const hasCompletedAnalysisSignals = Boolean(
    input.opportunity.completedAnalysisSignals &&
      (
        typeof input.opportunity.completedAnalysisSignals.riskScore === "number" ||
        typeof input.opportunity.completedAnalysisSignals.readinessScore === "number" ||
        Boolean(input.opportunity.completedAnalysisSignals.executiveStatus)
      )
  );

  if (input.opportunity.isWeakObjectTitle && category === "materiais_diversos") {
    return "low" satisfies OpportunityScoreConfidence;
  }

  if (input.opportunity.isWeakObjectTitle && input.missingFields.length >= 2) {
    return "low" satisfies OpportunityScoreConfidence;
  }

  let points = 0;
  if (!input.opportunity.isWeakObjectTitle) points += 2;
  if (input.opportunity.estimatedValue != null) points += 1;
  if (getOpportunityDeadlineTimestamp(input.opportunity) != null) points += 1;
  if (input.opportunity.normalizedObjectCategory) points += 1;
  if (input.opportunity.sourceConfidence === "HIGH") points += 1;
  if (input.hasProfile || input.opportunity.precomputedAdherenceScore != null) points += 1;
  if (input.missingFields.length >= 3) points -= 1;

  if (points >= 6 && editalAnalyzed && hasCompletedAnalysisSignals && input.opportunity.editalAvailable !== false) {
    return "high" satisfies OpportunityScoreConfidence;
  }

  if (points >= 3) return "medium" satisfies OpportunityScoreConfidence;
  return "low" satisfies OpportunityScoreConfidence;
}

// ---------------------------------------------------------------------------
// Source priority boost — PNCP gets priority over state portals
// ---------------------------------------------------------------------------

const SOURCE_PRIORITY_BOOST: Record<string, number> = {
  // PNCP: highest priority (has CNPJ, value, deadline)
  pncp: 15,
  PNCP: 15,
  
  // Federal/centralized portals: medium-high priority
  comprasgov: 10,
  licitardigital: 10,
  
  // State portals with API: medium priority
  sc: 5,
  ba: 5,
  al: 5,
  mt: 5,
  ro: 5,
  rs: 5,
  
  // State portals with HTML scraping: lower priority
  mg: 3,
  pa: 3,
  pe: 3,
  pb: 3,
  am: 3,
  
  // Monitoring platforms: lowest priority
  bll: 2,
  bnc: 2,
  bbm: 2,
  comprasmg: 2,
  generic: 1
};

/**
 * Returns a boost value (0-15) based on the opportunity source.
 * PNCP gets the highest boost because it has the most complete data
 * (CNPJ, estimated value, deadline, etc.).
 * 
 * State portals get lower boosts because they often lack:
 * - CNPJ
 * - Estimated value
 * - Structured deadline
 */
export function getSourcePriorityBoost(source?: string | null): number {
  if (!source) return 0;
  return SOURCE_PRIORITY_BOOST[source] ?? 1;
}

/**
 * Returns a penalty factor (0-1) for sources with incomplete data.
 * Applied to reduce scores for portals that don't provide:
 * - Estimated value
 * - CNPJ
 * - Structured deadline
 */
export function getDataCompletenessFactor(opportunity: OpportunityScoreInput): number {
  let factor = 1.0;
  
  // Penalty for missing estimated value
  if (opportunity.estimatedValue == null) {
    factor *= 0.85; // 15% penalty
  }
  
  // Penalty for missing deadline
  if (getOpportunityDeadlineTimestamp(opportunity) == null) {
    factor *= 0.9; // 10% penalty
  }
  
  // Bonus for having source confidence (PNCP has this)
  if (opportunity.sourceConfidence === "HIGH") {
    factor *= 1.1; // 10% bonus
  }
  
  return Math.max(0.5, Math.min(1.2, factor));
}
