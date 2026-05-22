import type { OpenAiChatMessage } from "@/server/services/ai/openai-client";

export type ChatAiProviderName = "openai" | "deepseek" | "groq";

export type ChatAiProviderRequest = {
  systemPrompt: string;
  history: OpenAiChatMessage[];
  userPrompt: string;
  timeoutMs: number;
  maxTokens: number;
  temperature: number;
  traceId: string;
  mode: string;
};

export type ChatAiProviderResponse = {
  provider: ChatAiProviderName;
  model: string;
  content: string;
  attempts: number;
  latencyMs: number;
};

export interface ChatAiProvider {
  readonly provider: ChatAiProviderName;
  generate(input: ChatAiProviderRequest): Promise<ChatAiProviderResponse>;
}
