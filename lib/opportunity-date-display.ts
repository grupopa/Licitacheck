import { formatOfficialSessionDateTime } from "@/lib/format";
import { readAiInsightFromAnalysisSnapshot } from "@/lib/analysis-snapshot";

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function readString(record: Record<string, unknown> | null | undefined, key: string) {
  const value = record?.[key];
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function formatOfficialDateTime(value: string | null | undefined) {
  if (!value) {
    return null;
  }

  return formatOfficialSessionDateTime(value);
}

function readOfficialDateFromSourceReferences(value: unknown) {
  if (!Array.isArray(value)) {
    return null;
  }

  for (const source of value) {
    const record = asRecord(source);
    const normalized = asRecord(record?.pncp_normalized);
    const raw = asRecord(record?.pncp_raw);
    const candidate =
      readString(normalized, "dataSessao") ??
      readString(normalized, "dataLimiteProposta") ??
      readString(raw, "dataSessao") ??
      readString(raw, "dataEncerramentoProposta");
    const formatted = formatOfficialDateTime(candidate);

    if (formatted) {
      return formatted;
    }
  }

  return null;
}

function readStructuredDateFromAnalysisSnapshots(value: unknown) {
  if (!Array.isArray(value)) {
    return null;
  }

  const firstReport = asRecord(value[0]);
  const snapshotStructured = readAiInsightFromAnalysisSnapshot(firstReport?.contentSnapshot)?.structuredAnalysis;
  if (snapshotStructured?.prazos.data_sessao || snapshotStructured?.prazos.data_fim_propostas) {
    return snapshotStructured.prazos.data_sessao ?? snapshotStructured.prazos.data_fim_propostas ?? null;
  }

  const aiInsight = asRecord(firstReport?.aiInsight);
  const structuredAnalysis = asRecord(aiInsight?.structuredAnalysis);
  const prazos = asRecord(structuredAnalysis?.prazos);

  return readString(prazos, "data_sessao") ?? readString(prazos, "data_fim_propostas");
}

export function resolveOpportunityDisplaySessionDate(input: {
  sessionDate: Date | string;
  sourceReferences?: unknown;
  analysisSnapshots?: unknown;
}) {
  return (
    readStructuredDateFromAnalysisSnapshots(input.analysisSnapshots) ??
    readOfficialDateFromSourceReferences(input.sourceReferences) ??
    formatOfficialSessionDateTime(input.sessionDate)
  );
}

function readRawDateFromSourceReferences(value: unknown): Date | null {
  if (!Array.isArray(value)) return null;
  for (const source of value) {
    const record = asRecord(source);
    const normalized = asRecord(record?.pncp_normalized);
    const raw = asRecord(record?.pncp_raw);
    const candidate =
      readString(normalized, "dataSessao") ??
      readString(normalized, "dataLimiteProposta") ??
      readString(normalized, "dataAberturaProposta") ??
      readString(raw, "dataSessao") ??
      readString(raw, "dataEncerramentoProposta") ??
      readString(raw, "dataAberturaProposta");
    if (candidate) {
      const d = new Date(candidate);
      if (!Number.isNaN(d.getTime())) return d;
    }
  }
  return null;
}

function readRawDateFromAnalysisSnapshots(value: unknown): Date | null {
  if (!Array.isArray(value)) return null;
  const firstReport = asRecord(value[0]);
  const snapshotStructured = readAiInsightFromAnalysisSnapshot(firstReport?.contentSnapshot)?.structuredAnalysis;
  const dateStr =
    snapshotStructured?.prazos.data_sessao ??
    snapshotStructured?.prazos.data_fim_propostas ??
    snapshotStructured?.prazos.data_inicio_propostas;
  if (dateStr) {
    const d = new Date(dateStr);
    if (!Number.isNaN(d.getTime())) return d;
  }
  const aiInsight = asRecord(firstReport?.aiInsight);
  const structuredAnalysis = asRecord(aiInsight?.structuredAnalysis);
  const prazos = asRecord(structuredAnalysis?.prazos);
  const fallbackStr =
    readString(prazos, "data_sessao") ??
    readString(prazos, "data_fim_propostas") ??
    readString(prazos, "data_inicio_propostas");
  if (fallbackStr) {
    const d = new Date(fallbackStr);
    if (!Number.isNaN(d.getTime())) return d;
  }
  return null;
}

export function resolveEffectiveEventDate(input: {
  sessionDate: Date | string;
  sourceReferences?: unknown;
  analysisSnapshots?: unknown;
}): Date {
  return (
    readRawDateFromAnalysisSnapshots(input.analysisSnapshots) ??
    readRawDateFromSourceReferences(input.sourceReferences) ??
    new Date(input.sessionDate)
  );
}
