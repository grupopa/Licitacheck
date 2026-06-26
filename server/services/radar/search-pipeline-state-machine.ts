/**
 * Search Pipeline State Machine
 *
 * Baseado no SmartLic (tjsasakifln/SmartLic)
 *
 * Pipeline de busca em 7 estágios:
 * 1. VALIDATE  — Validar parâmetros de entrada
 * 2. ENRICH    — Expandir termos de busca (sinônimos, CNAE)
 * 3. SEARCH    — Buscar em múltiplas fontes (PNCP, DOU, etc.)
 * 4. DEDUP     — Deduplicar resultados
 * 5. CLASSIFY  — Classificar por setor (determinístico + LLM Arbiter)
 * 6. SCORE     — Calcular score de relevância
 * 7. RANK      — Ordenar e retornar resultados
 */

// ─── Tipos ────────────────────────────────────────────────────────────────────

export type PipelineStage =
  | 'VALIDATE'
  | 'ENRICH'
  | 'SEARCH'
  | 'DEDUP'
  | 'CLASSIFY'
  | 'SCORE'
  | 'RANK';

export type PipelineStatus = 'PENDING' | 'RUNNING' | 'COMPLETED' | 'FAILED' | 'SKIPPED';

export interface StageResult {
  stage: PipelineStage;
  status: PipelineStatus;
  startedAt: Date;
  completedAt?: Date;
  durationMs?: number;
  input?: unknown;
  output?: unknown;
  error?: string;
}

export interface PipelineState {
  id: string;
  stages: Record<PipelineStage, StageResult>;
  currentStage: PipelineStage;
  overallStatus: PipelineStatus;
  startedAt: Date;
  completedAt?: Date;
  totalDurationMs?: number;
}

export interface SearchContext {
  query: string;
  uf?: string;
  city?: string;
  modality?: string;
  valorMinimo?: number;
  valorMaximo?: number;
  setor?: string;
  page?: number;
  pageSize?: number;
  enrichedTerms?: string[];
  sources?: string[];
  results?: unknown[];
  classifiedResults?: unknown[];
  scoredResults?: unknown[];
  rankedResults?: unknown[];
}

// ─── Constantes ───────────────────────────────────────────────────────────────

const STAGE_ORDER: PipelineStage[] = ['VALIDATE', 'ENRICH', 'SEARCH', 'DEDUP', 'CLASSIFY', 'SCORE', 'RANK'];

const STAGE_TIMEOUTS: Record<PipelineStage, number> = {
  VALIDATE: 500,     // 500ms
  ENRICH: 2000,      // 2s
  SEARCH: 15000,     // 15s (múltiplas fontes)
  DEDUP: 3000,       // 3s
  CLASSIFY: 5000,    // 5s (pode chamar LLM)
  SCORE: 2000,       // 2s
  RANK: 1000,        // 1s
};

// ─── State Machine ────────────────────────────────────────────────────────────

export function createPipeline(id: string): PipelineState {
  const stages = {} as Record<PipelineStage, StageResult>;
  for (const stage of STAGE_ORDER) {
    stages[stage] = {
      stage,
      status: 'PENDING',
      startedAt: new Date(),
    };
  }

  return {
    id,
    stages,
    currentStage: 'VALIDATE',
    overallStatus: 'PENDING',
    startedAt: new Date(),
  };
}

export function startStage(pipeline: PipelineState, stage: PipelineStage): void {
  pipeline.currentStage = stage;
  pipeline.stages[stage] = {
    stage,
    status: 'RUNNING',
    startedAt: new Date(),
  };
}

export function completeStage(
  pipeline: PipelineState,
  stage: PipelineStage,
  output?: unknown
): void {
  const stageResult = pipeline.stages[stage];
  stageResult.status = 'COMPLETED';
  stageResult.completedAt = new Date();
  stageResult.durationMs = stageResult.completedAt.getTime() - stageResult.startedAt.getTime();
  stageResult.output = output;

  // Avançar para próximo estágio
  const currentIndex = STAGE_ORDER.indexOf(stage);
  if (currentIndex < STAGE_ORDER.length - 1) {
    pipeline.currentStage = STAGE_ORDER[currentIndex + 1];
  } else {
    pipeline.overallStatus = 'COMPLETED';
    pipeline.completedAt = new Date();
    pipeline.totalDurationMs = pipeline.completedAt.getTime() - pipeline.startedAt.getTime();
  }
}

export function failStage(
  pipeline: PipelineState,
  stage: PipelineStage,
  error: string
): void {
  const stageResult = pipeline.stages[stage];
  stageResult.status = 'FAILED';
  stageResult.completedAt = new Date();
  stageResult.durationMs = stageResult.completedAt.getTime() - stageResult.startedAt.getTime();
  stageResult.error = error;

  pipeline.overallStatus = 'FAILED';
  pipeline.completedAt = new Date();
  pipeline.totalDurationMs = pipeline.completedAt.getTime() - pipeline.startedAt.getTime();
}

export function skipStage(
  pipeline: PipelineState,
  stage: PipelineStage,
  reason: string
): void {
  const stageResult = pipeline.stages[stage];
  stageResult.status = 'SKIPPED';
  stageResult.completedAt = new Date();
  stageResult.error = reason;

  // Avançar
  const currentIndex = STAGE_ORDER.indexOf(stage);
  if (currentIndex < STAGE_ORDER.length - 1) {
    pipeline.currentStage = STAGE_ORDER[currentIndex + 1];
  }
}

// ─── Métricas do Pipeline ─────────────────────────────────────────────────────

export function getPipelineMetrics(pipeline: PipelineState): {
  totalDurationMs: number;
  stageBreakdown: Record<string, { durationMs: number; status: string }>;
  bottlenecks: string[];
} {
  const breakdown: Record<string, { durationMs: number; status: string }> = {};
  const bottlenecks: string[] = [];

  for (const stage of STAGE_ORDER) {
    const result = pipeline.stages[stage];
    const duration = result.durationMs || 0;
    breakdown[stage] = { durationMs: duration, status: result.status };

    // Identificar gargalos (> 50% do timeout)
    if (duration > STAGE_TIMEOUTS[stage] * 0.5) {
      bottlenecks.push(`${stage}: ${duration}ms (threshold: ${STAGE_TIMEOUTS[stage]}ms)`);
    }
  }

  return {
    totalDurationMs: pipeline.totalDurationMs || 0,
    stageBreakdown: breakdown,
    bottlenecks,
  };
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

export function getStageTimeout(stage: PipelineStage): number {
  return STAGE_TIMEOUTS[stage];
}

export function isPipelineComplete(pipeline: PipelineState): boolean {
  return pipeline.overallStatus === 'COMPLETED' || pipeline.overallStatus === 'FAILED';
}

export function getFailedStages(pipeline: PipelineState): PipelineStage[] {
  return STAGE_ORDER.filter(stage => pipeline.stages[stage].status === 'FAILED');
}

export function getSkippedStages(pipeline: PipelineState): PipelineStage[] {
  return STAGE_ORDER.filter(stage => pipeline.stages[stage].status === 'SKIPPED');
}
