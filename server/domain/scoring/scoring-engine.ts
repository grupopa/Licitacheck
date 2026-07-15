import type {
  ScoringFeatures,
  ScoringFator,
  ScoringResult,
} from "@/server/services/scoring/scoring-types";
import { SCORING_WEIGHTS, SCORING_PENALTIES } from "@/server/services/scoring/scoring-types";

export function computeScoreRaw(features: ScoringFeatures): number {
  return (
    features.riscoPolitico * SCORING_WEIGHTS.riscoPolitico +
    (1 - features.complexidadeEdital) * SCORING_WEIGHTS.complexidadeEdital +
    features.taxaSucessoEmpresa * SCORING_WEIGHTS.taxaSucessoEmpresa +
    features.fitTecnologico * SCORING_WEIGHTS.fitTecnologico +
    features.fitSetorial * SCORING_WEIGHTS.fitSetorial +
    Math.min(features.diasParaEncerrar / 45, 1) * SCORING_WEIGHTS.prazoDisponivel
  );
}

export function applyPenalties(score: number, features: ScoringFeatures): number {
  let adjusted = score;

  if (features.riscoPolitico > 0.7) {
    adjusted -= SCORING_PENALTIES.orgaoSuspenso;
  }
  if (features.diasParaEncerrar < 7) {
    adjusted -= SCORING_PENALTIES.prazoMuitoCurto;
  } else if (features.diasParaEncerrar < 15) {
    adjusted -= SCORING_PENALTIES.prazoCurto;
  }

  return Math.max(0, Math.min(10, Math.round(adjusted * 10) / 10));
}

export function computeTopFatores(features: ScoringFeatures): ScoringFator[] {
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
      nome: "Compatibilidade técnica com o objeto",
      peso: features.fitTecnologico,
      direcao: features.fitTecnologico >= 0.5 ? "positivo" : "negativo",
    },
    {
      nome: "Complexidade do edital",
      peso: (1 - features.complexidadeEdital) * 0.6,
      direcao: features.complexidadeEdital <= 0.5 ? "positivo" : "negativo",
    },
    {
      nome: "Risco político do órgão",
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

export function computeRisco(score: number): "baixo" | "medio" | "alto" {
  return score >= 7 ? "baixo" : score >= 5 ? "medio" : "alto";
}

export function gerarExplicacao(score: number, topFatores: ScoringFator[], features: ScoringFeatures): string {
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

export function buildScoringResult(features: ScoringFeatures): ScoringResult {
  const scoreRaw = computeScoreRaw(features);
  const score = applyPenalties(scoreRaw * 10, features);
  const topFatores = computeTopFatores(features);
  const risco = computeRisco(score);
  const explicacao = gerarExplicacao(score, topFatores, features);

  return {
    score,
    risco,
    topFatores,
    explicacao,
    modeloVersao: "v1_weighted_2025",
    features,
    usandoFallback: true,
  };
}
