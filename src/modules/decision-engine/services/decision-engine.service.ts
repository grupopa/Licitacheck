import { DecisionFinal } from "@/src/modules/decision-engine/domain/decision.enums";
import { decisionEngineInputSchema } from "@/src/modules/decision-engine/domain/decision.schemas";
import type {
  DecisionEngineInput,
  DecisionEngineOutput
} from "@/src/modules/decision-engine/domain/decision.types";
import {
  enrichDecisionOutputWithAi,
  type DecisionAiEnrichmentOptions
} from "@/src/modules/decision-engine/ai/ai-enrichment.service";
import { analyzeDecisionWithHeuristics } from "@/src/modules/decision-engine/heuristics/decision-heuristics";

export async function analyzeDecision(input: DecisionEngineInput): Promise<DecisionEngineOutput> {
  const parsedInput = decisionEngineInputSchema.parse(input);
  return analyzeDecisionWithHeuristics(parsedInput);
}

export async function analyzeDecisionWithAiEnrichment(
  input: DecisionEngineInput,
  options?: DecisionAiEnrichmentOptions
): Promise<DecisionEngineOutput> {
  const parsedInput = decisionEngineInputSchema.parse(input);
  const heuristicOutput = analyzeDecisionWithHeuristics(parsedInput);

  return enrichDecisionOutputWithAi({
    source: parsedInput,
    output: heuristicOutput,
    options
  });
}

export type OpportunityExecutiveDecision = "PRIORIZAR" | "ENTRAR_COM_CAUTELA" | "NAO_PRIORIZAR";

export function mapDecisionToOpportunityExecutiveStatus(
  decision: DecisionFinal
): OpportunityExecutiveDecision {
  if (decision === DecisionFinal.PARTICIPAR) {
    return "PRIORIZAR";
  }

  if (decision === DecisionFinal.NAO_PARTICIPAR) {
    return "NAO_PRIORIZAR";
  }

  return "ENTRAR_COM_CAUTELA";
}

export function buildDecisionRecommendationText(output: DecisionEngineOutput): string {
  return [
    output.commercialVerdict,
    output.executiveMessage,
    output.nextAction ? `Próximo passo: ${output.nextAction}.` : null
  ]
    .filter(Boolean)
    .join(" ");
}
