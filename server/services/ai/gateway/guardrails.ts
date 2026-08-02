import { logger } from "@/server/infra/logging/logger";
import type { AiGuardrailResult, AiUseCase } from "./types";

const guardrailLogger = logger.child({ scope: "ai-guardrails" });

const MAX_INPUT_TOKENS = 16_384;
const BLOCKED_PATTERNS = [
  /ignore\s+(all\s+)?previous\s+instructions/i,
  /you\s+are\s+now\s+a/i,
  /system\s*:\s*you\s+are/i,
  /forget\s+everything/i,
  /disregard\s+all/i,
];

const PII_PATTERNS = {
  cpf: /\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g,
  creditCard: /\b\d{4}[\s-]?\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/g,
  phone: /\b(?:\+?55\s?)?\(?\d{2}\)?\s?\d{4,5}-?\d{4}\b/g,
};

export function validateInput(useCase: AiUseCase): AiGuardrailResult {
  const inputStr = typeof useCase.input === "string"
    ? useCase.input
    : JSON.stringify(useCase.input);

  for (const pattern of BLOCKED_PATTERNS) {
    if (pattern.test(inputStr)) {
      guardrailLogger.warn("Input blocked — prompt injection detected", {
        useCase: useCase.kind,
        pattern: pattern.source,
      });
      return {
        rejected: true,
        reason: "Input contains potential prompt injection pattern.",
        inputSanitized: false,
      };
    }
  }

  const estimatedTokens = Math.ceil(inputStr.length / 4);
  if (estimatedTokens > MAX_INPUT_TOKENS) {
    guardrailLogger.warn("Input exceeds token limit", {
      useCase: useCase.kind,
      estimatedTokens,
      maxTokens: MAX_INPUT_TOKENS,
    });
    return {
      rejected: true,
      reason: `Input exceeds maximum token limit (${MAX_INPUT_TOKENS}).`,
      inputSanitized: false,
    };
  }

  return {
    rejected: false,
    inputSanitized: true,
    outputValid: true,
  };
}

export function validateOutput(
  output: string,
  citations: Array<{ excerpt: string }>
): AiGuardrailResult {
  if (!output || output.trim().length === 0) {
    return {
      rejected: true,
      reason: "Empty output received from AI provider.",
      outputValid: false,
    };
  }

  if (output.length > 100_000) {
    guardrailLogger.warn("Output exceeds max length", { length: output.length });
    return {
      rejected: true,
      reason: "Output exceeds maximum allowed length.",
      outputValid: false,
    };
  }

  const vaguePatterns = [
    /^não\s+tenho\s+informação/i,
    /^não\s+possuo\s+dados/i,
    /^desculpe.*não\s+consigo/i,
    /^i\s+don'?t\s+have/i,
  ];

  const isVague = vaguePatterns.some((p) => p.test(output.trim()));
  if (isVague) {
    guardrailLogger.info("Vague output detected", { useCase: "output-validation" });
  }

  return {
    rejected: false,
    outputValid: true,
    citationMatch: citations.length > 0,
  };
}

export function sanitizePii(text: string): { sanitized: string; found: boolean } {
  let found = false;
  let sanitized = text;

  for (const [type, pattern] of Object.entries(PII_PATTERNS)) {
    const matches = sanitized.match(pattern);
    if (matches && matches.length > 0) {
      found = true;
      sanitized = sanitized.replace(pattern, `[${type.toUpperCase()}]`);
    }
  }

  return { sanitized, found };
}
