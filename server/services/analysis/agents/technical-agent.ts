/**
 * Agente de Análise Técnica
 * Responsável por avaliar aspectos técnicos, especificações e viabilidade operacional
 */

import { logger } from "@/server/infra/logging/logger";
import type { AnalysisAgent, AnalysisAgentInput, AnalysisAgentResult } from "./agent-interface";

export class TechnicalAgent implements AnalysisAgent {
  readonly name = "TechnicalAgent";
  readonly description = "Análise técnica de especificações, escopo e viabilidade operacional";
  readonly version = "1.0.0";

  private readonly TECHNICAL_WEIGHT = 0.15; // 15% na decisão final

  getWeight(): number {
    return this.TECHNICAL_WEIGHT;
  }

  canAnalyze(input: AnalysisAgentInput): boolean {
    return input.editalText.length > 300 && input.requirements.some(req => req.category === 'technical');
  }

  async analyze(input: AnalysisAgentInput): Promise<AnalysisAgentResult> {
    const startTime = Date.now();

    try {
      // Extrair e analisar especificações técnicas
      const technicalSpecs = this.extractTechnicalSpecifications(input.editalText);

      // Avaliar complexidade técnica
      const complexityAnalysis = this.assessTechnicalComplexity(technicalSpecs, input.requirements);

      // Identificar riscos técnicos
      const technicalRisks = this.identifyTechnicalRisks(technicalSpecs, complexityAnalysis);

      // Avaliar capacidade técnica da empresa
      const technicalCapacity = this.assessTechnicalCapacity(input.companyInfo, technicalSpecs);

      // Identificar necessidades de recursos
      const resourceRequirements = this.identifyResourceRequirements(technicalSpecs);

      // Gerar recomendações
      const recommendations = this.generateTechnicalRecommendations(
        complexityAnalysis,
        technicalRisks,
        technicalCapacity,
        resourceRequirements
      );

      // Calcular score técnico
      const score = this.calculateTechnicalScore(
        complexityAnalysis.score,
        technicalRisks.length,
        technicalCapacity.level
      );

      // Determinar decisão
      const decision = this.makeTechnicalDecision(score, technicalRisks.length, technicalCapacity.level);

      logger.info("Technical analysis completed", {
        analysisId: input.analysisId,
        score,
        decision,
        elapsedMs: Date.now() - startTime,
        specsCount: technicalSpecs.length
      });

      return {
        agentName: this.name,
        score,
        decision,
        summary: this.generateTechnicalSummary(complexityAnalysis.level, technicalCapacity.level),
        keyFindings: technicalSpecs.slice(0, 5),
        risks: technicalRisks.slice(0, 8),
        recommendations,
        confidence: score > 80 ? 'high' : score > 60 ? 'medium' : 'low',
        metadata: {
          complexityLevel: complexityAnalysis.level,
          capacityLevel: technicalCapacity.level,
          specsCount: technicalSpecs.length,
          risksCount: technicalRisks.length
        }
      };
    } catch (error) {
      logger.error("Technical analysis failed", {
        analysisId: input.analysisId,
        error: error instanceof Error ? error.message : String(error)
      });

      return this.getFallbackResult(input.analysisId);
    }
  }

  private extractTechnicalSpecifications(editalText: string) {
    const technicalKeywords = [
      'especificação', 'técnica', 'requisito técnico', 'desempenho',
      'qualidade', 'norma', 'padrão', 'certificação', 'ensaio',
      'teste', 'inspeção', 'aceite', 'garantia', 'manutenção',
      'instalação', 'treinamento', 'suporte técnico'
    ];

    const specs: string[] = [];

    // Extrair seção de especificações
    const especificacaoMatch = editalText.match(/(?:especificação|requisito técnico)[^#]*?(?=##|\n\n\n|$)/is);
    if (especificacaoMatch) {
      specs.push("Seção de especificações identificada");
      const especText = especificacaoMatch[0];

      // Extrair padrões e normas
      const normaMatches = especText.match(/ABNT|NBR|ISO|IEC|ASTM|EN[^#]*/gi);
      if (normaMatches) {
        specs.push(...normaMatches.slice(0, 3));
      }

      // Extrair requisitos de desempenho
      const desempenhoMatches = especText.match(/desempenho[^#]*/gi);
      if (desempenhoMatches) {
        specs.push(...desempenhoMatches.slice(0, 2));
      }
    }

    // Buscar termos técnicos no texto
    const text = editalText.toLowerCase();
    technicalKeywords.forEach(keyword => {
      if (text.includes(keyword) && !specs.some(spec => spec.toLowerCase().includes(keyword))) {
        specs.push(`Requisito de ${keyword}`);
      }
    });

    return specs;
  }

  private assessTechnicalComplexity(technicalSpecs: string[], requirements: AnalysisAgentInput['requirements']) {
    let complexityScore = 0;
    let complexityLevel: 'low' | 'medium' | 'high' = 'medium';

    // Número de especificações
    complexityScore += technicalSpecs.length * 2;

    // Requisitos técnicos
    const technicalReqs = requirements.filter(req => req.category === 'technical');
    complexityScore += technicalReqs.length * 3;

    // Complexidade por tipo de requisito
    technicalReqs.forEach(req => {
      const text = req.description.toLowerCase();
      if (text.includes('software') || text.includes('eletrônico')) {
        complexityScore += 5;
      }
      if (text.includes('engenharia') || text.includes('arquitetura')) {
        complexityScore += 4;
      }
      if (text.includes('manutenção') || text.includes('instalação')) {
        complexityScore += 3;
      }
    });

    // Normas e padrões aumentam complexidade
    const hasStandards = technicalSpecs.some(spec =>
      spec.includes('ABNT') || spec.includes('ISO') || spec.includes('NBR')
    );
    if (hasStandards) {
      complexityScore += 10;
    }

    // Determinar nível de complexidade
    if (complexityScore > 40) {
      complexityLevel = 'high';
    } else if (complexityScore > 20) {
      complexityLevel = 'medium';
    } else {
      complexityLevel = 'low';
    }

    return { score: complexityScore, level: complexityLevel };
  }

  private identifyTechnicalRisks(technicalSpecs: string[], complexityAnalysis: { score: number; level: string }): string[] {
    const risks: string[] = [];

    // Complexidade alta
    if (complexityAnalysis.level === 'high') {
      risks.push("Alta complexidade técnica exige equipe especializada");
    }

    // Especificações restritivas
    const hasRestrictiveSpecs = technicalSpecs.some(spec =>
      spec.toLowerCase().includes('exclusivo') ||
      spec.toLowerCase().includes('apenas') ||
      spec.toLowerCase().includes('obrigatório')
    );

    if (hasRestrictiveSpecs) {
      risks.push("Especificações restritivas podem limitar opções de fornecimento");
    }

    // Requisitos de qualidade
    const hasQualityReqs = technicalSpecs.some(spec =>
      spec.toLowerCase().includes('qualidade') ||
      spec.toLowerCase().includes('certificação') ||
      spec.toLowerCase().includes('ensaio')
    );

    if (hasQualityReqs) {
      risks.push("Requisitos de qualidade aumentam custo e tempo de entrega");
    }

    // Normas específicas
    const hasSpecificNorms = technicalSpecs.some(spec =>
      spec.includes('ABNT') || spec.includes('NBR') || spec.includes('ISO')
    );

    if (hasSpecificNorms) {
      risks.push("Conformidade com normas específicas exige certificação");
    }

    // Prazos técnicos
    if (technicalSpecs.some(spec => spec.toLowerCase().includes('entrega') || spec.toLowerCase().includes('prazo'))) {
      risks.push("Prazos técnicos podem ser insuficientes para testes e aceitação");
    }

    return risks;
  }

  private assessTechnicalCapacity(companyInfo?: AnalysisAgentInput['companyInfo'], technicalSpecs?: string[]) {
    let capacityLevel: 'high' | 'medium' | 'low' = 'medium';
    const capacityFactors: string[] = [];

    // Análise baseada na empresa
    if (!companyInfo) {
      capacityLevel = 'low';
      capacityFactors.push("Informações da empresa não disponíveis");
    } else {
      // Atividade principal
      if (companyInfo.primaryActivity) {
        const activity = companyInfo.primaryActivity.toLowerCase();
        if (activity.includes('tecnologia') || activity.includes('informática')) {
          capacityLevel = 'high';
          capacityFactors.push("Empresa de tecnologia com expertise relevante");
        } else if (activity.includes('engenharia') || activity.includes('construção')) {
          capacityLevel = 'high';
          capacityFactors.push("Empresa com experiência técnica relevante");
        }
      }

      // Situação cadastral
      if (companyInfo.registrationStatus === 'ATIVA') {
        capacityFactors.push("Empresa regularmente constituída");
      }
    }

    // Análise baseada nas especificações
    if (technicalSpecs && technicalSpecs.length > 5) {
      if (capacityLevel === 'high') {
        capacityFactors.push("Especificações complexes mas alinhadas ao perfil");
      } else {
        capacityLevel = 'medium';
        capacityFactors.push("Especificações complexas exigem capacitação adicional");
      }
    }

    return { level: capacityLevel, factors: capacityFactors };
  }

  private identifyResourceRequirements(technicalSpecs: string[]): string[] {
    const resources: string[] = [];

    // Recursos humanos
    if (technicalSpecs.some(spec => spec.toLowerCase().includes('engenheiro') || spec.toLowerCase().includes('especialista'))) {
      resources.push("Equipe técnica especializada");
    }

    // Infraestrutura
    if (technicalSpecs.some(spec => spec.toLowerCase().includes('laboratório') || spec.toLowerCase().includes('equipamento'))) {
      resources.push("Infraestrutura de testes e equipamentos");
    }

    // Treinamento
    if (technicalSpecs.some(spec => spec.toLowerCase().includes('treinamento'))) {
      resources.push("Programa de capacitação da equipe");
    }

    // Suporte
    if (technicalSpecs.some(spec => spec.toLowerCase().includes('suporte') || spec.toLowerCase().includes('manutenção'))) {
      resources.push("Equipe de suporte técnico pós-venda");
    }

    // Certificações
    if (technicalSpecs.some(spec => spec.toLowerCase().includes('certificação'))) {
      resources.push("Certificações técnicas atualizadas");
    }

    return resources;
  }

  private generateTechnicalRecommendations(
    complexityAnalysis: { level: string },
    technicalRisks: string[],
    technicalCapacity: { level: string; factors: string[] },
    resourceRequirements: string[]
  ): string[] {
    const recommendations: string[] = [];

    // Baseado em complexidade
    if (complexityAnalysis.level === 'high') {
      recommendations.push("Montar equipe técnica multidisciplinar para análise detalhada");
    }

    // Baseado em riscos
    if (technicalRisks.some(risk => risk.includes('específicas'))) {
      recommendations.push("Validar conformidade com normas e padrões exigidos");
    }

    if (technicalRisks.some(risk => risk.includes('qualidade'))) {
      recommendations.push("Implementar plano de garantia de qualidade durante execução");
    }

    // Baseado em capacidade
    if (technicalCapacity.level === 'low') {
      recommendations.push("Buscar parcerias técnicas para atender requisitos específicos");
    } else if (technicalCapacity.level === 'medium') {
      recommendations.push("Capacitar equipe técnica conforme necessidades do projeto");
    }

    // Baseado em recursos
    if (resourceRequirements.length > 3) {
      recommendations.push("Planejamento detalhado de recursos necessários");
    }

    recommendations.push("Realizar análise de viabilidade técnica prévia");
    recommendations.push("Estabelecer cronograma técnico realista com marcos de entrega");

    return recommendations;
  }

  private calculateTechnicalScore(
    complexityScore: number,
    risksCount: number,
    capacityLevel: string
  ): number {
    let score = 100;

    // Complexidade reduz score
    score -= complexityScore * 0.8;

    // Riscos reduzem score
    score -= risksCount * 5;

    // Capacidade afeta score
    if (capacityLevel === 'high') {
      score += 10;
    } else if (capacityLevel === 'low') {
      score -= 15;
    }

    return Math.max(0, Math.min(100, Math.round(score)));
  }

  private makeTechnicalDecision(score: number, risksCount: number, capacityLevel: string): 'FAVORABLE' | 'CAUTION' | 'UNFAVORABLE' | 'NEEDS_REVIEW' {
    if (score >= 85 && capacityLevel === 'high') return 'FAVORABLE';
    if (score >= 65) return 'CAUTION';
    if (risksCount >= 6 || score < 40) return 'UNFAVORABLE';
    return 'NEEDS_REVIEW';
  }

  private generateTechnicalSummary(complexityLevel: string, capacityLevel: string): string {
    if (complexityLevel === 'low' && capacityLevel === 'high') {
      return "Especificações técnicas simples e capacidade comprovada para execução.";
    }

    if (complexityLevel === 'high' && capacityLevel === 'low') {
      return "Alta complexidade técnica com capacidade limitada. Risco significativo.";
    }

    return `Complexidade técnica ${complexityLevel} com capacidade ${capacityLevel}. Análise detalhada recomendada.`;
  }

  private getFallbackResult(analysisId: string): AnalysisAgentResult {
    return {
      agentName: this.name,
      score: 50,
      decision: 'NEEDS_REVIEW',
      summary: "Análise técnica incompleta. Especificações não estruturadas.",
      keyFindings: ["Dados técnicos insuficientes"],
      risks: ["Requisitos técnicos não identificados"],
      recommendations: ["Processar novamente com extração completa de especificações"],
      confidence: 'low'
    };
  }
}