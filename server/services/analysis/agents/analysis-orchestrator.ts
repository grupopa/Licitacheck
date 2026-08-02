/**
 * Orchestrator do Sistema de Análise Multiagente
 * Responsável por coordenar a execução dos 5 agentes e gerenciar o fluxo de trabalho
 */

import { logger } from "@/server/infra/logging/logger";
import type { AnalysisAgent, AnalysisAgentInput, AnalysisAgentResult } from "./agent-interface";
import { DecisionJudge } from "./decision-judge";
import { RequirementAgent } from "./requirement-agent";
import { OpportunityAgent } from "./opportunity-agent";
import { ComplianceAgent } from "./compliance-agent";
import { TechnicalAgent } from "./technical-agent";
import { CommercialAgent } from "./commercial-agent";

export interface AnalysisWorkflowConfig {
  maxConcurrentAgents?: number;
  timeoutPerAgent?: number;
  retryFailedAgents?: boolean;
  enableParallelExecution?: boolean;
}

export interface AnalysisWorkflowResult {
  analysisId: string;
  agentResults: AnalysisAgentResult[];
  finalDecision: {
    decision: string;
    confidence: string;
    reasoning: string;
    nextActions: string[];
    criticalRisks: string[];
    opportunities: string[];
  };
  executionSummary: {
    totalExecutionTime: number;
    successfulAgents: string[];
    failedAgents: string[];
    skippedAgents: string[];
  };
  metadata?: Record<string, unknown>;
}

export class AnalysisOrchestrator {
  private readonly agents: Record<string, AnalysisAgent> = {
    RequirementAgent: new RequirementAgent(),
    OpportunityAgent: new OpportunityAgent(),
    ComplianceAgent: new ComplianceAgent(),
    TechnicalAgent: new TechnicalAgent(),
    CommercialAgent: new CommercialAgent()
  };

  private readonly decisionJudge = new DecisionJudge();
  private readonly config: Required<AnalysisWorkflowConfig>;

  constructor(config: AnalysisWorkflowConfig = {}) {
    this.config = {
      maxConcurrentAgents: config.maxConcurrentAgents ?? 3,
      timeoutPerAgent: config.timeoutPerAgent ?? 30000, // 30 segundos
      retryFailedAgents: config.retryFailedAgents ?? true,
      enableParallelExecution: config.enableParallelExecution ?? true
    };
  }

  /**
   * Executar o fluxo de análise completo com todos os agentes
   */
  async executeAnalysis(
    analysisId: string,
    input: AnalysisAgentInput,
    context?: {
      userRiskTolerance?: 'conservative' | 'moderate' | 'aggressive';
      priority?: 'low' | 'medium' | 'high';
    }
  ): Promise<AnalysisWorkflowResult> {
    const startTime = Date.now();

    try {
      logger.info("Starting multi-agent analysis workflow", {
        analysisId,
        agentCount: Object.keys(this.agents).length,
        config: this.config
      });

      // 1. Validar e preparar entrada
      this.validateInput(input);

      // 2. Determinar quais agentes podem executar
      const availableAgents = this.getAvailableAgents(input);

      // 3. Executar agentes (sequencial ou paralelo)
      const agentResults = await this.executeAgents(analysisId, input, availableAgents);

      // 4. Filtrar resultados válidos
      const validResults = agentResults.filter(result => result !== null);

      // 5. Executar juiz decisório
      const decisionResult = await this.decisionJudge.decide({
        results: validResults,
        context: {
          analysisId,
          opportunityContext: input.opportunityContext,
          userRiskTolerance: context?.userRiskTolerance ?? 'moderate'
        }
      });

      // 6. Gerar síntese consolidada
      const executionSummary = this.generateExecutionSummary(agentResults, startTime);

      logger.info("Multi-agent analysis workflow completed", {
        analysisId,
        totalExecutionTime: Date.now() - startTime,
        successfulAgents: executionSummary.successfulAgents,
        failedAgents: executionSummary.failedAgents,
        finalDecision: decisionResult.finalDecision
      });

      return {
        analysisId,
        agentResults: validResults,
        finalDecision: {
          decision: decisionResult.finalDecision,
          confidence: decisionResult.confidence,
          reasoning: decisionResult.reasoning,
          nextActions: decisionResult.nextActions,
          criticalRisks: decisionResult.criticalRisks,
          opportunities: decisionResult.opportunities
        },
        executionSummary,
        metadata: {
          totalAgents: Object.keys(this.agents).length,
          executedAgents: availableAgents.length,
          parallelExecution: this.config.enableParallelExecution,
          riskTolerance: context?.userRiskTolerance ?? 'moderate'
        }
      };
    } catch (error) {
      logger.error("Multi-agent analysis workflow failed", {
        analysisId,
        error: error instanceof Error ? error.message : String(error),
        executionTime: Date.now() - startTime
      });

      // Fallback para decisão conservadora
      return this.getFallbackResult(analysisId, error);
    }
  }

  /**
   * Executar análise incremental (apenas agentes necessários)
   */
  async executeIncrementalAnalysis(
    analysisId: string,
    input: AnalysisAgentInput,
    previousResults: AnalysisAgentResult[],
    incrementalContext?: {
      newRequirements?: boolean;
      marketChanged?: boolean;
      riskProfileChanged?: boolean;
    }
  ): Promise<AnalysisWorkflowResult> {
    const startTime = Date.now();

    try {
      logger.info("Starting incremental multi-agent analysis", {
        analysisId,
        previousResultsCount: previousResults.length,
        incrementalContext
      });

      // Identificar quais agentes precisam ser reexecutados
      const agentsToReexecute = this.getAgentsToReexecute(
        input,
        previousResults,
        incrementalContext
      );

      // Executar apenas os agentes necessários
      const newResults = await this.executeAgents(analysisId, input, agentsToReexecute);
      const allResults = [...previousResults, ...newResults.filter(r => r !== null)];

      // Executar juiz decisório com resultados atualizados
      const decisionResult = await this.decisionJudge.decide({
        results: allResults,
        context: {
          analysisId,
          opportunityContext: input.opportunityContext,
          userRiskTolerance: 'moderate'
        }
      });

      const executionSummary = this.generateExecutionSummary(newResults, startTime);

      return {
        analysisId,
        agentResults: allResults,
        finalDecision: {
          decision: decisionResult.finalDecision,
          confidence: decisionResult.confidence,
          reasoning: decisionResult.reasoning,
          nextActions: decisionResult.nextActions,
          criticalRisks: decisionResult.criticalRisks,
          opportunities: decisionResult.opportunities
        },
        executionSummary: {
          ...executionSummary,
          totalExecutionTime: Date.now() - startTime
        },
        metadata: {
          incrementalAnalysis: true,
          previousResultsCount: previousResults.length,
          reexecutedAgents: agentsToReexecute,
          incrementalContext
        }
      };
    } catch (error) {
      logger.error("Incremental analysis failed", {
        analysisId,
        error: error instanceof Error ? error.message : String(error)
      });

      throw error;
    }
  }

  /**
   * Obter status da execução atual
   */
  getExecutionStatus(analysisId: string): {
    isRunning: boolean;
    progress: number;
    currentAgent?: string;
    estimatedTimeRemaining?: number;
    errors: string[];
  } {
    // Esta implementação seria expandida para rastrear execuções em andamento
    // Por enquanto, retorna status básico
    return {
      isRunning: false,
      progress: 100,
      errors: []
    };
  }

  /**
   * Cancelar execução em andamento
   */
  async cancelExecution(analysisId: string): Promise<boolean> {
    logger.info("Cancelling execution", { analysisId });
    // Implementar lógica de cancelamento se necessário
    return true;
  }

  private validateInput(input: AnalysisAgentInput): void {
    if (!input.analysisId) {
      throw new Error("Analysis ID is required");
    }
    if (!input.editalText || input.editalText.length < 100) {
      throw new Error("Edital text must be at least 100 characters");
    }
    if (!input.requirements || input.requirements.length === 0) {
      throw new Error("At least one requirement is required");
    }
  }

  private getAvailableAgents(input: AnalysisAgentInput): string[] {
    return Object.entries(this.agents)
      .filter(([, agent]) => agent.canAnalyze(input))
      .map(([name]) => name);
  }

  private async executeAgents(
    analysisId: string,
    input: AnalysisAgentInput,
    agentNames: string[]
  ): Promise<Array<AnalysisAgentResult | null>> {
    const results: Array<AnalysisAgentResult | null> = [];

    if (this.config.enableParallelExecution && agentNames.length > 1) {
      // Execução paralela
      results.push(...await this.executeAgentsParallel(analysisId, input, agentNames));
    } else {
      // Execução sequencial
      for (const agentName of agentNames) {
        const result = await this.executeSingleAgent(analysisId, input, agentName);
        results.push(result);
      }
    }

    return results;
  }

  private async executeAgentsParallel(
    analysisId: string,
    input: AnalysisAgentInput,
    agentNames: string[]
  ): Promise<Array<AnalysisAgentResult | null>> {
    const results: Array<AnalysisAgentResult | null> = [];
    const chunks = this.chunkArray(agentNames, this.config.maxConcurrentAgents);

    for (const chunk of chunks) {
      const chunkResults = await Promise.allSettled(
        chunk.map(agentName => this.executeSingleAgent(analysisId, input, agentName))
      );

      for (const result of chunkResults) {
        if (result.status === 'fulfilled') {
          results.push(result.value);
        } else {
          logger.error("Agent execution failed", {
            analysisId,
            agentName: chunk[chunkResults.indexOf(result)],
            error: result.reason instanceof Error ? result.reason.message : String(result.reason)
          });
          results.push(null);
        }
      }
    }

    return results;
  }

  private async executeSingleAgent(
    analysisId: string,
    input: AnalysisAgentInput,
    agentName: string
  ): Promise<AnalysisAgentResult | null> {
    const agent = this.agents[agentName];

    try {
      logger.info("Executing agent", {
        analysisId,
        agentName,
        timeout: this.config.timeoutPerAgent
      });

      // Aplicar timeout
      const result = await Promise.race([
        agent.analyze(input),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('Agent execution timeout')), this.config.timeoutPerAgent)
        )
      ]);

      logger.info("Agent execution completed", {
        analysisId,
        agentName,
        score: result.score,
        decision: result.decision
      });

      return result;
    } catch (error) {
      logger.error("Agent execution failed", {
        analysisId,
        agentName,
        error: error instanceof Error ? error.message : String(error)
      });

      // Tentar novamente se configurado
      if (this.config.retryFailedAgents) {
        try {
          logger.info("Retrying agent execution", { analysisId, agentName });
          return await agent.analyze(input);
        } catch (retryError) {
          logger.error("Agent retry failed", {
            analysisId,
            agentName,
            error: retryError instanceof Error ? retryError.message : String(retryError)
          });
        }
      }

      return null;
    }
  }

  private getAgentsToReexecute(
    input: AnalysisAgentInput,
    previousResults: AnalysisAgentResult[],
    incrementalContext?: {
      newRequirements?: boolean;
      marketChanged?: boolean;
      riskProfileChanged?: boolean;
    }
  ): string[] {
    const agentsToReexecute: string[] = [];

    // Se houver novos requisitos, reexecutar agentes que dependem deles
    if (incrementalContext?.newRequirements) {
      agentsToReexecute.push('RequirementAgent', 'ComplianceAgent', 'TechnicalAgent');
    }

    // Se o mercado mudou, reexecutar agentes de mercado
    if (incrementalContext?.marketChanged) {
      agentsToReexecute.push('OpportunityAgent', 'CommercialAgent');
    }

    // Se o perfil de risco mudou, reexecutar todos os agentes
    if (incrementalContext?.riskProfileChanged) {
      return Object.keys(this.agents);
    }

    // Se não houver contexto incremental, verificar quais resultados estão desatualizados
    const staleThreshold = 24 * 60 * 60 * 1000; // 24 horas
    const now = Date.now();

    for (const result of previousResults) {
      const timestamp = result.metadata?.timestamp;
      const timestampMs =
        typeof timestamp === "number"
          ? timestamp
          : typeof timestamp === "string"
            ? Date.parse(timestamp) || 0
            : 0;
      const resultAge = now - timestampMs;
      if (resultAge > staleThreshold) {
        agentsToReexecute.push(result.agentName);
      }
    }

    return [...new Set(agentsToReexecute)];
  }

  private generateExecutionSummary(
    agentResults: Array<AnalysisAgentResult | null>,
    startTime: number
  ) {
    const successfulAgents = agentResults
      .filter(r => r !== null)
      .map(r => r!.agentName);

    const failedAgents = agentResults
      .map((r, i) => r === null ? `Agent_${i}` : null)
      .filter(Boolean) as string[];

    const skippedAgents = Object.keys(this.agents)
      .filter(name => !agentResults.some(r => r?.agentName === name));

    return {
      totalExecutionTime: Date.now() - startTime,
      successfulAgents,
      failedAgents,
      skippedAgents
    };
  }

  private getFallbackResult(
    analysisId: string,
    error: unknown
  ): AnalysisWorkflowResult {
    logger.warn("Using fallback result", { analysisId, error });

    return {
      analysisId,
      agentResults: [],
      finalDecision: {
        decision: 'ANALISE_INSUFICIENTE',
        confidence: 'low',
        reasoning: "Falha na execução da análise automática. Revisão manual necessária.",
        nextActions: ["Reprocessar análise com dados completos"],
        criticalRisks: ["Sistema indisponível no momento"],
        opportunities: []
      },
      executionSummary: {
        totalExecutionTime: 0,
        successfulAgents: [],
        failedAgents: [],
        skippedAgents: []
      },
      metadata: {
        error: error instanceof Error ? error.message : String(error),
        fallback: true
      }
    };
  }

  private chunkArray<T>(array: T[], size: number): T[][] {
    const chunks: T[][] = [];
    for (let i = 0; i < array.length; i += size) {
      chunks.push(array.slice(i, i + size));
    }
    return chunks;
  }
}
