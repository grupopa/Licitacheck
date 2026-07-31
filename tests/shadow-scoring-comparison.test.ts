/**
 * Shadow Scoring Comparison — Engine A vs Engine B
 *
 * Executa ambas as engines em paralelo com cenários sintéticos representativos.
 * Registra divergências e classifica como "esperada" ou "suspeita".
 *
 * Cenários cobrem:
 * - Oportunidade ideal (alto score esperado)
 * - Prazo curto (urgência)
 * - Alto risco político
 * - Sem perfil do usuário
 * - Fora do perfil (termos negativos)
 * - Valor alto + boa aderência
 * - Valor baixo + risco médio
 * - Deadline vencido
 * - Dados incompletos (weak title)
 * - Hard block (fora do foco)
 * - ME/EPP exclusivo
 * - SRP / Ata de registro
 */

import { describe, expect, it } from "vitest";

import type { ScoringFeatures } from "@/server/services/scoring/scoring-types";
import { buildScoringResult } from "@/server/domain/scoring/scoring-engine";

import {
  buildOpportunityQuickScore,
  buildOpportunityScoreUserProfile,
  type OpportunityScoreInput,
  type OpportunityScoreUserProfile,
} from "@/src/lib/opportunities/scoring";

// ─── Cenários Sintéticos ────────────────────────────────────────────────────

interface Scenario {
  id: string;
  label: string;
  description: string;
  // Engine A input (pre-computed features)
  featuresA: ScoringFeatures;
  // Engine B input (rich metadata)
  inputB: OpportunityScoreInput;
  profileB: OpportunityScoreUserProfile | null;
  // Expected divergence classification
  expectedDivergence: "none" | "expected" | "suspicious";
  divergenceReason?: string;
}

const now = new Date("2026-07-31T12:00:00.000Z");

const tiProfile: OpportunityScoreUserProfile = buildOpportunityScoreUserProfile({
  businessSegments: ["TI", "Software", "Hardware"],
  positiveKeywords: ["software", "sistema", "servidor", "firewall", "backup"],
  negativeKeywords: ["alimento", "medicamento", "obra"],
  preferredTicketMin: 5000,
  preferredStates: ["SP", "RJ", "MG"],
  riskTolerance: "medium",
});

const scenarios: Scenario[] = [
  {
    id: "ideal",
    label: "Oportunidade ideal",
    description: "Alta aderência, prazo confortável, órgão confiável, valor alto",
    featuresA: {
      riscoPolitico: 0.1,
      diasParaEncerrar: 30,
      complexidadeEdital: 0.2,
      concorrentesEstimado: 3,
      taxaSucessoEmpresa: 0.7,
      taxaSucessoSetor: 0.5,
      fitTecnologico: 0.9,
      fitSetorial: 0.8,
    },
    inputB: {
      id: "ideal-001",
      displayTitle: "Aquisição de servidores e licenças de software",
      objectText: "servidor dell licença windows firewall backup",
      isWeakObjectTitle: false,
      estimatedValue: 150000,
      openingAt: "2026-07-01",
      closingAt: "2026-08-30",
      modality: "PREGAO_ELETRONICO",
      status: "ABERTA",
      editalAvailable: true,
      normalizedItemCount: 5,
    },
    profileB: tiProfile,
    expectedDivergence: "none",
  },
  {
    id: "prazo-curto",
    label: "Prazo curto (urgência)",
    description: "Boa aderência mas prazo apertado (<7 dias)",
    featuresA: {
      riscoPolitico: 0.2,
      diasParaEncerrar: 3,
      complexidadeEdital: 0.3,
      concorrentesEstimado: 5,
      taxaSucessoEmpresa: 0.6,
      taxaSucessoSetor: 0.4,
      fitTecnologico: 0.8,
      fitSetorial: 0.7,
    },
    inputB: {
      id: "prazo-001",
      displayTitle: "Contratação de software de gestão",
      objectText: "software gestão sistema plataforma",
      isWeakObjectTitle: false,
      estimatedValue: 80000,
      openingAt: "2026-07-28",
      closingAt: "2026-08-03",
      modality: "PREGAO_ELETRONICO",
      status: "ABERTA",
      editalAvailable: true,
    },
    profileB: tiProfile,
    expectedDivergence: "expected",
    divergenceReason: "Engine B penaliza prazo curto mais que Engine A (scoreUrgency é independente, Engine A usa peso fixo)",
  },
  {
    id: "alto-risco",
    label: "Alto risco político",
    description: "Órgão com histórico de suspensões",
    featuresA: {
      riscoPolitico: 0.85,
      diasParaEncerrar: 20,
      complexidadeEdital: 0.4,
      concorrentesEstimado: 6,
      taxaSucessoEmpresa: 0.3,
      taxaSucessoSetor: 0.2,
      fitTecnologico: 0.7,
      fitSetorial: 0.6,
    },
    inputB: {
      id: "risco-001",
      displayTitle: "Aquisição de equipamentos de informática",
      objectText: "equipamento computador notebook",
      isWeakObjectTitle: false,
      estimatedValue: 60000,
      closingAt: "2026-08-20",
      modality: "PREGAO_ELETRONICO",
      status: "ABERTA",
    },
    profileB: tiProfile,
    expectedDivergence: "expected",
    divergenceReason: "Engine A aplica penalidade fixa -2.0 para risco>0.7; Engine B usa scorePreliminaryRisk (0-100 invertido)",
  },
  {
    id: "sem-perfil",
    label: "Sem perfil do usuário",
    description: "Oportunidade boa mas sem perfil configurado",
    featuresA: {
      riscoPolitico: 0.15,
      diasParaEncerrar: 25,
      complexidadeEdital: 0.3,
      concorrentesEstimado: 4,
      taxaSucessoEmpresa: 0.5,
      taxaSucessoSetor: 0.4,
      fitTecnologico: 0.6,
      fitSetorial: 0.5,
    },
    inputB: {
      id: "noperfil-001",
      displayTitle: "Licitação para fornecimento de software",
      objectText: "software licenciamento",
      isWeakObjectTitle: false,
      estimatedValue: 40000,
      closingAt: "2026-08-25",
      modality: "PREGAO_ELETRONICO",
      status: "ABERTA",
    },
    profileB: null,
    expectedDivergence: "expected",
    divergenceReason: "Engine B usa postura neutra sem perfil; Engine A usa features pré-calculadas que podem ser mais precisas",
  },
  {
    id: "fora-perfil",
    label: "Fora do perfil",
    description: "Termos negativos no objeto (alimento vs TI)",
    featuresA: {
      riscoPolitico: 0.2,
      diasParaEncerrar: 20,
      complexidadeEdital: 0.3,
      concorrentesEstimado: 4,
      taxaSucessoEmpresa: 0.1,
      taxaSucessoSetor: 0.1,
      fitTecnologico: 0.1,
      fitSetorial: 0.1,
    },
    inputB: {
      id: "fora-001",
      displayTitle: "Aquisição de gêneros alimentícios para merenda",
      objectText: "alimento arroz feijão óleo merenda escolar",
      isWeakObjectTitle: false,
      estimatedValue: 30000,
      closingAt: "2026-08-20",
      modality: "PREGAO_ELETRONICO",
      status: "ABERTA",
    },
    profileB: tiProfile,
    expectedDivergence: "none",
  },
  {
    id: "valor-alto",
    label: "Valor alto + boa aderência",
    description: "Contrato grande, bem aderente",
    featuresA: {
      riscoPolitico: 0.15,
      diasParaEncerrar: 45,
      complexidadeEdital: 0.5,
      concorrentesEstimado: 8,
      taxaSucessoEmpresa: 0.65,
      taxaSucessoSetor: 0.5,
      fitTecnologico: 0.85,
      fitSetorial: 0.8,
    },
    inputB: {
      id: "valalto-001",
      displayTitle: "Contratação de solução integrada de TI",
      objectText: "solução integrada infraestrutura rede servidores firewall",
      isWeakObjectTitle: false,
      estimatedValue: 500000,
      closingAt: "2026-09-15",
      modality: "PREGAO_ELETRONICO",
      status: "ABERTA",
      editalAvailable: true,
      normalizedItemCount: 12,
    },
    profileB: tiProfile,
    expectedDivergence: "none",
  },
  {
    id: "valor-baixo-risco",
    label: "Valor baixo + risco médio",
    description: "Oportunidade pequena com alguns riscos",
    featuresA: {
      riscoPolitico: 0.5,
      diasParaEncerrar: 15,
      complexidadeEdital: 0.6,
      concorrentesEstimado: 7,
      taxaSucessoEmpresa: 0.4,
      taxaSucessoSetor: 0.3,
      fitTecnologico: 0.5,
      fitSetorial: 0.4,
    },
    inputB: {
      id: "valbaixo-001",
      displayTitle: "Compra de periféricos de informática",
      objectText: "mouse teclado monitor cabo",
      isWeakObjectTitle: false,
      estimatedValue: 3000,
      closingAt: "2026-08-15",
      modality: "PREGAO_ELETRONICO",
      status: "ABERTA",
    },
    profileB: tiProfile,
    expectedDivergence: "expected",
    divergenceReason: "Engine B tem lógica de weak object + min score 45; Engine A não",
  },
  {
    id: "deadline-vencido",
    label: "Deadline vencido",
    description: "Prazo já passou",
    featuresA: {
      riscoPolitico: 0.2,
      diasParaEncerrar: -3,
      complexidadeEdital: 0.3,
      concorrentesEstimado: 3,
      taxaSucessoEmpresa: 0.6,
      taxaSucessoSetor: 0.5,
      fitTecnologico: 0.7,
      fitSetorial: 0.6,
    },
    inputB: {
      id: "vencido-001",
      displayTitle: "Aquisição de licenças de antivírus",
      objectText: "antivírus licença segurança",
      isWeakObjectTitle: false,
      estimatedValue: 20000,
      closingAt: "2026-07-28",
      modality: "PREGAO_ELETRONICO",
      status: "ENCERRADA",
    },
    profileB: tiProfile,
    expectedDivergence: "expected",
    divergenceReason: "Engine A usa Math.max(0,...) clamp; Engine B não calcula score para encerradas mas não tem hard block explícito por status",
  },
  {
    id: "weak-title",
    label: "Dados incompletos (weak title)",
    description: "Título genérico, pouca informação",
    featuresA: {
      riscoPolitico: 0.3,
      diasParaEncerrar: 20,
      complexidadeEdital: 0.2,
      concorrentesEstimado: 5,
      taxaSucessoEmpresa: 0.4,
      taxaSucessoSetor: 0.3,
      fitTecnologico: 0.5,
      fitSetorial: 0.4,
    },
    inputB: {
      id: "weak-001",
      displayTitle: "Pregão Eletrônico",
      objectText: "pregão eletrônico",
      isWeakObjectTitle: true,
      estimatedValue: null,
      closingAt: "2026-08-20",
      modality: "PREGAO_ELETRONICO",
      status: "ABERTA",
    },
    profileB: tiProfile,
    expectedDivergence: "expected",
    divergenceReason: "Engine B aplica regra de weak title (min score 45 quando licitaScore<45 e sem negativos); Engine A não tem essa lógica",
  },
  {
    id: "hard-block",
    label: "Hard block — Fora do foco",
    description: "Termos negativos dominam, match negativo forte",
    featuresA: {
      riscoPolitico: 0.3,
      diasParaEncerrar: 15,
      complexidadeEdital: 0.4,
      concorrentesEstimado: 5,
      taxaSucessoEmpresa: 0.05,
      taxaSucessoSetor: 0.05,
      fitTecnologico: 0.05,
      fitSetorial: 0.05,
    },
    inputB: {
      id: "hardblock-001",
      displayTitle: "Aquisição de gêneros alimentícios e materiais de limpeza",
      objectText: "alimento arroz feijão sabonete detergente limpeza",
      isWeakObjectTitle: false,
      estimatedValue: 50000,
      closingAt: "2026-08-20",
      modality: "PREGAO_ELETRONICO",
      status: "ABERTA",
    },
    profileB: tiProfile,
    expectedDivergence: "expected",
    divergenceReason: "Engine B aplica hard block (min 42) para matched negatives sem positives; Engine A só reduz score via pesos baixos",
  },
  {
    id: "meepp",
    label: "ME/EPP exclusivo",
    description: "Pregão exclusivo para ME/EPP",
    featuresA: {
      riscoPolitico: 0.15,
      diasParaEncerrar: 25,
      complexidadeEdital: 0.3,
      concorrentesEstimado: 10,
      taxaSucessoEmpresa: 0.5,
      taxaSucessoSetor: 0.4,
      fitTecnologico: 0.8,
      fitSetorial: 0.7,
    },
    inputB: {
      id: "meepp-001",
      displayTitle: "Pregão exclusivo ME/EPP - Software de gestão",
      objectText: "software gestão exclusivo microempresa empresa pequeno porte me/epp cota reservada",
      isWeakObjectTitle: false,
      estimatedValue: 25000,
      closingAt: "2026-08-20",
      modality: "PREGAO_ELETRONICO",
      status: "ABERTA",
      analysisStatus: "ANALYZED",
    },
    profileB: tiProfile,
    expectedDivergence: "expected",
    divergenceReason: "Engine B detecta red flag ME/EPP quando analysisStatus=ANALYZED; Engine A não tem essa lógica",
  },
  {
    id: "srp",
    label: "SRP / Ata de registro",
    description: "Registro de preço, objeto aderente",
    featuresA: {
      riscoPolitico: 0.1,
      diasParaEncerrar: 30,
      complexidadeEdital: 0.3,
      concorrentesEstimado: 6,
      taxaSucessoEmpresa: 0.6,
      taxaSucessoSetor: 0.5,
      fitTecnologico: 0.8,
      fitSetorial: 0.7,
    },
    inputB: {
      id: "srp-001",
      displayTitle: "ATA de Registro de Preços - Equipamentos de TI",
      objectText: "ata registro preços equipamento servidor switch roteador",
      isWeakObjectTitle: false,
      estimatedValue: 200000,
      closingAt: "2026-08-25",
      modality: "PREGAO_ELETRONICO",
      status: "ABERTA",
      editalAvailable: true,
    },
    profileB: tiProfile,
    expectedDivergence: "none",
  },
];

// ─── Classificação de Divergências ──────────────────────────────────────────

type DivergenceClassification = {
  id: string;
  label: string;
  engineAScore: number;
  engineARisco: string;
  engineBScore: number;
  engineBRecommendation: string;
  scoreDelta: number;
  scoreDeltaPercent: number;
  classification: "concorda" | "diverge_esperada" | "diverge_suspeita";
  divergenceReason: string;
  details: string;
};

function classifyRecommendation(score: number): string {
  if (score >= 70) return "high_priority";
  if (score >= 50) return "review_restrictions";
  if (score >= 30) return "out_of_profile";
  return "monitor";
}

function classifyRisco(score: number): string {
  return score >= 7 ? "baixo" : score >= 5 ? "medio" : "alto";
}

// ─── Testes ─────────────────────────────────────────────────────────────────

describe("Shadow Scoring Comparison — Engine A vs Engine B", () => {
  const results: DivergenceClassification[] = [];

  for (const scenario of scenarios) {
    it(`[Engine A] ${scenario.label}`, () => {
      const resultA = buildScoringResult(scenario.featuresA);

      results.push({
        id: scenario.id,
        label: scenario.label,
        engineAScore: resultA.score,
        engineARisco: resultA.risco,
        engineBScore: 0, // will be filled by Engine B test
        engineBRecommendation: "",
        scoreDelta: 0,
        scoreDeltaPercent: 0,
        classification: "concorda",
        divergenceReason: "",
        details: scenario.description,
      });

      expect(resultA.score).toBeGreaterThanOrEqual(0);
      expect(resultA.score).toBeLessThanOrEqual(10);
    });

    it(`[Engine B] ${scenario.label}`, () => {
      const resultB = buildOpportunityQuickScore(scenario.inputB, scenario.profileB, { now });

      expect(resultB.totalScore).toBeGreaterThanOrEqual(0);
      expect(resultB.totalScore).toBeLessThanOrEqual(100);
    });
  }

  it("Classifica divergências e gera relatório", () => {
    // Run both engines on each scenario and classify divergences
    const allResults: DivergenceClassification[] = [];
    for (const scenario of scenarios) {
      const resultA = buildScoringResult(scenario.featuresA);
      const resultB = buildOpportunityQuickScore(scenario.inputB, scenario.profileB, { now });

      const scoreDelta = Math.abs(resultA.score * 10 - resultB.totalScore);
      const scoreDeltaPercent = resultA.score > 0 ? (scoreDelta / (resultA.score * 10)) * 100 : 0;
      const riscoA = classifyRisco(resultA.score);
      const recB = resultB.recommendationBucket;

      let classification: DivergenceClassification["classification"];
      let divergenceReason: string;

      if (scenario.expectedDivergence === "none") {
        classification = scoreDelta > 20 ? "diverge_suspeita" : "concorda";
        divergenceReason = classification === "diverge_suspeita"
          ? `Divergência inesperada: delta=${scoreDelta.toFixed(1)} pontos (0-100 scale)`
          : "";
      } else {
        classification = "diverge_esperada";
        divergenceReason = scenario.divergenceReason || "Mudança de modelo prevista";
      }

      if (scoreDelta > 50 && classification === "diverge_esperada") {
        classification = "diverge_suspeita";
        divergenceReason = `Delta muito alto (${scoreDelta.toFixed(1)}) — possível regressão além da mudança esperada. ${scenario.divergenceReason}`;
      }

      allResults.push({
        id: scenario.id,
        label: scenario.label,
        engineAScore: resultA.score,
        engineARisco: riscoA,
        engineBScore: resultB.totalScore,
        engineBRecommendation: recB,
        scoreDelta,
        scoreDeltaPercent,
        classification,
        divergenceReason,
        details: scenario.description,
      });
    }

    const concordam = allResults.filter((r) => r.classification === "concorda");
    const divergemEsperada = allResults.filter((r) => r.classification === "diverge_esperada");
    const divergemSuspeita = allResults.filter((r) => r.classification === "diverge_suspeita");

    console.log("\n═══════════════════════════════════════════════════════════════");
    console.log("  SHADOW SCORING COMPARISON REPORT — Engine A vs Engine B");
    console.log("═══════════════════════════════════════════════════════════════\n");

    console.log(`Total cenários: ${allResults.length}`);
    console.log(`Concordância:   ${concordam.length}`);
    console.log(`Diverg Esperada: ${divergemEsperada.length}`);
    console.log(`Diverg Suspeita: ${divergemSuspeita.length}\n`);

    for (const r of allResults) {
      const icon = r.classification === "concorda" ? "✅" : r.classification === "diverge_esperada" ? "⚠️" : "🔴";
      console.log(`${icon} [${r.id}] ${r.label}`);
      console.log(`   Engine A: score=${r.engineAScore.toFixed(1)} risco=${r.engineARisco}`);
      console.log(`   Engine B: score=${r.engineBScore} rec=${r.engineBRecommendation}`);
      console.log(`   Delta:    ${r.scoreDelta.toFixed(1)} pontos (${r.scoreDeltaPercent.toFixed(0)}%)`);
      if (r.divergenceReason) console.log(`   Motivo:   ${r.divergenceReason}`);
      console.log("");
    }

    if (divergemSuspeita.length > 0) {
      console.log("🔴 SUSPEITAS (requer investigação):");
      for (const r of divergemSuspeita) {
        console.log(`   - [${r.id}] ${r.label}: ${r.divergenceReason}`);
      }
      console.log("");
    }

    console.log("═══════════════════════════════════════════════════════════════\n");

    expect(divergemSuspeita.length).toBe(0);
    expect(allResults.length).toBeGreaterThan(0);
  });
});
