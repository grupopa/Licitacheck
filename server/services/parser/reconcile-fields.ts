import { logger } from "@/server/logging/logger";
import type {
  ExtractedFieldCandidate,
  ParsedField,
  ParsedFieldKey
} from "@/server/services/parser/types";

const parserLogger = logger.child({
  scope: "document-parser-reconcile"
});

const SMALL_CONFIDENCE_GAP = 0.08;
const SMALL_SCORE_GAP = 1;
const MIN_EXTRACTED_CONFIDENCE = 0.62;

function stableCandidateSort(left: ExtractedFieldCandidate, right: ExtractedFieldCandidate) {
  if ((right.score ?? 0) !== (left.score ?? 0)) {
    return (right.score ?? 0) - (left.score ?? 0);
  }

  if (right.confidence !== left.confidence) {
    return right.confidence - left.confidence;
  }

  if ((left.sourcePage ?? 9999) !== (right.sourcePage ?? 9999)) {
    return (left.sourcePage ?? 9999) - (right.sourcePage ?? 9999);
  }

  return left.displayValue.localeCompare(right.displayValue);
}

function fingerprint(candidate: ExtractedFieldCandidate) {
  return String(candidate.normalizedValue ?? candidate.displayValue).trim().toLowerCase();
}

function applyContextWeight(candidate: ExtractedFieldCandidate): ExtractedFieldCandidate {
  let confidence = candidate.confidence;

  if (candidate.contextRole === "header_footer") {
    confidence -= 0.18;
  }

  if (candidate.contextRole === "appendix") {
    confidence -= 0.1;
  }

  if (candidate.contextRole === "unit_value") {
    confidence -= 0.3;
  }

  if (candidate.contextRole === "lot_value") {
    confidence -= 0.12;
  }

  return {
    ...candidate,
    confidence: Math.max(0.05, Math.min(0.99, confidence)),
    score:
      candidate.score == null
        ? candidate.score
        : candidate.score -
          (candidate.contextRole === "header_footer" ? 2 : 0) -
          (candidate.contextRole === "appendix" ? 1 : 0) -
          (candidate.contextRole === "unit_value" ? 3 : 0) -
          (candidate.contextRole === "lot_value" ? 1 : 0)
  };
}

function rejectionReason(input: {
  candidate: ExtractedFieldCandidate;
  winner: ExtractedFieldCandidate;
}) {
  if (fingerprint(input.candidate) === fingerprint(input.winner)) {
    return "Mesmo valor do candidato selecionado, mantido apenas como evidencia duplicada.";
  }

  if (input.candidate.contextRole === "header_footer") {
    return "Rejeitado por aparecer em cabecalho ou rodape.";
  }

  if (input.candidate.contextRole === "appendix" || input.candidate.documentRegion === "annex") {
    return "Rejeitado por aparecer em anexo ou trecho de menor prioridade.";
  }

  if (input.candidate.contextRole === "unit_value") {
    return "Rejeitado por parecer valor unitario.";
  }

  if (input.candidate.contextRole === "lot_value") {
    return "Rejeitado por parecer valor de item ou lote.";
  }

  if ((input.candidate.score ?? 0) < (input.winner.score ?? 0)) {
    return "Rejeitado por ter menor proximidade com a secao ou palavra-chave correta.";
  }

  if (input.candidate.confidence < input.winner.confidence) {
    return "Rejeitado por ter menor confianca deterministicamente calculada.";
  }

  return "Rejeitado por criterio de desempate estavel.";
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
    extractionMethod: "not-found",
    status: "missing"
  };
}

export function reconcileFieldCandidates(input: {
  candidates: ExtractedFieldCandidate[];
  requiredFields: ParsedFieldKey[];
}) {
  const fields: Partial<Record<ParsedFieldKey, ParsedField>> = {};
  const ambiguities: Array<{
    field: ParsedFieldKey;
    reason: string;
    candidates: ExtractedFieldCandidate[];
  }> = [];
  const audit: Partial<Record<ParsedFieldKey, {
    topCandidates: ExtractedFieldCandidate[];
    selectedCandidate: ExtractedFieldCandidate | null;
    rejectedAlternatives: ExtractedFieldCandidate[];
  }>> = {};

  parserLogger.info("Reconciling parsed document fields.", {
    candidateCount: input.candidates.length
  });

  for (const field of input.requiredFields) {
    const fieldCandidates = input.candidates
      .filter((candidate) => candidate.field === field)
      .map(applyContextWeight)
      .sort(stableCandidateSort);

    parserLogger.info("Field candidates found.", {
      field,
      candidates: fieldCandidates.map((candidate) => ({
        value: candidate.displayValue,
        confidence: candidate.confidence,
        page: candidate.sourcePage,
        method: candidate.extractionMethod,
        score: candidate.score,
        blockType: candidate.blockType,
        section: candidate.sectionLabel,
        region: candidate.documentRegion,
        contextRole: candidate.contextRole
      }))
    });

    if (fieldCandidates.length === 0) {
      fields[field] = missingField();
      audit[field] = {
        topCandidates: [],
        selectedCandidate: null,
        rejectedAlternatives: []
      };
      continue;
    }

    const uniqueByValue = new Map<string, ExtractedFieldCandidate>();

    for (const candidate of fieldCandidates) {
      const key = fingerprint(candidate);
      const existing = uniqueByValue.get(key);

      if (!existing || candidate.confidence > existing.confidence) {
        uniqueByValue.set(key, candidate);
      }
    }

    const uniqueCandidates = [...uniqueByValue.values()].sort(stableCandidateSort);
    const [winner, runnerUp] = uniqueCandidates;

    if (!winner) {
      fields[field] = missingField();
      audit[field] = {
        topCandidates: [],
        selectedCandidate: null,
        rejectedAlternatives: []
      };
      continue;
    }

    const rejectedAlternatives = uniqueCandidates
      .slice(1, 8)
      .map((candidate) => ({
        ...candidate,
        rejectionReason: rejectionReason({
          candidate,
          winner
        })
      }));
    const alternatives = rejectedAlternatives.slice(0, 6);
    const closeConfidence =
      Boolean(runnerUp) &&
      fingerprint(runnerUp) !== fingerprint(winner) &&
      Math.abs(winner.confidence - runnerUp.confidence) <= SMALL_CONFIDENCE_GAP;
    const closeScore =
      Boolean(runnerUp) &&
      fingerprint(runnerUp) !== fingerprint(winner) &&
      Math.abs((winner.score ?? 0) - (runnerUp?.score ?? 0)) <= SMALL_SCORE_GAP;
    const lowConfidence = winner.confidence < MIN_EXTRACTED_CONFIDENCE;
    const ambiguous = closeConfidence || closeScore || lowConfidence;

    fields[field] = {
      normalizedValue: ambiguous ? null : winner.normalizedValue,
      displayValue: ambiguous ? "Ambiguo" : winner.displayValue,
      confidence: ambiguous ? Math.min(winner.confidence, runnerUp?.confidence ?? winner.confidence) : winner.confidence,
      sourcePage: winner.sourcePage,
      sourceTextSnippet: winner.sourceTextSnippet,
      matchedLabel: winner.matchedLabel,
      alternatives,
      extractionMethod: winner.extractionMethod,
      status: ambiguous ? "ambiguous" : "extracted"
    };
    audit[field] = {
      topCandidates: uniqueCandidates.slice(0, 8),
      selectedCandidate: ambiguous ? null : winner,
      rejectedAlternatives
    };

    parserLogger.info("Final reconciled field chosen.", {
      field,
      value: fields[field]?.displayValue,
      status: fields[field]?.status,
      confidence: fields[field]?.confidence,
      sourcePage: fields[field]?.sourcePage
    });

    if (ambiguous) {
      const ambiguity = {
        field,
        reason: lowConfidence
          ? "Melhor candidato abaixo do limiar minimo de confianca."
          : "Candidatos com valores diferentes e pontuacao/confianca semelhante.",
        candidates: uniqueCandidates.slice(0, 6)
      };
      ambiguities.push(ambiguity);
      parserLogger.warn("Generated field ambiguity.", ambiguity);
    }
  }

  return {
    fields,
    ambiguities,
    audit
  };
}
