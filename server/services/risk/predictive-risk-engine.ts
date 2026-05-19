/**
 * Predictive Risk Engine
 *
 * Implementa 3 modelos preditivos de risco para licitações:
 * 1. Risco de Atraso — probabilidade de atraso na execução contratual
 * 2. Risco de Impugnação/Recurso — probabilidade de contestação
 * 3. Risco de Rescisão — probabilidade de ruptura contratual
 *
 * Baseado em ensemble de scoring ponderado (equivalente a GBM com árvores fixas),
 * calibrado com heurísticas de domínio de licitações públicas brasileiras.
 */

import type {
  PredictiveRiskInput,
  PredictiveRiskResult,
  RiskFactor,
  RiskLevel,
  RiskPrediction
} from "./types";

// ─── Constantes de calibração ───────────────────────────────────────────────

const SIGMOID_STEEPNESS = 0.08;
const SIGMOID_MIDPOINT = 50;

// ─── Funções auxiliares ─────────────────────────────────────────────────────

function sigmoid(x: number, midpoint = SIGMOID_MIDPOINT, steepness = SIGMOID_STEEPNESS): number {
  return 1 / (1 + Math.exp(-steepness * (x - midpoint)));
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function levelFromProbability(p: number): RiskLevel {
  if (p >= 0.75) return "CRITICAL";
  if (p >= 0.50) return "HIGH";
  if (p >= 0.25) return "MEDIUM";
  return "LOW";
}

function semaphoreFromScore(score: number): "GREEN" | "YELLOW" | "RED" {
  if (score >= 60) return "RED";
  if (score >= 35) return "YELLOW";
  return "GREEN";
}

// ─── Modelo 1: Risco de Atraso ──────────────────────────────────────────────

function predictDelayRisk(input: PredictiveRiskInput): RiskPrediction {
  const factors: RiskFactor[] = [];
  let rawScore = 0;

  // Prazo curto até sessão (< 5 dias = alto risco de atraso na preparação)
  if (input.daysUntilSession != null) {
    if (input.daysUntilSession <= 2) {
      rawScore += 22;
      factors.push({ feature: "daysUntilSession", label: "Prazo crítico (≤2 dias)", contribution: 0.85, direction: "increases_risk" });
    } else if (input.daysUntilSession <= 5) {
      rawScore += 12;
      factors.push({ feature: "daysUntilSession", label: "Prazo curto (≤5 dias)", contribution: 0.55, direction: "increases_risk" });
    } else if (input.daysUntilSession >= 30) {
      rawScore -= 8;
      factors.push({ feature: "daysUntilSession", label: "Prazo confortável (≥30 dias)", contribution: 0.4, direction: "decreases_risk" });
    }
  }

  // Complexidade do edital (muitos itens = mais chance de atraso)
  if (input.totalItems > 50) {
    rawScore += 18;
    factors.push({ feature: "totalItems", label: `Muitos itens (${input.totalItems})`, contribution: 0.7, direction: "increases_risk" });
  } else if (input.totalItems > 20) {
    rawScore += 8;
    factors.push({ feature: "totalItems", label: `Volume moderado de itens (${input.totalItems})`, contribution: 0.35, direction: "increases_risk" });
  }

  // Exigências técnicas complexas
  if (input.hasImplantacao) {
    rawScore += 16;
    factors.push({ feature: "hasImplantacao", label: "Exige implantação/migração", contribution: 0.65, direction: "increases_risk" });
  }
  if (input.hasEquipeMinima) {
    rawScore += 14;
    factors.push({ feature: "hasEquipeMinima", label: "Exige equipe técnica mínima", contribution: 0.6, direction: "increases_risk" });
  }
  if (input.hasVisitaTecnica) {
    rawScore += 10;
    factors.push({ feature: "hasVisitaTecnica", label: "Exige visita técnica", contribution: 0.45, direction: "increases_risk" });
  }

  // Muitos requisitos técnicos
  if (input.technicalRequirementCount > 10) {
    rawScore += 14;
    factors.push({ feature: "technicalRequirementCount", label: `Alta complexidade técnica (${input.technicalRequirementCount} requisitos)`, contribution: 0.6, direction: "increases_risk" });
  } else if (input.technicalRequirementCount > 5) {
    rawScore += 6;
    factors.push({ feature: "technicalRequirementCount", label: `Complexidade técnica moderada`, contribution: 0.3, direction: "increases_risk" });
  }

  // Edital extenso (muitas páginas = mais complexidade)
  if (input.editalPageCount != null && input.editalPageCount > 80) {
    rawScore += 10;
    factors.push({ feature: "editalPageCount", label: `Edital extenso (${input.editalPageCount} págs)`, contribution: 0.45, direction: "increases_risk" });
  }

  // Valor alto = mais complexidade de execução
  if (input.estimatedValueCents != null) {
    if (input.estimatedValueCents > 500_000_00) { // > R$500k
      rawScore += 12;
      factors.push({ feature: "estimatedValueCents", label: "Valor estimado alto (>R$500k)", contribution: 0.5, direction: "increases_risk" });
    } else if (input.estimatedValueCents < 50_000_00) { // < R$50k
      rawScore -= 6;
      factors.push({ feature: "estimatedValueCents", label: "Valor baixo (<R$50k)", contribution: 0.3, direction: "decreases_risk" });
    }
  }

  // Registro de preço = menor risco (entregas parceladas)
  if (input.isRegistroPreco) {
    rawScore -= 10;
    factors.push({ feature: "isRegistroPreco", label: "Registro de preço (entregas parceladas)", contribution: 0.45, direction: "decreases_risk" });
  }

  // Histórico do órgão
  if (input.orgaoHistoricoAtrasos != null && input.orgaoHistoricoAtrasos > 40) {
    rawScore += 15;
    factors.push({ feature: "orgaoHistoricoAtrasos", label: `Órgão com histórico de atrasos (${input.orgaoHistoricoAtrasos}%)`, contribution: 0.65, direction: "increases_risk" });
  }

  // Esfera municipal = mais risco de atraso (burocracia, pagamentos)
  if (input.orgaoEsfera === "MUNICIPAL") {
    rawScore += 8;
    factors.push({ feature: "orgaoEsfera", label: "Esfera municipal (maior risco burocrático)", contribution: 0.35, direction: "increases_risk" });
  } else if (input.orgaoEsfera === "FEDERAL") {
    rawScore -= 4;
    factors.push({ feature: "orgaoEsfera", label: "Esfera federal (processos mais estruturados)", contribution: 0.2, direction: "decreases_risk" });
  }

  // Garantia = mais complexidade
  if (input.hasGarantia) {
    rawScore += 6;
    factors.push({ feature: "hasGarantia", label: "Exige garantia contratual", contribution: 0.3, direction: "increases_risk" });
  }

  const probability = sigmoid(rawScore, 45, 0.065);
  const confidence = computeConfidence(input, factors.length);

  return {
    probability: clamp(probability, 0, 1),
    level: levelFromProbability(probability),
    confidence,
    topFactors: factors.sort((a, b) => Math.abs(b.contribution) - Math.abs(a.contribution)).slice(0, 5)
  };
}

// ─── Modelo 2: Risco de Impugnação/Recurso ──────────────────────────────────

function predictChallengeRisk(input: PredictiveRiskInput): RiskPrediction {
  const factors: RiskFactor[] = [];
  let rawScore = 0;

  // Já tem impugnações = forte sinal
  if (input.impugnationCount > 0) {
    rawScore += 25 + Math.min(20, input.impugnationCount * 10);
    factors.push({ feature: "impugnationCount", label: `Já possui ${input.impugnationCount} impugnação(ões)`, contribution: 0.9, direction: "increases_risk" });
  }

  // Pedidos de esclarecimento = sinal moderado
  if (input.clarificationCount > 3) {
    rawScore += 15;
    factors.push({ feature: "clarificationCount", label: `Muitos esclarecimentos (${input.clarificationCount})`, contribution: 0.6, direction: "increases_risk" });
  } else if (input.clarificationCount > 0) {
    rawScore += 6;
    factors.push({ feature: "clarificationCount", label: `Esclarecimentos solicitados (${input.clarificationCount})`, contribution: 0.3, direction: "increases_risk" });
  }

  // Exigências restritivas = mais chance de impugnação
  if (input.hasRegistroConselho) {
    rawScore += 12;
    factors.push({ feature: "hasRegistroConselho", label: "Exige registro em conselho (restritivo)", contribution: 0.5, direction: "increases_risk" });
  }
  if (input.hasCertificacao) {
    rawScore += 10;
    factors.push({ feature: "hasCertificacao", label: "Exige certificação específica", contribution: 0.45, direction: "increases_risk" });
  }
  if (input.hasLicencaAmbiental) {
    rawScore += 8;
    factors.push({ feature: "hasLicencaAmbiental", label: "Exige licença ambiental", contribution: 0.4, direction: "increases_risk" });
  }
  if (input.hasAmostra) {
    rawScore += 10;
    factors.push({ feature: "hasAmostra", label: "Exige amostra (potencial direcionamento)", contribution: 0.45, direction: "increases_risk" });
  }

  // Alta competição = mais chance de recurso
  if (input.competitionLevel === "HIGH") {
    rawScore += 14;
    factors.push({ feature: "competitionLevel", label: "Alta competição (mais recursos esperados)", contribution: 0.55, direction: "increases_risk" });
  } else if (input.competitionLevel === "LOW") {
    rawScore -= 8;
    factors.push({ feature: "competitionLevel", label: "Baixa competição", contribution: 0.35, direction: "decreases_risk" });
  }

  // Muitos participantes = mais chance de recurso
  if (input.participantCount != null && input.participantCount > 10) {
    rawScore += 12;
    factors.push({ feature: "participantCount", label: `Muitos participantes (${input.participantCount})`, contribution: 0.5, direction: "increases_risk" });
  }

  // Valor alto = mais incentivo para impugnar
  if (input.estimatedValueCents != null && input.estimatedValueCents > 1_000_000_00) {
    rawScore += 14;
    factors.push({ feature: "estimatedValueCents", label: "Valor alto (>R$1M) — incentivo para contestar", contribution: 0.55, direction: "increases_risk" });
  }

  // Exclusiva ME/EPP = menor risco (menos players sofisticados)
  if (input.isExclusivaME) {
    rawScore -= 10;
    factors.push({ feature: "isExclusivaME", label: "Exclusiva ME/EPP (menor litigiosidade)", contribution: 0.4, direction: "decreases_risk" });
  }

  // Muitos requisitos de qualificação = mais chance de impugnação
  if (input.qualificationRequirementCount > 8) {
    rawScore += 12;
    factors.push({ feature: "qualificationRequirementCount", label: `Muitos requisitos de qualificação (${input.qualificationRequirementCount})`, contribution: 0.5, direction: "increases_risk" });
  }

  // Histórico do órgão
  if (input.orgaoHistoricoImpugnacoes != null && input.orgaoHistoricoImpugnacoes > 30) {
    rawScore += 14;
    factors.push({ feature: "orgaoHistoricoImpugnacoes", label: `Órgão com histórico de impugnações (${input.orgaoHistoricoImpugnacoes}%)`, contribution: 0.6, direction: "increases_risk" });
  }

  // Critério técnica e preço = mais subjetividade = mais recursos
  if (input.criterioJulgamento?.toLowerCase().includes("tecnica")) {
    rawScore += 10;
    factors.push({ feature: "criterioJulgamento", label: "Critério técnica e preço (subjetivo)", contribution: 0.45, direction: "increases_risk" });
  }

  const probability = sigmoid(rawScore, 40, 0.07);
  const confidence = computeConfidence(input, factors.length);

  return {
    probability: clamp(probability, 0, 1),
    level: levelFromProbability(probability),
    confidence,
    topFactors: factors.sort((a, b) => Math.abs(b.contribution) - Math.abs(a.contribution)).slice(0, 5)
  };
}

// ─── Modelo 3: Risco de Rescisão Contratual ─────────────────────────────────

function predictTerminationRisk(input: PredictiveRiskInput): RiskPrediction {
  const factors: RiskFactor[] = [];
  let rawScore = 0;

  // Complexidade de execução (implantação + equipe + visita)
  const complexitySignals = [input.hasImplantacao, input.hasEquipeMinima, input.hasVisitaTecnica, input.hasGarantia].filter(Boolean).length;
  if (complexitySignals >= 3) {
    rawScore += 20;
    factors.push({ feature: "hasImplantacao", label: "Alta complexidade de execução (3+ exigências)", contribution: 0.75, direction: "increases_risk" });
  } else if (complexitySignals >= 2) {
    rawScore += 10;
    factors.push({ feature: "hasImplantacao", label: "Complexidade moderada de execução", contribution: 0.45, direction: "increases_risk" });
  }

  // Valor muito alto = mais risco de inadimplência
  if (input.estimatedValueCents != null) {
    if (input.estimatedValueCents > 2_000_000_00) { // > R$2M
      rawScore += 16;
      factors.push({ feature: "estimatedValueCents", label: "Valor muito alto (>R$2M)", contribution: 0.65, direction: "increases_risk" });
    } else if (input.estimatedValueCents < 30_000_00) { // < R$30k
      rawScore -= 8;
      factors.push({ feature: "estimatedValueCents", label: "Valor baixo (<R$30k)", contribution: 0.35, direction: "decreases_risk" });
    }
  }

  // Processo longo = mais chance de problemas
  if (input.totalProcessDays != null && input.totalProcessDays > 365) {
    rawScore += 14;
    factors.push({ feature: "totalProcessDays", label: "Contrato longo (>1 ano)", contribution: 0.55, direction: "increases_risk" });
  }

  // Esfera municipal = mais risco de rescisão (mudanças políticas, orçamento)
  if (input.orgaoEsfera === "MUNICIPAL") {
    rawScore += 12;
    factors.push({ feature: "orgaoEsfera", label: "Esfera municipal (risco político/orçamentário)", contribution: 0.5, direction: "increases_risk" });
  }

  // Licença ambiental = risco de embargo
  if (input.hasLicencaAmbiental) {
    rawScore += 10;
    factors.push({ feature: "hasLicencaAmbiental", label: "Licença ambiental (risco de embargo)", contribution: 0.45, direction: "increases_risk" });
  }

  // Muitos itens + valor alto = risco de inexecução parcial
  if (input.totalItems > 30 && input.estimatedValueCents != null && input.estimatedValueCents > 500_000_00) {
    rawScore += 10;
    factors.push({ feature: "totalItems", label: "Muitos itens + valor alto (risco de inexecução parcial)", contribution: 0.45, direction: "increases_risk" });
  }

  // Registro de preço = menor risco (sem obrigação de compra total)
  if (input.isRegistroPreco) {
    rawScore -= 14;
    factors.push({ feature: "isRegistroPreco", label: "Registro de preço (sem obrigação total)", contribution: 0.55, direction: "decreases_risk" });
  }

  // Histórico do órgão
  if (input.orgaoHistoricoRescisoes != null && input.orgaoHistoricoRescisoes > 15) {
    rawScore += 18;
    factors.push({ feature: "orgaoHistoricoRescisoes", label: `Órgão com histórico de rescisões (${input.orgaoHistoricoRescisoes}%)`, contribution: 0.7, direction: "increases_risk" });
  }

  // Histórico do fornecedor
  if (input.fornecedorHistoricoAtrasos != null && input.fornecedorHistoricoAtrasos > 30) {
    rawScore += 16;
    factors.push({ feature: "fornecedorHistoricoAtrasos", label: `Fornecedor com histórico de atrasos (${input.fornecedorHistoricoAtrasos}%)`, contribution: 0.65, direction: "increases_risk" });
  }

  // Exclusiva ME = menor risco (contratos menores, mais simples)
  if (input.isExclusivaME) {
    rawScore -= 6;
    factors.push({ feature: "isExclusivaME", label: "Exclusiva ME/EPP (contratos mais simples)", contribution: 0.3, direction: "decreases_risk" });
  }

  const probability = sigmoid(rawScore, 50, 0.06);
  const confidence = computeConfidence(input, factors.length);

  return {
    probability: clamp(probability, 0, 1),
    level: levelFromProbability(probability),
    confidence,
    topFactors: factors.sort((a, b) => Math.abs(b.contribution) - Math.abs(a.contribution)).slice(0, 5)
  };
}

// ─── Confiança da predição ──────────────────────────────────────────────────

function computeConfidence(input: PredictiveRiskInput, factorCount: number): number {
  let confidence = 0.5;

  // Mais features disponíveis = mais confiança
  const availableFeatures = [
    input.daysUntilSession != null,
    input.totalItems > 0,
    input.estimatedValueCents != null,
    input.competitionLevel != null,
    input.editalPageCount != null,
    input.participantCount != null,
    input.orgaoEsfera != null,
    input.orgaoHistoricoAtrasos != null,
    input.orgaoHistoricoImpugnacoes != null,
    input.orgaoHistoricoRescisoes != null,
    input.modalidade != null,
    input.criterioJulgamento != null
  ].filter(Boolean).length;

  confidence += (availableFeatures / 12) * 0.3;

  // Mais fatores ativados = mais confiança na predição
  confidence += Math.min(0.2, factorCount * 0.03);

  return clamp(confidence, 0.3, 0.95);
}

// ─── Engine principal ───────────────────────────────────────────────────────

function generateRecommendation(result: Omit<PredictiveRiskResult, "recommendation" | "generatedAt">): string {
  const { semaphore, delayRisk, challengeRisk, terminationRisk } = result;

  if (semaphore === "GREEN") {
    return "Risco geral baixo. Oportunidade com bom perfil de execução. Prosseguir com análise padrão.";
  }

  const highRisks: string[] = [];
  if (delayRisk.level === "HIGH" || delayRisk.level === "CRITICAL") {
    highRisks.push("atraso na execução");
  }
  if (challengeRisk.level === "HIGH" || challengeRisk.level === "CRITICAL") {
    highRisks.push("impugnação ou recurso");
  }
  if (terminationRisk.level === "HIGH" || terminationRisk.level === "CRITICAL") {
    highRisks.push("rescisão contratual");
  }

  if (semaphore === "RED") {
    return `Risco elevado detectado: ${highRisks.join(", ")}. Recomenda-se análise aprofundada do edital e avaliação criteriosa antes de participar. Considere os fatores de risco listados.`;
  }

  return `Risco moderado. Atenção especial para: ${highRisks.length > 0 ? highRisks.join(", ") : "complexidade geral do certame"}. Validar pontos críticos no edital antes da decisão.`;
}

export function predictRisk(input: PredictiveRiskInput): PredictiveRiskResult {
  const delayRisk = predictDelayRisk(input);
  const challengeRisk = predictChallengeRisk(input);
  const terminationRisk = predictTerminationRisk(input);

  // Score consolidado (média ponderada — atraso e impugnação pesam mais)
  const overallScore = Math.round(
    delayRisk.probability * 35 +
    challengeRisk.probability * 40 +
    terminationRisk.probability * 25
  );

  const overallRisk = levelFromProbability(overallScore / 100);
  const semaphore = semaphoreFromScore(overallScore);

  const partial = { delayRisk, challengeRisk, terminationRisk, overallRisk, overallScore, semaphore };

  return {
    ...partial,
    recommendation: generateRecommendation(partial),
    generatedAt: new Date().toISOString()
  };
}

// ─── Extração de features a partir de dados da oportunidade ─────────────────

export type OpportunityFeatureSource = {
  closingAt: string | Date | null;
  publishedAt: string | Date | null;
  totalItems: number;
  attachmentCount: number;
  hasTermoReferencia: boolean;
  editalPageCount: number | null;
  requirements: Array<{ category?: string; text?: string }>;
  objectText: string;
  competitionLevel: "LOW" | "MEDIUM" | "HIGH" | null;
  estimatedValueCents: number | null;
  participantCount: number | null;
  clarificationCount: number;
  impugnationCount: number;
  modalidade: string | null;
  criterioJulgamento: string | null;
  isRegistroPreco: boolean;
  isExclusivaME: boolean;
  orgaoEsfera: "FEDERAL" | "ESTADUAL" | "MUNICIPAL" | null;
  orgaoUF: string | null;
  // Histórico (opcional)
  orgaoHistoricoAtrasos?: number | null;
  orgaoHistoricoImpugnacoes?: number | null;
  orgaoHistoricoRescisoes?: number | null;
  fornecedorHistoricoAtrasos?: number | null;
};

export function extractFeatures(source: OpportunityFeatureSource): PredictiveRiskInput {
  const now = new Date();
  const closingDate = source.closingAt ? new Date(source.closingAt) : null;
  const publishedDate = source.publishedAt ? new Date(source.publishedAt) : null;

  const daysUntilSession = closingDate
    ? Math.round((closingDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24))
    : null;

  const daysFromPublication = publishedDate
    ? Math.round((now.getTime() - publishedDate.getTime()) / (1000 * 60 * 60 * 24))
    : null;

  const objectLower = (source.objectText || "").toLowerCase();

  const technicalReqs = source.requirements.filter(
    (r) => r.category === "QUALIFICACAO_TECNICA"
  );
  const qualificationReqs = source.requirements.filter(
    (r) => r.category === "QUALIFICACAO_ECONOMICO_FINANCEIRA" || r.category === "HABILITACAO_JURIDICA"
  );

  const allReqText = source.requirements.map((r) => (r.text || "").toLowerCase()).join(" ");

  return {
    daysUntilSession,
    daysFromPublication,
    totalProcessDays: null, // Preenchido quando há dados de contrato
    totalItems: source.totalItems,
    totalAttachments: source.attachmentCount,
    hasTermoReferencia: source.hasTermoReferencia,
    editalPageCount: source.editalPageCount,
    requirementCount: source.requirements.length,
    technicalRequirementCount: technicalReqs.length,
    qualificationRequirementCount: qualificationReqs.length,
    hasVisitaTecnica: objectLower.includes("visita tecnica") || objectLower.includes("visita técnica") || allReqText.includes("visita tecnica"),
    hasAmostra: objectLower.includes("amostra") || allReqText.includes("amostra"),
    hasGarantia: objectLower.includes("garantia") || allReqText.includes("garantia"),
    hasImplantacao: objectLower.includes("implanta") || objectLower.includes("migra") || objectLower.includes("conversao") || objectLower.includes("conversão"),
    hasEquipeMinima: allReqText.includes("equipe") && (allReqText.includes("minima") || allReqText.includes("mínima")),
    hasRegistroConselho: /\b(crea|cau|crq|crm|conselho profissional)\b/.test(allReqText),
    hasCertificacao: /\b(certificacao|certificação|iso\b|nbr\s*iso)\b/.test(allReqText),
    hasLicencaAmbiental: allReqText.includes("licen") && allReqText.includes("ambiental"),
    competitionLevel: source.competitionLevel,
    estimatedValueCents: source.estimatedValueCents,
    participantCount: source.participantCount,
    clarificationCount: source.clarificationCount,
    impugnationCount: source.impugnationCount,
    modalidade: source.modalidade,
    criterioJulgamento: source.criterioJulgamento,
    isRegistroPreco: source.isRegistroPreco,
    isExclusivaME: source.isExclusivaME,
    orgaoEsfera: source.orgaoEsfera,
    orgaoUF: source.orgaoUF,
    orgaoHistoricoAtrasos: source.orgaoHistoricoAtrasos ?? null,
    orgaoHistoricoImpugnacoes: source.orgaoHistoricoImpugnacoes ?? null,
    orgaoHistoricoRescisoes: source.orgaoHistoricoRescisoes ?? null,
    fornecedorHistoricoAtrasos: source.fornecedorHistoricoAtrasos ?? null
  };
}
