import { z } from "zod";
import JSON5 from "json5";
import { jsonrepair } from "jsonrepair";

export type GeminiRequestErrorCode =
  | "GEMINI_TIMEOUT"
  | "GEMINI_UNREACHABLE"
  | "GEMINI_RATE_LIMIT"
  | "GEMINI_HTTP_ERROR"
  | "GEMINI_INVALID_RESPONSE_BODY"
  | "GEMINI_INVALID_RESPONSE_PAYLOAD"
  | "GEMINI_EMPTY_RESPONSE"
  | "GEMINI_RESPONSE_JSON_INVALID"
  | "GEMINI_RESPONSE_SCHEMA_INVALID";

export class GeminiRequestError extends Error {
  readonly code: GeminiRequestErrorCode;
  readonly status: number | null;
  readonly responseBody: string | null;
  readonly retryAfterMs: number | null;
  override readonly cause: unknown;

  constructor(input: {
    code: GeminiRequestErrorCode;
    message: string;
    status?: number | null;
    responseBody?: string | null;
    retryAfterMs?: number | null;
    cause?: unknown;
  }) {
    super(input.message);
    this.name = "GeminiRequestError";
    this.code = input.code;
    this.status = input.status ?? null;
    this.responseBody = input.responseBody ?? null;
    this.retryAfterMs = input.retryAfterMs ?? null;
    this.cause = input.cause;
  }
}

const geminiResponseSchema = z.object({
  candidates: z
    .array(
      z.object({
        content: z
          .object({
            parts: z.array(
              z.object({
                text: z.string().optional()
              })
            )
          })
          .optional()
      })
    )
    .optional(),
  modelVersion: z.string().optional()
});

function resolveGenerateUrl(baseUrl: string, model: string, apiKey: string) {
  const normalizedBase = baseUrl.replace(/\/+$/, "");
  const encodedModel = encodeURIComponent(model.trim());
  const encodedApiKey = encodeURIComponent(apiKey.trim());

  return `${normalizedBase}/models/${encodedModel}:generateContent?key=${encodedApiKey}`;
}

function limitText(value: string, maxLength: number) {
  if (value.length <= maxLength) {
    return value;
  }

  return `${value.slice(0, maxLength - 1).trim()}...`;
}

function parseRetryAfterMs(headerValue: string | null) {
  if (!headerValue) {
    return null;
  }

  const numericSeconds = Number(headerValue);
  if (Number.isFinite(numericSeconds) && numericSeconds > 0) {
    return Math.round(numericSeconds * 1000);
  }

  const retryDateMs = Date.parse(headerValue);
  if (!Number.isNaN(retryDateMs)) {
    const delta = retryDateMs - Date.now();
    if (delta > 0) {
      return delta;
    }
  }

  return null;
}

function isAbortError(error: unknown) {
  if (!error || typeof error !== "object") {
    return false;
  }

  const name =
    "name" in error && typeof error.name === "string" ? error.name.toLowerCase().trim() : "";

  return name === "timeouterror" || name === "aborterror";
}

function parseJsonObject(payload: string) {
  const direct = payload.trim();
  const tryParse = (value: string) => {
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

  throw new Error("Gemini response did not contain a valid JSON object.");
}

export async function generateGeminiJson<T>(input: {
  baseUrl: string;
  apiKey: string;
  model: string;
  system: string;
  prompt: string;
  schema: z.ZodType<T>;
  timeoutMs: number;
  maxTokens?: number;
}) {
  if (typeof window !== "undefined") {
    throw new GeminiRequestError({
      code: "GEMINI_UNREACHABLE",
      message: "Gemini client must run on server-side only."
    });
  }

  if (!input.apiKey.trim()) {
    throw new GeminiRequestError({
      code: "GEMINI_UNREACHABLE",
      message: "Gemini API key is missing."
    });
  }

  const requestUrl = resolveGenerateUrl(input.baseUrl, input.model, input.apiKey);
  let response: Response;

  try {
    response = await fetch(requestUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        systemInstruction: {
          role: "system",
          parts: [{ text: input.system }]
        },
        contents: [
          {
            role: "user",
            parts: [{ text: input.prompt }]
          }
        ],
        generationConfig: {
          temperature: 0.2,
          responseMimeType: "application/json",
          maxOutputTokens: input.maxTokens
        }
      }),
      signal: AbortSignal.timeout(input.timeoutMs)
    });
  } catch (error) {
    if (isAbortError(error)) {
      throw new GeminiRequestError({
        code: "GEMINI_TIMEOUT",
        message: `Gemini request timed out after ${input.timeoutMs}ms.`,
        cause: error
      });
    }

    throw new GeminiRequestError({
      code: "GEMINI_UNREACHABLE",
      message: `Failed to reach Gemini API at ${requestUrl}.`,
      cause: error
    });
  }

  const rawBody = await response.text();
  const retryAfterMs = parseRetryAfterMs(response.headers.get("retry-after"));

  if (!response.ok) {
    if (response.status === 429) {
      throw new GeminiRequestError({
        code: "GEMINI_RATE_LIMIT",
        message: "Gemini request hit rate/quota limit.",
        status: response.status,
        responseBody: rawBody ? limitText(rawBody, 500) : null,
        retryAfterMs
      });
    }

    throw new GeminiRequestError({
      code: "GEMINI_HTTP_ERROR",
      message: `Gemini request failed with status ${response.status}.`,
      status: response.status,
      responseBody: rawBody ? limitText(rawBody, 500) : null,
      retryAfterMs
    });
  }

  let parsedBody: unknown;

  try {
    parsedBody = JSON.parse(rawBody);
  } catch (error) {
    throw new GeminiRequestError({
      code: "GEMINI_INVALID_RESPONSE_BODY",
      message: "Gemini returned an invalid JSON response body.",
      responseBody: rawBody ? limitText(rawBody, 500) : null,
      cause: error
    });
  }

  const payloadResult = geminiResponseSchema.safeParse(parsedBody);

  if (!payloadResult.success) {
    throw new GeminiRequestError({
      code: "GEMINI_INVALID_RESPONSE_PAYLOAD",
      message: "Gemini response body does not match the expected payload format.",
      responseBody: rawBody ? limitText(rawBody, 500) : null,
      cause: payloadResult.error
    });
  }

  const text =
    payloadResult.data.candidates
      ?.flatMap((candidate) => candidate.content?.parts ?? [])
      .map((part) => (typeof part.text === "string" ? part.text : ""))
      .join("\n")
      .trim() ?? "";

  if (!text) {
    throw new GeminiRequestError({
      code: "GEMINI_EMPTY_RESPONSE",
      message: "Gemini response did not include text content.",
      responseBody: rawBody ? limitText(rawBody, 500) : null
    });
  }

  let parsed: unknown;

  try {
    parsed = parseJsonObject(text);
  } catch (error) {
    throw new GeminiRequestError({
      code: "GEMINI_RESPONSE_JSON_INVALID",
      message: "Gemini text response did not contain valid JSON.",
      responseBody: limitText(text, 500),
      cause: error
    });
  }

  const dataResult = input.schema.safeParse(parsed);

  if (!dataResult.success) {
    throw new GeminiRequestError({
      code: "GEMINI_RESPONSE_SCHEMA_INVALID",
      message: "Gemini JSON response did not match the expected schema.",
      responseBody: limitText(text, 500),
      cause: dataResult.error
    });
  }

  return {
    model: payloadResult.data.modelVersion ?? input.model,
    data: dataResult.data
  };
}
