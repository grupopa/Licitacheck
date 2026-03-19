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

export function getAnalysisNewPath(kind: AnalysisKind) {
  return kind === "OPPORTUNITY_SCOUT" ? "/opportunities/new" : "/analyses/new";
}

export function getAnalysisKindLabel(kind: AnalysisKind) {
  return kind === "OPPORTUNITY_SCOUT"
    ? "Análise de participação"
    : "Análise de concorrente";
}

export function getAnalysisKindSummary(kind: AnalysisKind) {
  return kind === "OPPORTUNITY_SCOUT"
    ? "Leitura do edital, mercado e habilitação para decidir participação."
    : "Diligência por CNPJ, documentos e conformidade do concorrente.";
}
