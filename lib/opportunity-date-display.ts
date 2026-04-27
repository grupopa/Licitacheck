import { formatDateTime } from "@/lib/format";
import { readAiInsightFromSnapshot } from "@/lib/report-snapshot";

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

  const br = value.match(/(\d{2})\/(\d{2})\/(\d{4})(?:\s*(?:às|as)\s*(\d{2}):(\d{2}))?/i);
  if (br) {
    return br[4] && br[5] ? `${br[1]}/${br[2]}/${br[3]} às ${br[4]}:${br[5]}` : `${br[1]}/${br[2]}/${br[3]}`;
  }

  const iso = value.match(/(\d{4})-(\d{2})-(\d{2})(?:[T\s](\d{2}):(\d{2}))?/);
  if (iso) {
    return iso[4] && iso[5] ? `${iso[3]}/${iso[2]}/${iso[1]} às ${iso[4]}:${iso[5]}` : `${iso[3]}/${iso[2]}/${iso[1]}`;
  }

  return value;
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

export function resolveOpportunityDisplaySessionDate(input: {
  sessionDate: Date | string;
  sourceReferences?: unknown;
  generatedReports?: Array<{ contentSnapshot?: unknown }>;
}) {
  const structured = readAiInsightFromSnapshot(input.generatedReports?.[0]?.contentSnapshot)?.structuredAnalysis;

  return (
    structured?.prazos.data_sessao ??
    structured?.prazos.data_fim_propostas ??
    readOfficialDateFromSourceReferences(input.sourceReferences) ??
    formatDateTime(input.sessionDate)
  );
}
