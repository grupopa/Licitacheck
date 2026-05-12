import type { AnalysisKind } from "@prisma/client";

export function getAnalysisBasePath(kind: AnalysisKind) {
  return kind === "OPPORTUNITY_SCOUT" ? "/opportunities" : "/analyses";
}

export function getAnalysisDetailPath(kind: AnalysisKind, analysisId: string) {
  return `${getAnalysisBasePath(kind)}/${analysisId}`;
}

export function getAnalysisReportPath(kind: AnalysisKind, analysisId: string) {
  return `${getAnalysisDetailPath(kind, analysisId)}/report`;
}

export function getAnalysisKindLabel(kind: AnalysisKind) {
  return kind === "OPPORTUNITY_SCOUT"
    ? "Análise de participação"
    : "Análise de concorrente";
}

