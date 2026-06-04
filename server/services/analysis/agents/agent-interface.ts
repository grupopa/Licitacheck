/**
 * Interface base para todos os agentes de análise de licitações
 * Define contrato comum para orquestração e consolidação
 */

import type { AnalysisDetail } from "@/types/domain";

export interface AnalysisAgentInput {
  analysisId: string;
  editalText: string;
  requirements: Array<{
    id: string;
    title: string;
    description: string;
    category: 'fiscal' | 'technical' | 'economic' | 'legal' | 'other';
    isRequired: boolean;
    sourceExcerpt?: string;
  }>;
  companyInfo?: {
    cnpj: string;
    registrationStatus?: string;
    primaryActivity?: string;
  };
  opportunityContext?: {
    estimatedValue?: number;
    sessionDate?: Date;
    uf?: string;
    competitionLevel?: 'low' | 'medium' | 'high';
  };
}

export interface AnalysisAgentResult {
  agentName: string;
  score: number; // 0-100
  decision: 'FAVORABLE' | 'CAUTION' | 'UNFAVORABLE' | 'NEEDS_REVIEW';
  summary: string;
  keyFindings: string[];
  risks: string[];
  recommendations: string[];
  confidence: 'high' | 'medium' | 'low';
  metadata?: Record<string, unknown>;
}

export interface AnalysisAgent {
  readonly name: string;
  readonly description: string;
  readonly version: string;

  /**
   * Executa análise do agente sobre a licitação
   */
  analyze(input: AnalysisAgentInput): Promise<AnalysisAgentResult>;

  /**
   * Valida se o agente pode processar a análise
   */
  canAnalyze(input: AnalysisAgentInput): boolean;

  /**
   * Retorna peso do agente na decisão final
   */
  getWeight(): number;
}

export interface DecisionJudgeInput {
  results: AnalysisAgentResult[];
  context: {
    analysisId: string;
    opportunityContext?: AnalysisAgentInput['opportunityContext'];
    userRiskTolerance?: 'conservative' | 'moderate' | 'aggressive';
  };
}

export interface DecisionJudgeResult {
  finalDecision: 'PARTICIPAR' | 'PARTICIPAR_COM_ATENCAO' | 'NAO_PARTICIPAR' | 'PEDIR_ESCLARECIMENTO' | 'IMPUGNAR' | 'ANALISE_INSUFICIENTE';
  confidence: 'high' | 'medium' | 'low';
  reasoning: string;
  agentContributions: Array<{
    agentName: string;
    score: number;
    decision: string;
    influence: number;
  }>;
  nextActions: string[];
  criticalRisks: string[];
  opportunities: string[];
}