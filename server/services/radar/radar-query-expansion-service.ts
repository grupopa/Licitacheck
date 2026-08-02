/**
 * radar-query-expansion-service.ts
 *
 * Usa LLM para expandir a query do usuário com termos semanticamente relacionados.
 * Resolve o problema de busca por termos técnicos específicos (ex: "hidrogeologia")
 * que não aparecem literalmente nos editais mas se aplicam ao mesmo domínio.
 *
 * "hidrogeologia" → poço artesiano, aquífero, água subterrânea, perfuração,
 * captação de água, recursos hídricos, monitoramento hídrico, perfuração de poços
 */

import { z } from "zod";
import { serverEnv } from "@/server/config/env";
import { logger } from "@/server/infra/logging/logger";

const expansionLogger = logger.child({ scope: "radar-query-expansion" });

const QueryExpansionSchema = z.object({
  expandedTerms: z.array(z.string()).min(1).max(12),
  domain: z.string().optional()
});

type QueryExpansion = z.infer<typeof QueryExpansionSchema>;

const expansionCache = new Map<string, { terms: string[]; expiresAt: number }>();
const EXPANSION_CACHE_TTL_MS = 1000 * 60 * 60 * 24; // 24h
const EXPANSION_TIMEOUT_MS = 4000;
const MAX_EXPANSION_TERMS = 10;

async function expandQueryWithLLM(query: string): Promise<string[] | null> {
  const prompt = [
    `Você é um especialista em licitações públicas brasileiras.`,
    ``,
    `O usuário busca editais de licitação. Expanda a consulta com termos que aparecem`,
    `nos objetos de licitações governamentais relacionados ao tema. Inclua:`,
    `- Variações do termo (sinônimos, formas derivadas)`,
    `- Áreas de aplicação`,
    `- Equipamentos e materiais típicos`,
    `- Descrições de serviços usadas em compras públicas`,
    `- Termos técnicos e científicos relacionados ao domínio`,
    ``,
    `Retorne APENAS um array JSON válido de strings (máximo 10 termos),`,
    `em português, separados por vírgula. Sem explicações.`,
    ``,
    `Exemplo para "scanner":`,
    `["scanner", "digitalização", "digitalizador", "documento digital", "leitura óptica", "equipamento digital", "processamento de imagem", "conversão digital", "scanner de documentos", "digitalização de arquivos"]`,
    ``,
    `Consulta: ${query.trim()}`,
    ``,
    `Expansão:`
  ].join("\n");

  const providers = [
    {
      name: "groq" as const,
      apiKey: serverEnv.groqApiKey,
      baseUrl: serverEnv.GROQ_BASE_URL,
      model: serverEnv.GROQ_MODEL,
      extraHeaders: undefined
    },
    {
      name: "deepseek" as const,
      apiKey: serverEnv.deepseekApiKey,
      baseUrl: serverEnv.DEEPSEEK_BASE_URL,
      model: serverEnv.DEEPSEEK_MODEL,
      extraHeaders: { "HTTP-Referer": serverEnv.APP_BASE_URL, "X-OpenRouter-Title": "LicitaCheck" }
    },
    {
      name: "openai" as const,
      apiKey: serverEnv.openaiApiKey,
      baseUrl: serverEnv.OPENAI_BASE_URL,
      model: serverEnv.OPENAI_MODEL,
      extraHeaders: { "HTTP-Referer": serverEnv.APP_BASE_URL, "X-OpenRouter-Title": "LicitaCheck" }
    }
  ];

  for (const provider of providers) {
    if (!provider.apiKey) continue;

    try {
      const controller = new AbortController();
      const timeoutHandle = setTimeout(() => controller.abort(), EXPANSION_TIMEOUT_MS);

      const response = await fetch(`${provider.baseUrl.replace(/\/+$/, "")}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${provider.apiKey}`,
          ...Object.fromEntries(
            Object.entries(provider.extraHeaders ?? {}).filter(([, v]) => v != null)
          )
        },
        body: JSON.stringify({
          model: provider.model,
          messages: [{ role: "user", content: prompt }],
          temperature: 0.2,
          max_tokens: 300
        }),
        signal: controller.signal
      });

      clearTimeout(timeoutHandle);

      if (!response.ok) continue;

      const payload = await response.json() as {
        choices?: Array<{ message?: { content?: string } }>;
        error?: unknown;
      };

      if (payload.error) continue;

      const content = payload.choices?.[0]?.message?.content?.trim() ?? "";

      // Parse the JSON array from the response
      let terms: string[] = [];

      // Try direct JSON parse first
      try {
        const parsed = JSON.parse(content) as unknown;
        if (Array.isArray(parsed)) {
          terms = parsed.filter((t): t is string => typeof t === "string" && t.trim().length > 0);
        }
      } catch {
        // Fallback: extract terms from text format
        const match = content.match(/\[[\s\S]*?\]/);
        if (match) {
          try {
            const parsed = JSON.parse(match[0]) as unknown;
            if (Array.isArray(parsed)) {
              terms = parsed.filter((t): t is string => typeof t === "string" && t.trim().length > 0);
            }
          } catch {
            // Last resort: split by newlines or commas
            terms = content
              .replace(/[\[\]]/g, "")
              .split(/[,\n]/)
              .map((t) => t.trim())
              .filter((t) => t.length >= 3 && t.length <= 60);
          }
        } else {
          terms = content
            .replace(/[\[\]]/g, "")
            .split(/[,\n]/)
            .map((t) => t.trim())
            .filter((t) => t.length >= 3 && t.length <= 60);
        }
      }

      if (terms.length === 0) continue;

      expansionLogger.debug("Query expanded via LLM", {
        provider: provider.name,
        original: query,
        expandedCount: terms.length
      });

      return terms.slice(0, MAX_EXPANSION_TERMS);
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") {
        expansionLogger.warn("Query expansion timed out", { provider: provider.name, query });
      }
      // Try next provider
    }
  }

  return null;
}

export async function expandSearchQuery(
  query: string | null | undefined
): Promise<{
  original: string;
  expanded: string[];
  usedLLM: boolean;
}> {
  const normalized = (query ?? "").trim().toLowerCase();

  if (!normalized || normalized.length < 3) {
    return { original: query ?? "", expanded: [], usedLLM: false };
  }

  // Check cache
  const cached = expansionCache.get(normalized);
  if (cached && cached.expiresAt > Date.now()) {
    return { original: query ?? "", expanded: cached.terms, usedLLM: false };
  }

  const expanded = await expandQueryWithLLM(normalized);

  if (expanded && expanded.length > 0) {
    expansionCache.set(normalized, { terms: expanded, expiresAt: Date.now() + EXPANSION_CACHE_TTL_MS });
    return { original: query ?? "", expanded, usedLLM: true };
  }

  // No LLM available — return original query
  return { original: query ?? "", expanded: [], usedLLM: false };
}

/**
 * Builds the full expanded query string for use in keyword search.
 * Combines the original query with LLM-expanded terms.
 */
export function buildExpandedQueryString(expanded: {
  original: string;
  expanded: string[];
}): string[] {
  const terms: string[] = [];

  if (expanded.original) {
    terms.push(expanded.original);
  }

  for (const term of expanded.expanded) {
    if (
      !terms.some(
        (existing) =>
          existing.toLowerCase() === term.toLowerCase() ||
          existing.toLowerCase().includes(term.toLowerCase()) ||
          term.toLowerCase().includes(existing.toLowerCase())
      )
    ) {
      terms.push(term);
    }
  }

  return terms;
}

export function pruneExpansionCache() {
  const now = Date.now();
  for (const [key, entry] of expansionCache.entries()) {
    if (entry.expiresAt <= now) {
      expansionCache.delete(key);
    }
  }

  if (expansionCache.size > 500) {
    const excess = expansionCache.size - 500;
    const keysToDrop = [...expansionCache.keys()].slice(0, excess);
    for (const key of keysToDrop) {
      expansionCache.delete(key);
    }
  }
}
