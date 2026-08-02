/**
 * Juiz Decisório - Agrega resultados dos 5 agentes e toma decisão final
 * Responsável por ponderar contribuições e gerar decisão estratégica
 */

import { logger } from "@/server/infra/logging/logger";
import type {
  AnalysisAgentResult,
  DecisionJudgeInput,
  DecisionJudgeResult
} from "./agent-interface";

export class DecisionJudge {
  private readonly AGENT_WEIGHTS = {
    RequirementAgent: 0.25,    // 25% - Requisitos de habilitação
    OpportunityAgent: 0.30,   // 30% - Viabilidade comercial
    ComplianceAgent: 0.20,    // 20% - Regularidades legais
    TechnicalAgent: 0.15,     // 15% - Capacidade técnica
    CommercialAgent: 0.10     // 10% - Viabilidade econômica
  };

  /**
   * Tomar decisão final baseada nas análises dos agentes
   */
  async decide(input: DecisionJudgeInput): Promise<DecisionJudgeResult> {
    const startTime = Date.now();

    try {
      // Validar e normalizar resultados
      const normalizedResults = this.normalizeResults(input.results);

      // Ponderar contribuições
      const weightedScores = this.calculateWeightedScores(normalizedResults);

      // Identificar fatores críticos
      const criticalFactors = this.identifyCriticalFactors(normalizedResults);

      // Gerar decisão final
      const finalDecision = this.generateFinalDecision(weightedScores, criticalFactors, input.context);

      // Gerar justificativa
      const reasoning = this.generateReasoning(normalizedResults, weightedScores, criticalFactors);

      // Identificar ações recomendadas
      const nextActions = this.generateNextActions(normalizedResults, finalDecision);

      // Consolidar riscos críticos
      const criticalRisks = this.consolidateCriticalRisks(normalizedResults);

      // Identificar oportunidades
      const opportunities = this.identifyOpportunities(normalizedResults);

      logger.info("Decision completed", {
        analysisId: input.context.analysisId,
        finalDecision,
        confidence: finalDecision.confidence,
        elapsedMs: Date.now() - startTime
      });

      return {
        finalDecision: finalDecision.decision,
        confidence: finalDecision.confidence,
        reasoning,
        agentContributions: weightedScores,
        nextActions,
        criticalRisks,
        opportunities
      };
    } catch (error) {
      logger.error("Decision failed", {
        analysisId: input.context.analysisId,
        error: error instanceof Error ? error.message : String(error)
      });

      // Fallback para decisão conservadora
      return this.getFallbackDecision(input.context.analysisId);
    }
  }

  private normalizeResults(results: AnalysisAgentResult[]) {
    return results.map(result => ({
      ...result,
      // Normalizar scores para escala 0-100
      normalizedScore: Math.max(0, Math.min(100, result.score)),
      // Normalizar decisões para enumeração
      normalizedDecision: this.normalizeDecision(result.decision)
    }));
  }

  private normalizeDecision(decision: string): 'FAVORABLE' | 'CAUTION' | 'UNFAVORABLE' | 'NEEDS_REVIEW' {
    const mapping: Record<string, 'FAVORABLE' | 'CAUTION' | 'UNFAVORABLE' | 'NEEDS_REVIEW'> = {
      'FAVORABLE': 'FAVORABLE',
      'CAUTION': 'CAUTION',
      'UNFAVORABLE': 'UNFAVORABLE',
      'NEEDS_REVIEW': 'NEEDS_REVIEW',
      // Mapeamentos legados
      'PARTICIPAR': 'FAVORABLE',
      'PARTICIPAR_COM_ATENCAO': 'CAUTION',
      'NAO_PARTICIPAR': 'UNFAVORABLE',
      'ANALISE_INSUFICIENTE': 'NEEDS_REVIEW'
    };

    return mapping[decision] || 'NEEDS_REVIEW';
  }

  private calculateWeightedScores(results: Array<AnalysisAgentResult & { normalizedScore: number; normalizedDecision: string }>) {
    return results.map(result => {
      const weight = this.AGENT_WEIGHTS[result.agentName as keyof typeof this.AGENT_WEIGHTS] || 0.2;
      const weightedScore = result.normalizedScore * weight;
      const influence = this.calculateInfluence(result, weight);

      return {
        agentName: result.agentName,
        score: result.normalizedScore,
        decision: result.normalizedDecision,
        weight,
        weightedScore,
        influence
      };
    });
  }

  private calculateInfluence(result: AnalysisAgentResult, weight: number): number {
    let influence = weight * 100;

    // Aumentar influência se agente tem alta confiança
    if (result.confidence === 'high') {
      influence *= 1.2;
    } else if (result.confidence === 'low') {
      influence *= 0.8;
    }

    // Aumentar influência se agente identificou muitos riscos
    if (result.risks.length > 5) {
      influence *= 1.1;
    }

    // Aumentar influência se agente tem decisão forte
    if (result.decision === 'FAVORABLE' || result.decision === 'UNFAVORABLE') {
      influence *= 1.15;
    }

    return Math.min(100, Math.max(0, influence));
  }

  private identifyCriticalFactors(results: Array<AnalysisAgentResult & { normalizedScore: number }>) {
    const criticalFactors: string[] = [];

    // Identificar agentes com scores extremos
    results.forEach(result => {
      if (result.normalizedScore >= 90) {
        criticalFactors.push(`${result.agentName}: Excelente performance (${result.normalizedScore}pts)`);
      } else if (result.normalizedScore <= 30) {
        criticalFactors.push(`${result.agentName}: Risco significativo (${result.normalizedScore}pts)`);
      }
    });

    // Identificar riscos críticos múltiplos agentes
    const allRisks = results.flatMap(r => r.risks);
    const criticalRisks = allRisks.filter(risk =>
      allRisks.filter(r => r === risk).length >= 2
    );

    criticalRisks.forEach(risk => {
      if (!criticalFactors.some(f => f.includes(risk))) {
        criticalFactors.push(`Risco crítico: ${risk}`);
      }
    });

    return criticalFactors;
  }

  private generateFinalDecision(
    weightedScores: Array<{ agentName: string; weightedScore: number; decision: string }>,
    criticalFactors: string[],
    context: DecisionJudgeInput['context']
  ) {
    // Calcular score ponderado total
    const totalWeightedScore = weightedScores.reduce((sum, agent) => sum + agent.weightedScore, 0);
    const maxPossibleScore = Object.values(this.AGENT_WEIGHTS).reduce((sum, weight) => sum + weight, 0) * 100;

    const normalizedTotalScore = (totalWeightedScore / maxPossibleScore) * 100;

    // Determinar decisão baseada no score ponderado
    let decision: 'PARTICIPAR' | 'PARTICIPAR_COM_ATENCAO' | 'NAO_PARTICIPAR' | 'PEDIR_ESCLARECIMENTO' | 'IMPUGNAR' | 'ANALISE_INSUFICIENTE';
    let confidence: 'high' | 'medium' | 'low';

    // Fator de tolerância do usuário
    const toleranceFactor = context.userRiskTolerance === 'aggressive' ? 1.1 :
                           context.userRiskTolerance === 'conservative' ? 0.9 : 1.0;

    const adjustedScore = normalizedTotalScore * toleranceFactor;

    // Lógica de decisão
    if (adjustedScore >= 80) {
      decision = 'PARTICIPAR';
      confidence = 'high';
    } else if (adjustedScore >= 65) {
      decision = 'PARTICIPAR_COM_ATENCAO';
      confidence = 'medium';
    } else if (adjustedScore >= 40) {
      // Verificar se há agentes com decisões favoráveis fortes
      const hasStrongFavorable = weightedScores.some(agent =>
        agent.decision === 'FAVORABLE' && agent.weightedScore > 20
      );

      if (hasStrongFavorable) {
        decision = 'PEDIR_ESCLARECIMENTO';
        confidence = 'medium';
      } else {
        decision = 'NAO_PARTICIPAR';
        confidence = 'medium';
      }
    } else {
      // Scores muito baixos
      const hasCriticalCompliance = weightedScores.some(agent =>
        agent.agentName === 'ComplianceAgent' && agent.decision === 'UNFAVORABLE'
      );

      if (hasCriticalCompliance) {
        decision = 'NAO_PARTICIPAR';
        confidence = 'high';
      } else {
        decision = 'IMPUGNAR';
        confidence = 'low';
      }
    }

    // Ajustar com base em fatores críticos
    if (criticalFactors.some(factor => factor.includes('Risco crítico'))) {
      if (decision === 'PARTICIPAR') {
        decision = 'PARTICIPAR_COM_ATENCAO';
      } else if (decision === 'PARTICIPAR_COM_ATENCAO') {
        decision = 'PEDIR_ESCLARECIMENTO';
      }
    }

    return { decision, confidence, score: adjustedScore };
  }

  private generateReasoning(
    results: Array<AnalysisAgentResult & { normalizedScore: number }>,
    weightedScores: Array<{ agentName: string; influence: number }>,
    criticalFactors: string[]
  ): string {
    const reasoningParts: string[] = [];

    // Introdução
    reasoningParts.push("Análise multiagente concluída com base em 5 dimensões críticas:");

    // Análise por agente
    results.forEach(result => {
      const weight = this.AGENT_WEIGHTS[result.agentName as keyof typeof this.AGENT_WEIGHTS] || 0.2;
      reasoningParts.push(`• ${result.agentName} (${(weight * 100).toFixed(0)}%): ${result.decision} (${result.score}pts)`);
    });

    // Fatores críticos
    if (criticalFactors.length > 0) {
      reasoningParts.push("\nFatores críticos identificados:");
      criticalFactors.slice(0, 3).forEach(factor => {
        reasoningParts.push(`  - ${factor}`);
      });
    }

    // Conclusão
    const favorableCount = results.filter(r => r.decision === 'FAVORABLE').length;
    const unfavorableCount = results.filter(r => r.decision === 'UNFAVORABLE').length;

    if (favorableCount >= 4) {
      reasoningParts.push("\nConclusão: Análise majoritariamente favorável com pontos de atenção gerenciáveis.");
    } else if (favorableCount >= 2) {
      reasoningParts.push("\nConclusão: Análise equilibrada com riscos controláveis que exigem atenção.");
    } else {
      reasoningParts.push("\nConclusão: Análise indica riscos significativos que recomendam cautela.");
    }

    return reasoningParts.join('\n');
  }

  private generateNextActions(results: AnalysisAgentResult[], finalDecision: { decision: string; confidence: string }): string[] {
    const actions: string[] = [];

    // Ações baseadas na decisão final
    switch (finalDecision.decision) {
      case 'PARTICIPAR':
        actions.push("Montar equipe de resposta rápida");
        actions.push("Preparar documentos de habilitação");
        actions.push("Definir estratégia de precificação");
        break;

      case 'PARTICIPAR_COM_ATENCAO':
        actions.push("Implementar plano de mitigação de riscos");
        actions.push("Estabelecer checkpoints de qualidade");
        actions.push("Monitorar concorrência ativamente");
        break;

      case 'PEDIR_ESCLARECIMENTO':
        actions.push("Preparar questionamentos técnicos e comerciais");
        actions.push("Solicitar esclarecimentos ao órgão licitante");
        actions.push("Aguardar resposta antes de decisão final");
        break;

      case 'IMPUGNAR':
        actions.push("Consultar departamento jurídico");
        actions.push("Preparar manifestação de impugnação");
        actions.push("Documentar irregularidades identificadas");
        break;

      case 'NAO_PARTICIPAR':
        actions.push("Arquivar oportunidade com registro de motivos");
        actions.push("Monitorar licitação para aprendizado");
        actions.push("Buscar oportunidades alternativas no mesmo órgão");
        break;

      case 'ANALISE_INSUFICIENTE':
        actions.push("Coletar mais informações do edital");
        actions.push("Solicitar documentos complementares");
        actions.push("Reavaliar quando houver mais dados");
        break;
    }

    // Ações gerais baseadas em riscos identificados
    const allRisks = results.flatMap(r => r.risks);
    if (allRisks.some(risk => risk.includes('documental'))) {
      actions.push("Implementar checklist documental com responsáveis");
    }

    if (allRisks.some(risk => risk.includes('técnico'))) {
      actions.push("Validar capacidade técnica da equipe executora");
    }

    if (allRisks.some(risk => risk.includes('comercial'))) {
      actions.push("Confirmar viabilidade econômica detalhada");
    }

    return [...new Set(actions)].slice(0, 8); // Remover duplicatas e limitar
  }

  private consolidateCriticalRisks(results: AnalysisAgentResult[]): string[] {
    const riskCounts: Record<string, number> = {};

    // Contar ocorrências de cada risco
    results.forEach(result => {
      result.risks.forEach(risk => {
        riskCounts[risk] = (riskCounts[risk] || 0) + 1;
      });
    });

    // Identificar riscos críticos (aparecem em múltiplos agentes)
    return Object.entries(riskCounts)
      .filter(([, count]) => count >= 2)
      .sort(([, a], [, b]) => b - a)
      .slice(0, 5)
      .map(([risk]) => risk);
  }

  private identifyOpportunities(results: AnalysisAgentResult[]): string[] {
    const opportunities: string[] = [];

    // Oportunidades identificadas pelos agentes
    results.forEach(result => {
      if (result.keyFindings) {
        result.keyFindings.forEach(finding => {
          if (finding.toLowerCase().includes('oportunidade') ||
              finding.toLowerCase().includes('estratégico') ||
              finding.toLowerCase().includes('mercado')) {
            opportunities.push(finding);
          }
        });
      }
    });

    // Oportunidades gerais
    if (results.some(r => r.agentName === 'OpportunityAgent' && r.score > 70)) {
      opportunities.push("Mercado com boa relação custo-benefício");
    }

    if (results.some(r => r.agentName === 'CommercialAgent' && r.score > 75)) {
      opportunities.push("Margem de lucro atrativa para o porte da empresa");
    }

    return [...new Set(opportunities)].slice(0, 5);
  }

  private getFallbackDecision(analysisId: string): DecisionJudgeResult {
    logger.warn("Using fallback decision for analysis", { analysisId });

    return {
      finalDecision: 'ANALISE_INSUFICIENTE',
      confidence: 'low',
      reasoning: "Análise incompleta. Revisão manual necessária.",
      agentContributions: [],
      nextActions: ["Reprocessar análise com dados completos"],
      criticalRisks: ["Dados insuficientes para decisão automática"],
      opportunities: []
    };
  }
}