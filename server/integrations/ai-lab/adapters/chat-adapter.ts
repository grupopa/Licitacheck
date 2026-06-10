/**
 * chat-adapter.ts
 *
 * Transforma a resposta bruta do AI Lab para chat
 * no modelo interno do LicitaCheck.
 */

import type { ChatOutput } from "../contracts";

/**
 * Resposta bruta do AI Lab para chat
 */
interface AiLabChatRawResponse {
  resposta?: string;
  answer?: string;
  confianca?: number;
  confidence?: number;
  limitacoes?: string[];
  limitations?: string[];
  fontes?: string[];
  sources?: string[];
}

/**
 * Transforma resposta do AI Lab para modelo interno
 */
export function adaptChatResponse(raw: AiLabChatRawResponse): ChatOutput {
  return {
    answer: raw.resposta ?? raw.answer ?? "",
    confidence: typeof raw.confianca === "number"
      ? raw.confianca
      : typeof raw.confidence === "number"
        ? raw.confidence
        : 0,
    limitations: raw.limitacoes ?? raw.limitations ?? [],
    sources: raw.fontes ?? raw.sources ?? [],
  };
}
