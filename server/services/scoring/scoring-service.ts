/**
 * Scoring Engine Principal
 * Calcula score de oportunidade com explicabilidade
 */

import { prisma } from "@/server/db";
import { logger } from "@/server/logging/logger";
import {
  ScoringResult,
  ScoringFeatures,
  ScoringFator,
  SCORING_WEIGHTS,
  SCORING_PENALTIES,
  SCORING_CACHE_TTL_SECONDS,
} from "./scoring-types";
import { calculateFeatures } from "./feature-engine";

/**
 * Gera cache key para score
 */
function getScoreCacheKey(oportunidadeId: string, usuarioId: string): string {
  return `score:${oportunidadeId}:${usuarioId}`;
}

/**
 * Cache in-memory de scores (por processo). Reseta a cada deploy.
 * TTL definido por SCORING_CACHE_TTL_SECONDS.
 */
const scoreCache = new Map<string, { result: ScoringResult; expiresAt: number }>();

/**
 * Salva histórico de score no banco
 */
async function salvarScoreHistory(
  oportunidadeId: string,
  usuarioId: string,
  result: ScoringResult
): Promise<void> {
  try {
    await prisma.scoreHistory.create({
      data: {
        oportunidadeId,
        usuarioId,
        score: result.score,
        risco: result.risco,
        topFatores: result.topFatores as any,
        features: result.features as any,
        modeloVersao: result.modeloVersao,
        calculadoEm: new Date(),
      },
    });
  } catch (error) {
    logger.error("Erro ao salvar score history", { error, oportunidadeId, usuarioId });
  }
}

/**
 * Gera explicação textual do score
 */
function gerarExplicacao(result: ScoringResult): string {
  const { score, topFatores, features } = result;

  const principal = topFatores[0];
  const emoji = principal?.direcao === "positivo" ? "✅" : "❌";

  let explicacao = `Score ${score.toFixed(1)}/10. ${emoji} ${principal?.nome || "Análise concluída"}.`;

  if (features.diasParaEncerrar < 7) {
    explicacao += " ⏰ Prazo muito curto!";
  } else if (features.diasParaEncerrar < 15) {
    explicacao += " ⚠️ prazo apertado.";
  } else if (features.diasParaEncerrar > 30) {
    explicacao += " 📅 prazo confortável.";
  }

  return explicacao;
}

/**
 * Identifica top 3 fatores que mais influenciaram o score
 */
function calcularTopFatores(features: ScoringFeatures): ScoringFator[] {
  const impacto: Array<{ nome: string; peso: number; direcao: "positivo" | "negativo" }> = [
    {
      nome: `Taxa de sucesso neste órgão (${(features.taxaSucessoEmpresa * 100).toFixed(0)}%)`,
      peso: Math.abs(features.taxaSucessoEmpresa - 0.5) * 2,
      direcao: features.taxaSucessoEmpresa >= 0.5 ? "positivo" : "negativo",
    },
    {
      nome: `Prazo disponível (${features.diasParaEncerrar}d)`,
      peso: Math.min(features.diasParaEncerrar / 45, 1) * 0.8,
      direcao: features.diasParaEncerrar >= 15 ? "positivo" : "negativo",
    },
    {
      nome: `Fit técnico com objeto`,
      peso: features.fitTecnologico,
      direcao: features.fitTecnologico >= 0.5 ? "positivo" : "negativo",
    },
    {
      nome: `Complexidade do edital`,
      peso: (1 - features.complexidadeEdital) * 0.6,
      direcao: features.complexidadeEdital <= 0.5 ? "positivo" : "negativo",
    },
    {
      nome: `Risco político do órgão`,
      peso: features.riscoPolitico,
      direcao: features.riscoPolitico <= 0.3 ? "positivo" : "negativo",
    },
  ];

  return impacto
    .sort((a, b) => b.peso - a.peso)
    .slice(0, 3)
    .map((f) => ({
      nome: f.nome,
      peso: Math.round(f.peso * 100) / 100,
      direcao: f.direcao,
    }));
}

/**
 * Score principal
 */
export async function calculateScore(
  oportunidadeId: string,
  usuarioId: string
): Promise<ScoringResult> {
  const startTime = Date.now();

  try {
    // 0. Verificar cache antes de recalcular
    const cached = await getCachedScore(oportunidadeId, usuarioId);
    if (cached) {
      logger.info("Score recuperado do cache", {
        oportunidadeId,
        usuarioId,
      });
      return cached;
    }

    // 1. Calcular features
    const features = await calculateFeatures(oportunidadeId, usuarioId);

    // 2. Calcular score raw com weighted average
    const scoreRaw =
      features.riscoPolitico * SCORING_WEIGHTS.riscoPolitico +
      (1 - features.complexidadeEdital) * SCORING_WEIGHTS.complexidadeEdital +
      features.taxaSucessoEmpresa * SCORING_WEIGHTS.taxaSucessoEmpresa +
      features.fitTecnologico * SCORING_WEIGHTS.fitTecnologico +
      features.fitSetorial * SCORING_WEIGHTS.fitSetorial +
      Math.min(features.diasParaEncerrar / 45, 1) * SCORING_WEIGHTS.prazoDisponivel;

    // 3. Converter para escala 0-10
    let score = scoreRaw * 10;

    // 4. Aplicar penalidades
    if (features.riscoPolitico > 0.7) {
      score -= SCORING_PENALTIES.orgaoSuspenso;
    }
    if (features.diasParaEncerrar < 7) {
      score -= SCORING_PENALTIES.prazoMuitoCurto;
    } else if (features.diasParaEncerrar < 15) {
      score -= SCORING_PENALTIES.prazoCurto;
    }

    // 5. Clamp entre 0 e 10
    score = Math.max(0, Math.min(10, score));
    score = Math.round(score * 10) / 10;

    // 6. Calcular top fatores
    const topFatores = calcularTopFatores(features);

    // 7. Determinar risco
    const risco: "baixo" | "medio" | "alto" =
      score >= 7 ? "baixo" : score >= 5 ? "medio" : "alto";

    const result: ScoringResult = {
      score,
      risco,
      topFatores,
      explicacao: "",
      modeloVersao: "v1_weighted_2025",
      features,
      usandoFallback: true, // TODO: trocar para false quando tiver XGBoost
    };

    result.explicacao = gerarExplicacao(result);

    // 8. Salvar histórico
    await salvarScoreHistory(oportunidadeId, usuarioId, result);

    // 9. Cachear resultado
    await cacheScore(oportunidadeId, usuarioId, result);

    const duration = Date.now() - startTime;
    logger.info("Score calculado", {
      oportunidadeId,
      usuarioId,
      score,
      durationMs: duration,
    });

    return result;
  } catch (error) {
    logger.error("Erro ao calcular score", { error, oportunidadeId, usuarioId });
    throw error;
  }
}

/**
 * Busca score do cache in-memory. Retorna null se ausente ou expirado.
 */
export async function getCachedScore(
  oportunidadeId: string,
  usuarioId: string
): Promise<ScoringResult | null> {
  const key = getScoreCacheKey(oportunidadeId, usuarioId);
  const entry = scoreCache.get(key);

  if (!entry) {
    return null;
  }

  if (entry.expiresAt <= Date.now()) {
    scoreCache.delete(key);
    return null;
  }

  return entry.result;
}

/**
 * Salva score no cache in-memory com TTL (SCORING_CACHE_TTL_SECONDS).
 */
export async function cacheScore(
  oportunidadeId: string,
  usuarioId: string,
  result: ScoringResult
): Promise<void> {
  const key = getScoreCacheKey(oportunidadeId, usuarioId);
  scoreCache.set(key, {
    result,
    expiresAt: Date.now() + SCORING_CACHE_TTL_SECONDS * 1000,
  });
}