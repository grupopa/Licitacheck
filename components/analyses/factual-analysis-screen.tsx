"use client";

import { useMemo } from "react";
import { UnifiedAnalysisReport, type UnifiedReportData, type DecisionType } from "@/components/analyses/unified-analysis-report";
import type { AnalysisDetailView } from "@/types/view-models";
import { transformAiLabProfessionalReport } from "@/lib/ai-lab-report-transform";

interface FactualAnalysisScreenProps {
  analysis: AnalysisDetailView;
  professionalReport?: Record<string, any> | null;
  documentUnavailableMessage?: string | null;
  documentPreparationState?: string | null;
}

export function FactualAnalysisScreen({
  analysis,
  professionalReport,
  documentUnavailableMessage,
  documentPreparationState,
}: FactualAnalysisScreenProps) {
  const reportData = useMemo<UnifiedReportData | null>(() => {
    // Prioriza o relatório rico do AI Lab se disponível.
    if (professionalReport && Object.keys(professionalReport).length > 0) {
      const rich = transformAiLabProfessionalReport(professionalReport, analysis.id);
      if (rich) return rich;
    }

    // Fallback: monta um relatório a partir dos metadados básicos.
    const a = analysis;

    let decision: DecisionType = "ANALISE_INSUFICIENTE";
    const status = a.status?.toUpperCase() || "";
    const risk = a.overallRisk?.toUpperCase() || "";

    if (status === "COMPLETED" && risk === "LOW") {
      decision = "PARTICIPAR";
    } else if (status === "COMPLETED" && risk === "HIGH") {
      decision = "NAO_PARTICIPAR";
    } else if (status === "COMPLETED" && risk === "MEDIUM") {
      decision = "COM_ATENCAO";
    }

    let score = 5;
    if (risk === "LOW") score = 7.5;
    else if (risk === "MEDIUM") score = 5;
    else if (risk === "HIGH") score = 2.5;

    const data: UnifiedReportData = {
      id: a.id || "",
      opportunityTitle: a.caseName || "Licitação",
      opportunityNumber: a.editalNumber || a.publicBiddingNumber || undefined,
      agency: a.agency || "Órgão Público",
      cnpj: a.pncpControlNumber?.split("-")[0] || "",
      uf: a.sessionDate ? "BR" : "",
      modality: a.publicBiddingModality || "Pregão",
      decision,
      decisionLabel: a.status || "Analisando",
      decisionSummary: a.opportunityAssessment?.commercialRecommendation || "",
      confidence: a.opportunityAssessment?.goNoGoScore?.total || 50,
      score,
      executiveSummary: a.opportunityAssessment?.competitionSummary || undefined,
      linkPortal: a.sourceReferences?.[0]?.url || undefined,
    };

    return data;
  }, [analysis, professionalReport]);

  if (documentUnavailableMessage) {
    return (
      <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
        {documentUnavailableMessage}
      </div>
    );
  }

  if (!reportData) {
    return <div className="p-4">Carregando análise...</div>;
  }

  return <UnifiedAnalysisReport data={reportData} />;
}

export default FactualAnalysisScreen;