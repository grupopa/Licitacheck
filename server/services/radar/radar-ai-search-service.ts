import { z } from "zod";

import { serverEnv } from "@/server/config/env";
import { logger } from "@/server/logging/logger";
import { getRuntimeAiProvider, type RuntimeAiProvider } from "@/server/services/ai/ai-provider-config";
import { GeminiRequestError, generateGeminiJson } from "@/server/services/ai/gemini-client";
import { generateGroqJson, GroqRequestError } from "@/server/services/ai/groq-client";
import { generateOllamaJson, OllamaRequestError } from "@/server/services/ai/ollama-client";

const radarAiLogger = logger.child({
  scope: "radar-ai-search-service"
});

const supportedModalities = [
  "Pregao Eletronico",
  "Pregao Presencial",
  "Concorrencia",
  "Dispensa",
  "Inexigibilidade",
  "Credenciamento",
  "Manifestacao de Interesse",
  "Pre-qualificacao",
  "Leilao Eletronico",
  "Leilao Presencial",
  "Leilao",
  "Concurso",
  "Dialogo Competitivo"
] as const;

const modalityMatchers: Array<{ tokens: string[]; modality: (typeof supportedModalities)[number] }> = [
  { tokens: ["pregao eletronico", "pregao eletrônico"], modality: "Pregao Eletronico" },
  { tokens: ["pregao presencial"], modality: "Pregao Presencial" },
  { tokens: ["pregao"], modality: "Pregao Eletronico" },
  { tokens: ["concorrencia", "concorrência"], modality: "Concorrencia" },
  { tokens: ["dispensa"], modality: "Dispensa" },
  { tokens: ["inexigibilidade"], modality: "Inexigibilidade" },
  { tokens: ["credenciamento"], modality: "Credenciamento" },
  { tokens: ["manifestacao de interesse", "manifestação de interesse"], modality: "Manifestacao de Interesse" },
  { tokens: ["pre-qualificacao", "pre qualificacao", "pré-qualificação"], modality: "Pre-qualificacao" },
  { tokens: ["leilao eletronico", "leilão eletrônico"], modality: "Leilao Eletronico" },
  { tokens: ["leilao presencial", "leilão presencial"], modality: "Leilao Presencial" },
  { tokens: ["leilao", "leilão"], modality: "Leilao" },
  { tokens: ["concurso"], modality: "Concurso" },
  { tokens: ["dialogo competitivo", "diálogo competitivo"], modality: "Dialogo Competitivo" }
];

const stateAliases: Array<{ uf: string; aliases: string[] }> = [
  { uf: "AC", aliases: ["ac", "acre"] },
  { uf: "AL", aliases: ["al", "alagoas"] },
  { uf: "AP", aliases: ["ap", "amapa", "amapá"] },
  { uf: "AM", aliases: ["am", "amazonas"] },
  { uf: "BA", aliases: ["ba", "bahia"] },
  { uf: "CE", aliases: ["ce", "ceara", "ceará"] },
  { uf: "DF", aliases: ["df", "distrito federal", "brasilia", "brasília"] },
  { uf: "ES", aliases: ["es", "espirito santo", "espírito santo"] },
  { uf: "GO", aliases: ["go", "goias", "goiás"] },
  { uf: "MA", aliases: ["ma", "maranhao", "maranhão"] },
  { uf: "MT", aliases: ["mt", "mato grosso"] },
  { uf: "MS", aliases: ["ms", "mato grosso do sul"] },
  { uf: "MG", aliases: ["mg", "minas gerais"] },
  { uf: "PA", aliases: ["pa", "para", "pará"] },
  { uf: "PB", aliases: ["pb", "paraiba", "paraíba"] },
  { uf: "PR", aliases: ["pr", "parana", "paraná"] },
  { uf: "PE", aliases: ["pe", "pernambuco"] },
  { uf: "PI", aliases: ["pi", "piaui", "piauí"] },
  { uf: "RJ", aliases: ["rj", "rio de janeiro"] },
  { uf: "RN", aliases: ["rn", "rio grande do norte"] },
  { uf: "RS", aliases: ["rs", "rio grande do sul"] },
  { uf: "RO", aliases: ["ro", "rondonia", "rondônia"] },
  { uf: "RR", aliases: ["rr", "roraima"] },
  { uf: "SC", aliases: ["sc", "santa catarina"] },
  { uf: "SP", aliases: ["sp", "sao paulo", "são paulo"] },
  { uf: "SE", aliases: ["se", "sergipe"] },
  { uf: "TO", aliases: ["to", "tocantins"] }
];

const queryInterpretationSchema = z.object({
  query_terms: z.string().trim().max(180).optional().catch(""),
  uf: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2}$/)
    .nullable()
    .optional()
    .catch(null),
  city: z.string().trim().max(120).nullable().optional().catch(null),
  modality: z.string().trim().max(120).nullable().optional().catch(null),
  somente_abertas: z.boolean().nullable().optional().catch(null),
  confidence: z.number().min(0).max(1).nullable().optional().catch(null),
  rationale: z.string().trim().max(240).nullable().optional().catch(null)
});

const rerankSchema = z.object({
  scores: z
    .array(
      z.object({
        id: z.string().trim().min(1).max(120),
        relevance: z.number().min(0).max(10),
        justification: z.string().trim().max(180).optional().catch("")
      })
    )
    .max(80)
    .catch([])
});

export type RadarOpportunityForRerank = {
  numeroControlePncp: string;
  caseName: string;
  agency: string;
  uf: string | null;
  city: string | null;
  modality: string | null;
  objectSummary: string;
  status: string | null;
  openingAt: string | null;
};

export type RadarQueryInterpretation = {
  source: "none" | "deterministic" | "ai";
  applied: boolean;
  queryTerms: string | null;
  uf: string | null;
  city: string | null;
  modality: string | null;
  somenteAbertas: boolean | null;
  confidence: number | null;
  rationale: string | null;
};

export type RadarRerankResult = {
  source: "none" | "deterministic" | "ai";
  applied: boolean;
  topSignals: string[];
  items: RadarOpportunityForRerank[];
};

function normalizeLooseText(value: string | null | undefined) {
  return (value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function containsTerm(text: string, term: string) {
  const normalizedText = normalizeLooseText(text);
  const normalizedTerm = normalizeLooseText(term);

  if (!normalizedText || !normalizedTerm) {
    return false;
  }

  const pattern = new RegExp(
    `(?:^|\\s)${escapeRegex(normalizedTerm).replace(/\\ /g, "\\s+")}(?:\\s|$)`,
    "i"
  );
  return pattern.test(normalizedText);
}

function tokenizeQuery(value: string) {
  return normalizeLooseText(value)
    .split(" ")
    .map((token) => token.trim())
    .filter((token) => token.length >= 3);
}

function inferUfFromText(normalizedQuery: string) {
  for (const item of stateAliases) {
    if (item.aliases.some((alias) => containsTerm(normalizedQuery, alias))) {
      return item.uf;
    }
  }

  return null;
}

function inferModalityFromText(normalizedQuery: string) {
  for (const matcher of modalityMatchers) {
    if (matcher.tokens.some((token) => containsTerm(normalizedQuery, token))) {
      return matcher.modality;
    }
  }

  return null;
}

function inferCityFromQuery(rawQuery: string) {
  const cityPattern = /(?:cidade(?:\s+de)?|em)\s+([\p{L}' -]{3,48})(?:\s*\/\s*[A-Za-z]{2})?/iu;
  const match = rawQuery.match(cityPattern);

  if (!match?.[1]) {
    return null;
  }

  const city = match[1].replace(/\s+/g, " ").trim();
  if (city.length < 3) {
    return null;
  }

  return city;
}

function inferOnlyOpenFromText(normalizedQuery: string) {
  if (
    normalizedQuery.includes("somente abertas") ||
    normalizedQuery.includes("propostas abertas") ||
    normalizedQuery.includes("em aberto") ||
    normalizedQuery.includes("abertas")
  ) {
    return true;
  }

  if (
    normalizedQuery.includes("encerradas") ||
    normalizedQuery.includes("encerrados") ||
    normalizedQuery.includes("finalizadas") ||
    normalizedQuery.includes("historicas")
  ) {
    return false;
  }

  return null;
}

function cleanQueryTerms(rawQuery: string, uf: string | null, modality: string | null) {
  const normalized = normalizeLooseText(rawQuery);
  const stopwords = new Set([
    "licitacao",
    "licitacoes",
    "oportunidade",
    "oportunidades",
    "busca",
    "buscar",
    "em",
    "por",
    "para",
    "de",
    "do",
    "da",
    "das",
    "dos",
    "no",
    "na",
    "nos",
    "nas",
    "somente",
    "abertas",
    "aberta",
    "propostas",
    "proposta",
    "estado",
    "cidade",
    "modalidade"
  ]);

  const modalityTokens = modality ? tokenizeQuery(modality) : [];
  const ufAliasesSet = new Set<string>();

  if (uf) {
    const aliases = stateAliases.find((item) => item.uf === uf)?.aliases ?? [];
    for (const alias of aliases) {
      for (const token of tokenizeQuery(alias)) {
        ufAliasesSet.add(token);
      }
    }
  }

  const terms = tokenizeQuery(normalized).filter(
    (token) => !stopwords.has(token) && !modalityTokens.includes(token) && !ufAliasesSet.has(token)
  );

  if (terms.length === 0) {
    return rawQuery.trim().slice(0, 180) || null;
  }

  return terms.join(" ").slice(0, 180);
}

function deterministicInterpretation(query: string): RadarQueryInterpretation {
  const normalized = normalizeLooseText(query);
  const uf = inferUfFromText(normalized);
  const modality = inferModalityFromText(normalized);
  const city = inferCityFromQuery(query);
  const somenteAbertas = inferOnlyOpenFromText(normalized);
  const queryTerms = cleanQueryTerms(query, uf, modality);

  const applied = Boolean(uf || modality || city || somenteAbertas !== null || queryTerms);

  return {
    source: applied ? "deterministic" : "none",
    applied,
    queryTerms,
    uf,
    city,
    modality,
    somenteAbertas,
    confidence: applied ? 0.55 : null,
    rationale: applied ? "Interpretacao automatica por regras para acelerar o filtro inicial." : null
  };
}

function normalizeModality(value: string | null | undefined) {
  if (!value) {
    return null;
  }

  const normalized = normalizeLooseText(value);

  for (const option of supportedModalities) {
    if (normalizeLooseText(option) === normalized) {
      return option;
    }
  }

  const matched = inferModalityFromText(normalized);
  return matched ?? null;
}

async function aiInterpretation(query: string, provider: RuntimeAiProvider) {
  const systemPrompt =
    "Voce interpreta buscas em linguagem natural para filtros de licitacoes publicas no Brasil.";
  const prompt = [
    "Converta a consulta em JSON objetivo para filtros.",
    `Modalidades permitidas: ${supportedModalities.join(", ")}.`,
    "Regras:",
    "- query_terms: termos principais do objeto/produto/servico.",
    "- uf: sigla de 2 letras quando houver estado claro.",
    "- city: cidade quando estiver explicita.",
    "- modality: usar apenas lista permitida; quando incerto, null.",
    "- somente_abertas: true apenas quando pedido indicar oportunidades abertas/em aberto.",
    "- confidence: 0 a 1.",
    "- rationale: frase curta explicando a decisao.",
    "Retorne SOMENTE JSON valido.",
    "",
    `Consulta: ${query}`
  ].join("\n");

  if (provider === "gemini") {
    if (!serverEnv.geminiApiKey) {
      throw new Error("GEMINI_API_KEY ausente para interpretacao IA no radar.");
    }

    const result = await generateGeminiJson({
      baseUrl: serverEnv.GEMINI_BASE_URL,
      apiKey: serverEnv.geminiApiKey,
      model: serverEnv.GEMINI_MODEL,
      system: systemPrompt,
      prompt,
      schema: queryInterpretationSchema,
      timeoutMs: serverEnv.RADAR_AI_TIMEOUT_MS,
      maxTokens: 220
    });

    return result.data;
  }

  if (provider === "groq") {
    if (!serverEnv.groqApiKey) {
      throw new Error("GROQ_API_KEY ausente para interpretacao IA no radar.");
    }

    const result = await generateGroqJson({
      baseUrl: serverEnv.GROQ_BASE_URL,
      apiKey: serverEnv.groqApiKey,
      model: serverEnv.GROQ_MODEL,
      system: systemPrompt,
      prompt,
      schema: queryInterpretationSchema,
      timeoutMs: serverEnv.RADAR_AI_TIMEOUT_MS,
      maxTokens: 220
    });

    return result.data;
  }

  const result = await generateOllamaJson({
    baseUrl: serverEnv.OLLAMA_BASE_URL,
    model: serverEnv.OLLAMA_MODEL,
    system: systemPrompt,
    prompt,
    schema: queryInterpretationSchema,
    timeoutMs: serverEnv.RADAR_AI_TIMEOUT_MS,
    keepAlive: serverEnv.OLLAMA_KEEP_ALIVE,
    maxTokens: 220
  });

  return result.data;
}

export async function interpretRadarSearchQuery(input: {
  query: string | null | undefined;
}): Promise<RadarQueryInterpretation> {
  const query = (input.query ?? "").trim();
  if (query.length < 4) {
    return {
      source: "none",
      applied: false,
      queryTerms: null,
      uf: null,
      city: null,
      modality: null,
      somenteAbertas: null,
      confidence: null,
      rationale: null
    };
  }

  const byRules = deterministicInterpretation(query);
  if (!serverEnv.RADAR_AI_QUERY_PARSER_ENABLED) {
    return byRules;
  }

  if (!serverEnv.AI_ANALYSIS_ENABLED) {
    return byRules;
  }

  const activeAiProvider = await getRuntimeAiProvider();

  try {
    const parsed = await aiInterpretation(query, activeAiProvider);
    const modality = normalizeModality(parsed.modality);
    const queryTerms = cleanQueryTerms(parsed.query_terms || query, parsed.uf ?? null, modality);
    const applied = Boolean(parsed.uf || parsed.city || modality || parsed.somente_abertas !== null || queryTerms);

    return {
      source: applied ? "ai" : byRules.source,
      applied: applied || byRules.applied,
      queryTerms: queryTerms ?? byRules.queryTerms,
      uf: parsed.uf ?? byRules.uf,
      city: parsed.city ?? byRules.city,
      modality: modality ?? byRules.modality,
      somenteAbertas:
        typeof parsed.somente_abertas === "boolean" ? parsed.somente_abertas : byRules.somenteAbertas,
      confidence: parsed.confidence ?? byRules.confidence,
      rationale: parsed.rationale ?? byRules.rationale
    };
  } catch (error) {
    radarAiLogger.warn("Radar query interpretation fallback to deterministic mode.", {
      provider: activeAiProvider,
      errorCode:
        error instanceof GeminiRequestError ||
        error instanceof OllamaRequestError ||
        error instanceof GroqRequestError
          ? error.code
          : "unknown",
      status:
        error instanceof GeminiRequestError ||
        error instanceof OllamaRequestError ||
        error instanceof GroqRequestError
          ? error.status
          : undefined,
      error
    });
    return byRules;
  }
}

function lexicalScore(item: RadarOpportunityForRerank, query: string) {
  const normalizedQuery = normalizeLooseText(query);
  const terms = tokenizeQuery(normalizedQuery).slice(0, 10);
  if (terms.length === 0) {
    return 0;
  }

  const searchableObject = normalizeLooseText(
    [item.caseName, item.objectSummary, item.agency, item.city, item.uf, item.modality]
      .filter(Boolean)
      .join(" ")
  );
  let score = 0;

  for (const term of terms) {
    if (normalizeLooseText(item.objectSummary).includes(term)) {
      score += 2.2;
      continue;
    }

    if (normalizeLooseText(item.caseName).includes(term)) {
      score += 1.8;
      continue;
    }

    if (normalizeLooseText(item.modality).includes(term)) {
      score += 1.4;
      continue;
    }

    if (searchableObject.includes(term)) {
      score += 1.0;
    }
  }

  if (item.openingAt) {
    const openingTs = new Date(item.openingAt).getTime();
    if (!Number.isNaN(openingTs) && openingTs >= Date.now()) {
      score += 0.8;
    }
  }

  return Math.max(0, Math.min(10, Number(score.toFixed(2))));
}

async function aiRerank(
  input: { query: string; items: RadarOpportunityForRerank[] },
  provider: RuntimeAiProvider
) {
  const compactList = input.items.map((item) => ({
    id: item.numeroControlePncp,
    titulo: item.caseName,
    orgao: item.agency,
    objeto: item.objectSummary,
    local: [item.city, item.uf].filter(Boolean).join("/"),
    modalidade: item.modality,
    status: item.status,
    abertura: item.openingAt
  }));

  const prompt = [
    "Voce e um analista de licitacoes.",
    "Classifique relevancia de cada oportunidade para a consulta do usuario.",
    "Retorne JSON com array scores.",
    "Formato:",
    '{ "scores": [ { "id": "id", "relevance": 0-10, "justification": "frase curta" } ] }',
    "Pontue alto quando houver aderencia clara ao objeto da busca e viabilidade de acao.",
    "Retorne SOMENTE JSON valido.",
    "",
    `Consulta: ${input.query}`,
    `Itens: ${JSON.stringify(compactList)}`
  ].join("\n");

  const systemPrompt =
    "Voce ranqueia oportunidades de licitacao por relevancia para uma busca comercial.";

  if (provider === "gemini") {
    if (!serverEnv.geminiApiKey) {
      throw new Error("GEMINI_API_KEY ausente para rerank IA no radar.");
    }

    const result = await generateGeminiJson({
      baseUrl: serverEnv.GEMINI_BASE_URL,
      apiKey: serverEnv.geminiApiKey,
      model: serverEnv.GEMINI_MODEL,
      system: systemPrompt,
      prompt,
      schema: rerankSchema,
      timeoutMs: serverEnv.RADAR_AI_TIMEOUT_MS,
      maxTokens: 420
    });

    return result.data;
  }

  if (provider === "groq") {
    if (!serverEnv.groqApiKey) {
      throw new Error("GROQ_API_KEY ausente para rerank IA no radar.");
    }

    const result = await generateGroqJson({
      baseUrl: serverEnv.GROQ_BASE_URL,
      apiKey: serverEnv.groqApiKey,
      model: serverEnv.GROQ_MODEL,
      system: systemPrompt,
      prompt,
      schema: rerankSchema,
      timeoutMs: serverEnv.RADAR_AI_TIMEOUT_MS,
      maxTokens: 420
    });

    return result.data;
  }

  const result = await generateOllamaJson({
    baseUrl: serverEnv.OLLAMA_BASE_URL,
    model: serverEnv.OLLAMA_MODEL,
    system: systemPrompt,
    prompt,
    schema: rerankSchema,
    timeoutMs: serverEnv.RADAR_AI_TIMEOUT_MS,
    keepAlive: serverEnv.OLLAMA_KEEP_ALIVE,
    maxTokens: 420
  });

  return result.data;
}

export async function rerankRadarOpportunities(input: {
  query: string | null | undefined;
  items: RadarOpportunityForRerank[];
}): Promise<RadarRerankResult> {
  const query = (input.query ?? "").trim();
  if (query.length < 4 || input.items.length <= 1) {
    return {
      source: "none",
      applied: false,
      topSignals: [],
      items: input.items
    };
  }

  const limitedItems = input.items.slice(0, Math.max(2, serverEnv.RADAR_AI_RERANK_MAX_ITEMS));
  const baseScores = new Map<string, number>(
    limitedItems.map((item) => [item.numeroControlePncp, lexicalScore(item, query)])
  );

  const sortByScore = (
    scores: Map<string, number>,
    justifications?: Map<string, string>
  ) => {
    const sorted = [...limitedItems].sort((left, right) => {
      const rightScore = scores.get(right.numeroControlePncp) ?? 0;
      const leftScore = scores.get(left.numeroControlePncp) ?? 0;
      if (rightScore !== leftScore) {
        return rightScore - leftScore;
      }

      const rightDate = right.openingAt ? new Date(right.openingAt).getTime() : Number.MAX_SAFE_INTEGER;
      const leftDate = left.openingAt ? new Date(left.openingAt).getTime() : Number.MAX_SAFE_INTEGER;
      return leftDate - rightDate;
    });

    const topSignals = sorted
      .slice(0, 3)
      .map((item) => {
        const score = (scores.get(item.numeroControlePncp) ?? 0).toFixed(1);
        const reason = justifications?.get(item.numeroControlePncp);
        if (reason) {
          return `${item.caseName} (${score}/10): ${reason}`;
        }
        return `${item.caseName} (${score}/10).`;
      })
      .filter(Boolean);

    const untouchedTail = input.items.slice(limitedItems.length);
    return {
      items: [...sorted, ...untouchedTail],
      topSignals
    };
  };

  if (!serverEnv.RADAR_AI_RERANK_ENABLED || !serverEnv.AI_ANALYSIS_ENABLED) {
    const sorted = sortByScore(baseScores);
    return {
      source: "deterministic",
      applied: true,
      topSignals: sorted.topSignals,
      items: sorted.items
    };
  }

  const activeAiProvider = await getRuntimeAiProvider();

  try {
    const aiScoresPayload = await aiRerank({
      query,
      items: limitedItems
    }, activeAiProvider);
    const aiScores = new Map<string, number>();
    const justifications = new Map<string, string>();

    for (const item of aiScoresPayload.scores) {
      const id = item.id.trim();
      if (!baseScores.has(id)) {
        continue;
      }

      aiScores.set(id, item.relevance);
      if (item.justification) {
        justifications.set(id, item.justification.trim());
      }
    }

    const finalScores = new Map<string, number>();
    for (const [id, lexical] of baseScores.entries()) {
      const aiScore = aiScores.get(id);
      finalScores.set(id, aiScore == null ? lexical : Number((aiScore * 0.78 + lexical * 0.22).toFixed(2)));
    }

    const sorted = sortByScore(finalScores, justifications);
    return {
      source: "ai",
      applied: true,
      topSignals: sorted.topSignals,
      items: sorted.items
    };
  } catch (error) {
    radarAiLogger.warn("Radar rerank fallback to deterministic mode.", {
      provider: activeAiProvider,
      errorCode:
        error instanceof GeminiRequestError ||
        error instanceof OllamaRequestError ||
        error instanceof GroqRequestError
          ? error.code
          : "unknown",
      status:
        error instanceof GeminiRequestError ||
        error instanceof OllamaRequestError ||
        error instanceof GroqRequestError
          ? error.status
          : undefined,
      error
    });

    const sorted = sortByScore(baseScores);
    return {
      source: "deterministic",
      applied: true,
      topSignals: sorted.topSignals,
      items: sorted.items
    };
  }
}

