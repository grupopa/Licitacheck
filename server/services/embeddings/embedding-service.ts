import { serverEnv } from "@/server/config/env";
import { logger } from "@/server/infra/logging/logger";

const embeddingLogger = logger.child({ scope: "embedding-service" });

// Dimensions for text-embedding-3-small (OpenAI) and nomic-embed-text (Ollama).
// Both produce 768-dim or 1536-dim — we normalise to 1536 for pgvector.
export const EMBEDDING_DIMENSIONS = 1536;

// --- OpenAI / OpenRouter embeddings ---

async function generateOpenAiEmbedding(text: string): Promise<number[] | null> {
  const apiKey = serverEnv.openaiApiKey;
  const baseUrl = serverEnv.OPENAI_BASE_URL.replace(/\/+$/, "");

  if (!apiKey) {
    return null;
  }

  try {
    const response = await fetch(`${baseUrl}/embeddings`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model: "text-embedding-3-small",
        input: text.slice(0, 8000),
        dimensions: EMBEDDING_DIMENSIONS
      }),
      signal: AbortSignal.timeout(15000)
    });

    if (!response.ok) {
      embeddingLogger.warn("OpenAI embedding request failed.", {
        status: response.status
      });
      return null;
    }

    const payload = (await response.json()) as {
      data?: Array<{ embedding?: number[] }>;
    };
    const embedding = payload?.data?.[0]?.embedding;

    if (!Array.isArray(embedding) || embedding.length === 0) {
      return null;
    }

    return embedding;
  } catch (error) {
    embeddingLogger.warn("OpenAI embedding request threw.", { error });
    return null;
  }
}

// --- Ollama embeddings ---

async function generateOllamaEmbedding(text: string): Promise<number[] | null> {
  const baseUrl = serverEnv.OLLAMA_BASE_URL.replace(/\/+$/, "")
    .replace(/\/api\/generate$/, "")
    .replace(/\/api$/, "");

  try {
    const response = await fetch(`${baseUrl}/api/embed`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "nomic-embed-text",
        input: text.slice(0, 8000)
      }),
      signal: AbortSignal.timeout(20000)
    });

    if (!response.ok) {
      return null;
    }

    const payload = (await response.json()) as {
      embeddings?: number[][];
      embedding?: number[];
    };

    const raw = payload?.embeddings?.[0] ?? payload?.embedding;

    if (!Array.isArray(raw) || raw.length === 0) {
      return null;
    }

    // nomic-embed-text produces 768 dims — pad to 1536 to match pgvector column.
    if (raw.length === 768) {
      return [...raw, ...new Array<number>(768).fill(0)];
    }

    return raw;
  } catch (error) {
    embeddingLogger.warn("Ollama embedding request threw.", { error });
    return null;
  }
}

/**
 * Generates a 1536-dim embedding vector for the given text.
 *
 * Provider selection:
 * - openai/groq/gemini configured → uses OpenAI embeddings endpoint
 * - ollama configured → uses Ollama /api/embed with nomic-embed-text
 * - neither → returns null (system degrades to keyword-only search)
 *
 * Never throws — always returns null on failure.
 */
export async function generateEmbedding(text: string): Promise<number[] | null> {
  if (!text || text.trim().length < 4) {
    return null;
  }

  const provider = serverEnv.AI_PROVIDER;

  if (provider === "ollama") {
    return generateOllamaEmbedding(text);
  }

  // openai / groq / gemini — all use OpenAI-compatible endpoint for embeddings
  return generateOpenAiEmbedding(text);
}

/**
 * Converts a number[] embedding to the Postgres vector literal string.
 * e.g. [0.1, 0.2, ...] → "[0.1,0.2,...]"
 */
export function embeddingToSql(embedding: number[]): string {
  return `[${embedding.join(",")}]`;
}
