import JSON5 from "json5";
import { jsonrepair } from "jsonrepair";
import { z } from "zod";

type OpenAiMessageRole = "system" | "user" | "assistant";

export type OpenAiChatContentPart =
  | {
      type: "text";
      text: string;
    }
  | {
      type: "image_url";
      image_url: {
        url: string;
        detail?: "low" | "high" | "auto";
      };
    };

export type OpenAiChatMessage = {
  role: OpenAiMessageRole;
  content: string | OpenAiChatContentPart[];
};

export type OpenAIRequestErrorCode =
  | "OPENAI_TIMEOUT"
  | "OPENAI_UNREACHABLE"
  | "OPENAI_RATE_LIMIT"
  | "OPENAI_HTTP_ERROR"
  | "OPENAI_INVALID_RESPONSE"
  | "OPENAI_EMPTY_RESPONSE"
  | "OPENAI_RESPONSE_JSON_INVALID"
  | "OPENAI_RESPONSE_SCHEMA_INVALID";

export class OpenAIRequestError extends Error {
  readonly code: OpenAIRequestErrorCode;
  readonly status: number | null;
  readonly responseBody: string | null;
  readonly retryAfterMs: number | null;
  override readonly cause: unknown;

  constructor(input: {
    code: OpenAIRequestErrorCode;
    message: string;
    status?: number | null;
    responseBody?: string | null;
    retryAfterMs?: number | null;
    cause?: unknown;
  }) {
    super(input.message);
    this.name = "OpenAIRequestError";
    this.code = input.code;
    this.status = input.status ?? null;
    this.responseBody = input.responseBody ?? null;
    this.retryAfterMs = input.retryAfterMs ?? null;
    this.cause = input.cause;
  }
}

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

  throw new Error("OpenAI response did not contain a valid JSON object.");
}

export async function generateOpenAiChatCompletion(input: {
  baseUrl: string;
  apiKey: string;
  model: string;
  messages: OpenAiChatMessage[];
  timeoutMs: number;
  maxTokens?: number;
  temperature?: number;
  responseAsJson?: boolean;
  extraHeaders?: Record<string, string | undefined>;
}) {
  if (typeof window !== "undefined") {
    throw new OpenAIRequestError({
      code: "OPENAI_UNREACHABLE",
      message: "OpenAI client must run on server-side only."
    });
  }

  if (!input.apiKey.trim()) {
    throw new OpenAIRequestError({
      code: "OPENAI_UNREACHABLE",
      message: "OpenAI API key is missing."
    });
  }

  const requestUrl = `${normalizeBaseUrl(input.baseUrl)}/chat/completions`;
  let response: Response;

  try {
    const dynamicHeaders =
      input.extraHeaders && typeof input.extraHeaders === "object"
        ? Object.fromEntries(
            Object.entries(input.extraHeaders).filter(
              (entry): entry is [string, string] => typeof entry[1] === "string" && entry[1].trim().length > 0
            )
          )
        : {};

    response = await fetch(requestUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${input.apiKey}`,
        ...dynamicHeaders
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
      throw new OpenAIRequestError({
        code: "OPENAI_TIMEOUT",
        message: `OpenAI request timed out after ${input.timeoutMs}ms.`,
        cause: error
      });
    }

    throw new OpenAIRequestError({
      code: "OPENAI_UNREACHABLE",
      message: "Failed to reach OpenAI API.",
      cause: error
    });
  }

  const rawBody = await response.text();
  const retryAfterMs = parseRetryAfterMs(response.headers.get("retry-after"));

  if (!response.ok) {
    if (response.status === 429) {
      throw new OpenAIRequestError({
        code: "OPENAI_RATE_LIMIT",
        message: "OpenAI-compatible request hit rate/quota limit.",
        status: response.status,
        responseBody: rawBody ? limitText(rawBody, 1200) : null,
        retryAfterMs
      });
    }

    throw new OpenAIRequestError({
      code: "OPENAI_HTTP_ERROR",
      message: `OpenAI request failed with status ${response.status}.`,
      status: response.status,
      responseBody: rawBody ? limitText(rawBody, 1200) : null,
      retryAfterMs
    });
  }

  let payload: unknown;
  try {
    payload = JSON.parse(rawBody);
  } catch (error) {
    throw new OpenAIRequestError({
      code: "OPENAI_INVALID_RESPONSE",
      message: "OpenAI returned invalid JSON body.",
      responseBody: rawBody ? limitText(rawBody, 1200) : null,
      cause: error
    });
  }

  const typed = payload as {
    model?: string;
    choices?: Array<{
      message?: {
        role?: string;
        content?: string | Array<{ type?: string; text?: string }>;
      };
    }>;
  };

  const choice = typed.choices?.[0];
  const contentValue = choice?.message?.content;
  const content =
    typeof contentValue === "string"
      ? contentValue.trim()
      : Array.isArray(contentValue)
        ? contentValue
            .map((part) => (typeof part?.text === "string" ? part.text : ""))
            .join("\n")
            .trim()
        : "";

  if (!content) {
    throw new OpenAIRequestError({
      code: "OPENAI_EMPTY_RESPONSE",
      message: "OpenAI response does not contain message content.",
      responseBody: rawBody ? limitText(rawBody, 1200) : null
    });
  }

  return {
    model: typed.model ?? input.model,
    content
  };
}

export async function generateOpenAiJson<T>(input: {
  baseUrl: string;
  apiKey: string;
  model: string;
  system: string;
  prompt: string;
  schema: z.ZodType<T>;
  timeoutMs: number;
  maxTokens?: number;
  extraHeaders?: Record<string, string | undefined>;
}) {
  const response = await generateOpenAiChatCompletion({
    baseUrl: input.baseUrl,
    apiKey: input.apiKey,
    model: input.model,
    timeoutMs: input.timeoutMs,
    maxTokens: input.maxTokens,
    temperature: 0.2,
    responseAsJson: true,
    extraHeaders: input.extraHeaders,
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
    throw new OpenAIRequestError({
      code: "OPENAI_RESPONSE_JSON_INVALID",
      message: "OpenAI-compatible text response did not contain valid JSON.",
      responseBody: limitText(response.content, 1200),
      cause: error
    });
  }

  const dataResult = input.schema.safeParse(parsed);

  if (!dataResult.success) {
    throw new OpenAIRequestError({
      code: "OPENAI_RESPONSE_SCHEMA_INVALID",
      message: "OpenAI-compatible JSON response did not match expected schema.",
      responseBody: limitText(response.content, 1200),
      cause: dataResult.error
    });
  }

  return {
    model: response.model,
    data: dataResult.data
  };
}
