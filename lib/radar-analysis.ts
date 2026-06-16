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
  hasAnalysisSnapshot?: unknown;
}): RadarAnalysisLifecycleStatus {
  if (payload.status === "failed") {
    return "failed";
  }

  if (payload.status === "completed") {
    return "completed";
  }

  if (payload.status === "completed_preliminary") {
    return "completed_preliminary";
  }

  const reportSource = resolveRadarAnalysisReportSource(payload);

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
  analysisRunId?: unknown;
} | null | undefined) {
  if (hasNonEmptyString(payload?.analysisRunId)) {
    return payload?.analysisRunId as string;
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

export function resolveRadarAnalysisReportSource(payload: {
  status?: unknown;
  pipelineStatus?: unknown;
  reportSource?: unknown;
  reportReady?: unknown;
  hasAnalysisSnapshot?: unknown;
  hasProfessionalReport?: unknown;
}): RadarAnalysisReportSource {
  if (payload.reportSource === "local_preliminary" || payload.reportSource === "none" || payload.reportSource === "ai_lab") {
    return payload.reportSource;
  }

  if (payload.hasProfessionalReport === true) {
    return "ai_lab";
  }

  if (payload.reportReady === true || payload.hasAnalysisSnapshot === true) {
    return "local_preliminary";
  }

  return "none";
}

export function shouldTreatRadarAnalysisAsCompleted(payload: {
  status?: unknown;
  pipelineStatus?: unknown;
  reportReady?: unknown;
  hasAnalysisSnapshot?: unknown;
}) {
  const reportSource = resolveRadarAnalysisReportSource(payload);
  return reportSource === "local_preliminary" || reportSource === "ai_lab" || payload.hasAnalysisSnapshot === true;
}

/**
 * GUARDRAIL: Valida se o estado de uma análise é coerente.
 */
export interface AnalysisStateValidation {
  valid: boolean;
  error?: string;
}

export function validateAnalysisState(analysis: {
  id: string;
  status: string;
  professionalReport?: Record<string, unknown> | null;
  pipelineStatus?: string;
  startedAt?: Date | number | null;
}): AnalysisStateValidation {
  const hasProfessionalReport = Boolean(
    analysis.professionalReport &&
      typeof analysis.professionalReport === "object" &&
      Object.keys(analysis.professionalReport).length > 0
  );

  if (analysis.status === "completed" && !hasProfessionalReport) {
    return {
      valid: false,
      error: `[CRITICAL] Status completed sem professionalReport. analysisId=${analysis.id}`,
    };
  }

  if (analysis.status === "completed_preliminary" && hasProfessionalReport) {
    return {
      valid: false,
      error: `[WARNING] Estado misto: completed_preliminary mas tem professionalReport. analysisId=${analysis.id}`,
    };
  }

  if (analysis.status === "processing" && analysis.startedAt) {
    const startedAt = analysis.startedAt instanceof Date
      ? analysis.startedAt.getTime()
      : analysis.startedAt;
    const elapsed = Date.now() - startedAt;
    if (elapsed > 2 * 60 * 1000) {
      console.warn(
        `[SLOW] Analysis em processing por ${(elapsed / 1000).toFixed(0)}s. analysisId=${analysis.id}`
      );
    }
  }

  return { valid: true };
}
