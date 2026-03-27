import { z } from "zod";
import JSON5 from "json5";
import { jsonrepair } from "jsonrepair";

type GroqMessageRole = "system" | "user" | "assistant";

export type GroqChatMessage = {
  role: GroqMessageRole;
  content: string;
};

export type GroqRequestErrorCode =
  | "GROQ_TIMEOUT"
  | "GROQ_UNREACHABLE"
  | "GROQ_RATE_LIMIT"
  | "GROQ_HTTP_ERROR"
  | "GROQ_INVALID_RESPONSE_BODY"
  | "GROQ_INVALID_RESPONSE_PAYLOAD"
  | "GROQ_EMPTY_RESPONSE"
  | "GROQ_RESPONSE_JSON_INVALID"
  | "GROQ_RESPONSE_SCHEMA_INVALID";

export class GroqRequestError extends Error {
  readonly code: GroqRequestErrorCode;
  readonly status: number | null;
  readonly responseBody: string | null;
  readonly retryAfterMs: number | null;
  override readonly cause: unknown;

  constructor(input: {
    code: GroqRequestErrorCode;
    message: string;
    status?: number | null;
    responseBody?: string | null;
    retryAfterMs?: number | null;
    cause?: unknown;
  }) {
    super(input.message);
    this.name = "GroqRequestError";
    this.code = input.code;
    this.status = input.status ?? null;
    this.responseBody = input.responseBody ?? null;
    this.retryAfterMs = input.retryAfterMs ?? null;
    this.cause = input.cause;
  }
}

const groqResponseSchema = z.object({
  id: z.string().optional(),
  model: z.string().optional(),
  choices: z
    .array(
      z.object({
        message: z.object({
          role: z.string().optional(),
          content: z.union([z.string(), z.null()])
        })
      })
    )
    .optional()
});

function normalizeBaseUrl(baseUrl: string) {
  return baseUrl.replace(/\/+$/, "");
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

  throw new Error("Groq response did not contain a valid JSON object.");
}

export async function generateGroqChatCompletion(input: {
  baseUrl: string;
  apiKey: string;
  model: string;
  messages: GroqChatMessage[];
  timeoutMs: number;
  maxTokens?: number;
  temperature?: number;
  responseAsJson?: boolean;
}) {
  if (!input.apiKey.trim()) {
    throw new GroqRequestError({
      code: "GROQ_UNREACHABLE",
      message: "Groq API key is missing."
    });
  }

  const requestUrl = `${normalizeBaseUrl(input.baseUrl)}/chat/completions`;
  let response: Response;

  try {
    response = await fetch(requestUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${input.apiKey}`
      },
      body: JSON.stringify({
        model: input.model,
        messages: input.messages,
        max_tokens: input.maxTokens,
        temperature: input.temperature ?? 0.2,
        ...(input.responseAsJson ? { response_format: { type: "json_object" } } : {})
      }),
      signal: AbortSignal.timeout(input.timeoutMs)
    });
  } catch (error) {
    if (isAbortError(error)) {
      throw new GroqRequestError({
        code: "GROQ_TIMEOUT",
        message: `Groq request timed out after ${input.timeoutMs}ms.`,
        cause: error
      });
    }

    throw new GroqRequestError({
      code: "GROQ_UNREACHABLE",
      message: "Failed to reach Groq API.",
      cause: error
    });
  }

  const rawBody = await response.text();
  const retryAfterMs = parseRetryAfterMs(response.headers.get("retry-after"));

  if (!response.ok) {
    if (response.status === 429) {
      throw new GroqRequestError({
        code: "GROQ_RATE_LIMIT",
        message: "Groq request hit rate/quota limit.",
        status: response.status,
        responseBody: rawBody ? limitText(rawBody, 1200) : null,
        retryAfterMs
      });
    }

    throw new GroqRequestError({
      code: "GROQ_HTTP_ERROR",
      message: `Groq request failed with status ${response.status}.`,
      status: response.status,
      responseBody: rawBody ? limitText(rawBody, 1200) : null,
      retryAfterMs
    });
  }

  let parsedBody: unknown;

  try {
    parsedBody = JSON.parse(rawBody);
  } catch (error) {
    throw new GroqRequestError({
      code: "GROQ_INVALID_RESPONSE_BODY",
      message: "Groq returned an invalid JSON response body.",
      responseBody: rawBody ? limitText(rawBody, 1200) : null,
      cause: error
    });
  }

  const payloadResult = groqResponseSchema.safeParse(parsedBody);

  if (!payloadResult.success) {
    throw new GroqRequestError({
      code: "GROQ_INVALID_RESPONSE_PAYLOAD",
      message: "Groq response body does not match expected payload format.",
      responseBody: rawBody ? limitText(rawBody, 1200) : null,
      cause: payloadResult.error
    });
  }

  const content = payloadResult.data.choices?.[0]?.message?.content?.trim() ?? "";
  if (!content) {
    throw new GroqRequestError({
      code: "GROQ_EMPTY_RESPONSE",
      message: "Groq response does not contain message content.",
      responseBody: rawBody ? limitText(rawBody, 1200) : null
    });
  }

  return {
    model: payloadResult.data.model ?? input.model,
    content
  };
}

export async function generateGroqJson<T>(input: {
  baseUrl: string;
  apiKey: string;
  model: string;
  system: string;
  prompt: string;
  schema: z.ZodType<T>;
  timeoutMs: number;
  maxTokens?: number;
}) {
  const response = await generateGroqChatCompletion({
    baseUrl: input.baseUrl,
    apiKey: input.apiKey,
    model: input.model,
    timeoutMs: input.timeoutMs,
    maxTokens: input.maxTokens,
    temperature: 0.2,
    responseAsJson: true,
    messages: [
      {
        role: "system",
        content: input.system
      },
      {
        role: "user",
        content: input.prompt
      }
    ]
  });

  let parsed: unknown;

  try {
    parsed = parseJsonObject(response.content);
  } catch (error) {
    throw new GroqRequestError({
      code: "GROQ_RESPONSE_JSON_INVALID",
      message: "Groq text response did not contain valid JSON.",
      responseBody: limitText(response.content, 1200),
      cause: error
    });
  }

  const dataResult = input.schema.safeParse(parsed);

  if (!dataResult.success) {
    throw new GroqRequestError({
      code: "GROQ_RESPONSE_SCHEMA_INVALID",
      message: "Groq JSON response did not match expected schema.",
      responseBody: limitText(response.content, 1200),
      cause: dataResult.error
    });
  }

  return {
    model: response.model,
    data: dataResult.data
  };
}
