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