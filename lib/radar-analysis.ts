export type RadarAnalysisPipelineStatus = "NOT_ANALYZED" | "PROCESSING" | "ANALYZED";

export type RadarAnalysisLifecycleStatus = "processing" | "completed" | "completed_preliminary" | "failed";

export type RadarAnalysisReportSource = "none" | "local_preliminary" | "ai_lab";

export function parsePncpAnalysisPayload(numeroControlePNCP: string, sequencialArquivo?: number) {
  const control = numeroControlePNCP.trim();
  const match = control.match(/^(\d{14})-\d+-(\d+)\/(\d{4})$/);
  const payload: {
    numeroControlePNCP: string;
    pncpId?: string;
    ano?: number;
    sequencialCompra?: number;
    sequencialArquivo?: number;
  } = {
    numeroControlePNCP: control,
  };

  if (match) {
    payload.pncpId = match[1];
    payload.sequencialCompra = Number(match[2]);
    payload.ano = Number(match[3]);
  }

  if (typeof sequencialArquivo === "number") {
    payload.sequencialArquivo = sequencialArquivo;
  }

  return payload;
}

export function resolveRadarAnalysisPipelineStatus(payload: {
  status?: unknown;
  pipelineStatus?: unknown;
}): RadarAnalysisPipelineStatus {
  if (payload.pipelineStatus === "NOT_ANALYZED" || payload.pipelineStatus === "PROCESSING" || payload.pipelineStatus === "ANALYZED") {
    return payload.pipelineStatus;
  }

  if (payload.status === "NOT_ANALYZED" || payload.status === "PROCESSING" || payload.status === "ANALYZED") {
    return payload.status;
  }

  if (payload.status === "completed") {
    return "ANALYZED";
  }

  return "PROCESSING";
}

export function resolveRadarAnalysisLifecycleStatus(payload: {
  status?: unknown;
  pipelineStatus?: unknown;
  reportSource?: unknown;
  reportReady?: unknown;
  hasGeneratedReport?: unknown;
  pdfAvailable?: unknown;
  analysisRunId?: unknown;
  professionalReport?: unknown;
  analysisDocumentBundle?: unknown;
}): RadarAnalysisLifecycleStatus {
  if (payload.status === "failed") {
    return "failed";
  }

  if (payload.status === "completed_preliminary") {
    return "completed_preliminary";
  }

  const reportSource = resolveRadarAnalysisReportSource(payload);
  if (reportSource === "ai_lab") {
    return "completed";
  }

  if (reportSource === "local_preliminary") {
    return "completed_preliminary";
  }

  const pipelineStatus = resolveRadarAnalysisPipelineStatus(payload);
  return pipelineStatus === "ANALYZED" ? "completed" : "processing";
}

export function hasNonEmptyString(value: unknown) {
  return typeof value === "string" && value.trim().length > 0;
}

export function hasNonEmptyRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value) && Object.keys(value).length > 0;
}

export function extractRadarAnalysisRunId(payload: {
  aiLabAnalysisRunId?: unknown;
  aiLabRawResponse?: unknown;
} | null | undefined) {
  if (hasNonEmptyString(payload?.aiLabAnalysisRunId)) {
    return payload?.aiLabAnalysisRunId as string;
  }

  const rawResponse = payload?.aiLabRawResponse;
  if (!hasNonEmptyRecord(rawResponse)) {
    return null;
  }

  if (hasNonEmptyString(rawResponse.analysisRunId)) {
    return rawResponse.analysisRunId as string;
  }

  const nestedResult = rawResponse.result;
  if (hasNonEmptyRecord(nestedResult) && hasNonEmptyString(nestedResult.analysisRunId)) {
    return nestedResult.analysisRunId as string;
  }

  return null;
}

export function extractRadarJobId(rawResponse: unknown) {
  if (!hasNonEmptyRecord(rawResponse)) {
    return null;
  }

  if (hasNonEmptyString(rawResponse.jobId)) {
    return rawResponse.jobId as string;
  }

  const nestedResult = rawResponse.result;
  if (hasNonEmptyRecord(nestedResult) && hasNonEmptyString(nestedResult.jobId)) {
    return nestedResult.jobId as string;
  }

  return null;
}

export function extractRadarAnalysisDocumentBundle(payload: {
  professionalReport?: unknown;
  rawResponse?: unknown;
}) {
  const professionalReport = payload.professionalReport;
  if (hasNonEmptyRecord(professionalReport) && hasNonEmptyRecord(professionalReport.analysisDocumentBundle)) {
    return professionalReport.analysisDocumentBundle;
  }

  const rawResponse = payload.rawResponse;
  if (hasNonEmptyRecord(rawResponse) && hasNonEmptyRecord(rawResponse.analysisDocumentBundle)) {
    return rawResponse.analysisDocumentBundle;
  }

  const nestedResult = hasNonEmptyRecord(rawResponse) ? rawResponse.result : null;
  if (hasNonEmptyRecord(nestedResult) && hasNonEmptyRecord(nestedResult.analysisDocumentBundle)) {
    return nestedResult.analysisDocumentBundle;
  }

  return null;
}

export function hasCompleteRadarAiLabReport(payload: {
  status?: unknown;
  pipelineStatus?: unknown;
  pdfAvailable?: unknown;
  analysisRunId?: unknown;
  professionalReport?: unknown;
  analysisDocumentBundle?: unknown;
}) {
  if (payload.pdfAvailable === true) {
    return true;
  }

  if (hasNonEmptyString(payload.analysisRunId)) {
    return true;
  }

  if (hasNonEmptyRecord(payload.professionalReport)) {
    return true;
  }

  if (hasNonEmptyRecord(payload.analysisDocumentBundle)) {
    return true;
  }

  return false;
}

export function resolveRadarAnalysisReportSource(payload: {
  status?: unknown;
  pipelineStatus?: unknown;
  reportSource?: unknown;
  reportReady?: unknown;
  hasGeneratedReport?: unknown;
  pdfAvailable?: unknown;
  analysisRunId?: unknown;
  professionalReport?: unknown;
  analysisDocumentBundle?: unknown;
}): RadarAnalysisReportSource {
  if (payload.reportSource === "ai_lab" || payload.reportSource === "local_preliminary" || payload.reportSource === "none") {
    return payload.reportSource;
  }

  if (hasCompleteRadarAiLabReport(payload)) {
    return "ai_lab";
  }

  if (payload.reportReady === true || payload.hasGeneratedReport === true) {
    return "local_preliminary";
  }

  return "none";
}

export function shouldTreatRadarAnalysisAsCompleted(payload: {
  status?: unknown;
  pipelineStatus?: unknown;
  reportReady?: unknown;
  hasGeneratedReport?: unknown;
  pdfAvailable?: unknown;
  analysisRunId?: unknown;
  professionalReport?: unknown;
  analysisDocumentBundle?: unknown;
}) {
  return hasCompleteRadarAiLabReport(payload);
}
