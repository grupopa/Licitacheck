/**
 * Serviço de Orquestração de Análise Multiagente
 * Integra o orchestrator com o sistema de análise existente
 */

import { logger } from "@/server/infra/logging/logger";
import { prisma } from "@/server/infra/database/db";
import type { OpportunityAssessment, Prisma } from "@prisma/client";
import { AnalysisOrchestrator, type AnalysisWorkflowConfig, type AnalysisWorkflowResult } from "./agents/analysis-orchestrator";
import type { AnalysisAgentInput, AnalysisAgentResult } from "./agents/agent-interface";

export interface MultiAgentAnalysisRequest {
  analysisId: string;
  config?: AnalysisWorkflowConfig;
  context?: {
    userRiskTolerance?: 'conservative' | 'moderate' | 'aggressive';
    priority?: 'low' | 'medium' | 'high';
  };
}

export interface MultiAgentAnalysisResponse {
  success: boolean;
  result?: AnalysisWorkflowResult;
  error?: string;
  analysisUpdated: boolean;
}

type AnalysisWithDetails = Prisma.AnalysisGetPayload<{
  include: {
    uploadedDocuments: {
      select: {
        id: true;
        extractedText: true;
        originalName: true;
      };
    };
    extractedRequirements: {
      select: {
        id: true;
        title: true;
        description: true;
        category: true;
        isRequired: true;
        sourceExcerpt: true;
      };
    };
    opportunityAssessment: true;
    companyCheck: true;
  };
}>;

export class MultiAgentAnalysisService {
  private orchestrator: AnalysisOrchestrator;

  constructor(config?: AnalysisWorkflowConfig) {
    this.orchestrator = new AnalysisOrchestrator(config);
  }

  /**
   * Executar análise completa com todos os agentes
   */
  async executeFullAnalysis(request: MultiAgentAnalysisRequest): Promise<MultiAgentAnalysisResponse> {
    try {
      // Buscar dados da análise
      const analysis = await this.getAnalysisWithDetails(request.analysisId);
      if (!analysis) {
        return {
          success: false,
          error: "Análise não encontrada",
          analysisUpdated: false
        };
      }

      // Preparar input para os agentes
      const agentInput = await this.prepareAgentInput(analysis);

      // Executar análise
      const result = await this.orchestrator.executeAnalysis(
        request.analysisId,
        agentInput,
        request.context
      );

      // Salvar resultados no banco de dados
      await this.saveAnalysisResults(request.analysisId, result);

      return {
        success: true,
        result,
        analysisUpdated: true
      };
    } catch (error) {
      logger.error("Full analysis execution failed", {
        analysisId: request.analysisId,
        error: error instanceof Error ? error.message : String(error)
      });

      return {
        success: false,
        error: error instanceof Error ? error.message : String(error),
        analysisUpdated: false
      };
    }
  }

  /**
   * Executar análise incremental
   */
  async executeIncrementalAnalysis(
    request: MultiAgentAnalysisRequest,
    previousResults?: AnalysisAgentResult[]
  ): Promise<MultiAgentAnalysisResponse> {
    try {
      const analysis = await this.getAnalysisWithDetails(request.analysisId);
      if (!analysis) {
        return {
          success: false,
          error: "Análise não encontrada",
          analysisUpdated: false
        };
      }

      const agentInput = await this.prepareAgentInput(analysis);

      const result = await this.orchestrator.executeIncrementalAnalysis(
        request.analysisId,
        agentInput,
        previousResults || [],
        {
          newRequirements: this.hasNewRequirements(analysis),
          marketChanged: this.hasMarketChanged(analysis),
          riskProfileChanged: this.hasRiskProfileChanged(analysis)
        }
      );

      await this.saveAnalysisResults(request.analysisId, result);

      return {
        success: true,
        result,
        analysisUpdated: true
      };
    } catch (error) {
      logger.error("Incremental analysis failed", {
        analysisId: request.analysisId,
        error: error instanceof Error ? error.message : String(error)
      });

      return {
        success: false,
        error: error instanceof Error ? error.message : String(error),
        analysisUpdated: false
      };
    }
  }

  /**
   * Obter status da análise
   */
  async getAnalysisStatus(analysisId: string): Promise<{
    isRunning: boolean;
    progress: number;
    currentAgent?: string;
    estimatedTimeRemaining?: number;
    errors: string[];
  }> {
    return this.orchestrator.getExecutionStatus(analysisId);
  }

  /**
   * Cancelar análise em andamento
   */
  async cancelAnalysis(analysisId: string): Promise<boolean> {
    try {
      const success = await this.orchestrator.cancelExecution(analysisId);

      if (success) {
        // Atualizar status da análise no banco
        await prisma.analysis.update({
          where: { id: analysisId },
          data: { status: 'PENDING_REVIEW' }
        });
      }

      return success;
    } catch (error) {
      logger.error("Failed to cancel analysis", {
        analysisId,
        error: error instanceof Error ? error.message : String(error)
      });
      return false;
    }
  }

  /**
  * Gerar síntese consolidada dos resultados dos agentes
   */
  async generateConsolidatedReport(analysisId: string): Promise<{
    summary: string;
    decision: string;
    recommendations: string[];
    risks: string[];
    opportunities: string[];
    agentContributions: Array<{
      agentName: string;
      score: number;
      decision: string;
      influence: number;
    }>;
  }> {
    // Buscar resultados da análise
    const analysis = await prisma.analysis.findUnique({
      where: { id: analysisId },
      include: {
        opportunityAssessment: true,
        analysisSnapshots: {
          orderBy: { createdAt: 'desc' },
          take: 1
        }
      }
    });

    if (!analysis) {
      throw new Error("Análise não encontrada");
    }

    // Se já houver decisão do opportunity assessment, usá-la como base
    if (analysis.opportunityAssessment?.executiveStatus) {
      return {
        summary: analysis.opportunityAssessment.commercialRecommendation || "Análise concluída",
        decision: analysis.opportunityAssessment.executiveStatus,
        recommendations: this.extractRecommendations(analysis.opportunityAssessment),
        risks: this.extractRisks(analysis.opportunityAssessment),
        opportunities: this.extractOpportunities(analysis.opportunityAssessment),
        agentContributions: [] // Preencher com dados históricos se disponíveis
      };
    }

    // Caso contrário, gerar síntese baseada nos dados disponíveis
    return {
      summary: "Análise em andamento. Aguardando resultados dos agentes.",
      decision: "ANALISE_EM_ANDAMENTO",
      recommendations: ["Aguardar conclusão da análise automática"],
      risks: ["Sistema em processamento"],
      opportunities: [],
      agentContributions: []
    };
  }

  private async getAnalysisWithDetails(analysisId: string): Promise<AnalysisWithDetails | null> {
    return prisma.analysis.findUnique({
      where: { id: analysisId },
      include: {
        uploadedDocuments: {
          where: {
            bucket: 'EDITAL',
            category: 'EDITAL'
          },
          select: {
            id: true,
            extractedText: true,
            originalName: true
          }
        },
        extractedRequirements: {
          select: {
            id: true,
            title: true,
            description: true,
            category: true,
            isRequired: true,
            sourceExcerpt: true
          }
        },
        opportunityAssessment: true,
        companyCheck: true
      }
    });
  }

  private async prepareAgentInput(analysis: AnalysisWithDetails): Promise<AnalysisAgentInput> {
    // Combinar textos dos documentos
    const editalText = analysis.uploadedDocuments
      .map(doc => doc.extractedText || '')
      .join('\n\n')
      .trim();

    // Preparar requisitos
    const requirements = analysis.extractedRequirements.map(req => ({
      id: req.id,
      title: req.title,
      description: req.description,
      category: req.category.toLowerCase() as 'fiscal' | 'technical' | 'economic' | 'legal' | 'other',
      isRequired: req.isRequired,
      sourceExcerpt: req.sourceExcerpt ?? undefined
    }));

    // Obter informações da empresa (se for análise de concorrente)
    const companyInfo = analysis.kind === 'COMPETITOR_REVIEW' && analysis.companyCheck
      ? {
          cnpj: analysis.companyCheck.cnpj,
          registrationStatus: analysis.companyCheck.registrationStatus ?? undefined,
          primaryActivity: analysis.companyCheck.primaryActivity ?? undefined
        }
      : undefined;

    // Contexto da oportunidade
    const opportunityContext = analysis.opportunityAssessment ? {
      estimatedValue: analysis.opportunityAssessment.estimatedTotalValueCents ?? undefined,
      sessionDate: analysis.sessionDate,
      uf: this.extractUF(analysis.agency),
      competitionLevel: this.determineCompetitionLevel(analysis.opportunityAssessment)
    } : undefined;

    return {
      analysisId: analysis.id,
      editalText,
      requirements,
      companyInfo,
      opportunityContext
    };
  }

  private async saveAnalysisResults(analysisId: string, result: AnalysisWorkflowResult): Promise<void> {
    const now = new Date();

    // Atualizar status da análise
    await prisma.analysis.update({
      where: { id: analysisId },
      data: {
        status: 'COMPLETED',
        overallRisk: this.mapDecisionToRisk(result.finalDecision.decision),
        updatedAt: now
      }
    });

    logger.info("Multi-agent analysis completed", {
      analysisId,
      finalDecision: result.finalDecision.decision,
      confidence: result.finalDecision.confidence,
      agentCount: result.agentResults.length
    });
  }

  private mapDecisionToRisk(decision: string): 'LOW' | 'MEDIUM' | 'HIGH' {
    switch (decision) {
      case 'PARTICIPAR':
        return 'LOW';
      case 'PARTICIPAR_COM_ATENCAO':
        return 'MEDIUM';
      case 'NAO_PARTICIPAR':
      case 'ANALISE_INSUFICIENTE':
        return 'HIGH';
      default:
        return 'MEDIUM';
    }
  }

  private extractUF(agency: string): string | undefined {
    // Extrair UF do nome do órgão
    const ufMatch = agency.match(/\b(AC|AL|AP|AM|BA|CE|DF|ES|GO|MA|MT|MS|MG|PA|PB|PR|PE|PI|RJ|RN|RS|RO|RR|SC|SP|SE|TO)\b/);
    return ufMatch ? ufMatch[1] : undefined;
  }

  private determineCompetitionLevel(assessment?: OpportunityAssessment): 'low' | 'medium' | 'high' {
    if (!assessment) return 'medium';
    const commercialScore = assessment.commercialScore;
    if (typeof commercialScore !== "number") return "medium";

    // Lógica simplificada - ajustar conforme necessário
    if (commercialScore > 80) return 'low';
    if (commercialScore < 50) return 'high';
    return 'medium';
  }

  private hasNewRequirements(analysis: AnalysisWithDetails): boolean {
    // Verificar se há requisitos recentemente adicionados
    // Implementar lógica específica se necessário
    return false;
  }

  private hasMarketChanged(analysis: AnalysisWithDetails): boolean {
    // Verificar se há mudanças no mercado
    // Implementar lógica específica se necessário
    return false;
  }

  private hasRiskProfileChanged(analysis: AnalysisWithDetails): boolean {
    // Verificar se houve mudanças no perfil de risco
    // Implementar lógica específica se necessário
    return false;
  }

  private extractRecommendations(assessment: OpportunityAssessment): string[] {
    const recommendations: string[] = [];

    if (assessment.clarificationPoints) {
      recommendations.push("Solicitar esclarecimentos sobre pontos obscuros");
    }

    if (assessment.impugnationPoints) {
      recommendations.push("Avaliar possíveis impugnações");
    }

    if (assessment.requiredDocumentHighlights) {
      recommendations.push("Preparar documentos obrigatórios identificados");
    }

    return recommendations;
  }

  private extractRisks(assessment: OpportunityAssessment): string[] {
    const risks: string[] = [];

    if (assessment.dealBreakerFlags) {
      risks.push("Existem exigências impeditivas identificadas");
    }

    if (typeof assessment.commercialScore === "number" && assessment.commercialScore < 60) {
      risks.push("Baixa viabilidade comercial");
    }

    return risks;
  }

  private extractOpportunities(assessment: OpportunityAssessment): string[] {
    const opportunities: string[] = [];

    if (assessment.pricingPositioningSummary?.includes('favorável')) {
      opportunities.push("Condição de preço competitiva");
    }

    if (assessment.competitionLevel === 'LOW') {
      opportunities.push("Baixa concorrência prevista");
    }

    return opportunities;
  }
}
