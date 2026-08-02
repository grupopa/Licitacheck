/**
 * Agente de Análise Comercial e Preços
 * Responsável por avaliar viabilidade econômica, precificação e mercado
 */

import { logger } from "@/server/infra/logging/logger";
import type { AnalysisAgent, AnalysisAgentInput, AnalysisAgentResult } from "./agent-interface";

type PricingInfo = {
  values?: string;
  criteria?: string;
  hasConstraints: boolean;
};

export class CommercialAgent implements AnalysisAgent {
  readonly name = "CommercialAgent";
  readonly description = "Análise econômica, precificação e posicionamento de mercado";
  readonly version = "1.0.0";

  private readonly COMMERCIAL_WEIGHT = 0.10; // 10% na decisão final

  getWeight(): number {
    return this.COMMERCIAL_WEIGHT;
  }

  canAnalyze(input: AnalysisAgentInput): boolean {
    return input.editalText.length > 200 && typeof input.opportunityContext?.estimatedValue === "number";
  }

  async analyze(input: AnalysisAgentInput): Promise<AnalysisAgentResult> {
    const startTime = Date.now();

    try {
      // Extrair informações de precificação
      const pricingInfo = this.extractPricingInfo(input.editalText);

      // Analisar mercado e concorrência
      const marketAnalysis = this.analyzeMarket(input.editalText, input.opportunityContext);

      // Avaliar viabilidade econômica
      const economicViability = this.assessEconomicViability(
        input.opportunityContext?.estimatedValue,
        pricingInfo,
        input.companyInfo
      );

      // Identificar fatores comerciais
      const commercialFactors = this.identifyCommercialFactors(pricingInfo, economicViability);

      // Avaliar risco de precificação
      const pricingRisks = this.identifyPricingRisks(pricingInfo, economicViability);

      // Gerar recomendações
      const recommendations = this.generateCommercialRecommendations(
        economicViability,
        pricingRisks,
        commercialFactors
      );

      // Calcular score comercial
      const score = this.calculateCommercialScore(
        economicViability.score,
        marketAnalysis.competitionLevel,
        pricingRisks.length
      );

      // Determinar decisão
      const decision = this.makeCommercialDecision(score, economicViability.score, pricingRisks.length);

      logger.info("Commercial analysis completed", {
        analysisId: input.analysisId,
        score,
        decision,
        elapsedMs: Date.now() - startTime,
        estimatedValue: input.opportunityContext?.estimatedValue
      });

      return {
        agentName: this.name,
        score,
        decision,
        summary: this.generateCommercialSummary(economicViability.score, marketAnalysis.competitionLevel),
        keyFindings: commercialFactors.slice(0, 5),
        risks: pricingRisks.slice(0, 8),
        recommendations,
        confidence: score > 75 ? 'high' : score > 55 ? 'medium' : 'low',
        metadata: {
          economicScore: economicViability.score,
          competitionLevel: marketAnalysis.competitionLevel,
          hasPricingConstraints: pricingInfo.hasConstraints,
          marketPosition: marketAnalysis.marketPosition
        }
      };
    } catch (error) {
      logger.error("Commercial analysis failed", {
        analysisId: input.analysisId,
        error: error instanceof Error ? error.message : String(error)
      });

      return this.getFallbackResult(input.analysisId);
    }
  }

  private extractPricingInfo(editalText: string) {
    const pricingKeywords = [
      'preço', 'valor', 'custo', 'orcamento', 'orçamento',
      'taxa', 'emolumento', 'tarifa', 'mensalidade',
      'global', 'unitário', 'por item', 'por serviço',
      'formação de preço', 'critério de julgamento',
      'menor preço', 'melhor técnica', 'técnica e preço'
    ];

    const pricingInfo: PricingInfo = { hasConstraints: false };

    // Extrator de valores
    const valuePattern = /(?:valor|preço|custo)[^0-9]*([0-9.,]+)[^0-9]*(?:reais?|R\$|\$)/gi;
    let match;
    while ((match = valuePattern.exec(editalText)) !== null) {
      if (!pricingInfo.values) pricingInfo.values = '';
      pricingInfo.values += `${match[1]}; `;
    }

    // Extrator de critérios
    const criteriaMatch = editalText.match(/(?:critério|julgamento|formação)[^#]*?(?=##|\n\n\n|$)/is);
    if (criteriaMatch) {
      pricingInfo.criteria = criteriaMatch[0];
    }

    // Verificar restrições de preço
    const hasPriceConstraints = pricingKeywords.some(keyword =>
      editalText.toLowerCase().includes(keyword)
    );
    pricingInfo.hasConstraints = hasPriceConstraints;

    return pricingInfo;
  }

  private analyzeMarket(editalText: string, context?: AnalysisAgentInput['opportunityContext']) {
    const marketKeywords = [
      'mercado', 'concorrência', 'fornecedores', 'oferta',
      'demanda', 'setor', 'indústria', 'segmento'
    ];

    let competitionLevel: 'low' | 'medium' | 'high' = 'medium';
    let marketPosition: 'strong' | 'moderate' | 'weak' = 'moderate';
    const evidence: string[] = [];

    // Analisar texto do edital
    const text = editalText.toLowerCase();

    // Indicadores de alta concorrência
    const highCompetitionIndicators = [
      'múltiplos fornecedores', 'diversos concorrentes',
      'mercado competitivo', 'alta oferta', 'muitas empresas'
    ];

    if (highCompetitionIndicators.some(indicator => text.includes(indicator))) {
      competitionLevel = 'high';
      evidence.push('Indicadores de mercado competitivo');
    }

    // Indicadores de baixa concorrência
    const lowCompetitionIndicators = [
      'poucos fornecedores', 'mercado concentrado',
      'especializado', 'técnico complexo'
    ];

    if (lowCompetitionIndicators.some(indicator => text.includes(indicator))) {
      competitionLevel = 'low';
      evidence.push('Mercado com poucos concorrentes');
    }

    // Posicionamento baseado em valor
    if (typeof context?.estimatedValue === "number") {
      const value = context.estimatedValue;
      if (value > 1000000) {
        marketPosition = 'strong';
      } else if (value < 100000) {
        marketPosition = 'weak';
      }
    }

    return { competitionLevel, marketPosition, evidence };
  }

  private assessEconomicViability(
    estimatedValue?: number,
    pricingInfo?: PricingInfo,
    companyInfo?: AnalysisAgentInput['companyInfo']
  ) {
    if (!estimatedValue) {
      return { score: 30, viability: 'unknown', reason: 'Valor não informado' };
    }

    let score = 50;
    let viability: 'high' | 'medium' | 'low' = 'medium';
    let reason = '';

    // Avaliação por faixa de valor
    if (estimatedValue > 2000000) {
      score = 85;
      viability = 'high';
      reason = 'Alto valor com boa margem de lucro';
    } else if (estimatedValue > 500000) {
      score = 75;
      viability = 'high';
      reason = 'Valor interessante, boa relação custo-benefício';
    } else if (estimatedValue > 200000) {
      score = 60;
      viability = 'medium';
      reason = 'Valor moderado, exige planejamento detalhado';
    } else if (estimatedValue > 50000) {
      score = 40;
      viability = 'low';
      reason = 'Baixo valor, margem reduzida';
    } else {
      score = 20;
      viability = 'low';
      reason = 'Valor muito baixo, inviável para empresa estruturada';
    }

    // Ajustar por restrições de preço
    if (pricingInfo?.hasConstraints) {
      score -= 10;
      reason += ', com restrições de precificação';
    }

    // Ajustar por porte da empresa
    if (companyInfo?.primaryActivity) {
      const activity = companyInfo.primaryActivity.toLowerCase();
      if (activity.includes('tecnologia') || activity.includes('serviços')) {
        score += 5; // Empresas de serviços têm custos variáveis menores
      }
    }

    return { score, viability, reason };
  }

  private identifyCommercialFactors(pricingInfo: PricingInfo, economicViability: { score: number }): string[] {
    const factors: string[] = [];

    // Fator de valor
    if (economicViability.score > 70) {
      factors.push('Boa relação custo-benefício');
    }

    // Fator de mercado
    if (pricingInfo.hasConstraints) {
      factors.push('Restrições de precificação exigem planejamento');
    }

    // Fator de escala
    if (pricingInfo.values) {
      const values = pricingInfo.values.split(';').filter(v => v.trim());
      if (values.length > 3) {
        factors.push('Diversidade de itens permite otimização de escala');
      }
    }

    // Fator de estratégia
    factors.push('Oportunidade de expansão de portfólio');

    return factors;
  }

  private identifyPricingRisks(pricingInfo: PricingInfo, economicViability: { viability: string }): string[] {
    const risks: string[] = [];

    // Risco de baixa margem
    if (economicViability.viability === 'low') {
      risks.push('Margem de lucro insuficiente para cobertura de custos');
    }

    // Risco de restrições
    if (pricingInfo.hasConstraints) {
      risks.push('Critérios de julgamento restritivos limitam competitividade');
    }

    // Risco de preço unitário
    if (pricingInfo.values && pricingInfo.values.includes('unitário')) {
      risks.push('Precificação unitária exige controle de custos detalhado');
    }

    // Risco de prazos de pagamento
    if (pricingInfo.criteria?.toLowerCase().includes('pagamento')) {
      risks.push('Condições de pagamento podem afliquar fluxo de caixa');
    }

    // Risco de concorrência
    risks.push('Concorrência acirrada pode pressionar preços');

    return risks;
  }

  private generateCommercialRecommendations(
    economicViability: { viability: string; reason: string },
    pricingRisks: string[],
    commercialFactors: string[]
  ): string[] {
    const recommendations: string[] = [];

    // Baseado em viabilidade
    if (economicViability.viability === 'high') {
      recommendations.push('Participação recomendada - boa relação custo-benefício');
    } else if (economicViability.viability === 'medium') {
      recommendations.push('Analisar detalhadamente custos operacionais e margens');
    } else {
      recommendations.push('Considerar participação apenas se houver estratégia clara');
    }

    // Baseado em riscos
    if (pricingRisks.some(risk => risk.includes('margem'))) {
      recommendations.push('Calcular ponto de equilíbrio para precificação mínima');
    }

    if (pricingRisks.some(risk => risk.includes('restritivos'))) {
      recommendations.push('Estudar histórico de preços do órgão para positioning');
    }

    // Fatores comerciais
    if (commercialFactors.some(factor => factor.includes('escala'))) {
      recommendations.push('Explorar otimização de custos por volume');
    }

    // Recomendações gerais
    recommendations.push('Pesquisar preços de mercado para benchmarking');
    recommendations.push('Preparar planos de precificação alternativos');
    recommendations.push('Avaliar impacto de impostos e encargos no preço final');

    return recommendations;
  }

  private calculateCommercialScore(
    economicScore: number,
    competitionLevel: string,
    risksCount: number
  ): number {
    let score = economicScore;

    // Concorrência afeta score
    if (competitionLevel === 'low') {
      score += 10;
    } else if (competitionLevel === 'high') {
      score -= 10;
    }

    // Riscos reduzem score
    score -= risksCount * 3;

    return Math.max(0, Math.min(100, score));
  }

  private makeCommercialDecision(score: number, economicScore: number, risksCount: number): 'FAVORABLE' | 'CAUTION' | 'UNFAVORABLE' | 'NEEDS_REVIEW' {
    if (score >= 80 && economicScore > 70) return 'FAVORABLE';
    if (score >= 60) return 'CAUTION';
    if (risksCount >= 5 || score < 30) return 'UNFAVORABLE';
    return 'NEEDS_REVIEW';
  }

  private generateCommercialSummary(economicScore: number, competitionLevel: string): string {
    if (economicScore > 70 && competitionLevel === 'low') {
      return 'Oportunidade comercial excelente com boa margem e baixa concorrência.';
    }

    if (economicScore < 40) {
      return 'Viabilidade econômica limitada. Avalie custos operacionais cuidadosamente.';
    }

    return `Viabilidade econômica moderada com concorrência ${competitionLevel === 'high' ? 'alta' : 'moderada'}.`;
  }

  private getFallbackResult(analysisId: string): AnalysisAgentResult {
    return {
      agentName: this.name,
      score: 50,
      decision: 'NEEDS_REVIEW',
      summary: "Análise comercial incompleta. Dados econômicos insuficientes.",
      keyFindings: ["Informações de mercado não estruturadas"],
      risks: ["Viabilidade econômica não avaliada"],
      recommendations: ["Coletar dados de precificação e mercado antes da decisão"],
      confidence: 'low'
    };
  }
}
