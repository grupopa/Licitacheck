/**
 * Suspicious Bid Detector - Análise de Baixa Temerária
 * 
 * Detecta lances suspiciously baixos que podem indicar:
 * - Erro de digitação
 * - Preço predatório
 * - Falta de compreensão do escopo
 * - Subfinanciamento intencional
 * 
 * Inspirado no LicitaPilot (Espanha).
 */

import { logger } from "@/server/infra/logging/logger";

const suspiciousLogger = logger.child({ scope: "suspicious-bid" });

export interface SuspiciousBidAnalysis {
  isSuspicious: boolean;
  severity: "BAIXO" | "MEDIO" | "ALTO" | "CRITICO";
  reasons: string[];
  metrics: {
    discountPercentage: number;
    zScore: number;
    outlierLevel: "NORMAL" | "MILD" | "MODERATE" | "SEVERE";
  };
  recommendations: string[];
  confidence: number; // 0-100
}

export interface BidAnalysisParams {
  bidValue: number;
  referencePrice: number;
  historicalPrices: number[];
  objeto?: string;
  modalidade?: string;
  urgencia?: boolean;
}

/**
 * Calcula média e desvio padrão
 */
function mean(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((sum, v) => sum + v, 0) / values.length;
}

function standardDeviation(values: number[], avg?: number): number {
  if (values.length < 2) return 0;
  const m = avg ?? mean(values);
  const squaredDiffs = values.map((v) => Math.pow(v - m, 2));
  const variance = squaredDiffs.reduce((sum, v) => sum + v, 0) / (values.length - 1);
  return Math.sqrt(variance);
}

/**
 * Calcula Z-score de um valor
 */
function zScore(value: number, values: number[]): number {
  const avg = mean(values);
  const std = standardDeviation(values, avg);
  
  if (std === 0) return 0;
  return (value - avg) / std;
}

/**
 * Classifica nível de outlier baseado no Z-score
 */
function classifyOutlier(z: number): "NORMAL" | "MILD" | "MODERATE" | "SEVERE" {
  const absZ = Math.abs(z);
  
  if (absZ < 1) return "NORMAL";
  if (absZ < 1.5) return "MILD";
  if (absZ < 2) return "MODERATE";
  return "SEVERE";
}

/**
 * Identifica serviços de alto risco (difíceis de executar com preço baixo)
 */
function isHighRiskService(objeto: string): boolean {
  if (!objeto) return false;
  
  const objetoLower = objeto.toLowerCase();
  
  const highRiskKeywords = [
    // Serviços complexos
    "consultoria especializada",
    "auditoria",
    "assessoria jurídica",
    "engenharia",
    "arquitetura",
    "levantamento topográfico",
    "projeto estrutural",
    "laudo técnico",
    "perícia",
    
    // Serviços especializados
    "manutenção preventiva",
    "manutenção corretiva",
    "instalação especializada",
    "montagem industrial",
    "calibração",
    
    // Saúde
    "serviço médico",
    "exame",
    "laboratório",
    "procedimento",
    "cirurgia",
    
    // TI
    "desenvolvimento",
    "software personalizado",
    "integração de sistemas",
    "segurança da informação",
  ];
  
  return highRiskKeywords.some((keyword) => objetoLower.includes(keyword));
}

/**
 * Verifica se é serviço essencial
 */
function isEssentialService(objeto: string): boolean {
  if (!objeto) return false;
  
  const objetoLower = objeto.toLowerCase();
  
  const essentialKeywords = [
    "energia elétrica",
    "água",
    "esgoto",
    "saneamento",
    "vigilância",
    "segurança",
    "limpeza hospitalar",
    "manutenção de elevador",
    "telefonia",
    "internet",
    " TI ",
  ];
  
  return essentialKeywords.some((keyword) => objetoLower.includes(keyword));
}

/**
 * Detecta lance suspeito (baixa temerária)
 */
export function detectSuspiciousBid(params: BidAnalysisParams): SuspiciousBidAnalysis {
  const {
    bidValue,
    referencePrice,
    historicalPrices,
    objeto,
    modalidade,
    urgencia,
  } = params;

  suspiciousLogger.debug("Analisando lance suspeito", { bidValue, referencePrice });

  const reasons: string[] = [];
  let severity: SuspiciousBidAnalysis["severity"] = "BAIXO";
  let confidence = 80;

  // 1. Desconto em relação ao preço de referência
  const discountPercentage = referencePrice > 0 
    ? ((referencePrice - bidValue) / referencePrice) * 100 
    : 0;

  // 2. Análise estatística
  const avgHistorical = mean(historicalPrices);
  const z = zScore(bidValue, historicalPrices);
  const outlierLevel = classifyOutlier(z);

  // 3. Fatores de ajuste
  let riskMultiplier = 1.0;
  let protectiveFactor = false;

  // Serviço essencial = menos suspeito
  if (isEssentialService(objeto || "")) {
    protectiveFactor = true;
    riskMultiplier *= 0.8;
  }

  // Serviço de alto risco = mais suspeito
  if (isHighRiskService(objeto || "")) {
    reasons.push("Serviço especializado com preço significativamente abaixo da média");
    severity = "ALTO";
    riskMultiplier *= 1.5;
  }

  // Urgência aumenta suspeição
  if (urgencia) {
    reasons.push("Contratação em caráter de urgência");
    severity = severity === "BAIXO" ? "MEDIO" : severity;
    riskMultiplier *= 1.2;
  }

  // Modalidade pregão tendem a ter lances agressivos (normal)
  if (modalidade?.toLowerCase().includes("pregao")) {
    riskMultiplier *= 0.9;
  }

  // Análise do desconto
  if (discountPercentage > 50) {
    reasons.push(`Desconto extremo de ${discountPercentage.toFixed(1)}% sobre preço de referência`);
    severity = "CRITICO";
  } else if (discountPercentage > 30) {
    reasons.push(`Desconto elevado de ${discountPercentage.toFixed(1)}% sobre preço de referência`);
    if (severity === "BAIXO") severity = "MEDIO";
  } else if (discountPercentage > 20) {
    reasons.push(`Desconto moderado de ${discountPercentage.toFixed(1)}%`);
    if (severity === "BAIXO") severity = "MEDIO";
  }

  // Análise estatística (Z-score)
  if (outlierLevel === "SEVERE") {
    reasons.push(`Valor extremante atípico (Z-score: ${z.toFixed(2)})`);
    severity = "CRITICO";
    confidence = 95;
  } else if (outlierLevel === "MODERATE") {
    reasons.push(`Valor fora do padrão esperado (Z-score: ${z.toFixed(2)})`);
    if (severity === "BAIXO") severity = "MEDIO";
    confidence = 85;
  } else if (outlierLevel === "MILD") {
    reasons.push(`Valor abaixo da média mas dentro do esperado (Z-score: ${z.toFixed(2)})`);
    confidence = 70;
  }

  // Comparação com histórico
  if (avgHistorical > 0 && historicalPrices.length >= 3) {
    const histDiscount = ((avgHistorical - bidValue) / avgHistorical) * 100;
    if (histDiscount > 40) {
      reasons.push(`Lance ${histDiscount.toFixed(1)}% abaixo da média histórica`);
    }
  }

  // Recomendações
  const recommendations: string[] = [];

  if (severity === "CRITICO") {
    recommendations.push("Solicitar comprovação de capacidade técnica");
    recommendations.push("Verificar referencias de contratos anteriores");
    recommendations.push("Considerar empate técnico com segunda melhor classificada");
    recommendations.push("Exigir detalhamento da composição de preços");
    confidence = 90;
  } else if (severity === "ALTO") {
    recommendations.push("Solicitar planilha de composição de custos");
    recommendations.push("Verificar regularidade fiscal e trabalhista");
    recommendations.push("Analisar histórico do fornecedor no PNCP");
    confidence = 80;
  } else if (severity === "MEDIO") {
    recommendations.push("Incluir cláusula de garantia de execução");
    recommendations.push("Estabelecer cronograma rigoroso de entregas");
    recommendations.push("Verificar capacidade operacional");
    confidence = 70;
  } else {
    recommendations.push("Acompanhamento regular da execução contratual");
    confidence = 60;
  }

  // Se é serviço essencial, reduzir severidade
  if (protectiveFactor && severity !== "CRITICO") {
    recommendations.push("Serviço essencial: prioritizar continuidade");
    severity = "MEDIO";
  }

  // Determina se é suspeito
  const isSuspicious = severity !== "BAIXO" || discountPercentage > 30 || outlierLevel !== "NORMAL";

  suspiciousLogger.info("Análise de lance suspeito concluída", {
    isSuspicious,
    severity,
    discountPercentage: discountPercentage.toFixed(2),
    zScore: z.toFixed(2),
  });

  return {
    isSuspicious,
    severity,
    reasons,
    metrics: {
      discountPercentage,
      zScore: z,
      outlierLevel,
    },
    recommendations,
    confidence,
  };
}

/**
 * Analisa múltiplos lances de uma licitação
 */
export function analyzeMultipleBids(
  bids: Array<{
    cnpj: string;
    nome: string;
    valor: number;
  }>,
  referencePrice: number,
  objeto?: string
): Array<SuspiciousBidAnalysis & { cnpj: string; nome: string }> {
  const bidValues = bids.map((b) => b.valor);
  
  return bids.map((bid) => ({
    cnpj: bid.cnpj,
    nome: bid.nome,
    ...detectSuspiciousBid({
      bidValue: bid.valor,
      referencePrice,
      historicalPrices: bidValues.filter((v) => v !== bid.valor),
      objeto,
    }),
  }));
}

/**
 * Calcula preço estimado justo baseado em histórico
 */
export function calculateFairPrice(historicalPrices: number[]): {
  min: number;
  max: number;
  median: number;
  recommendation: string;
} {
  if (historicalPrices.length === 0) {
    return {
      min: 0,
      max: 0,
      median: 0,
      recommendation: "Sem dados históricos suficientes",
    };
  }

  const sorted = [...historicalPrices].sort((a, b) => a - b);
  const avg = mean(historicalPrices);
  const std = standardDeviation(historicalPrices);

  // Mediana
  const median = sorted.length % 2 === 0
    ? (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2
    : sorted[Math.floor(sorted.length / 2)];

  // Faixa recomendada: média +/- 1 desvio padrão
  const min = avg - std;
  const max = avg + std;

  return {
    min: Math.max(0, min),
    max,
    median,
    recommendation: `Preço justo estimado entre ${formatCurrency(min)} e ${formatCurrency(max)} (média: ${formatCurrency(avg)})`,
  };
}

function formatCurrency(value: number): string {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(value);
}
