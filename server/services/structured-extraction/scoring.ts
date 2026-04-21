import type { EvidenceCandidate } from "@/server/services/structured-extraction/types";

export function confidenceFromEvidenceScore(score: number) {
  return Math.max(0.05, Math.min(0.99, 0.45 + score * 0.07));
}

export function rankCandidates(candidates: EvidenceCandidate[]) {
  return [...candidates].sort((left, right) => {
    if (right.score !== left.score) {
      return right.score - left.score;
    }
    if (right.confidence !== left.confidence) {
      return right.confidence - left.confidence;
    }
    if ((left.page ?? 9999) !== (right.page ?? 9999)) {
      return (left.page ?? 9999) - (right.page ?? 9999);
    }
    return String(left.value ?? "").localeCompare(String(right.value ?? ""));
  });
}
