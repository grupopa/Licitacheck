import { logger } from "@/server/logging/logger";
import { serverEnv } from "@/server/config/env";
import { getRuntimeAiProvider } from "@/server/services/ai/ai-provider-config";
import { generateOllamaJson } from "@/server/services/ai/ollama-client";
import { generateOpenAiJson } from "@/server/services/ai/openai-client";
import { generateGroqJson } from "@/server/services/ai/groq-client";
import { generateGeminiJson } from "@/server/services/ai/gemini-client";
import type {
  DecisionEngineInput,
  DecisionEngineOutput
} from "@/src/modules/decision-engine/domain/decision.types";
import {
  buildDecisionAiPromptPayload,
  buildDecisionAiSystemPrompt,
  buildDecisionAiUserPrompt
} from "@/src/modules/decision-engine/ai/ai-prompt.builder";
import {
  decisionAiEnrichmentResponseSchema,
  type DecisionAiEnrichmentResponse
} from "@/src/modules/decision-engine/ai/ai-response.parser";
import { guardDecisionAiEnrichment } from "@/src/modules/decision-engine/ai/ai-guard";

const decisionAiLogger = logger.child({
  scope: "decision-engine-ai"
});

export type DecisionAiProvider = (input: {
  system: string;
  prompt: string;
}) => Promise<DecisionAiEnrichmentResponse>;

export type DecisionAiEnrichmentOptions = {
  provider?: DecisionAiProvider;
  enabled?: boolean;
};

async function defaultDecisionAiProvider(input: {
  system: string;
  prompt: string;
}): Promise<DecisionAiEnrichmentResponse> {
  const provider = await getRuntimeAiProvider();

  if (provider === "openai") {
    if (!serverEnv.openaiApiKey) {
      throw new Error("OPENAI_API_KEY is not configured.");
    }

    const response = await generateOpenAiJson({
      baseUrl: serverEnv.OPENAI_BASE_URL,
      apiKey: serverEnv.openaiApiKey,
      model: serverEnv.OPENAI_MODEL,
      system: input.system,
      prompt: input.prompt,
      schema: decisionAiEnrichmentResponseSchema,
      timeoutMs: Math.max(serverEnv.OPENAI_TIMEOUT_MS, 15000),
      maxTokens: 700
    });

    return response.data;
  }

  if (provider === "ollama") {
    const response = await generateOllamaJson({
      baseUrl: serverEnv.OLLAMA_BASE_URL,
      model: serverEnv.OLLAMA_MODEL,
      system: input.system,
      prompt: input.prompt,
      schema: decisionAiEnrichmentResponseSchema,
      timeoutMs: Math.max(serverEnv.OLLAMA_TIMEOUT_MS, 20000),
      maxTokens: 700
    });

    return response.data;
  }

  if (provider === "groq") {
    if (!serverEnv.groqApiKey) {
      throw new Error("GROQ_API_KEY is not configured.");
    }

    const response = await generateGroqJson({
      baseUrl: serverEnv.GROQ_BASE_URL,
      apiKey: serverEnv.groqApiKey,
      model: serverEnv.GROQ_MODEL,
      system: input.system,
      prompt: input.prompt,
      schema: decisionAiEnrichmentResponseSchema,
      timeoutMs: Math.max(serverEnv.GROQ_TIMEOUT_MS, 15000),
      maxTokens: 700
    });

    return response.data;
  }

  if (!serverEnv.geminiApiKey) {
    throw new Error("GEMINI_API_KEY is not configured.");
  }

  const response = await generateGeminiJson({
    baseUrl: serverEnv.GEMINI_BASE_URL,
    apiKey: serverEnv.geminiApiKey,
    model: serverEnv.GEMINI_MODEL,
    system: input.system,
    prompt: input.prompt,
    schema: decisionAiEnrichmentResponseSchema,
    timeoutMs: Math.max(serverEnv.GEMINI_TIMEOUT_MS, 15000),
    maxTokens: 700
  });

  return response.data;
}

export async function enrichDecisionOutputWithAi(input: {
  source: DecisionEngineInput;
  output: DecisionEngineOutput;
  options?: DecisionAiEnrichmentOptions;
}): Promise<DecisionEngineOutput> {
  if (input.options?.enabled === false) {
    return input.output;
  }

  if (!input.options?.provider && !serverEnv.AI_ANALYSIS_ENABLED) {
    return input.output;
  }

  const payload = buildDecisionAiPromptPayload({
    source: input.source,
    output: input.output
  });
  const system = buildDecisionAiSystemPrompt();
  const prompt = buildDecisionAiUserPrompt(payload);
  const provider = input.options?.provider ?? defaultDecisionAiProvider;

  try {
    const aiResponse = await provider({
      system,
      prompt
    });
    const guarded = guardDecisionAiEnrichment({
      response: aiResponse,
      source: input.source,
      output: input.output
    });

    if (!guarded.ok) {
      decisionAiLogger.warn("Decision AI enrichment rejected.", {
        reason: guarded.reason,
        analysisId: input.source.analysisId
      });

      return {
        ...input.output,
        debug: {
          usedMock: input.output.debug?.usedMock ?? false,
          notes: [...(input.output.debug?.notes ?? []), `ai-enrichment-rejected:${guarded.reason}`]
        }
      };
    }

    return {
      ...input.output,
      executiveMessage: guarded.value.executiveMessageRefined,
      subheadline: guarded.value.subheadlineRefined,
      additionalInsights: guarded.value.additionalInsights,
      riskHighlights: guarded.value.riskHighlights,
      debug: {
        usedMock: input.output.debug?.usedMock ?? false,
        notes: [...(input.output.debug?.notes ?? []), "ai-enrichment-applied"]
      }
    };
  } catch (error) {
    decisionAiLogger.warn("Decision AI enrichment failed. Returning heuristic output.", {
      analysisId: input.source.analysisId,
      error
    });

    return {
      ...input.output,
      debug: {
        usedMock: input.output.debug?.usedMock ?? false,
        notes: [...(input.output.debug?.notes ?? []), "ai-enrichment-failed"]
      }
    };
  }
}
