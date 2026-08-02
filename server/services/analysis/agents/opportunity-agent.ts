/**
 * Agente de Avaliação de Oportunidade Comercial
 * Responsável por analisar viabilidade comercial, mercado e competitividade
 */

import { logger } from "@/server/infra/logging/logger";
import type { AnalysisAgent, AnalysisAgentInput, AnalysisAgentResult } from "./agent-interface";

export class OpportunityAgent implements AnalysisAgent {
  readonly name = "OpportunityAgent";
  readonly description = "Análise de viabilidade comercial e competitividade da licitação";
  readonly version = "1.0.0";

  private readonly OPPORTUNITY_WEIGHT = 0.30; // 30% na decisão final

  getWeight(): number {
    return this.OPPORTUNITY_WEIGHT;
  }

  canAnalyze(input: AnalysisAgentInput): boolean {
    return input.editalText.length > 200 && typeof input.opportunityContext?.estimatedValue === "number";
  }

  async analyze(input: AnalysisAgentInput): Promise<AnalysisAgentResult> {
    const startTime = Date.now();

    try {
      // Extrair informações comerciais do edital
      const commercialInfo = this.extractCommercialInfo(input.editalText);

      // Avaliar competitividade
      const competitionAnalysis = this.analyzeCompetition(input.editalText, input.opportunityContext);

      // Avaliar viabilidade financeira
      const financialViability = this.assessFinancialViability(
        input.opportunityContext?.estimatedValue,
        commercialInfo,
        input.companyInfo
      );

      // Identificar oportunidades estratégicas
      const strategicOpportunities = this.identifyStrategicOpportunities(commercialInfo);

      // Identificar riscos comerciais
      const commercialRisks = this.identifyCommercialRisks(commercialInfo, financialViability);

      // Gerar recomendações
      const recommendations = this.generateCommercialRecommendations(
        financialViability,
        commercialRisks,
        strategicOpportunities
      );

      // Calcular score geral
      const score = this.calculateOpportunityScore(
        financialViability,
        competitionAnalysis.level,
        commercialRisks.length
      );

      // Determinar decisão
      const decision = this.makeOpportunityDecision(score, financialViability, commercialRisks.length);

      logger.info("Opportunity analysis completed", {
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
        summary: this.generateOpportunitySummary(financialViability, competitionAnalysis.level),
        keyFindings: strategicOpportunities.slice(0, 5),
        risks: commercialRisks.slice(0, 8),
        recommendations,
        confidence: score > 75 ? 'high' : score > 55 ? 'medium' : 'low',
        metadata: {
          competitionLevel: competitionAnalysis.level,
          financialViability,
          marketPosition: commercialInfo.marketPosition,
          strategicFactors: strategicOpportunities.length
        }
      };
    } catch (error) {
      logger.error("Opportunity analysis failed", {
        analysisId: input.analysisId,
        error: error instanceof Error ? error.message : String(error)
      });

      return this.getFallbackResult(input.analysisId);
    }
  }

  private extractCommercialInfo(editalText: string) {
    const commercialKeywords = [
      'valor estimado', 'orçamento', 'preço', 'custo', 'valor global',
      'modalidade', 'pregão', 'concorrência', 'tomada de preços',
      'prazo de execução', 'vigência', 'entrega', 'execução'
    ];

    const info: Record<string, string> = {};

    // Extrair valor estimado
    const valueMatch = editalText.match(/valor\s+estimado[^0-9]*([0-9.,]+)/i);
    if (valueMatch) {
      info.estimatedValue = valueMatch[1];
    }

    // Extrair prazos
    const deadlineMatches = editalText.match(/prazo\s+de\s+(?:execução|entrega)[^0-9]*([0-9]+)\s*(?:dias|meses|mes|dia)/gi);
    if (deadlineMatches) {
      info.deadline = deadlineMatches[0];
    }

    // Extrair modalidade
    const modalidadeMatch = editalText.match(/modalidade[:\s]+([^\n]+)/i);
    if (modalidadeMatch) {
      info.modality = modalidadeMatch[1];
    }

    return info;
  }

  private analyzeCompetition(editalText: string, context?: AnalysisAgentInput['opportunityContext']) {
    // Verificar indícios de alta concorrência
    const competitionIndicators = [
      'concorrência', 'pregão', 'tomada de preços', 'licitação',
      'múltiplas empresas', 'diversos fornecedores', 'aberta'
    ];

    const highCompetitionKeywords = [
      'divulgação ampla', 'concorrência ampla', 'acesso livre',
      'qualquer empresa', 'sem restrição', 'aberta a todos'
    ];

    let competitionLevel: 'low' | 'medium' | 'high' = 'medium';
    const evidence: string[] = [];

    // Verificar texto do edital
    const text = editalText.toLowerCase();
    if (highCompetitionKeywords.some(keyword => text.includes(keyword))) {
      competitionLevel = 'high';
      evidence.push('Edital indica concorrência ampla');
    } else if (competitionIndicators.filter(indicator => text.includes(indicator)).length > 3) {
      competitionLevel = 'high';
      evidence.push('Múltiplos indícios de concorrência');
    } else if (context?.competitionLevel) {
      competitionLevel = context.competitionLevel;
    }

    // Verificar número de participantes (se disponível)
    if (text.includes('participantes') || text.includes('proponentes')) {
      competitionLevel = 'high';
      evidence.push('Menção a múltiplos participantes');
    }

    return { level: competitionLevel, evidence };
  }

  private assessFinancialViability(estimatedValue?: number, commercialInfo?: Record<string, string>, companyInfo?: AnalysisAgentInput['companyInfo']) {
    if (!estimatedValue) {
      return { viability: 'unknown', risk: 'high', reason: 'Valor não informado' };
    }

    // Escalas de viabilidade por valor
    let viability: 'high' | 'medium' | 'low' = 'medium';
    let risk: 'low' | 'medium' | 'high' = 'medium';
    let reason = '';

    if (estimatedValue > 1000000) { // > R$ 1 milhão
      viability = 'high';
      risk = 'low';
      reason = 'Alto valor, boa margem de lucro';
    } else if (estimatedValue > 500000) { // R$ 500k - R$ 1M
      viability = 'high';
      risk = 'medium';
      reason = 'Valor interessante, exige planejamento';
    } else if (estimatedValue > 200000) { // R$ 200k - R$ 500k
      viability = 'medium';
      risk = 'medium';
      reason = 'Valor moderado, análise de custo-benefício necessária';
    } else if (estimatedValue > 50000) { // R$ 50k - R$ 200k
      viability = 'medium';
      risk = 'high';
      reason = 'Baixo valor, alto custo de preparação';
    } else { // < R$ 50k
      viability = 'low';
      risk = 'high';
      reason = 'Valor muito baixo, inviável para empresa estruturada';
    }

    // Ajustar por prazos
    if (commercialInfo?.deadline) {
      const hasShortDeadline = commercialInfo.deadline.includes('15') || commercialInfo.deadline.includes('30');
      if (hasShortDeadline && viability === 'medium') {
        risk = 'high';
        reason += ', prazo curto aumenta risco';
      }
    }

    return { viability, risk, reason };
  }

  private identifyStrategicOpportunities(commercialInfo: Record<string, string>): string[] {
    const opportunities: string[] = [];

    // Novos clientes
    opportunities.push('Possibilidade de novo cliente público');

    // Repetição de negócio
    if (commercialInfo.estimatedValue && parseFloat(commercialInfo.estimatedValue.replace(/[.,]/g, '')) > 500000) {
      opportunities.push('Alto valor para repetição de negócio');
    }

    // Diversificação
    if (!commercialInfo.modality?.includes('serviço')) {
      opportunities.push('Oportunidade de diversificação de portfólio');
    }

    // Inovação
    if (commercialInfo.estimatedValue && parseFloat(commercialInfo.estimatedValue.replace(/[.,]/g, '')) > 1000000) {
      opportunities.push('Grande projeto pode gerar referência');
    }

    return opportunities;
  }

  private identifyCommercialRisks(commercialInfo: Record<string, string>, financialViability: { risk: string }): string[] {
    const risks: string[] = [];

    // Risco financeiro
    if (financialViability.risk === 'high') {
      risks.push('Baixa margem de lucro ou alto custo de preparação');
    }

    // Risco de prazos
    if (commercialInfo.deadline?.includes('15')) {
      risks.push('Prazo muito curto para preparação e entrega');
    }

    // Risco de modalidade
    if (commercialInfo.modality?.toLowerCase().includes('pregão')) {
      risks.push('Modalidade pregão exige agilidade na resposta');
    }

    // Risco de valor
    if (!commercialInfo.estimatedValue) {
      risks.push('Valor estimado não informado, dificulta precificação');
    }

    // Risco de execução
    if (commercialInfo.deadline?.match(/([0-9]+)\s*meses/)) {
      const months = parseInt(commercialInfo.deadline.match(/([0-9]+)/)?.[0] || '0');
      if (months > 24) {
        risks.push('Prazo de execução muito longo, aumenta risco de mudanças');
      }
    }

    return risks;
  }

  private generateCommercialRecommendations(
    financialViability: { viability: string; reason: string },
    commercialRisks: string[],
    strategicOpportunities: string[]
  ): string[] {
    const recommendations: string[] = [];

    // Baseado em viabilidade
    if (financialViability.viability === 'high') {
      recommendations.push('Avaliar participação prioritária - boa relação custo-benefício');
    } else if (financialViability.viability === 'medium') {
      recommendations.push('Analisar detalhadamente os custos operacionais antes de decidir');
    } else {
      recommendations.push('Considerar apenas se houver estratégia comercial clara');
    }

    // Baseado em riscos
    if (commercialRisks.some(risk => risk.includes('prazo'))) {
      recommendations.push('Montar equipe rápida de resposta e planejar prazos internos');
    }

    if (commercialRisks.some(risk => risk.includes('valor'))) {
      recommendations.push('Validar custos fixos e variáveis antes de precificar');
    }

    // Oportunidades estratégicas
    if (strategicOpportunities.length > 2) {
      recommendations.push('Oportunidade estratégica - pesar benefícios a longo prazo');
    }

    // Recomendações gerais
    recommendations.push('Pesquisar preços de mercado para itens principais');
    recommendations.push('Analisar histórico de licitações do órgão');

    return recommendations;
  }

  private calculateOpportunityScore(
    financialViability: { viability: string },
    competitionLevel: string,
    risksCount: number
  ): number {
    let score = 0;

    // Viabilidade financeira (50% do score)
    if (financialViability.viability === 'high') score += 50;
    else if (financialViability.viability === 'medium') score += 30;
    else score += 10;

    // Concorrência (30% do score)
    if (competitionLevel === 'low') score += 30;
    else if (competitionLevel === 'medium') score += 20;
    else score += 5;

    // Riscos (20% do score, subtraído)
    score -= Math.min(risksCount * 3, 20);

    return Math.max(0, Math.min(100, score));
  }

  private makeOpportunityDecision(score: number, financialViability: { viability: string }, risksCount: number): 'FAVORABLE' | 'CAUTION' | 'UNFAVORABLE' | 'NEEDS_REVIEW' {
    if (score >= 80 && financialViability.viability === 'high') return 'FAVORABLE';
    if (score >= 60) return 'CAUTION';
    if (risksCount >= 5 || score < 30) return 'UNFAVORABLE';
    return 'NEEDS_REVIEW';
  }

  private generateOpportunitySummary(financialViability: { viability: string; reason: string }, competitionLevel: string): string {
    if (financialViability.viability === 'high' && competitionLevel === 'low') {
      return `Oportunidade comercial excelente: ${financialViability.reason}. Concorrência moderada.`;
    }

    if (financialViability.viability === 'low') {
      return `Viabilidade comercial limitada: ${financialViability.reason}. Avalie custos operacionais.`;
    }

    return `Viabilidade comercial moderada: ${financialViability.reason}. Concorrência ${competitionLevel === 'high' ? 'alta' : 'moderada'}.`;
  }

  private getFallbackResult(analysisId: string): AnalysisAgentResult {
    return {
      agentName: this.name,
      score: 50,
      decision: 'NEEDS_REVIEW',
      summary: "Análise de oportunidade incompleta. Dados comerciais insuficientes.",
      keyFindings: ["Informações comerciais não estruturadas"],
      risks: ["Valor estimado não identificado"],
      recommendations: ["Processar novamente com extração completa de dados"],
      confidence: 'low'
    };
  }
}
