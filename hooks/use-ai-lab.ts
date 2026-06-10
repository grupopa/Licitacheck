/**
 * use-ai-lab.ts
 *
 * Hook para verificar status e capacidades do AI Lab no frontend.
 * Usa fetch client-side para a rota de health check.
 */

"use client";

import { useCallback, useEffect, useState } from "react";

interface AiLabHealthStatus {
  available: boolean;
  latencyMs: number;
  checkedAt: string;
}

interface UseAiLabStatus {
  isAvailable: boolean | null;
  latencyMs: number | null;
  isLoading: boolean;
  error: string | null;
  refresh: () => void;
}

/**
 * Verifica se o AI Lab está disponível fazendo um health check leve.
 * Pode ser usado em qualquer componente para decidir se mostra
 * funcionalidades que dependem do AI Lab (chat, análise, etc.)
 */
export function useAiLabStatus(): UseAiLabStatus {
  const [status, setStatus] = useState<AiLabHealthStatus | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const checkHealth = useCallback(async () => {
    setIsLoading(true);
    setError(null);

    try {
      const response = await fetch("/api/ai-lab/health", {
        method: "GET",
        headers: { "Content-Type": "application/json" },
      });

      if (!response.ok) {
        setStatus({ available: false, latencyMs: 0, checkedAt: new Date().toISOString() });
        return;
      }

      const data = await response.json();
      setStatus({
        available: data.status === "healthy",
        latencyMs: data.latencyMs ?? 0,
        checkedAt: new Date().toISOString(),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Health check failed");
      setStatus({ available: false, latencyMs: 0, checkedAt: new Date().toISOString() });
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    checkHealth();
  }, [checkHealth]);

  return {
    isAvailable: status?.available ?? null,
    latencyMs: status?.latencyMs ?? null,
    isLoading,
    error,
    refresh: checkHealth,
  };
}

/**
 * Resultado de uma chamada de chat via AI Lab
 */
interface AiLabChatResult {
  answer: string;
  confidence: number;
  limitations?: string[];
  sources?: string[];
}

/**
 * Envia mensagem para o chat do AI Lab.
 */
export function useAiLabChat() {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const sendMessage = useCallback(
    async (input: {
      message: string;
      pageType: string;
      analysisMode?: "quick" | "deep";
      context?: Record<string, unknown>;
    }): Promise<AiLabChatResult | null> => {
      setIsLoading(true);
      setError(null);

      try {
        const response = await fetch("/api/ai-lab/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            message: input.message,
            pageType: input.pageType,
            analysisMode: input.analysisMode ?? "quick",
            context: input.context,
          }),
        });

        if (!response.ok) {
          const data = await response.json().catch(() => ({}));
          throw new Error(data.error ?? "Falha ao enviar mensagem.");
        }

        const data = await response.json();
        return {
          answer: data.answer ?? "",
          confidence: data.confidence ?? 0,
          limitations: data.limitations ?? [],
          sources: data.sources ?? [],
        };
      } catch (err) {
        const message = err instanceof Error ? err.message : "Erro desconhecido";
        setError(message);
        return null;
      } finally {
        setIsLoading(false);
      }
    },
    [],
  );

  return { sendMessage, isLoading, error };
}

/**
 * Envia busca de conhecimento via AI Lab.
 */
export function useAiLabSearch() {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const search = useCallback(
    async (input: {
      query: string;
      topic?: string;
      limit?: number;
    }): Promise<Array<{
      title: string;
      excerpt: string;
      relevance: number;
      source: string;
    }> | null> => {
      setIsLoading(true);
      setError(null);

      try {
        const response = await fetch("/api/ai-lab/search", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(input),
        });

        if (!response.ok) {
          const data = await response.json().catch(() => ({}));
          throw new Error(data.error ?? "Falha ao buscar conhecimento.");
        }

        const data = await response.json();
        return data.results ?? [];
      } catch (err) {
        const message = err instanceof Error ? err.message : "Erro desconhecido";
        setError(message);
        return null;
      } finally {
        setIsLoading(false);
      }
    },
    [],
  );

  return { search, isLoading, error };
}
