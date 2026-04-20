import JSON5 from "json5";
import { jsonrepair } from "jsonrepair";
import { z } from "zod";

export const decisionAiEnrichmentResponseSchema = z
  .strictObject({
    executiveMessageRefined: z.string().trim().min(1).max(900),
    subheadlineRefined: z.string().trim().min(1).max(220),
    additionalInsights: z.array(z.string().trim().min(1).max(220)).max(6),
    riskHighlights: z.array(z.string().trim().min(1).max(220)).max(6)
  });

export type DecisionAiEnrichmentResponse = z.infer<typeof decisionAiEnrichmentResponseSchema>;

function tryParseJson(value: string): unknown | null {
  try {
    return JSON.parse(value) as unknown;
  } catch {}

  try {
    return JSON5.parse(value) as unknown;
  } catch {}

  try {
    return JSON.parse(jsonrepair(value)) as unknown;
  } catch {}

  return null;
}

export function parseDecisionAiResponse(raw: string): DecisionAiEnrichmentResponse {
  const trimmed = raw.trim();
  const direct = tryParseJson(trimmed);

  if (direct) {
    return decisionAiEnrichmentResponseSchema.parse(direct);
  }

  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i)?.[1]?.trim();
  if (fenced) {
    const parsedFence = tryParseJson(fenced);
    if (parsedFence) {
      return decisionAiEnrichmentResponseSchema.parse(parsedFence);
    }
  }

  const start = trimmed.indexOf("{");
  const end = trimmed.lastIndexOf("}");

  if (start >= 0 && end > start) {
    const clipped = trimmed.slice(start, end + 1);
    const parsedClipped = tryParseJson(clipped);

    if (parsedClipped) {
      return decisionAiEnrichmentResponseSchema.parse(parsedClipped);
    }
  }

  throw new Error("Decision AI enrichment response is not valid JSON.");
}
