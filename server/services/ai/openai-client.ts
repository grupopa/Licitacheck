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
  | "OPENAI_HTTP_ERROR"
  | "OPENAI_INVALID_RESPONSE";

export class OpenAIRequestError extends Error {
  readonly code: OpenAIRequestErrorCode;
  readonly status: number | null;
  readonly responseBody: string | null;
  override readonly cause: unknown;

  constructor(input: {
    code: OpenAIRequestErrorCode;
    message: string;
    status?: number | null;
    responseBody?: string | null;
    cause?: unknown;
  }) {
    super(input.message);
    this.name = "OpenAIRequestError";
    this.code = input.code;
    this.status = input.status ?? null;
    this.responseBody = input.responseBody ?? null;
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

export async function generateOpenAiChatCompletion(input: {
  baseUrl: string;
  apiKey: string;
  model: string;
  messages: OpenAiChatMessage[];
  timeoutMs: number;
  maxTokens?: number;
  temperature?: number;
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
        temperature: input.temperature ?? 0.2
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

  if (!response.ok) {
    throw new OpenAIRequestError({
      code: "OPENAI_HTTP_ERROR",
      message: `OpenAI request failed with status ${response.status}.`,
      status: response.status,
      responseBody: rawBody ? limitText(rawBody, 1200) : null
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
      code: "OPENAI_INVALID_RESPONSE",
      message: "OpenAI response does not contain message content.",
      responseBody: rawBody ? limitText(rawBody, 1200) : null
    });
  }

  return {
    model: typed.model ?? input.model,
    content
  };
}
