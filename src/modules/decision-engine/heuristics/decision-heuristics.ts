import {
  DecisionFinal,
  EvidenceType,
  OpportunityClassification,
  ReviewFlagType,
  RiskLevel,
  RiskType
} from "@/src/modules/decision-engine/domain/decision.enums";
import type {
  DecisionEngineInput,
  DecisionEngineOutput,
  DecisionEvidence,
  DecisionRecommendation,
  DecisionRisk,
  DecisionScoreBreakdown,
  ReviewFlag
} from "@/src/modules/decision-engine/domain/decision.types";
import {
  createDecisionEvidence,
  createDecisionRisk,
  createReviewFlag,
  DECISION_ENGINE_VERSION,
  finalizeDecisionOutput
} from "@/src/modules/decision-engine/utils/builders";
import {
  clampScore,
  countMatchedTerms,
  matchesAnyTerm,
  normalizeComparableText,
  normalizeStringArray,
  normalizeText,
  ratioMatchedTerms
} from "@/src/modules/decision-engine/utils/normalize";

type HeuristicSignals = {
  content: string;
  comparableContent: string;
  requirements: string[];
  documents: string[];
  extractedRisks: string[];
  profileMatches: number;
  preferredMatches: number;
  forbiddenMatches: number;
  capabilityMatches: number;
  documentMatches: number;
  hasSourceContent: boolean;
  hasObjectDescription: boolean;
  hasCompanyContext: boolean;
  hasDeadlines: boolean;
  hasDeadlineUncertainty: boolean;
  hasComplexModality: boolean;
  hasDirectionalSpecSignal: boolean;
  hasTechnicalRequirement: boolean;
  hasCommercialUncertainty: boolean;
  sparseStructuredData: boolean;
  missingDocumentEvidence: boolean;
  missingCapabilityEvidence: boolean;
};

const COMPLEX_MODALITY_TERMS = [
  "dialogo competitivo",
  "concorrencia",
  "concessao",
  "ppp",
  "obra",
  "empreitada",
  "tecnica e preco"
];

const DEADLINE_TERMS = ["prazo", "sessao", "proposta", "entrega", "vigencia"];

const DIRECTIONAL_SPEC_TERMS = [
  "marca exclusiva",
  "modelo especifico",
  "sem equivalente",
  "fabricante exclusivo",
  "somente",
  "exclusivamente",
  "marca",
  "modelo",
  "direcionamento"
];

const TECHNICAL_REQUIREMENT_TERMS = [
  "atestado",
  "capacidade tecnica",
  "certificacao",
  "certificado",
  "equipe tecnica",
  "responsavel tecnico",
  "cat",
  "crea",
  "qualificacao tecnica"
];

const COMMERCIAL_UNCERTAINTY_TERMS = [
  "margem",
  "frete",
  "garantia",
  "fabricante",
  "suporte",
  "preco",
  "reajuste",
  "logistica"
];

function buildSignals(input: DecisionEngineInput): HeuristicSignals {
  const requirements = normalizeStringArray(input.extractedRequirements, 40);
  const documents = normalizeStringArray(input.extractedDocuments, 40);
  const extractedRisks = normalizeStringArray(input.extractedRisks, 20);
  const content = [
    input.objectDescription,
    input.summary,
    input.rawText,
    input.modality,
    input.organName,
    input.deliveryLocation,
    ...requirements,
    ...extractedRisks
  ]
    .map((item) => normalizeText(item))
    .filter(Boolean)
    .join(" ");
  const comparableContent = normalizeComparableText(content);
  const requirementText = requirements.join(" ");
  const allDocumentText = documents.join(" ");
  const profileMatches = countMatchedTerms(content, input.companyContext?.businessProfile);
  const preferredMatches = countMatchedTerms(content, input.companyContext?.preferredCategories);
  const forbiddenMatches = countMatchedTerms(content, input.companyContext?.forbiddenCategories);
  const capabilityMatches =
    countMatchedTerms([input.objectDescription, requirementText].join(" "), input.companyContext?.capabilities) +
    countMatchedTerms(requirementText, input.companyContext?.businessProfile);
  const documentMatches = countMatchedTerms(allDocumentText, input.companyContext?.documentsAvailable);
  const hasSourceContent = Boolean(
    normalizeText(input.rawText) || normalizeText(input.summary) || normalizeText(input.objectDescription)
  );
  const hasDeadlines = Boolean(
    normalizeText(input.deadlines?.proposal) ||
      normalizeText(input.deadlines?.session) ||
      normalizeText(input.deadlines?.delivery)
  );

  return {
    content,
    comparableContent,
    requirements,
    documents,
    extractedRisks,
    profileMatches,
    preferredMatches,
    forbiddenMatches,
    capabilityMatches,
    documentMatches,
    hasSourceContent,
    hasObjectDescription: Boolean(normalizeText(input.objectDescription)),
    hasCompanyContext: Boolean(input.companyContext),
    hasDeadlines,
    hasDeadlineUncertainty: matchesAnyTerm(content, DEADLINE_TERMS) && !hasDeadlines,
    hasComplexModality: matchesAnyTerm(input.modality ?? content, COMPLEX_MODALITY_TERMS),
    hasDirectionalSpecSignal: matchesAnyTerm(content, DIRECTIONAL_SPEC_TERMS),
    hasTechnicalRequirement: matchesAnyTerm(requirementText || content, TECHNICAL_REQUIREMENT_TERMS),
    hasCommercialUncertainty: matchesAnyTerm(content, COMMERCIAL_UNCERTAINTY_TERMS),
    sparseStructuredData: requirements.length === 0 && documents.length === 0 && extractedRisks.length === 0,
    missingDocumentEvidence: requirements.length > 0 && documents.length === 0,
    missingCapabilityEvidence:
      requirements.length > 0 &&
      matchesAnyTerm(requirementText, TECHNICAL_REQUIREMENT_TERMS) &&
      capabilityMatches === 0
  };
}

export function inferMissingSignals(input: DecisionEngineInput): string[] {
  const missing: string[] = [];

  if (!normalizeText(input.rawText) && !normalizeText(input.summary) && !normalizeText(input.objectDescription)) {
    missing.push("texto-base");
  }

  if (!input.companyContext) {
    missing.push("contexto-da-empresa");
  }

  if (!input.deadlines?.proposal && !input.deadlines?.session && !input.deadlines?.delivery) {
    missing.push("prazos");
  }

  if ((input.extractedRequirements?.length ?? 0) === 0) {
    missing.push("requisitos-extraidos");
  }

  if ((input.extractedDocuments?.length ?? 0) === 0) {
    missing.push("documentos-extraidos");
  }

  return missing;
}

export function computeAdherenceScore(input: DecisionEngineInput): number {
  const signals = buildSignals(input);
  let score = signals.hasSourceContent ? 48 : 18;
  const profileRatio = ratioMatchedTerms(signals.content, input.companyContext?.businessProfile);
  const preferredRatio = ratioMatchedTerms(signals.content, input.companyContext?.preferredCategories);
  const capabilityRatio = ratioMatchedTerms(
    [input.objectDescription, signals.requirements.join(" ")].join(" "),
    input.companyContext?.capabilities
  );
  const documentRatio = ratioMatchedTerms(signals.documents.join(" "), input.companyContext?.documentsAvailable);

  score += Math.min(26, signals.profileMatches * 12 + Math.round(profileRatio * 12));
  score += Math.min(18, signals.preferredMatches * 9 + Math.round(preferredRatio * 8));
  score += Math.min(16, signals.capabilityMatches * 8 + Math.round(capabilityRatio * 8));
  score += Math.min(8, signals.documentMatches * 4 + Math.round(documentRatio * 5));

  if (signals.hasObjectDescription) score += 4;
  if (input.estimatedValue != null && input.estimatedValue > 0) score += 3;
  if (signals.forbiddenMatches > 0) score -= Math.min(55, 35 + signals.forbiddenMatches * 10);
  if (signals.missingCapabilityEvidence) score -= 16;
  if (input.companyContext?.commercialConstraints?.requiresManufacturerSupport && !signals.comparableContent.includes("fabricante")) {
    score -= 6;
  }

  return clampScore(score);
}

export function deriveReviewFlags(input: DecisionEngineInput): ReviewFlag[] {
  const signals = buildSignals(input);
  const flags: ReviewFlag[] = [];

  if (!signals.hasSourceContent) {
    flags.push(
      createReviewFlag({
        type: ReviewFlagType.VALIDAR_EXIGENCIA_TECNICA,
        title: "Validar conteudo minimo da oportunidade",
        description: "Nao ha texto, resumo ou objeto suficiente para concluir a decisao.",
        mandatory: true,
        index: flags.length
      })
    );
  }

  if (signals.missingDocumentEvidence) {
    flags.push(
      createReviewFlag({
        type: ReviewFlagType.VALIDAR_DOCUMENTO,
        title: "Validar documentos exigidos",
        description: "Ha requisitos extraidos, mas nenhum documento foi informado para evidenciar prontidao documental.",
        mandatory: true,
        index: flags.length
      })
    );
  } else if (signals.documents.length === 0) {
    flags.push(
      createReviewFlag({
        type: ReviewFlagType.VALIDAR_DOCUMENTO,
        title: "Confirmar checklist documental",
        description: "Nao ha documentos extraidos; confirme se o edital exige habilitacao especifica antes da proposta.",
        mandatory: false,
        index: flags.length
      })
    );
  }

  if (signals.missingCapabilityEvidence) {
    flags.push(
      createReviewFlag({
        type: ReviewFlagType.VALIDAR_CAPACIDADE_OPERACIONAL,
        title: "Validar capacidade tecnica",
        description: "Foram identificadas exigencias tecnicas sem evidencia clara de capacidade correspondente.",
        mandatory: true,
        index: flags.length
      })
    );
  }

  if (signals.hasDirectionalSpecSignal) {
    flags.push(
      createReviewFlag({
        type: ReviewFlagType.VALIDAR_INDICIO_DIRECIONAMENTO,
        title: "Direcionamento técnico exige validação",
        description: "O texto contem sinais de marca, modelo, exclusividade ou especificacao restritiva.",
        mandatory: true,
        index: flags.length
      })
    );
  }

  if (signals.hasDeadlineUncertainty) {
    flags.push(
      createReviewFlag({
        type: ReviewFlagType.VALIDAR_PRAZO,
        title: "Validar prazos do certame",
        description: "O texto menciona prazos, mas os marcos principais nao foram estruturados na entrada.",
        mandatory: false,
        index: flags.length
      })
    );
  }

  if (signals.hasCommercialUncertainty || input.signals?.commercialScore == null) {
    flags.push(
      createReviewFlag({
        type: ReviewFlagType.VALIDAR_MARGEM,
        title: "Validar margem e premissas comerciais",
        description: "A decisao ainda depende de preco, margem, logistica ou suporte comercial antes do envio.",
        mandatory: false,
        index: flags.length
      })
    );
  }

  return flags;
}

function inferRiskType(value: string): RiskType {
  const normalized = normalizeComparableText(value);

  if (/marca|modelo|exclusiv|direcion|fabricante/.test(normalized)) return RiskType.DIRECIONAMENTO;
  if (/document|certid|habilita|atestado|declaracao/.test(normalized)) return RiskType.DOCUMENTAL;
  if (/prazo|entrega|sessao|proposta|vigencia/.test(normalized)) return RiskType.PRAZO;
  if (/preco|margem|financeir|valor|reajuste|frete/.test(normalized)) return RiskType.FINANCEIRO;
  if (/juridic|impugna|legal|clausula|recurso/.test(normalized)) return RiskType.JURIDICO;
  if (/opera|logistic|capacidade|equipe/.test(normalized)) return RiskType.OPERACIONAL;
  if (/tecnic|especifica|requisito|certificacao/.test(normalized)) return RiskType.TECNICO;

  return RiskType.COMERCIAL;
}

function inferRiskLevel(value: string): RiskLevel {
  const normalized = normalizeComparableText(value);

  if (/critic|bloque|imped|vedad|inabilit|exclusiv|sem equivalente/.test(normalized)) {
    return RiskLevel.CRITICO;
  }

  if (/alto|grave|impugna|direcion|marca|modelo|atestado/.test(normalized)) {
    return RiskLevel.ALTO;
  }

  if (/baixo|simples|pontual/.test(normalized)) {
    return RiskLevel.BAIXO;
  }

  return RiskLevel.MEDIO;
}

export function deriveRisks(input: DecisionEngineInput, reviewFlags = deriveReviewFlags(input)): DecisionRisk[] {
  const signals = buildSignals(input);
  const risks = signals.extractedRisks.map((risk, index) =>
    createDecisionRisk({
      type: inferRiskType(risk),
      level: inferRiskLevel(risk),
      title: risk,
      description: risk,
      recommendation: "Validar impacto, mitigacao e responsavel antes de confirmar participacao.",
      index
    })
  );

  if (signals.missingDocumentEvidence) {
    risks.push(
      createDecisionRisk({
        type: RiskType.DOCUMENTAL,
        level: RiskLevel.MEDIO,
        title: "Prontidao documental nao comprovada",
        description: "Existem requisitos extraidos sem documentos correspondentes informados.",
        recommendation: "Montar checklist documental e validar pendencias antes da proposta.",
        index: risks.length
      })
    );
  }

  if (signals.missingCapabilityEvidence) {
    risks.push(
      createDecisionRisk({
        type: RiskType.TECNICO,
        level: RiskLevel.ALTO,
        title: "Capacidade tecnica sem evidencia clara",
        description: "Ha requisito tecnico relevante sem correspondencia no perfil ou capacidades informadas.",
        recommendation: "Confirmar atestados, equipe tecnica e experiencia aderente ao objeto.",
        index: risks.length
      })
    );
  }

  if (signals.hasDirectionalSpecSignal) {
    risks.push(
      createDecisionRisk({
        type: RiskType.DIRECIONAMENTO,
        level: RiskLevel.ALTO,
        title: "Possivel especificacao restritiva",
        description: "Foram encontrados sinais de marca, modelo, exclusividade ou padrao potencialmente direcionado.",
        recommendation: "Validar equivalencia tecnica e avaliar pedido de esclarecimento ou impugnacao.",
        index: risks.length
      })
    );
  }

  if (signals.hasDeadlineUncertainty) {
    risks.push(
      createDecisionRisk({
        type: RiskType.PRAZO,
        level: RiskLevel.MEDIO,
        title: "Prazos nao estruturados",
        description: "A oportunidade menciona prazos, mas a entrada nao consolidou data de proposta, sessao ou entrega.",
        recommendation: "Confirmar marcos do edital antes de mobilizar proposta.",
        index: risks.length
      })
    );
  }

  if (signals.hasComplexModality) {
    risks.push(
      createDecisionRisk({
        type: RiskType.JURIDICO,
        level: RiskLevel.MEDIO,
        title: "Modalidade com maior complexidade",
        description: "A modalidade ou o objeto indica maior complexidade juridica, tecnica ou operacional.",
        recommendation: "Revisar condicoes de participacao e criterios de julgamento com antecedencia.",
        index: risks.length
      })
    );
  }

  if (reviewFlags.filter((flag) => flag.mandatory).length >= 3) {
    risks.push(
      createDecisionRisk({
        type: RiskType.OPERACIONAL,
        level: RiskLevel.ALTO,
        title: "Muitas validacoes obrigatorias pendentes",
        description: "A decisao depende de multiplas revisoes obrigatorias antes de seguir.",
        recommendation: "Escalar revisao manual antes de comprometer equipe comercial.",
        index: risks.length
      })
    );
  }

  return risks.slice(0, 16);
}

export function computeRiskScore(input: DecisionEngineInput, reviewFlags = deriveReviewFlags(input), risks = deriveRisks(input, reviewFlags)): number {
  const signals = buildSignals(input);
  const missingSignals = inferMissingSignals(input);
  const mandatoryFlags = reviewFlags.filter((flag) => flag.mandatory).length;
  const criticalRisks = risks.filter((risk) => risk.level === RiskLevel.CRITICO).length;
  const highRisks = risks.filter((risk) => risk.level === RiskLevel.ALTO).length;
  let score = signals.hasSourceContent ? 18 : 62;

  score += Math.min(32, risks.length * 5);
  score += Math.min(24, mandatoryFlags * 8);
  score += criticalRisks * 18 + highRisks * 9;
  score += signals.missingDocumentEvidence ? 14 : signals.documents.length === 0 ? 6 : 0;
  score += signals.hasDeadlineUncertainty ? 8 : 0;
  score += signals.hasComplexModality ? 7 : 0;
  score += signals.forbiddenMatches > 0 ? 28 : 0;
  score += signals.sparseStructuredData ? 8 : 0;
  score += Math.min(16, missingSignals.length * 3);
  score += Math.max(0, input.signals?.impugnationCount ?? 0) * 8;
  score += Math.max(0, input.signals?.clarificationCount ?? 0) * 4;
  score += input.signals?.competitionLevel === "HIGH" ? 5 : 0;
  score -= input.signals?.hasMarketEvidence ? 5 : 0;

  return clampScore(score);
}

export function computeOpportunityScore(input: DecisionEngineInput, score: Pick<DecisionScoreBreakdown, "adherenceScore" | "riskScore" | "commercialScore" | "strategicScore">): number {
  const signals = buildSignals(input);
  const commercialBase = score.commercialScore ?? 58;
  const strategicBase = score.strategicScore ?? (input.estimatedValue != null && input.estimatedValue > 0 ? 62 : 54);
  let opportunity = commercialBase * 0.42 + score.adherenceScore * 0.36 + strategicBase * 0.22;

  opportunity -= score.riskScore * 0.28;
  opportunity += signals.hasObjectDescription ? 4 : 0;
  opportunity += input.signals?.hasMarketEvidence ? 6 : 0;
  opportunity += signals.preferredMatches > 0 ? 5 : 0;
  opportunity -= signals.forbiddenMatches > 0 ? 30 : 0;
  opportunity -= signals.missingCapabilityEvidence ? 8 : 0;

  return clampScore(opportunity);
}

function computeTechnicalScore(input: DecisionEngineInput, signals: HeuristicSignals): number {
  if (!signals.hasTechnicalRequirement) {
    return clampScore(70 + Math.min(10, signals.capabilityMatches * 5));
  }

  let score = 48 + Math.min(28, signals.capabilityMatches * 14);

  if (signals.missingCapabilityEvidence) score -= 22;
  if (signals.hasDirectionalSpecSignal) score -= 10;

  return clampScore(score);
}

function computeDocumentalScore(signals: HeuristicSignals): number {
  let score = 62;

  if (signals.requirements.length > 0 && signals.documents.length > 0) score += 18;
  if (signals.documentMatches > 0) score += Math.min(12, signals.documentMatches * 4);
  if (signals.missingDocumentEvidence) score -= 32;
  if (signals.documents.length === 0) score -= 10;

  return clampScore(score);
}

function computeCommercialScore(input: DecisionEngineInput, signals: HeuristicSignals): number {
  if (typeof input.signals?.commercialScore === "number") {
    return clampScore(input.signals.commercialScore);
  }

  let score = 58;

  score += signals.profileMatches > 0 ? 8 : 0;
  score += signals.preferredMatches > 0 ? 8 : 0;
  score += input.estimatedValue != null && input.estimatedValue > 0 ? 5 : 0;
  score += input.signals?.hasMarketEvidence ? 8 : 0;
  score -= signals.hasCommercialUncertainty ? 8 : 0;
  score -= signals.forbiddenMatches > 0 ? 24 : 0;
  score -= Math.max(0, input.signals?.missingQuantityCount ?? 0) * 4;

  return clampScore(score);
}

function computeStrategicScore(input: DecisionEngineInput, signals: HeuristicSignals): number {
  let score = 54;

  score += signals.preferredMatches > 0 ? 18 : 0;
  score += signals.profileMatches > 0 ? 10 : 0;
  score += input.estimatedValue != null && input.estimatedValue > 0 ? 6 : 0;
  score += signals.hasDeadlines ? 4 : 0;
  score -= signals.forbiddenMatches > 0 ? 35 : 0;
  score -= signals.hasComplexModality ? 5 : 0;

  return clampScore(score);
}

export function computeHeuristicScore(input: DecisionEngineInput, reviewFlags = deriveReviewFlags(input), risks = deriveRisks(input, reviewFlags)): DecisionScoreBreakdown {
  const signals = buildSignals(input);
  const adherenceScore = computeAdherenceScore(input);
  const technicalScore = computeTechnicalScore(input, signals);
  const documentalScore = computeDocumentalScore(signals);
  const commercialScore = computeCommercialScore(input, signals);
  const strategicScore = computeStrategicScore(input, signals);
  const riskScore = computeRiskScore(input, reviewFlags, risks);
  const opportunityScore = computeOpportunityScore(input, {
    adherenceScore,
    riskScore,
    commercialScore,
    strategicScore
  });

  return {
    opportunityScore,
    riskScore,
    adherenceScore,
    technicalScore,
    documentalScore,
    commercialScore,
    strategicScore
  };
}

export function computeClassification(input: {
  score: DecisionScoreBreakdown;
  risks: DecisionRisk[];
  reviewFlags: ReviewFlag[];
  forbiddenMatches: number;
  missingSignals: string[];
}): OpportunityClassification {
  const mandatoryFlags = input.reviewFlags.filter((flag) => flag.mandatory).length;
  const criticalRisks = input.risks.filter((risk) => risk.level === RiskLevel.CRITICO).length;
  const highRisks = input.risks.filter((risk) => risk.level === RiskLevel.ALTO).length;

  if (
    input.forbiddenMatches > 0 ||
    criticalRisks >= 2 ||
    input.score.adherenceScore < 25 ||
    (input.score.riskScore >= 85 && input.score.opportunityScore < 45)
  ) {
    return OpportunityClassification.DESCARTAR;
  }

  if (input.score.riskScore >= 72 || mandatoryFlags >= 3 || highRisks >= 3) {
    return OpportunityClassification.ALTO_RISCO;
  }

  if (
    ((input.score.adherenceScore >= 72 && input.score.opportunityScore >= 70) ||
      ((input.score.commercialScore ?? 0) >= 78 &&
        input.score.opportunityScore >= 62 &&
        highRisks === 0 &&
        criticalRisks === 0 &&
        input.score.riskScore <= 55)) &&
    input.score.riskScore <= 55 &&
    mandatoryFlags === 0
  ) {
    return OpportunityClassification.OPORTUNIDADE_FORTE;
  }

  if (
    input.score.adherenceScore >= 55 &&
    input.score.opportunityScore >= 55 &&
    input.score.riskScore <= 65
  ) {
    return OpportunityClassification.OPORTUNIDADE_COM_RISCO_CONTROLAVEL;
  }

  return OpportunityClassification.OPORTUNIDADE_DUVIDOSA;
}

export function computeDecision(input: {
  classification: OpportunityClassification;
  score: DecisionScoreBreakdown;
  reviewFlags: ReviewFlag[];
  missingSignals: string[];
}): DecisionFinal {
  const mandatoryFlags = input.reviewFlags.filter((flag) => flag.mandatory).length;

  if (input.missingSignals.includes("texto-base")) {
    return DecisionFinal.REVISAR_MANUALMENTE;
  }

  if (
    input.classification === OpportunityClassification.DESCARTAR ||
    (input.classification === OpportunityClassification.ALTO_RISCO && input.score.opportunityScore < 50)
  ) {
    return DecisionFinal.NAO_PARTICIPAR;
  }

  if (mandatoryFlags >= 3 || (input.score.riskScore >= 70 && input.score.opportunityScore >= 50)) {
    return DecisionFinal.REVISAR_MANUALMENTE;
  }

  if (input.classification === OpportunityClassification.OPORTUNIDADE_FORTE) {
    return DecisionFinal.PARTICIPAR;
  }

  if (input.classification === OpportunityClassification.OPORTUNIDADE_COM_RISCO_CONTROLAVEL) {
    return DecisionFinal.PARTICIPAR_COM_RESSALVAS;
  }

  if (input.score.adherenceScore < 38 || input.score.opportunityScore < 40 || input.score.riskScore >= 78) {
    return DecisionFinal.NAO_PARTICIPAR;
  }

  return DecisionFinal.REVISAR_MANUALMENTE;
}

export function deriveStrengths(input: DecisionEngineInput, score: DecisionScoreBreakdown): string[] {
  const signals = buildSignals(input);
  const strengths = [
    ...(signals.profileMatches > 0 ? ["Objeto aderente ao perfil de negocios informado."] : []),
    ...(signals.preferredMatches > 0 ? ["A oportunidade conversa com categorias preferenciais da empresa."] : []),
    ...(signals.capabilityMatches > 0 ? ["Ha sinais de capacidade tecnica ou operacional compativel."] : []),
    ...(signals.documentMatches > 0 ? ["Documentos disponiveis parecem cobrir parte do checklist exigido."] : []),
    ...(input.signals?.hasMarketEvidence ? ["Ha evidencia de mercado para apoiar a validacao comercial."] : []),
    ...(score.riskScore <= 42 ? ["Risco heuristico controlado para a fase atual."] : [])
  ];

  return normalizeStringArray(strengths, 8);
}

export function deriveWeaknesses(input: DecisionEngineInput, score: DecisionScoreBreakdown): string[] {
  const signals = buildSignals(input);
  const missingSignals = inferMissingSignals(input);
  const weaknesses = [
    ...(signals.forbiddenMatches > 0 ? ["O objeto toca categoria proibida ou fora da politica comercial."] : []),
    ...(signals.missingDocumentEvidence ? ["Requisitos extraidos ainda nao possuem evidencia documental informada."] : []),
    ...(signals.missingCapabilityEvidence ? ["Exigencia tecnica relevante sem capacidade correspondente evidenciada."] : []),
    ...(signals.hasDirectionalSpecSignal ? ["Ha sinais de marca, modelo ou especificacao restritiva para revisar."] : []),
    ...(signals.hasDeadlineUncertainty ? ["Prazos importantes nao estao estruturados na entrada."] : []),
    ...(score.riskScore >= 60 ? ["Risco consolidado elevado para decisao automatica."] : []),
    ...(missingSignals.length >= 3 ? ["Entrada ainda tem poucos dados estruturados para conclusao robusta."] : [])
  ];

  return normalizeStringArray(weaknesses, 8);
}

export function deriveMainReasons(input: {
  decision: DecisionFinal;
  classification: OpportunityClassification;
  score: DecisionScoreBreakdown;
  reviewFlags: ReviewFlag[];
  risks: DecisionRisk[];
  strengths: string[];
  weaknesses: string[];
}): string[] {
  const mandatoryFlags = input.reviewFlags.filter((flag) => flag.mandatory).length;
  const criticalOrHighRiskCount = input.risks.filter(
    (risk) => risk.level === RiskLevel.CRITICO || risk.level === RiskLevel.ALTO
  ).length;

  return normalizeStringArray(
    [
      `Classificacao ${input.classification} com decisao ${input.decision}.`,
      `Aderencia ${input.score.adherenceScore}/100, oportunidade ${input.score.opportunityScore}/100 e risco ${input.score.riskScore}/100.`,
      ...(mandatoryFlags > 0 ? [`${mandatoryFlags} validacao(oes) obrigatoria(s) pendente(s).`] : []),
      ...(criticalOrHighRiskCount > 0 ? [`${criticalOrHighRiskCount} risco(s) alto(s) ou critico(s) identificado(s).`] : []),
      input.strengths[0],
      input.weaknesses[0]
    ].filter((item): item is string => Boolean(item)),
    8
  );
}

export function deriveRecommendation(input: {
  decision: DecisionFinal;
  classification: OpportunityClassification;
  score: DecisionScoreBreakdown;
  reviewFlags: ReviewFlag[];
  risks: DecisionRisk[];
}): DecisionRecommendation {
  const mandatoryFlags = input.reviewFlags.filter((flag) => flag.mandatory);
  const hasDocumentFlag = input.reviewFlags.some((flag) => flag.type === ReviewFlagType.VALIDAR_DOCUMENTO);
  const hasDirectionalFlag = input.reviewFlags.some(
    (flag) => flag.type === ReviewFlagType.VALIDAR_INDICIO_DIRECIONAMENTO
  );

  if (input.decision === DecisionFinal.PARTICIPAR) {
    return {
      nextStep: "Avancar para validacao comercial",
      actionSummary:
        "Seguir com formacao de preco, conferencia final de documentos e preparacao da proposta.",
      requiresHumanReview: false,
      recommendedPriority: "alta"
    };
  }

  if (input.decision === DecisionFinal.PARTICIPAR_COM_RESSALVAS) {
    return {
      nextStep: hasDirectionalFlag
        ? "Validar especificacao restritiva"
        : hasDocumentFlag
          ? "Validar documentacao antes da proposta"
          : "Avancar com controles",
      actionSummary:
        "Prosseguir somente apos tratar os pontos de risco, margem, prazos e evidencias obrigatorias.",
      requiresHumanReview: true,
      recommendedPriority: input.score.riskScore >= 58 ? "alta" : "media"
    };
  }

  if (input.decision === DecisionFinal.NAO_PARTICIPAR) {
    return {
      nextStep: "Descartar ou pausar oportunidade",
      actionSummary:
        "Nao mobilizar proposta enquanto persistirem baixa aderencia, categoria proibida ou riscos criticos sem mitigacao.",
      requiresHumanReview: mandatoryFlags.length > 0,
      recommendedPriority: "critica"
    };
  }

  return {
    nextStep: mandatoryFlags.length > 0 ? "Escalar revisao manual obrigatoria" : "Completar dados da analise",
    actionSummary:
      "Consolidar texto do edital, requisitos, documentos, prazos e premissas comerciais antes de decidir.",
    requiresHumanReview: true,
    recommendedPriority: input.score.riskScore >= 60 ? "alta" : "media"
  };
}

function computeConfidence(input: {
  source: DecisionEngineInput;
  score: DecisionScoreBreakdown;
  reviewFlags: ReviewFlag[];
  risks: DecisionRisk[];
  evidences: DecisionEvidence[];
}): number {
  const missingSignals = inferMissingSignals(input.source);
  const mandatoryFlags = input.reviewFlags.filter((flag) => flag.mandatory).length;
  const signals = buildSignals(input.source);
  let confidence = signals.hasSourceContent ? 44 : 14;

  confidence += signals.hasObjectDescription ? 8 : 0;
  confidence += input.source.summary ? 5 : 0;
  confidence += signals.requirements.length > 0 ? 8 : 0;
  confidence += signals.documents.length > 0 ? 7 : 0;
  confidence += input.source.companyContext ? 8 : 0;
  confidence += input.source.signals?.commercialScore != null ? 7 : 0;
  confidence += input.source.signals?.hasMarketEvidence ? 6 : 0;
  confidence += Math.min(8, input.evidences.length * 2);
  confidence += input.risks.length > 0 ? 4 : 0;
  confidence -= Math.min(22, missingSignals.length * 4);
  confidence -= Math.min(24, mandatoryFlags * 8);
  confidence -= Math.abs(input.score.opportunityScore - input.score.adherenceScore) > 45 ? 8 : 0;
  confidence -= input.score.riskScore >= 80 && input.score.opportunityScore >= 65 ? 10 : 0;

  return clampScore(confidence);
}

function buildEvidences(input: DecisionEngineInput, score: DecisionScoreBreakdown): DecisionEvidence[] {
  const signals = buildSignals(input);
  const evidences: DecisionEvidence[] = [];

  if (normalizeText(input.objectDescription)) {
    evidences.push(
      createDecisionEvidence({
        type: EvidenceType.CONTEXTO,
        title: "Objeto analisado",
        description: normalizeText(input.objectDescription),
        sourceExcerpt: normalizeText(input.objectDescription),
        weight: 0.2,
        index: evidences.length
      })
    );
  }

  if (signals.profileMatches > 0 || signals.preferredMatches > 0) {
    evidences.push(
      createDecisionEvidence({
        type: EvidenceType.POSITIVA,
        title: "Aderencia ao perfil",
        description: `Foram identificados ${signals.profileMatches + signals.preferredMatches} sinal(is) de aderencia ao perfil ou categorias preferenciais.`,
        weight: 0.25,
        index: evidences.length
      })
    );
  }

  if (signals.forbiddenMatches > 0) {
    evidences.push(
      createDecisionEvidence({
        type: EvidenceType.NEGATIVA,
        title: "Categoria proibida detectada",
        description: "A oportunidade contem termo associado a categoria proibida no contexto da empresa.",
        weight: -0.35,
        index: evidences.length
      })
    );
  }

  if (input.signals?.commercialScore != null) {
    evidences.push(
      createDecisionEvidence({
        type: EvidenceType.CONTEXTO,
        title: "Sinal comercial incorporado",
        description: `Score comercial ${score.commercialScore}/100 usado na composicao heuristica.`,
        weight: 0.15,
        index: evidences.length
      })
    );
  }

  if (signals.documents.length > 0) {
    evidences.push(
      createDecisionEvidence({
        type: EvidenceType.POSITIVA,
        title: "Documentos informados",
        description: `${signals.documents.length} documento(s) ou evidencias documentais foram considerados.`,
        weight: 0.1,
        index: evidences.length
      })
    );
  }

  return evidences;
}

function buildExecutiveSummary(input: {
  decision: DecisionFinal;
  classification: OpportunityClassification;
  score: DecisionScoreBreakdown;
  reviewFlags: ReviewFlag[];
  risks: DecisionRisk[];
}): string {
  const mandatoryFlags = input.reviewFlags.filter((flag) => flag.mandatory).length;

  if (input.decision === DecisionFinal.PARTICIPAR) {
    return "Participacao recomendada: a oportunidade apresenta boa aderencia ao perfil da empresa, risco controlado e sinais suficientes para avancar para validacao comercial.";
  }

  if (input.decision === DecisionFinal.PARTICIPAR_COM_RESSALVAS) {
    return "Participacao recomendada com ressalvas, condicionada a validacao dos requisitos tecnicos, documentacao exigida, prazos e premissas comerciais antes do envio.";
  }

  if (input.decision === DecisionFinal.NAO_PARTICIPAR) {
    return "Participacao nao recomendada no momento por baixa aderencia, risco elevado ou bloqueios tecnicos/documentais que reduzem a viabilidade da oportunidade.";
  }

  if (mandatoryFlags > 0) {
    return "Decisao pendente de revisao manual: ha validacoes obrigatorias que impedem uma recomendacao automatica segura nesta fase.";
  }

  return "Oportunidade duvidosa por informacao insuficiente ou sinais ainda inconsistentes; complete os dados antes de confirmar participacao.";
}

export function analyzeDecisionWithHeuristics(input: DecisionEngineInput): DecisionEngineOutput {
  const hasSourceContent = Boolean(
    normalizeText(input.rawText) || normalizeText(input.summary) || normalizeText(input.objectDescription)
  );
  const reviewFlags = deriveReviewFlags(input);
  const risks = hasSourceContent ? deriveRisks(input, reviewFlags) : [];
  const score = hasSourceContent
    ? computeHeuristicScore(input, reviewFlags, risks)
    : {
        opportunityScore: 0,
        riskScore: 82,
        adherenceScore: 0,
        technicalScore: 0,
        documentalScore: 0,
        commercialScore: 0,
        strategicScore: 0
      };
  const signals = buildSignals(input);
  const missingSignals = inferMissingSignals(input);
  const classification = computeClassification({
    score,
    risks,
    reviewFlags,
    forbiddenMatches: signals.forbiddenMatches,
    missingSignals
  });
  const decision = computeDecision({
    classification,
    score,
    reviewFlags,
    missingSignals
  });
  const strengths = deriveStrengths(input, score);
  const weaknesses = deriveWeaknesses(input, score);
  const evidences = hasSourceContent ? buildEvidences(input, score) : [];
  const recommendation = deriveRecommendation({
    decision,
    classification,
    score,
    reviewFlags,
    risks
  });
  const mainReasons = deriveMainReasons({
    decision,
    classification,
    score,
    reviewFlags,
    risks,
    strengths,
    weaknesses
  });
  const output: DecisionEngineOutput = {
    version: DECISION_ENGINE_VERSION,
    generatedAt: new Date().toISOString(),
    decision,
    classification,
    score,
    headline: "",
    subheadline: "",
    commercialVerdict: "",
    executiveMessage: "",
    nextAction: "",
    actionableChecks: [],
    additionalInsights: [],
    riskHighlights: [],
    executiveSummary: buildExecutiveSummary({
      decision,
      classification,
      score,
      reviewFlags,
      risks
    }),
    mainReasons,
    strengths,
    weaknesses,
    risks,
    evidences,
    reviewFlags,
    alerts: reviewFlags.filter((flag) => flag.mandatory).map((flag) => flag.title),
    recommendation,
    confidence: computeConfidence({
      source: input,
      score,
      reviewFlags,
      risks,
      evidences
    }),
    sourceType: input.sourceType,
    analysisId: input.analysisId,
    debug: {
      usedMock: false,
      notes: ["block-2-heuristics", ...(input.signals?.sourceNotes ?? [])]
    }
  };

  return finalizeDecisionOutput(output, input);
}
