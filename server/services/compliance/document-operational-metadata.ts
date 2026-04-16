export type QualificationValidationStatus = "PENDENTE" | "VALIDADO" | "REJEITADO";

type ParsedDocumentOperationalMetadata = {
  validationStatus: QualificationValidationStatus;
  internalNote: string | null;
  manualCategoryOverride: boolean;
  cleanedNotes: string | null;
};

const manualCategoryOverridePattern =
  /categoria ajustada manualmente pelo usu[aá]rio\.?/i;
const validationPrefixPattern = /^valida(?:c|ç)a[oõ]\s+manual:\s*/i;
const internalNotePrefixPattern = /^nota interna:\s*/i;

function normalizeValidationStatus(rawValue: string | null | undefined): QualificationValidationStatus {
  const normalized = (rawValue ?? "").trim().toUpperCase();
  if (normalized === "VALIDADO") {
    return "VALIDADO";
  }

  if (normalized === "REJEITADO") {
    return "REJEITADO";
  }

  return "PENDENTE";
}

function sanitizeSegment(value: string | null | undefined) {
  const sanitized = (value ?? "").trim().replace(/\s+/g, " ");
  return sanitized.length > 0 ? sanitized : null;
}

function splitNotesSegments(value: string | null | undefined) {
  if (!value) {
    return [];
  }

  return value
    .split("|")
    .map((segment) => segment.trim())
    .filter((segment) => segment.length > 0);
}

export function parseDocumentOperationalMetadata(
  notes: string | null | undefined
): ParsedDocumentOperationalMetadata {
  const segments = splitNotesSegments(notes);
  const preservedSegments: string[] = [];
  let validationStatus: QualificationValidationStatus = "PENDENTE";
  let internalNote: string | null = null;
  let manualCategoryOverride = false;

  for (const segment of segments) {
    if (manualCategoryOverridePattern.test(segment)) {
      manualCategoryOverride = true;
      continue;
    }

    if (validationPrefixPattern.test(segment)) {
      const rawStatus = segment.replace(validationPrefixPattern, "");
      validationStatus = normalizeValidationStatus(rawStatus);
      continue;
    }

    if (internalNotePrefixPattern.test(segment)) {
      internalNote = sanitizeSegment(segment.replace(internalNotePrefixPattern, ""));
      continue;
    }

    preservedSegments.push(segment);
  }

  const cleanedNotes = sanitizeSegment(preservedSegments.join(" | "));

  return {
    validationStatus,
    internalNote,
    manualCategoryOverride,
    cleanedNotes
  };
}

export function buildDocumentOperationalNotes(input: {
  currentNotes: string | null | undefined;
  validationStatus?: QualificationValidationStatus;
  internalNote?: string | null;
  keepManualCategoryOverride?: boolean;
}) {
  const parsed = parseDocumentOperationalMetadata(input.currentNotes);
  const baseSegments = splitNotesSegments(parsed.cleanedNotes);
  const nextValidationStatus = normalizeValidationStatus(
    input.validationStatus ?? parsed.validationStatus
  );
  const nextInternalNote = sanitizeSegment(
    input.internalNote !== undefined ? input.internalNote : parsed.internalNote
  );
  const keepManualCategoryOverride =
    input.keepManualCategoryOverride === true || parsed.manualCategoryOverride;

  if (keepManualCategoryOverride) {
    baseSegments.push("Categoria ajustada manualmente pelo usuario.");
  }

  baseSegments.push(`Validacao manual: ${nextValidationStatus}`);

  if (nextInternalNote) {
    baseSegments.push(`Nota interna: ${nextInternalNote}`);
  }

  return sanitizeSegment(baseSegments.join(" | "));
}
