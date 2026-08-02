import { z } from "zod";
import JSON5 from "json5";
import { jsonrepair } from "jsonrepair";

import { logger } from "@/server/infra/logging/logger";

const ollamaResponseSchema = z.object({
  model: z.string().min(1),
  response: z.string(),
  done: z.boolean().optional()
});

export type OllamaRequestErrorCode =
  | "OLLAMA_TIMEOUT"
  | "OLLAMA_UNREACHABLE"
  | "OLLAMA_HTTP_ERROR"
  | "OLLAMA_INVALID_RESPONSE_BODY"
  | "OLLAMA_INVALID_RESPONSE_PAYLOAD"
  | "OLLAMA_RESPONSE_JSON_INVALID"
  | "OLLAMA_RESPONSE_SCHEMA_INVALID";

const recoverableResponseErrorCodes: ReadonlySet<OllamaRequestErrorCode> = new Set([
  "OLLAMA_INVALID_RESPONSE_BODY",
  "OLLAMA_INVALID_RESPONSE_PAYLOAD",
  "OLLAMA_RESPONSE_JSON_INVALID",
  "OLLAMA_RESPONSE_SCHEMA_INVALID"
]);

export class OllamaRequestError extends Error {
  readonly code: OllamaRequestErrorCode;
  readonly status: number | null;
  readonly responseBody: string | null;
  override readonly cause: unknown;

  constructor(input: {
    code: OllamaRequestErrorCode;
    message: string;
    status?: number | null;
    responseBody?: string | null;
    cause?: unknown;
  }) {
    super(input.message);
    this.name = "OllamaRequestError";
    this.code = input.code;
    this.status = input.status ?? null;
    this.responseBody = input.responseBody ?? null;
    this.cause = input.cause;
  }
}

function resolveGenerateUrl(baseUrl: string) {
  const normalized = baseUrl.replace(/\/+$/, "");

  if (normalized.endsWith("/api/generate")) {
    return normalized;
  }

  if (normalized.endsWith("/api")) {
    return `${normalized}/generate`;
  }

  return `${normalized}/api/generate`;
}

function parseJsonObject(payload: string) {
  const direct = payload.trim();
  const tryParse = (value: string) => {
    try {
      return JSON.parse(value) as unknown;
    } catch (error) {
      logger.warn("Ollama JSON.parse failed, trying JSON5", { error: String(error) });
    }

    try {
      return JSON5.parse(value) as unknown;
    } catch (error) {
      logger.warn("Ollama JSON5.parse failed, trying jsonrepair", { error: String(error) });
    }

    try {
      return JSON.parse(jsonrepair(value)) as unknown;
    } catch (error) {
      logger.warn("Ollama jsonrepair parse failed", { error: String(error) });
    }

    return null;
  };

  const directParsed = tryParse(direct);
  if (directParsed && typeof directParsed === "object") {
    return directParsed;
  }

  const start = direct.indexOf("{");
  const end = direct.lastIndexOf("}");

  if (start >= 0 && end > start) {
    const clipped = direct.slice(start, end + 1);
    const clippedParsed = tryParse(clipped);

    if (clippedParsed && typeof clippedParsed === "object") {
      return clippedParsed;
    }
  }

  throw new Error("Ollama response did not contain a valid JSON object.");
}

function limitText(value: string, maxLength: number) {
  if (value.length <= maxLength) {
    return value;
  }

  return `${value.slice(0, maxLength - 1).trim()}...`;
}

function isAbortError(error: unknown) {
  if (!error || typeof error !== "object") {
    return false;
  }

  const name =
    "name" in error && typeof error.name === "string" ? error.name.toLowerCase().trim() : "";

  return name === "timeouterror" || name === "aborterror";
}

async function requestOllamaPayload(input: {
  baseUrl: string;
  model: string;
  system: string;
  prompt: string;
  timeoutMs: number;
  keepAlive?: string;
  maxTokens?: number;
}) {
  const requestUrl = resolveGenerateUrl(input.baseUrl);
  let response: Response;

  try {
    response = await fetch(requestUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: input.model,
        system: input.system,
        prompt: input.prompt,
        format: "json",
        stream: false,
        keep_alive: input.keepAlive,
        options: {
          temperature: 0.2,
          num_predict: input.maxTokens
        }
      }),
      signal: AbortSignal.timeout(input.timeoutMs)
    });
  } catch (error) {
    if (isAbortError(error)) {
      throw new OllamaRequestError({
        code: "OLLAMA_TIMEOUT",
        message: `Ollama request timed out after ${input.timeoutMs}ms.`,
        cause: error
      });
    }

    throw new OllamaRequestError({
      code: "OLLAMA_UNREACHABLE",
      message: `Failed to reach Ollama at ${requestUrl}.`,
      cause: error
    });
  }

  const rawBody = await response.text();

  if (!response.ok) {
    throw new OllamaRequestError({
      code: "OLLAMA_HTTP_ERROR",
      message: `Ollama request failed with status ${response.status}.`,
      status: response.status,
      responseBody: rawBody ? limitText(rawBody, 400) : null
    });
  }

  let parsedBody: unknown;

  try {
    parsedBody = JSON.parse(rawBody);
  } catch (error) {
    throw new OllamaRequestError({
      code: "OLLAMA_INVALID_RESPONSE_BODY",
      message: "Ollama returned an invalid JSON response body.",
      responseBody: rawBody ? limitText(rawBody, 400) : null,
      cause: error
    });
  }

  const payloadResult = ollamaResponseSchema.safeParse(parsedBody);

  if (!payloadResult.success) {
    throw new OllamaRequestError({
      code: "OLLAMA_INVALID_RESPONSE_PAYLOAD",
      message: "Ollama response body does not match the expected payload format.",
      responseBody: rawBody ? limitText(rawBody, 400) : null,
      cause: payloadResult.error
    });
  }

  return payloadResult.data;
}

function parseGeneratedData<T>(input: {
  schema: z.ZodType<T>;
  payloadResponse: string;
  responseBodyForDebug: string;
}) {
  let parsed: unknown;

  try {
    parsed = parseJsonObject(input.payloadResponse);
  } catch (error) {
    throw new OllamaRequestError({
      code: "OLLAMA_RESPONSE_JSON_INVALID",
      message: "Ollama text response did not contain valid JSON.",
      responseBody: limitText(input.responseBodyForDebug, 400),
      cause: error
    });
  }

  const dataResult = input.schema.safeParse(parsed);

  if (!dataResult.success) {
    throw new OllamaRequestError({
      code: "OLLAMA_RESPONSE_SCHEMA_INVALID",
      message: "Ollama JSON response did not match the expected schema.",
      responseBody: limitText(input.responseBodyForDebug, 400),
      cause: dataResult.error
    });
  }

  return dataResult.data;
}

export async function generateOllamaJson<T>(input: {
  baseUrl: string;
  model: string;
  system: string;
  prompt: string;
  schema: z.ZodType<T>;
  timeoutMs: number;
  keepAlive?: string;
  maxTokens?: number;
}) {
  const prompts = [
    input.prompt,
    `${input.prompt}\n\nIMPORTANTE: responda APENAS com JSON valido, sem markdown, sem comentarios e sem blocos de codigo.`
  ];

  let lastError: unknown = null;

  for (let index = 0; index < prompts.length; index += 1) {
    const prompt = prompts[index];

    try {
      const payload = await requestOllamaPayload({
        baseUrl: input.baseUrl,
        model: input.model,
        system: input.system,
        prompt,
        timeoutMs: input.timeoutMs,
        keepAlive: input.keepAlive,
        maxTokens: input.maxTokens
      });
      const data = parseGeneratedData({
        schema: input.schema,
        payloadResponse: payload.response,
        responseBodyForDebug: payload.response
      });

      return {
        model: payload.model,
        data
      };
    } catch (error) {
      lastError = error;

      if (
        index === prompts.length - 1 ||
        !(error instanceof OllamaRequestError) ||
        !recoverableResponseErrorCodes.has(error.code)
      ) {
        throw error;
      }
    }
  }

  throw lastError instanceof Error ? lastError : new Error("Ollama request failed.");
}
