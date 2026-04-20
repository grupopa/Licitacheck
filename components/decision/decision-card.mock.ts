import {
  DecisionFinal,
  EvidenceType,
  OpportunityClassification,
  ReviewFlagType,
  RiskLevel,
  RiskType
} from "@/src/modules/decision-engine/domain/decision.enums";
import type { DecisionEngineOutput } from "@/src/modules/decision-engine/domain/decision.types";

export const mockDecisionAnalysisOutput: DecisionEngineOutput = {
  version: "decision-engine.block-4-ui-mock",
  generatedAt: "2026-04-20T12:00:00.000Z",
  decision: DecisionFinal.PARTICIPAR_COM_RESSALVAS,
  classification: OpportunityClassification.OPORTUNIDADE_COM_RISCO_CONTROLAVEL,
  score: {
    opportunityScore: 74,
    riskScore: 48,
    adherenceScore: 81,
    technicalScore: 76,
    documentalScore: 64,
    commercialScore: 78,
    strategicScore: 82
  },
  headline: "Participar com cautela",
  subheadline: "Boa aderência, condicionada à carta do fabricante e ao prazo de entrega",
  commercialVerdict: "Oportunidade com risco controlável",
  executiveMessage:
    "A aquisição de notebooks corporativos está alinhada ao perfil da empresa. A participação exige confirmação da carta de autorização do fabricante e comprovação do prazo de entrega de 7 dias antes da proposta.",
  nextAction: "Confirmar carta de autorização do fabricante exigida no edital",
  actionableChecks: [
    "Confirmar carta ou autorização de fabricante exigida: Carta de autorização do fabricante",
    "Confirmar cumprimento do prazo operacional indicado no edital: Entrega em até 7 dias corridos",
    "Confirmar atendimento do atestado técnico exigido: Atestado de capacidade técnica com 50 unidades fornecidas"
  ],
  additionalInsights: [
    "A garantia onsite de 36 meses fortalece a aderência técnica ao perfil informado.",
    "O valor estimado sustenta simulação comercial antes da etapa de lances."
  ],
  riskHighlights: [
    "Carta do fabricante representa condição documental de entrada.",
    "Prazo de 7 dias exige confirmação operacional antes do preço final."
  ],
  executiveSummary:
    "Participação recomendada com ressalvas, condicionada à validação documental e operacional.",
  mainReasons: [
    "Objeto aderente ao perfil de notebooks corporativos.",
    "Risco documental controlável com confirmação prévia."
  ],
  strengths: ["Aderência forte ao perfil da empresa.", "Boa atratividade comercial."],
  weaknesses: ["Dependência de carta do fabricante.", "Prazo de entrega curto."],
  risks: [
    {
      id: "risk-documental-fabricante",
      type: RiskType.DOCUMENTAL,
      level: RiskLevel.MEDIO,
      title: "Carta do fabricante exigida",
      description: "O edital exige carta ou autorização do fabricante para habilitação.",
      recommendation: "Confirmar carta de autorização do fabricante antes da proposta."
    },
    {
      id: "risk-prazo-entrega",
      type: RiskType.PRAZO,
      level: RiskLevel.MEDIO,
      title: "Entrega em até 7 dias",
      description: "O prazo de entrega curto exige confirmação de estoque, frete e operação.",
      recommendation: "Confirmar capacidade de entrega em até 7 dias corridos."
    }
  ],
  evidences: [
    {
      id: "evidence-profile-notebooks",
      type: EvidenceType.POSITIVA,
      title: "Perfil aderente",
      description: "Empresa atua com notebooks corporativos e suporte onsite.",
      weight: 0.8
    }
  ],
  reviewFlags: [
    {
      id: "flag-documento-fabricante",
      type: ReviewFlagType.VALIDAR_DOCUMENTO,
      title: "Carta do fabricante",
      description: "Documento obrigatório antes da participação.",
      mandatory: true
    }
  ],
  alerts: ["Participação condicionada à confirmação documental."],
  recommendation: {
    nextStep: "Avançar com controles",
    actionSummary:
      "Confirmar carta do fabricante, prazo de entrega e atestado técnico antes de travar preço.",
    requiresHumanReview: true,
    recommendedPriority: "alta"
  },
  confidence: 78,
  sourceType: "oportunidade",
  analysisId: "mock-decision-analysis"
};
