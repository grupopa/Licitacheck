export type RadarAnalysisPipelineStatus = "NOT_ANALYZED" | "PROCESSING" | "ANALYZED";

export type RadarAnalysisLifecycleStatus = "processing" | "completed" | "failed";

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
}): RadarAnalysisLifecycleStatus {
  if (payload.status === "failed") {
    return "failed";
  }

  const pipelineStatus = resolveRadarAnalysisPipelineStatus(payload);
  return pipelineStatus === "ANALYZED" ? "completed" : "processing";
}

function hasNonEmptyString(value: unknown) {
  return typeof value === "string" && value.trim().length > 0;
}

function hasNonEmptyRecord(value: unknown) {
  return typeof value === "object" && value !== null && !Array.isArray(value) && Object.keys(value).length > 0;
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
  if (resolveRadarAnalysisPipelineStatus(payload) === "ANALYZED") {
    return true;
  }

  if (payload.reportReady === true || payload.hasGeneratedReport === true || payload.pdfAvailable === true) {
    return true;
  }

  if (hasNonEmptyString(payload.analysisRunId)) {
    return true;
  }

  if (hasNonEmptyRecord(payload.professionalReport) || hasNonEmptyRecord(payload.analysisDocumentBundle)) {
    return true;
  }

  return false;
}