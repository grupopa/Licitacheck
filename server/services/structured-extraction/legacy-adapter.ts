import type {
  ExtractedFieldCandidate,
  ParsedField,
  ParsedFieldKey
} from "@/server/services/parser/types";
import {
  structuredDateToIsoLocal
} from "@/server/services/structured-extraction/extractor";
import type {
  StructuredExtractionResult,
  StructuredField,
  StructuredFieldKey
} from "@/server/services/structured-extraction/types";

const FIELD_MAP: Partial<Record<ParsedFieldKey, StructuredFieldKey>> = {
  organ: "orgao",
  notice_number: "numero_compra",
  process_number: "numero_processo",
  modality: "tipo_procedimento",
  main_object: "objeto",
  proposal_start: "propostas_inicio",
  proposal_deadline: "propostas_fim",
  session_datetime: "sessao_inicio",
  estimated_total_value: "valor_estimado",
  judgment_criteria: "criterio_julgamento",
  dispute_mode: "modo_disputa",
  platform: "plataforma",
  exclusive_me_epp: "exclusivo_me_epp",
  divided_items: "itens_lotes"
};

function normalizeLegacyValue(key: ParsedFieldKey, field: StructuredField) {
  if (key === "estimated_total_value") {
    const numeric = typeof field.value === "number" ? field.value : Number(field.value);
    return Number.isFinite(numeric) ? Math.round(numeric * 100) : null;
  }

  if (key === "proposal_start" || key === "proposal_deadline" || key === "session_datetime") {
    return structuredDateToIsoLocal(field.value) ?? null;
  }

  if (Array.isArray(field.value)) {
    return field.value.join("; ");
  }

  if (typeof field.value === "boolean") {
    return field.value ? "Sim" : "Não";
  }

  return field.value || null;
}

function displayLegacyValue(key: ParsedFieldKey, field: StructuredField) {
  if (key === "estimated_total_value" && field.rawValue) {
    return field.rawValue;
  }
  const value = Array.isArray(field.value) ? field.value.join("; ") : String(field.value ?? "").trim();
  return value || "Nao encontrado";
}

function legacyDateContextType(key: ParsedFieldKey) {
  if (key === "proposal_start") {
    return "INICIO_PROPOSTAS" as const;
  }
  if (key === "proposal_deadline") {
    return "FIM_PROPOSTAS" as const;
  }
  if (key === "session_datetime") {
    return "DATA_SESSAO" as const;
  }
  return undefined;
}

function missingField(): ParsedField {
  return {
    normalizedValue: null,
    displayValue: "Nao encontrado",
    confidence: 0,
    sourcePage: null,
    sourceTextSnippet: "",
    matchedLabel: "",
    alternatives: [],
    extractionMethod: "structured-not-found",
    status: "missing"
  };
}

export function adaptStructuredExtractionToLegacyFields(input: {
  structured: StructuredExtractionResult;
  keys: ParsedFieldKey[];
}) {
  const fields: Partial<Record<ParsedFieldKey, ParsedField>> = {};
  const audit: Partial<Record<ParsedFieldKey, {
    topCandidates: ExtractedFieldCandidate[];
    selectedCandidate: ExtractedFieldCandidate | null;
    rejectedAlternatives: ExtractedFieldCandidate[];
  }>> = {};

  for (const key of input.keys) {
    const structuredKey = FIELD_MAP[key];
    const structuredField = structuredKey ? input.structured.fields[structuredKey] : null;

    if (!structuredKey || !structuredField || !structuredField.value) {
      fields[key] = missingField();
      audit[key] = {
        topCandidates: [],
        selectedCandidate: null,
        rejectedAlternatives: []
      };
      continue;
    }

    const evidence = input.structured.diagnostics.evidenceLog.find((item) => item.field === structuredKey);
    const normalizedValue = normalizeLegacyValue(key, structuredField);
    const displayValue = displayLegacyValue(key, structuredField);
    const toLegacyCandidate = (candidate: NonNullable<typeof evidence>["candidates"][number]): ExtractedFieldCandidate => {
      const candidateField: StructuredField = {
        value: candidate.value,
        rawValue: candidate.rawValue,
        sourceText: candidate.sourceText,
        page: candidate.page,
        confidence: candidate.confidence
      };
      return {
        field: key,
        dateContextType: legacyDateContextType(key),
        normalizedValue: normalizeLegacyValue(key, candidateField),
        displayValue: displayLegacyValue(key, candidateField),
        confidence: candidate.confidence,
        sourcePage: candidate.page,
        sourceTextSnippet: candidate.sourceText,
        matchedLabel: candidate.label,
        extractionMethod: "structured-extraction-adapter",
        score: candidate.score,
        documentRegion: candidate.metadata?.documentRegion === "annex" ? "annex" : undefined
      };
    };
    const topCandidates = evidence?.candidates.map(toLegacyCandidate) ?? [];
    const distinctTop = new Set(topCandidates.map((candidate) => String(candidate.normalizedValue ?? candidate.displayValue)));
    const runnerUp = topCandidates.find((candidate) =>
      String(candidate.normalizedValue ?? candidate.displayValue) !== String(normalizedValue ?? displayValue)
    );
    const closeRunnerUp =
      runnerUp &&
      String(runnerUp.normalizedValue ?? runnerUp.displayValue) !== String(normalizedValue ?? displayValue) &&
      Math.abs((runnerUp.score ?? 0) - (topCandidates[0]?.score ?? 0)) <= 2;
    const ambiguous = structuredField.confidence < 0.6 || (distinctTop.size > 1 && Boolean(closeRunnerUp));
    const selectedCandidate: ExtractedFieldCandidate = {
      field: key,
      dateContextType: legacyDateContextType(key),
      normalizedValue,
      displayValue,
      confidence: structuredField.confidence,
      sourcePage: structuredField.page,
      sourceTextSnippet: structuredField.sourceText,
      matchedLabel: evidence?.selected?.label ?? structuredKey,
      extractionMethod: "structured-extraction-adapter",
      score: evidence?.selected?.score,
      rejectionReason: undefined
    };

    fields[key] = {
      normalizedValue: ambiguous ? null : normalizedValue,
      displayValue: ambiguous ? "Ambiguo" : displayValue,
      confidence: ambiguous ? Math.min(structuredField.confidence, runnerUp?.confidence ?? structuredField.confidence) : structuredField.confidence,
      sourcePage: structuredField.page,
      sourceTextSnippet: structuredField.sourceText,
      matchedLabel: evidence?.selected?.label ?? structuredKey,
      alternatives: [],
      extractionMethod: "structured-extraction-adapter",
      status: ambiguous ? "ambiguous" : "extracted"
    };
    audit[key] = {
      topCandidates: topCandidates.length > 0 ? topCandidates : [selectedCandidate],
      selectedCandidate: ambiguous ? null : selectedCandidate,
      rejectedAlternatives: topCandidates.slice(1).map((candidate) => ({
        ...candidate,
        rejectionReason: "Candidato vencido pelo extrator estruturado."
      }))
    };
  }

  return {
    fields,
    audit,
    ambiguities: input.keys
      .filter((key) => fields[key]?.status === "ambiguous")
      .map((field) => ({
        field,
        reason: "Campo estruturado abaixo do limiar minimo de confianca.",
        candidates: audit[field]?.topCandidates ?? []
      }))
  };
}
