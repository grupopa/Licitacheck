import type {
  OpportunityQuickScore,
  OpportunityRedFlag,
  OpportunityScoreBreakdown,
  OpportunityScoreBreakdownStatus,
  OpportunityScoreConfidence,
  OpportunityScoreInput,
  OpportunityScoreUserProfile
} from "./scoring-types";
import {
  clampScore,
  detectHardBlock,
  getDataCompletenessFactor,
  getDaysUntilDeadline,
  getSourcePriorityBoost,
  hasProfileSignals,
  normalizeScoreText,
  resolveScoreConfidence,
  scoreAdherence,
  scoreCommercialAttractiveness,
  scoreCompetitiveSignals,
  scoreExecutionComplexity,
  scorePreliminaryRisk,
  scoreUrgency,
  scoreWeights,
  splitScoreKeywords
} from "./scoring-rules";
import {
  buildExplainability,
  buildRecommendationReason,
  buildShortWarning,
  resolveRecommendationLabel,
  resolveRecommendationLevel
} from "./scoring-explain";

export const neutralOpportunityScoreUserProfile: OpportunityScoreUserProfile = {
  businessSegments: [],
  positiveKeywords: [],
  negativeKeywords: [],
  preferredTicketMin: null,
  preferredStates: [],
  excludedCategories: [],
  preferredCategories: [],
  riskTolerance: "medium",
  canHandleInstallation: true,
  canHandleSupport: true,
  canHandleRecurringContracts: true
};

export function buildOpportunityScoreUserProfile(input?: Partial<OpportunityScoreUserProfile> | null) {
  const riskTolerance = input?.riskTolerance === "low" || input?.riskTolerance === "high"
    ? input.riskTolerance
    : "medium";

  return {
    businessSegments: uniqueText(input?.businessSegments),
    positiveKeywords: uniqueText(input?.positiveKeywords),
    negativeKeywords: uniqueText(input?.negativeKeywords),
    preferredTicketMin:
      typeof input?.preferredTicketMin === "number" && Number.isFinite(input.preferredTicketMin)
        ? Math.max(0, input.preferredTicketMin)
        : null,
    preferredStates: uniqueText(input?.preferredStates).map((value) => value.toUpperCase()).filter((value) => /^[A-Z]{2}$/.test(value)),
    excludedCategories: uniqueText(input?.excludedCategories),
    preferredCategories: uniqueText(input?.preferredCategories),
    riskTolerance,
    canHandleInstallation: input?.canHandleInstallation ?? true,
    canHandleSupport: input?.canHandleSupport ?? true,
    canHandleRecurringContracts: input?.canHandleRecurringContracts ?? true
  } satisfies OpportunityScoreUserProfile;
}

export function calculateOpportunityPriority(
  opportunity: OpportunityScoreInput,
  userProfile?: OpportunityScoreUserProfile | null,
  options?: { now?: Date }
): OpportunityQuickScore {
  return buildOpportunityQuickScore(opportunity, userProfile, options);
}

export function buildOpportunityQuickScore(
  opportunity: OpportunityScoreInput,
  userProfile?: OpportunityScoreUserProfile | null,
  options?: { now?: Date }
): OpportunityQuickScore {
  const profile = userProfile ? buildOpportunityScoreUserProfile(userProfile) : null;
  const now = options?.now ?? new Date();
  const missingFields = resolveMissingFields(opportunity);
  const hardBlock = detectHardBlock(opportunity, profile, now);
  const hasProfile = hasProfileSignals(profile);
  const adherence = scoreAdherence({ opportunity, profile });
  const commercial = scoreCommercialAttractiveness(opportunity, adherence.score, profile);
  const urgency = scoreUrgency(opportunity, now);
  const risk = scorePreliminaryRisk(opportunity, profile);
  const execution = scoreExecutionComplexity(opportunity, profile);
  const competition = scoreCompetitiveSignals(opportunity);
  const qualificationRiskScore = clampScore(100 - risk.score);
  const executionScore = 100 - execution.score;
  const commercialFitScore = clampScore(adherence.score * 0.74 + commercial.score * 0.26);
  const deadlineFeasibilityScore = urgency.score;
  const competitionAgencyScore = competition.score;
  const strategicRelevanceScore = clampScore(
    commercial.score * 0.45 +
      adherence.score * 0.25 +
      executionScore * 0.2 +
      competition.score * 0.1
  );
  let licitaScore = clampScore(
    commercialFitScore * scoreWeights.commercialFit +
      qualificationRiskScore * scoreWeights.qualificationRisk +
      deadlineFeasibilityScore * scoreWeights.deadlineFeasibility +
      competitionAgencyScore * scoreWeights.competitionAgency +
      strategicRelevanceScore * scoreWeights.strategicRelevance
  );

  // Apply source priority boost (PNCP gets +15, state portals get less)
  const sourceBoost = getSourcePriorityBoost(opportunity.source);
  if (sourceBoost > 0) {
    licitaScore = clampScore(licitaScore + sourceBoost);
  }

  // Apply data completeness factor (penalize portals without value/deadline)
  const dataFactor = getDataCompletenessFactor(opportunity);
  if (dataFactor < 1.0) {
    licitaScore = clampScore(licitaScore * dataFactor);
  }

  if (hardBlock.isHardBlock) {
    licitaScore = Math.min(licitaScore, hardBlock.reason === "Fora do foco configurado" ? 34 : 42);
  }

  if (opportunity.isWeakObjectTitle && adherence.matchedNegative.length === 0 && licitaScore < 45 && !hardBlock.isHardBlock) {
    licitaScore = 45;
  }

  if (
    adherence.matchedNegative.length > 0 &&
    adherence.matchedPositive.length === 0 &&
    adherence.score < 35 &&
    !hardBlock.isHardBlock
  ) {
    licitaScore = Math.min(licitaScore, 42);
  }

  if (adherence.score >= 75 && commercial.score < 45 && licitaScore < 48 && !hardBlock.isHardBlock) {
    licitaScore = 48;
  }

  const confidence = resolveScoreConfidence({ opportunity, hasProfile, missingFields });
  if (confidence === "low" && licitaScore > 72) {
    licitaScore = 72;
  }

  const missingInfo = buildMissingInfo(opportunity, missingFields);
  const confidenceReason = buildConfidenceReason({ opportunity, confidence, missingFields, missingInfo });
  const redFlags = buildRedFlags({
    opportunity,
    hardBlockReason: hardBlock.reason,
    attentionSignals: [
      ...adherence.attentionSignals,
      ...commercial.attentionSignals,
      ...urgency.attentionSignals,
      ...risk.attentionSignals,
      ...execution.attentionSignals,
      ...competition.attentionSignals
    ],
    missingInfo,
    now
  });
  const scoreBreakdown: OpportunityScoreBreakdown = {
    commercialFitScore,
    qualificationRiskScore,
    deadlineFeasibilityScore,
    competitionAgencyScore,
    strategicRelevanceScore
  };
  const scoreBreakdownStatus = buildScoreBreakdownStatus(opportunity, missingFields);
  const recommendationLevel = resolveRecommendationLevel({
    licitaScore,
    confidence,
    isHardBlock: hardBlock.isHardBlock,
    hardBlockReason: hardBlock.reason,
    isWeakObjectTitle: opportunity.isWeakObjectTitle,
    matchedNegativeCount: adherence.matchedNegative.length,
    matchedPositiveCount: adherence.matchedPositive.length,
    commercialFitScore,
    qualificationRiskScore,
    deadlineFeasibilityScore,
    missingInfoCount: missingFields.length + (opportunity.editalAvailable === false ? 1 : 0),
    editalAnalyzed: opportunity.analysisStatus === "ANALYZED",
    hasProfile
  });
  const recommendationLabel = resolveRecommendationLabel(recommendationLevel);
  const positiveSignals = uniqueSignals([
    ...adherence.positiveSignals,
    ...commercial.positiveSignals,
    ...urgency.positiveSignals,
    ...execution.positiveSignals,
    ...competition.positiveSignals
  ]);
  const attentionSignals = uniqueSignals([
    ...adherence.attentionSignals,
    ...commercial.attentionSignals,
    ...urgency.attentionSignals,
    ...risk.attentionSignals,
    ...execution.attentionSignals,
    ...competition.attentionSignals,
    ...missingFields.map((field) => `Campo ausente: ${field}`)
  ]);
  const legacyBreakdown = {
    adherenceScore: adherence.score,
    commercialScore: commercial.score,
    urgencyScore: urgency.score,
    riskScore: risk.score,
    competitionScore: competition.score,
    executionComplexityScore: execution.score
  };
  const recommendationReason = buildRecommendationReason({
    level: recommendationLevel,
    breakdown: scoreBreakdown,
    confidence,
    hardBlockReason: hardBlock.reason,
    missingInfo,
    redFlagCount: redFlags.length
  });
  const quickScore: OpportunityQuickScore = {
    licitaScore,
    totalScore: licitaScore,
    recommendationBucket: recommendationLevel,
    recommendationLevel,
    recommendationLabel,
    recommendationReason,
    ...scoreBreakdown,
    ...legacyBreakdown,
    scoreBreakdown,
    scoreBreakdownStatus,
    confidenceLevel: confidence,
    confidence,
    confidenceReason,
    isHardBlock: hardBlock.isHardBlock,
    hardBlockReason: hardBlock.reason,
    positiveSignals: positiveSignals.slice(0, 5),
    attentionSignals: attentionSignals.slice(0, 6),
    cardTags: buildCardTags(opportunity),
    shortWarning: buildShortWarning({
      hardBlockReason: hardBlock.reason,
      attentionSignals,
      confidence,
      level: recommendationLevel
    }),
    explainability: buildExplainability({
      fit: explainFit(adherence.score, hasProfile, adherence.matchedPositive, adherence.matchedNegative),
      deadline: explainDeadline(opportunity, now),
      value: explainValue(opportunity.estimatedValue),
      risk: risk.score >= 45 ? "Há sinais preliminares de risco que pedem validação no edital." : "Nenhum risco forte foi identificado nos metadados disponíveis.",
      execution:
        execution.score >= 55
          ? "A execução pode exigir operação, instalação, suporte ou logística adicional."
          : "A entrega parece simples pelos metadados atuais.",
      competition:
        competition.score >= 58
          ? "A modalidade e os sinais do objeto parecem favoráveis em uma leitura inicial."
          : "Sem histórico competitivo suficiente; tratar como sinal preliminar."
    }),
    redFlags,
    missingInfo,
    nextBestAction: buildNextBestAction(opportunity, recommendationLevel),
    missingFields
  };

  logQuickScoreInDevelopment(opportunity, quickScore);
  return quickScore;
}

function resolveMissingFields(opportunity: OpportunityScoreInput) {
  const missing: string[] = [];
  if (!normalizeScoreText(`${opportunity.rawObject ?? ""} ${opportunity.displayTitle ?? ""}`)) missing.push("objeto");
  if (opportunity.estimatedValue == null) missing.push("valor");
  if (getDaysUntilDeadline(opportunity) == null) missing.push("prazo");
  if (!opportunity.modality) missing.push("modalidade");
  if (!opportunity.normalizedObjectCategory && opportunity.isWeakObjectTitle) missing.push("categoria");
  return missing;
}

function buildMissingInfo(opportunity: OpportunityScoreInput, missingFields: string[]) {
  const missing = new Set<string>();
  const editalAnalyzed = opportunity.analysisStatus === "ANALYZED";

  for (const field of missingFields) {
    if (field === "objeto") missing.add("Objeto não confirmado");
    if (field === "valor") missing.add("Valor estimado não informado");
    if (field === "prazo") missing.add("Prazo de disputa/proposta não informado");
    if (field === "modalidade") missing.add("Modalidade não informada");
    if (field === "categoria") missing.add("Categoria do objeto não confirmada");
  }

  if (opportunity.editalAvailable === false) {
    missing.add("Edital não localizado");
  }

  if (!editalAnalyzed) {
    missing.add("ME/EPP não confirmado");
    missing.add("Atestados e certificações não extraídos");
    missing.add("Condições de pagamento, garantia e entrega não extraídas");
  }

  return Array.from(missing);
}

function buildConfidenceReason(input: {
  opportunity: OpportunityScoreInput;
  confidence: OpportunityScoreConfidence;
  missingFields: string[];
  missingInfo: string[];
}) {
  if (input.confidence === "high") {
    return "Metadados do PNCP e análise do edital estão disponíveis para esta leitura.";
  }

  if (input.confidence === "medium") {
    return "Metadados do PNCP estão disponíveis, mas a análise completa do edital ainda está pendente.";
  }

  if (input.missingInfo.length > 0) {
    return `Baixa confiança por informações pendentes: ${input.missingInfo.slice(0, 2).join(", ")}.`;
  }

  return "Baixa confiança porque a oportunidade ainda depende de validação no edital.";
}

function buildScoreBreakdownStatus(
  opportunity: OpportunityScoreInput,
  missingFields: string[]
): OpportunityScoreBreakdownStatus {
  const hasObject = !missingFields.includes("objeto");
  const hasValue = !missingFields.includes("valor");
  const hasDeadline = !missingFields.includes("prazo");
  const hasModality = !missingFields.includes("modalidade");
  const editalAnalyzed = opportunity.analysisStatus === "ANALYZED";

  return {
    commercialFit: hasObject && hasValue ? "confirmed" : hasObject ? "partial" : "pending",
    qualificationRisk: editalAnalyzed ? "confirmed" : opportunity.editalAvailable === false ? "pending" : "partial",
    deadlineFeasibility: hasDeadline ? "confirmed" : "pending",
    competitionAgency: hasModality || opportunity.source ? "partial" : "pending",
    strategicRelevance: hasObject || hasValue ? "partial" : "pending"
  };
}

function buildRedFlags(input: {
  opportunity: OpportunityScoreInput;
  hardBlockReason: string | null;
  attentionSignals: string[];
  missingInfo: string[];
  now: Date;
}) {
  const flags: OpportunityRedFlag[] = [];
  const text = normalizeScoreText(input.opportunity.objectText);
  const editalAnalyzed = input.opportunity.analysisStatus === "ANALYZED";
  const analysisSource = editalAnalyzed ? "analysis" : "pending";

  function add(flag: OpportunityRedFlag) {
    const key = normalizeScoreText(`${flag.type} ${flag.label}`);
    if (!key || flags.some((current) => normalizeScoreText(`${current.type} ${current.label}`) === key)) {
      return;
    }

    flags.push(flag);
  }

  if (input.hardBlockReason) {
    add({
      type: "hard_block",
      label: input.hardBlockReason,
      severity: "high",
      source: input.hardBlockReason === "Fora do foco configurado" ? "user_profile" : "pncp",
      sourceLabel: input.hardBlockReason === "Fora do foco configurado" ? "Perfil configurado" : "Metadados PNCP"
    });
  }

  const days = getDaysUntilDeadline(input.opportunity, input.now);
  if (days != null && days >= 0 && days < 1) {
    add({ type: "critical_deadline", label: "Prazo crítico", severity: "high", source: "pncp", sourceLabel: "Metadados PNCP" });
  } else if (days != null && days >= 0 && days <= 3) {
    add({ type: "short_deadline", label: "Prazo curto", severity: "medium", source: "pncp", sourceLabel: "Metadados PNCP" });
  }

  if (/registro de preco|registro de precos|\bsrp\b|ata de registro/.test(text)) {
    add({ type: "srp", label: "SRP / Ata", severity: "medium", source: "pncp", sourceLabel: "Metadados PNCP" });
  }

  if (editalAnalyzed && /microempresa|empresa de pequeno porte|\bme\/epp\b|exclusiv[ao]|cota reservada/.test(text)) {
    add({ type: "me_epp", label: "ME/EPP ou cota reservada", severity: "medium", source: analysisSource, sourceLabel: sourceLabelForFlagSource(analysisSource) });
  }

  const riskRules: Array<[RegExp, OpportunityRedFlag]> = [
    [/atestado|capacidade tecnica|qualificacao tecnica|comprovacao tecnica/, {
      type: "technical_certificate",
      label: "Exige atestado técnico",
      severity: "medium",
      source: analysisSource,
      sourceLabel: sourceLabelForFlagSource(analysisSource)
    }],
    [/certificacao|inmetro|anatel|iso|abnt/, {
      type: "specific_certification",
      label: "Certificação específica",
      severity: "medium",
      source: analysisSource,
      sourceLabel: sourceLabelForFlagSource(analysisSource)
    }],
    [/entrega imediata|prazo de entrega curto|24 horas|48 horas/, {
      type: "short_delivery",
      label: "Prazo de entrega curto",
      severity: "medium",
      source: analysisSource,
      sourceLabel: sourceLabelForFlagSource(analysisSource)
    }],
    [/marca|modelo|fabricante|exclusiv|original|genuin/, {
      type: "brand_model",
      label: "Marca/modelo específico",
      severity: "medium",
      source: analysisSource,
      sourceLabel: sourceLabelForFlagSource(analysisSource)
    }],
    [/crea|cau|responsavel tecnico/, {
      type: "professional_registry",
      label: "Registro técnico profissional",
      severity: "medium",
      source: analysisSource,
      sourceLabel: sourceLabelForFlagSource(analysisSource)
    }]
  ];

  if (editalAnalyzed) {
    for (const [pattern, flag] of riskRules) {
      if (pattern.test(text)) add(flag);
    }
  }

  if (input.opportunity.editalAvailable === false) {
    add({ type: "missing_edital", label: "Edital não localizado", severity: "high", source: "pending", sourceLabel: "Fonte não localizada" });
  } else if (!editalAnalyzed) {
    add({ type: "analysis_pending", label: "Edital não analisado", severity: "low", source: "pending", sourceLabel: "Análise pendente" });
  }

  if (input.opportunity.estimatedValue == null) {
    add({ type: "missing_value", label: "Valor estimado não informado", severity: "medium", source: "pncp", sourceLabel: "Metadados PNCP" });
  }

  return flags
    .sort((left, right) => severityRank(right.severity) - severityRank(left.severity))
    .slice(0, 3);
}

function sourceLabelForFlagSource(source: OpportunityRedFlag["source"]) {
  if (source === "analysis") return "Detectado na análise, revisar no edital";
  if (source === "pncp") return "Metadados PNCP";
  if (source === "user_profile") return "Perfil configurado";
  return "Fonte não localizada";
}

function severityRank(severity: OpportunityRedFlag["severity"]) {
  if (severity === "high") return 3;
  if (severity === "medium") return 2;
  return 1;
}

function buildNextBestAction(
  opportunity: OpportunityScoreInput,
  level: OpportunityQuickScore["recommendationLevel"]
) {
  if (opportunity.analysisStatus === "ANALYZED") return "Ver análise";
  if (level === "monitor" && opportunity.editalAvailable === false) return "Monitorar";
  return "Analisar edital";
}

function buildCardTags(opportunity: OpportunityScoreInput) {
  const text = normalizeScoreText(opportunity.objectText);
  const tags = new Set<string>();

  if (/registro de preco|registro de precos|\bsrp\b|ata de registro/.test(text)) tags.add("SRP / Ata");
  if (opportunity.analysisStatus === "ANALYZED") {
    if (/microempresa|empresa de pequeno porte|\bme\/epp\b|exclusiv[ao]|cota reservada/.test(text)) tags.add("ME/EPP");
    if (/atestado|capacidade tecnica|qualificacao tecnica|comprovacao tecnica/.test(text)) tags.add("Exige atestado");
    if (/certificacao|inmetro|anatel|iso|abnt/.test(text)) tags.add("Certificação específica");
    if (/entrega imediata|prazo de entrega curto|24 horas|48 horas/.test(text)) tags.add("Entrega curta");
    tags.add("Edital analisado");
  } else {
    tags.add("Edital pendente");
  }
  if (opportunity.isWeakObjectTitle) tags.add("Dados incompletos");

  return Array.from(tags).slice(0, 4);
}

function explainFit(score: number, hasProfile: boolean, matchedPositive: string[], matchedNegative: string[]) {
  if (!hasProfile) return "Sem perfil comercial detalhado; o score usa postura neutra e sinais já existentes.";
  if (matchedPositive.length > 0) return "O objeto contém termos compatíveis com o perfil do usuário.";
  if (matchedNegative.length > 0) return "O objeto contém termos configurados como menos aderentes ao perfil.";
  if (score >= 60) return "Há sinais de aderência vindos do histórico ou perfil pré-calculado.";
  return "Poucos sinais do perfil foram encontrados no objeto.";
}

function explainDeadline(opportunity: OpportunityScoreInput, now: Date) {
  const days = getDaysUntilDeadline(opportunity, now);
  if (days == null) return "Prazo não identificado nos metadados públicos.";
  if (days < 0) return "O prazo aparente já passou; validar reabertura ou situação no portal.";
  if (days < 1) return "Menos de 24h para análise e preparação.";
  if (days <= 3) return "Existe prazo, mas a ação precisa ser rápida.";
  return "Ainda existe prazo para análise e preparação.";
}

function explainValue(value: number | null | undefined) {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    return "Valor estimado ausente; atratividade comercial deve ser validada.";
  }

  if (value < 10_000) return "Valor estimado baixo, mas isso não elimina a oportunidade se houver aderência ou estratégia.";
  if (value < 50_000) return "Valor estimado dentro de uma faixa comercial média.";
  if (value < 200_000) return "Valor estimado em faixa comercial atrativa.";
  return "Valor estimado alto, com potencial comercial relevante.";
}

function uniqueText(values: string[] | null | undefined) {
  return splitScoreKeywords(values ?? []);
}

function uniqueSignals(values: string[]) {
  const seen = new Set<string>();
  const output: string[] = [];
  for (const value of values) {
    const normalized = value.trim().replace(/\s+/g, " ");
    const key = normalizeScoreText(normalized);
    if (!normalized || seen.has(key)) continue;
    seen.add(key);
    output.push(normalized);
  }
  return output;
}

function logQuickScoreInDevelopment(opportunity: OpportunityScoreInput, score: OpportunityQuickScore) {
  if (process.env.NODE_ENV !== "development") return;
  console.debug("[LicitaCheck] opportunity quick score", {
    opportunityId: opportunity.id,
    totalScore: score.totalScore,
    adherenceScore: score.adherenceScore,
    commercialScore: score.commercialScore,
    urgencyScore: score.urgencyScore,
    riskScore: score.riskScore,
    competitionScore: score.competitionScore,
    executionComplexityScore: score.executionComplexityScore,
    confidence: score.confidence,
    positiveSignals: score.positiveSignals,
    attentionSignals: score.attentionSignals,
    missingFields: score.missingFields
  });
}
