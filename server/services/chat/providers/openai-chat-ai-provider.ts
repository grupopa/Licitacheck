import { logger } from "@/server/infra/logging/logger";
import {
  generateOpenAiChatCompletion,
  OpenAIRequestError
} from "@/server/services/ai/openai-client";
import type {
  ChatAiProvider,
  ChatAiProviderRequest,
  ChatAiProviderResponse
} from "@/server/services/chat/providers/chat-ai-provider";

const providerLogger = logger.child({
  scope: "chat-openai-provider"
});

function isRetryableOpenAiError(error: unknown) {
  if (!(error instanceof OpenAIRequestError)) {
    return false;
  }

  if (error.code === "OPENAI_TIMEOUT" || error.code === "OPENAI_UNREACHABLE") {
    return true;
  }

  if (error.code === "OPENAI_RATE_LIMIT") {
    return true;
  }

  if (error.code !== "OPENAI_HTTP_ERROR") {
    return false;
  }

  if (error.status === null) {
    return false;
  }

  return (
    error.status === 408 ||
    error.status === 409 ||
    error.status === 425 ||
    error.status === 429 ||
    error.status >= 500
  );
}

function wait(ms: number) {
  return new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });
}

type OpenAiChatAiProviderOptions = {
  provider?: "openai" | "deepseek";
  baseUrl: string;
  apiKey: string;
  model: string;
  maxRetries: number;
  retryBackoffMs: number;
  defaultTimeoutMs: number;
};

export class OpenAiChatAiProvider implements ChatAiProvider {
  readonly provider: "openai" | "deepseek";

  private readonly maxRetries: number;
  private readonly retryBackoffMs: number;

  constructor(private options: OpenAiChatAiProviderOptions) {
    this.provider = options.provider ?? "openai";
    this.maxRetries = Math.min(Math.max(options.maxRetries, 0), 3);
    this.retryBackoffMs = Math.min(Math.max(options.retryBackoffMs, 150), 3000);
  }

  async generate(input: ChatAiProviderRequest): Promise<ChatAiProviderResponse> {
    const startedAt = Date.now();
    const attemptsAllowed = this.maxRetries + 1;
    let attempt = 0;

    while (attempt < attemptsAllowed) {
      attempt += 1;
      const attemptStartedAt = Date.now();

      try {
        const response = await generateOpenAiChatCompletion({
          baseUrl: this.options.baseUrl,
          apiKey: this.options.apiKey,
          model: this.options.model,
          timeoutMs: input.timeoutMs || this.options.defaultTimeoutMs,
          maxTokens: input.maxTokens,
          temperature: input.temperature,
          messages: [
            {
              role: "system",
              content: input.systemPrompt
            },
            ...input.history.slice(-8),
            {
              role: "user",
              content: input.userPrompt
            }
          ]
        });

        const latencyMs = Date.now() - startedAt;
        providerLogger.info("Chat OpenAI request completed.", {
          traceId: input.traceId,
          mode: input.mode,
          attempt,
          attemptsAllowed,
          attemptLatencyMs: Date.now() - attemptStartedAt,
          latencyMs,
          model: response.model
        });

        return {
          provider: this.provider,
          model: response.model,
          content: response.content,
          attempts: attempt,
          latencyMs
        };
      } catch (error) {
        const retryable = isRetryableOpenAiError(error);
        const canRetry = retryable && attempt < attemptsAllowed;

        providerLogger.warn("Chat OpenAI request failed.", {
          traceId: input.traceId,
          mode: input.mode,
          attempt,
          attemptsAllowed,
          retryable,
          canRetry,
          error
        });

        if (!canRetry) {
          throw error;
        }

        const backoffMs = Math.round(this.retryBackoffMs * Math.pow(2, attempt - 1));
        await wait(backoffMs);
      }
    }

    throw new OpenAIRequestError({
      code: "OPENAI_UNREACHABLE",
      message: "OpenAI provider exited retry loop unexpectedly."
    });
  }
}
