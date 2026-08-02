/**
 * Agente de Extração e Análise de Requisitos
 * Responsável por identificar, categorizar e avaliar exigências do edital
 */

import { logger } from "@/server/infra/logging/logger";
import type { AnalysisAgent, AnalysisAgentInput, AnalysisAgentResult } from "./agent-interface";

export class RequirementAgent implements AnalysisAgent {
  readonly name = "RequirementAgent";
  readonly description = "Extração e análise de requisitos de habilitação e técnicos";
  readonly version = "1.0.0";

  private readonly REQUIRED_WEIGHT = 0.25; // 25% na decisão final

  getWeight(): number {
    return this.REQUIRED_WEIGHT;
  }

  canAnalyze(input: AnalysisAgentInput): boolean {
    return input.requirements.length > 0 && input.editalText.length > 100;
  }

  async analyze(input: AnalysisAgentInput): Promise<AnalysisAgentResult> {
    const startTime = Date.now();

    try {
      // Extrair requisitos críticos do texto do edital
      const criticalRequirements = this.extractCriticalRequirements(input.editalText, input.requirements);

      // Agrupar por categoria e avaliar complexidade
      const requirementsByCategory = this.groupRequirementsByCategory(input.requirements);
      const complexityScore = this.calculateRequirementsComplexity(requirementsByCategory);

      // Identificar riscos documentais
      const documentRisks = this.identifyDocumentRisks(requirementsByCategory, input.companyInfo);

      // Gerar recomendações
      const recommendations = this.generateRecommendations(criticalRequirements, documentRisks);

      // Calcular score geral (0-100)
      const score = this.calculateRequirementScore(complexityScore, documentRisks.length, criticalRequirements.length);

      // Determinar decisão
      const decision = this.makeRequirementDecision(score, documentRisks.length);

      logger.info("Requirement analysis completed", {
        analysisId: input.analysisId,
        score,
        decision,
        elapsedMs: Date.now() - startTime,
        requirementsCount: input.requirements.length
      });

      return {
        agentName: this.name,
        score,
        decision,
        summary: this.generateSummary(complexityScore, documentRisks.length),
        keyFindings: criticalRequirements.slice(0, 5),
        risks: documentRisks.slice(0, 8),
        recommendations,
        confidence: score > 80 ? 'high' : score > 60 ? 'medium' : 'low',
        metadata: {
          requirementsByCategory,
          complexityScore,
          documentRisksCount: documentRisks.length,
          criticalRequirementsCount: criticalRequirements.length
        }
      };
    } catch (error) {
      logger.error("Requirement analysis failed", {
        analysisId: input.analysisId,
        error: error instanceof Error ? error.message : String(error)
      });

      // Fallback para análise conservadora
      return this.getFallbackResult(input.analysisId);
    }
  }

  private extractCriticalRequirements(editalText: string, requirements: AnalysisAgentInput['requirements']): string[] {
    const criticalKeywords = [
      'capital social mínimo', 'patrimônio líquido mínimo', 'experiência mínima',
      'qualificação técnica', 'certificação obrigatória', 'registro profissional',
      'CREA', 'CAU', 'ISO', 'homologação prévia', 'amostra física',
      'instalação', 'treinamento', 'assistência técnica', 'garantia'
    ];

    const critical: string[] = [];

    // Verificar requisitos críticos pelo título/descrição
    for (const req of requirements) {
      const searchText = `${req.title} ${req.description}`.toLowerCase();

      if (criticalKeywords.some(keyword => searchText.includes(keyword.toLowerCase()))) {
        critical.push(`${req.title} (${req.category})`);
      }
    }

    // Buscar termos críticos no texto do edital
    const textMatches = criticalKeywords.filter(keyword =>
      editalText.toLowerCase().includes(keyword.toLowerCase())
    );

    return [...new Set([...critical, ...textMatches.slice(0, 3)])];
  }

  private groupRequirementsByCategory(requirements: AnalysisAgentInput['requirements']) {
    const grouped = {
      fiscal: [] as string[],
      technical: [] as string[],
      economic: [] as string[],
      legal: [] as string[],
      other: [] as string[]
    };

    requirements.forEach(req => {
      if (grouped[req.category]) {
        grouped[req.category].push(req.title);
      }
    });

    return grouped;
  }

  private calculateRequirementsComplexity(grouped: Record<string, string[]>): number {
    let complexity = 0;

    // Cada categoria aumenta complexidade
    Object.keys(grouped).forEach(category => {
      const count = grouped[category].length;
      if (count > 0) {
        complexity += count * (category === 'technical' ? 1.5 : 1);
      }
    });

    // Requisitos obrigatórios aumentam complexidade
    const requiredCount = grouped.fiscal.length + grouped.technical.length + grouped.legal.length;
    complexity += requiredCount * 0.5;

    return Math.min(complexity, 100);
  }

  private identifyDocumentRisks(
    grouped: Record<string, string[]>,
    companyInfo?: AnalysisAgentInput['companyInfo']
  ): string[] {
    const risks: string[] = [];

    // Verificar se empresa tem CNPJ informado
    if (!companyInfo?.cnpj) {
      risks.push("CNPJ não informado na análise");
    }

    // Riscos por categoria
    if (grouped.fiscal.length > 5) {
      risks.push("Múltiplos requisitos fiscais podem causar atraso");
    }

    if (grouped.technical.length > 8) {
      risks.push("Alta complexidade técnica exige equipe especializada");
    }

    if (grouped.legal.some(req => req.includes('CREA') || req.includes('CAU'))) {
      risks.push("Registro profissional obrigatório pode demorar");
    }

    // Riscos de certificação
    const hasCertifications = grouped.technical.some(req =>
      req.includes('ISO') || req.includes('homologação') || req.includes('certificação')
    );
    if (hasCertifications) {
      risks.push("Certificações podem exigir tempo de obtenção");
    }

    return risks;
  }

  private generateRecommendations(criticalRequirements: string[], risks: string[]): string[] {
    const recommendations: string[] = [];

    // Recomendações baseadas em requisitos críticos
    if (criticalRequirements.length > 3) {
      recommendations.push("Priorizar análise de requisitos críticos com equipe técnica");
    }

    // Recomendações baseadas em riscos
    if (risks.some(risk => risk.includes('CNPJ'))) {
      recommendations.push("Validar cadastro completo da empresa antes do envio");
    }

    if (risks.some(risk => risk.includes('certificação') || risk.includes('registro'))) {
      recommendations.push("Verificar validade de certificações e registros profissionais");
    }

    // Recomendações gerais
    recommendations.push("Montar checklist com responsável por cada exigência");
    recommendations.push("Validar prazos de validade de documentos críticos");

    return recommendations;
  }

  private calculateRequirementScore(complexity: number, risksCount: number, criticalCount: number): number {
    // Score base = 100 - complexidade
    let score = Math.max(0, 100 - complexity);

    // Riscos reduzem score
    score -= risksCount * 5;

    // Requisitos críticos aumentam score se forem positivos
    if (criticalCount > 0 && criticalCount < 5) {
      score += 10;
    } else if (criticalCount >= 5) {
      score -= criticalCount * 2; // Muitos requisitos críticos é negativo
    }

    return Math.max(0, Math.min(100, Math.round(score)));
  }

  private makeRequirementDecision(score: number, risksCount: number): 'FAVORABLE' | 'CAUTION' | 'UNFAVORABLE' | 'NEEDS_REVIEW' {
    if (score >= 80) return 'FAVORABLE';
    if (score >= 60) return 'CAUTION';
    if (risksCount >= 5) return 'UNFAVORABLE';
    return 'NEEDS_REVIEW';
  }

  private generateSummary(complexity: number, risksCount: number): string {
    if (complexity < 30 && risksCount === 0) {
      return "Requisitos de habilitação são padrão e sem riscos críticos identificados.";
    }

    if (complexity > 70) {
      return "Complexidade alta nos requisitos de habilitação exige atenção especial.";
    }

    return `Identificados ${risksCount} riscos documentais que exigem atenção antes da participação.`;
  }

  private getFallbackResult(analysisId: string): AnalysisAgentResult {
    return {
      agentName: this.name,
      score: 50,
      decision: 'NEEDS_REVIEW',
      summary: "Análise de requisitos incompleta. Revisão manual necessária.",
      keyFindings: ["Dados insuficientes para análise automática"],
      risks: ["Requisitos não estruturados"],
      recommendations: ["Processar edital novamente com extração completa"],
      confidence: 'low'
    };
  }
}