import type { ParsedDocument, ParsedFieldKey } from "@/server/services/parser/types";

export type ManualDebugMode =
  | "full"
  | "extraction"
  | "analysis"
  | "ui";

export type DebugStage = {
  status: "pending" | "success" | "failed" | "skipped";
  startedAt?: string;
  completedAt?: string;
  durationMs?: number;
  summary?: string;
  payload?: unknown;
  error?: string;
};

export type DebugFieldEvidence = {
  field: string;
  value: unknown;
  sourcePage: number | null;
  snippet: string;
  method: string;
  confidence: number;
  persisted: boolean;
  rendered: boolean;
  status: "extracted" | "missing" | "ambiguous";
  persistedValue?: unknown;
  renderedValue?: unknown;
};

export type DebugMismatch = {
  code:
    | "extracted_not_persisted"
    | "persisted_not_rendered"
    | "rendered_differs_from_extracted"
    | "decision_missing_existing_field"
    | "low_confidence_rendered"
    | "ui_not_found_but_extracted";
  severity: "info" | "warning" | "critical";
  field?: string;
  message: string;
  extractedValue?: unknown;
  persistedValue?: unknown;
  renderedValue?: unknown;
};

export type DebugDecisionTrace = {
  decision: string;
  reasonCodes: string[];
  blockingRules: Array<{
    code: string;
    message: string;
    field?: string;
  }>;
  nonBlockingWarnings: string[];
  inputCompletenessScore: number;
  source: "deterministic-decision-engine" | "not-run";
};

export type ManualEditalDebugResult = {
  document: {
    filename: string;
    title: string | null;
    sha256: string;
    fileSizeBytes: number;
    pageCount: number;
    persisted: boolean;
    documentId: string | null;
    analysisId: string | null;
  };
  pipelineStages: Record<
    | "ingestion"
    | "nativeExtraction"
    | "ocr"
    | "normalization"
    | "segmentation"
    | "fieldExtraction"
    | "structuredOutput"
    | "analysisInput"
    | "analysisOutput"
    | "decision"
    | "persistence"
    | "uiPayload",
    DebugStage
  >;
  pageDiagnostics: unknown[];
  rawTextByPage: Array<{
    pageNumber: number;
    nativeText: string;
    ocrText: string | null;
    finalText: string;
    charCount: number;
  }>;
  normalizedTextByPage: Array<{
    pageNumber: number;
    text: string;
    charCount: number;
  }>;
  sections: unknown[];
  fields: Record<string, unknown>;
  fieldEvidence: DebugFieldEvidence[];
  decisionTrace: DebugDecisionTrace;
  mismatches: DebugMismatch[];
  warnings: string[];
  errors: string[];
  timings: Record<string, number>;
};

export type ManualDebugParsedDocument = ParsedDocument & {
  fields: ParsedDocument["fields"] & Partial<Record<ParsedFieldKey, NonNullable<ParsedDocument["fields"][ParsedFieldKey]>>>;
};
