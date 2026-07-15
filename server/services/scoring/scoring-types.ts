/**
 * Scoring Engine Types
 * Sistema de pontuação para decisões rápidas de licitações
 */

export interface ScoringFeatures {
  /** Risco político (0-1): órgão com histórico de suspensões */
  riscoPolitico: number;
  /** Dias até encerramento da propostas */
  diasParaEncerrar: number;
  /** Complexidade do edital (0-1): baseado no número de itens */
  complexidadeEdital: number;
  /** Estimativa de concorrentes baseada no histórico */
  concorrentesEstimado: number;
  /** Taxa de sucesso histórica da empresa neste órgão (0-1) */
  taxaSucessoEmpresa: number;
  /** Taxa de sucesso média do setor neste órgão (0-1) */
  taxaSucessoSetor: number;
  /** Fit tecnológico empresa vs requirements (0-1) */
  fitTecnologico: number;
  /** Fit setorial empresa vs categoria (0-1) */
  fitSetorial: number;
}

export interface ScoringFator {
  /** Nome do fator que influenciou o score */
  nome: string;
  /** Peso/impacto do fator (0-1) */
  peso: number;
  /** Direção: positivo (ajuda) ou negativo (prejudica) */
  direcao: "positivo" | "negativo";
}

export interface ScoringResult {
  /** Score final (0-10) */
  score: number;
  /** Nível de risco baseado no score */
  risco: "baixo" | "medio" | "alto";
  /** Top 3 fatores que mais influenciaram */
  topFatores: ScoringFator[];
  /** Texto explicativo do score */
  explicacao: string;
  /** Versão do modelo usado */
  modeloVersao: string;
  /** Features calculadas (snapshot) */
  features: ScoringFeatures;
  /** Se foi usado fallback (sem ML) */
  usandoFallback: boolean;
}

export interface ScoreCache {
  key: string;
  result: ScoringResult;
  expiresAt: Date;
}

/** Pesos de cada feature no cálculo do score */
export const SCORING_WEIGHTS = {
  riscoPolitico: 0.15,
  complexidadeEdital: 0.20,
  taxaSucessoEmpresa: 0.20, // reduzido de 0.25 para dar espaço ao taxaSucessoSetor
  taxaSucessoSetor: 0.05,   // novo: sinal histórico do setor no órgão
  fitTecnologico: 0.15,
  fitSetorial: 0.10,
  prazoDisponivel: 0.15,
} as const;

/** Penalidades aplicadas ao score */
export const SCORING_PENALTIES = {
  orgaoSuspenso: 2.0,
  prazoMuitoCurto: 1.0, // < 7 dias
  prazoCurto: 0.5, // < 15 dias
} as const;

/** Limites de cache */
export const SCORING_CACHE_TTL_SECONDS = 300; // 5 minutos