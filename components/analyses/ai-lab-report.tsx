// Stub para manter compatibilidade com código legado
// O componente real foi movido para unified-analysis-report.tsx

export interface AiLabReportData {
  title: string;
  subtitle: string;
  decision: {
    label: string;
    summary: string;
    confidence: number;
    category: string;
  };
  quickSummary: Array<{ text: string; type: "positive" | "warning" | "negative" }>;
  nextAction: string;
  topOpportunity: string;
  topRisk: string;
  timeSavings: {
    manual: string;
    withLicitacheck: string;
    savingsPercent: number;
  };
  executiveScores: Array<{
    label: string;
    score: number;
    description: string;
    icon?: string;
  }>;
  favorableFactors: Array<{ text: string; category: string }>;
  riskFactors: Array<{ text: string; severity: "Crítico" | "Alto" | "Médio" }>;
  advisoryOpinion: string;
  eliminationFactors: Array<{
    title: string;
    severity: "Crítico" | "Alto" | "Médio";
    description: string;
  }>;
  qualificationAudit: Array<{
    item: string;
    status: "Atendido" | "Atenção" | "Pendente";
  }>;
  riskExposure: Array<{
    label: string;
    score: number;
    description: string;
  }>;
  executiveSummary: string;
  financialPanel: {
    estimatedValue: string;
    criterion: string;
    proposalValidity: string;
    status: string;
    recommendation: string;
    scenarios: Array<{
      name: string;
      description: string;
      risk: "BAIXO" | "MÉDIO" | "ALTO";
    }>;
  };
  timeline: Array<{
    label: string;
    value: string;
    active?: boolean;
  }>;
  alerts: Array<{
    severity: "Crítico" | "Alto" | "Médio";
    title: string;
    description: string;
    recommendation: string;
  }>;
  competitiveIntelligence: Array<{
    text: string;
    type: "positive" | "warning" | "neutral";
  }>;
  actionPlan: string[];
  detailedSections: Array<{
    title: string;
    content: string;
    items?: string[];
  }>;
}
