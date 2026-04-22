import type { DebugDecisionTrace, DebugFieldEvidence, DebugMismatch } from "./types";

const REQUIRED_FIELDS = [
  "main_object",
  "session_datetime",
  "proposal_deadline",
  "estimated_total_value",
  "modality",
  "notice_number"
];

function normalizeComparable(value: unknown) {
  return String(value ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function isMissingValue(value: unknown) {
  const normalized = normalizeComparable(value);
  return !normalized || normalized === "nao encontrado" || normalized === "não encontrado";
}

export function buildDecisionTrace(input: {
  parsedDocument: {
    fields: Record<string, unknown>;
    warnings?: string[];
    ambiguities?: unknown[];
  };
  decisionOutput: unknown;
}) {
  const fields = input.parsedDocument.fields;
  const missingFields = REQUIRED_FIELDS.filter((field) => {
    const value = fields[field] as { status?: string; displayValue?: unknown } | undefined;
    return !value || value.status !== "extracted" || isMissingValue(value.displayValue);
  });
  const lowConfidenceFields = Object.entries(fields)
    .filter(([, value]) => {
      const record = value as { status?: string; confidence?: number } | undefined;
      return record?.status === "extracted" && typeof record.confidence === "number" && record.confidence < 0.55;
    })
    .map(([field]) => field);
  const extractedRequired = REQUIRED_FIELDS.length - missingFields.length;
  const output = input.decisionOutput as {
    executiveStatus?: string | null;
    commercialScore?: number | null;
    commercialRecommendation?: string | null;
    requiredDocumentHighlights?: unknown;
    clarificationPoints?: unknown;
    impugnationPoints?: unknown;
  } | null;
  const decision = output?.executiveStatus ?? "ANALISAR";
  const reasonCodes = [
    ...missingFields.map((field) => `missing_${field}`),
    ...(lowConfidenceFields.length > 0 ? ["low_confidence_structured_data"] : []),
    ...(Array.isArray(input.parsedDocument.ambiguities) && input.parsedDocument.ambiguities.length > 0
      ? ["ambiguous_structured_fields"]
      : []),
    ...(decision === "ANALISAR" ? ["manual_review_decision"] : [])
  ];

  return {
    decision,
    reasonCodes,
    blockingRules: missingFields.map((field) => ({
      code: `missing_${field}`,
      field,
      message: `Campo obrigatório ausente antes da decisão: ${field}.`
    })),
    nonBlockingWarnings: [
      ...(input.parsedDocument.warnings ?? []),
      ...lowConfidenceFields.map((field) => `Baixa confiança em ${field}.`),
      ...(output?.commercialRecommendation ? [output.commercialRecommendation] : [])
    ],
    inputCompletenessScore: Number((extractedRequired / REQUIRED_FIELDS.length).toFixed(2)),
    source: "deterministic-decision-engine"
  } satisfies DebugDecisionTrace;
}

export function buildFieldEvidence(input: {
  parsedFields: Record<string, unknown>;
  persistedFields?: Record<string, unknown> | null;
  renderedValues?: Record<string, unknown> | null;
}) {
  return Object.entries(input.parsedFields).map(([field, value]) => {
    const record = (value ?? {}) as {
      displayValue?: unknown;
      normalizedValue?: unknown;
      sourcePage?: number | null;
      sourceTextSnippet?: string;
      extractionMethod?: string;
      confidence?: number;
      status?: "extracted" | "missing" | "ambiguous";
    };
    const persistedValue = input.persistedFields?.[field];
    const renderedValue = input.renderedValues?.[field];

    return {
      field,
      value: record.displayValue ?? record.normalizedValue ?? null,
      sourcePage: record.sourcePage ?? null,
      snippet: record.sourceTextSnippet ?? "",
      method: record.extractionMethod ?? "unknown",
      confidence: typeof record.confidence === "number" ? record.confidence : 0,
      persisted: !isMissingValue(persistedValue),
      rendered: !isMissingValue(renderedValue),
      status: record.status ?? "missing",
      persistedValue,
      renderedValue
    } satisfies DebugFieldEvidence;
  });
}

export function detectDebugMismatches(input: {
  fieldEvidence: DebugFieldEvidence[];
  decisionTrace: DebugDecisionTrace;
  persistenceEnabled?: boolean;
}) {
  const mismatches: DebugMismatch[] = [];
  const persistenceEnabled = input.persistenceEnabled ?? true;

  for (const field of input.fieldEvidence) {
    const extracted = field.status === "extracted" && !isMissingValue(field.value);

    if (persistenceEnabled && extracted && !field.persisted) {
      mismatches.push({
        code: "extracted_not_persisted",
        severity: "critical",
        field: field.field,
        message: `${field.field} foi extraído, mas não aparece como persistido.`,
        extractedValue: field.value,
        persistedValue: field.persistedValue
      });
    }

    if (persistenceEnabled && field.persisted && !field.rendered) {
      mismatches.push({
        code: "persisted_not_rendered",
        severity: "critical",
        field: field.field,
        message: `${field.field} foi persistido, mas não aparece no payload de UI.`,
        persistedValue: field.persistedValue,
        renderedValue: field.renderedValue
      });
    }

    if (
      extracted &&
      field.rendered &&
      normalizeComparable(field.value) !== normalizeComparable(field.renderedValue)
    ) {
      mismatches.push({
        code: "rendered_differs_from_extracted",
        severity: "warning",
        field: field.field,
        message: `${field.field} renderizado difere do valor extraído.`,
        extractedValue: field.value,
        renderedValue: field.renderedValue
      });
    }

    if (extracted && field.confidence < 0.55 && field.rendered) {
      mismatches.push({
        code: "low_confidence_rendered",
        severity: "warning",
        field: field.field,
        message: `${field.field} de baixa confiança está sendo exibido.`,
        extractedValue: field.value,
        renderedValue: field.renderedValue
      });
    }
  }

  for (const rule of input.decisionTrace.blockingRules) {
    const existing = input.fieldEvidence.find(
      (field) =>
        field.field === rule.field &&
        field.status === "extracted" &&
        !isMissingValue(field.value)
    );

    if (existing) {
      mismatches.push({
        code: "decision_missing_existing_field",
        severity: "critical",
        field: existing.field,
        message: `A decisão acusa campo ausente, mas ${existing.field} existe na extração.`,
        extractedValue: existing.value
      });
    }
  }

  return mismatches;
}
