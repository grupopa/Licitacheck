import { AppError } from "@/server/errors/app-error";
import { serverEnv } from "@/server/config/env";
import { logger } from "@/server/infra/logging/logger";
import {
  type OfficialGazetteConnector,
  type OfficialGazetteOpportunityMetadata
} from "@/server/services/radar/official-gazette-connector";

const qdLogger = logger.child({ scope: "querido-diario-connector" });

function getQdBaseUrl() {
  return (serverEnv.QUERIDO_DIARIO_API_URL ?? "https://queridodiario.ok.org.br/api").replace(/\/+$/, "");
}

type QdApiGazette = {
  territory_id?: string;
  territory_name?: string;
  state_code?: string;
  date?: string;
  url?: string;
  txt_url?: string;
  excerpts?: string[];
  edition?: string;
  is_extra_edition?: boolean;
  crawled_at?: string;
};

type QdApiResponse = {
  gazettes?: QdApiGazette[];
  total_gazettes?: number;
  total_matched_terms?: Record<string, number>;
};

type QueridoDiarioEntry = {
  source: "QUERIDO_DIARIO";
  territoryId: string;
  territoryName: string;
  state: string;
  date: string;
  rawText: string;
  sourceUrl: string | null;
  rawPayload: QdApiGazette;
  publicationType: PublicationType;
};

type QueridoDiarioMetadata = OfficialGazetteOpportunityMetadata & {
  source: "QUERIDO_DIARIO";
  territoryName?: string;
  state?: string;
  publicationType?: PublicationType;
};

export type PublicationType =
  | "BIDDING_NOTICE"
  | "CONTRACT_EXTRACT"
  | "HOMOLOGATION"
  | "ADJUDICATION"
  | "SUSPENSION"
  | "REOPENING"
  | "RECTIFICATION"
  | "OTHER";

export type QueridoDiarioSearchParams = {
  query: string;
  state?: string;
  city?: string;
  territoryIds?: string[];
  startDate?: string;
  endDate?: string;
  limit?: number;
  offset?: number;
};

export type QueridoDiarioSearchResult = {
  connectorEnabled: boolean;
  query: QueridoDiarioSearchParams;
  totalFound: number;
  publications: QueridoDiarioPublication[];
  byType: Record<PublicationType, number>;
  executionMs: number;
  warnings?: string[];
  error?: string;
};

export type QueridoDiarioPublication = {
  id: string;
  source: "QUERIDO_DIARIO";
  sourceRawId: string;
  sourceUrl: string | null;
  publicationDate: string | null;
  diaryName: string | null;
  city: string | null;
  state: string | null;
  title: string | null;
  text: string;
  matchedTerms: string[];
  relatedCnpj: string | null;
  relatedCompanyName: string | null;
  publicationType: PublicationType;
  rawPayload: unknown;
};

const BIDDING_PATTERNS = [
  /aviso\s+(de\s+)?licita[cç][aã]o/i,
  /preg[aã]o\s+eletr[ôo]nico/i,
  /concorr[eê]ncia\s+p[úu]blica/i,
  /concorr[eê]ncia\s+(n[ºo]|eletr[ôo]nica)/i,
  /tomada\s+de\s+pre[cç]os/i,
  /dispensa\s+(de\s+)?(licita[cç][aã]o|eletr[ôo]nica)/i,
  /contrata[cç][aã]o\s+direta/i,
  /edital\s+(de\s+)?(licita[cç][aã]o|concorr[eê]ncia|preg[aã]o)/i,
  /chamamento\s+p[úu]blico/i,
  /credenciamento/i
];

const CONTRACT_PATTERNS = [
  /extrato\s+(de\s+)?(contrato|do\s+contrato)/i,
  /contrato\s+n[ºo]\s*\d/i,
  /termo\s+(de\s+)?contrato/i,
  /termo\s+aditivo/i
];

const HOMOLOGATION_PATTERNS = [
  /homologa[cç][aã]o/i,
  /homolog(ou|o|ado|ar)/i,
  /foi\s+homologad/i
];

const ADJUDICATION_PATTERNS = [
  /adjudica[cç][aã]o/i,
  /adjudic(ou|o|ado|ar)/i,
  /foi\s+adjudicad/i
];

const SUSPENSION_PATTERNS = [
  /suspens[aã]o/i,
  /suspenso/i,
  /fica(m?)\s+suspens/i,
  /tornar\s+sem\s+efeito/i
];

const REOPENING_PATTERNS = [
  /reabertura/i,
  /republica[cç][aã]o/i,
  /nova\s+data/i,
  /retomada\s+do\s+(certame|preg[aã]o|processo)/i
];

const RECTIFICATION_PATTERNS = [
  /retifica[cç][aã]o/i,
  /errata/i,
  /altera[cç][aã]o\s+de\s+edital/i,
  /ratifica[cç][aã]o/i
];

export function classifyPublicationType(title: string | null, text: string): PublicationType {
  const combined = [title ?? "", text].join(" ").toLowerCase();

  for (const pattern of RECTIFICATION_PATTERNS) {
    if (pattern.test(combined)) return "RECTIFICATION";
  }
  for (const pattern of REOPENING_PATTERNS) {
    if (pattern.test(combined)) return "REOPENING";
  }
  for (const pattern of SUSPENSION_PATTERNS) {
    if (pattern.test(combined)) return "SUSPENSION";
  }
  for (const pattern of ADJUDICATION_PATTERNS) {
    if (pattern.test(combined)) return "ADJUDICATION";
  }
  for (const pattern of HOMOLOGATION_PATTERNS) {
    if (pattern.test(combined)) return "HOMOLOGATION";
  }
  for (const pattern of CONTRACT_PATTERNS) {
    if (pattern.test(combined)) return "CONTRACT_EXTRACT";
  }
  for (const pattern of BIDDING_PATTERNS) {
    if (pattern.test(combined)) return "BIDDING_NOTICE";
  }

  return "OTHER";
}

function extractCnpj(text: string): string | null {
  const match = text.match(/\b\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}\b/);
  return match ? match[0].replace(/[./-]/g, "") : null;
}

export async function searchQueridoDiario(
  params: QueridoDiarioSearchParams
): Promise<QueridoDiarioSearchResult> {
  const startTime = Date.now();
  const warnings: string[] = [];

  if (!serverEnv.ENABLE_QUERIDO_DIARIO_CONNECTOR) {
    return {
      connectorEnabled: false,
      query: params,
      totalFound: 0,
      publications: [],
      byType: {} as Record<PublicationType, number>,
      executionMs: Date.now() - startTime,
      warnings: ["Querido Diario connector is disabled via ENABLE_QUERIDO_DIARIO_CONNECTOR."]
    };
  }

  const query = params.query.trim();
  if (!query || query.length < 3) {
    return {
      connectorEnabled: true,
      query: params,
      totalFound: 0,
      publications: [],
      byType: {} as Record<PublicationType, number>,
      executionMs: Date.now() - startTime,
      warnings: ["Query muito curta (minimo 3 caracteres)."]
    };
  }

  qdLogger.info("Querido Diario search started.", { query, state: params.state, baseUrl: getQdBaseUrl() });

  try {
    const baseUrl = getQdBaseUrl();
    const searchUrl = new URL(`${baseUrl}/gazettes`);
    searchUrl.searchParams.set("querystring", query.slice(0, 200));
    searchUrl.searchParams.set("size", String(Math.min(params.limit ?? 20, 50)));

    if (params.territoryIds && params.territoryIds.length > 0) {
      searchUrl.searchParams.set("territory_ids", params.territoryIds.join(","));
    }

    if (params.startDate) {
      searchUrl.searchParams.set("published_since", params.startDate);
    }
    if (params.endDate) {
      searchUrl.searchParams.set("published_until", params.endDate);
    }

    const rawResponse = await fetch(searchUrl.toString(), {
      headers: { "Accept": "application/json" },
      signal: AbortSignal.timeout(15_000)
    });

    const contentType = rawResponse.headers.get("content-type") ?? "";

    if (contentType.includes("text/html") || contentType.includes("javascript")) {
      qdLogger.warn("Querido Diario API returned HTML instead of JSON.", {
        url: searchUrl.toString(),
        contentType,
        baseUrl
      });

      return {
        connectorEnabled: true,
        query: params,
        totalFound: 0,
        publications: [],
        byType: {} as Record<PublicationType, number>,
        executionMs: Date.now() - startTime,
        error: `Querido Diario API returned HTML (content-type: ${contentType}). Check QUERIDO_DIARIO_API_URL. Expected JSON API base URL: https://api.queridodiario.ok.org.br`,
        warnings: ["API returned HTML. Verify QUERIDO_DIARIO_API_URL points to the correct REST API."]
      };
    }

    if (!rawResponse.ok) {
      qdLogger.warn("Querido Diario API returned non-200 status.", {
        status: rawResponse.status,
        url: searchUrl.toString()
      });

      return {
        connectorEnabled: true,
        query: params,
        totalFound: 0,
        publications: [],
        byType: {} as Record<PublicationType, number>,
        executionMs: Date.now() - startTime,
        error: `API returned status ${rawResponse.status}`,
        warnings
      };
    }

    const response: QdApiResponse = await rawResponse.json();

    const gazettes = response.gazettes ?? [];
    const publications: QueridoDiarioPublication[] = [];
    const byType: Record<PublicationType, number> = {
      BIDDING_NOTICE: 0,
      CONTRACT_EXTRACT: 0,
      HOMOLOGATION: 0,
      ADJUDICATION: 0,
      SUSPENSION: 0,
      REOPENING: 0,
      RECTIFICATION: 0,
      OTHER: 0
    };

    const matchedTerms = Object.keys(response.total_matched_terms ?? {});

    for (const gazette of gazettes) {
      const excerpts = gazette.excerpts ?? [];
      const text = excerpts.join(" \n");
      const pubType = classifyPublicationType(null, text);
      const cnpj = extractCnpj(text);

      byType[pubType]++;

      publications.push({
        id: `qd:${gazette.territory_id}:${gazette.date}:${gazette.edition ?? "0"}`,
        source: "QUERIDO_DIARIO",
        sourceRawId: gazette.url ?? `${gazette.territory_id}:${gazette.date}`,
        sourceUrl: gazette.url ?? null,
        publicationDate: gazette.date ?? null,
        diaryName: gazette.territory_name ?? null,
        city: gazette.territory_name ?? null,
        state: gazette.state_code ?? null,
        title: excerpts[0]?.slice(0, 200) ?? null,
        text,
        matchedTerms,
        relatedCnpj: cnpj,
        relatedCompanyName: null,
        publicationType: pubType,
        rawPayload: gazette
      });
    }

    qdLogger.info("Querido Diario search completed.", {
      query,
      totalFound: publications.length,
      byType
    });

    return {
      connectorEnabled: true,
      query: params,
      totalFound: publications.length,
      publications,
      byType,
      executionMs: Date.now() - startTime,
      warnings: warnings.length > 0 ? warnings : undefined
    };
  } catch (error) {
    qdLogger.warn("Querido Diario search failed.", { query, error });

    return {
      connectorEnabled: true,
      query: params,
      totalFound: 0,
      publications: [],
      byType: {} as Record<PublicationType, number>,
      executionMs: Date.now() - startTime,
      error: error instanceof Error ? error.message : "Falha ao consultar Querido Diario.",
      warnings
    };
  }
}

export type MonitorTermsParams = {
  terms: string[];
  startDate?: string;
  endDate?: string;
  territoryIds?: string[];
  limitPerTerm?: number;
  publicationTypes?: string[];
};

export type MonitorTermsResult = {
  terms: string[];
  startDate?: string;
  endDate?: string;
  publications: QueridoDiarioPublication[];
  byTerm: Record<string, number>;
  byType: Record<PublicationType, number>;
  totalFetched: number;
  errors: string[];
  executionMs: number;
};

export async function monitorTerms(
  params: MonitorTermsParams
): Promise<MonitorTermsResult> {
  const startTime = Date.now();
  const errors: string[] = [];
  const allPublications: QueridoDiarioPublication[] = [];
  const byTerm: Record<string, number> = {};
  const byType: Record<PublicationType, number> = {
    BIDDING_NOTICE: 0,
    CONTRACT_EXTRACT: 0,
    HOMOLOGATION: 0,
    ADJUDICATION: 0,
    SUSPENSION: 0,
    REOPENING: 0,
    RECTIFICATION: 0,
    OTHER: 0
  };

  qdLogger.info("Querido Diario monitorTerms started.", {
    termCount: params.terms.length,
    terms: params.terms,
    startDate: params.startDate,
    endDate: params.endDate
  });

  for (const term of params.terms) {
    if (!term.trim()) continue;

    try {
      const result = await searchQueridoDiario({
        query: term,
        startDate: params.startDate,
        endDate: params.endDate,
        territoryIds: params.territoryIds,
        limit: params.limitPerTerm ?? 10
      });

      byTerm[term] = result.totalFound;

      for (const pub of result.publications) {
        pub.matchedTerms = [term];
        allPublications.push(pub);
        byType[pub.publicationType] = (byType[pub.publicationType] ?? 0) + 1;
      }

      if (result.error) {
        errors.push(`Term "${term}": ${result.error}`);
      }
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      errors.push(`Term "${term}": ${msg}`);
      byTerm[term] = 0;
    }
  }

  const deduped = dedupeBySourceAndHash(allPublications);

  qdLogger.info("Querido Diario monitorTerms completed.", {
    termCount: params.terms.length,
    totalFetched: allPublications.length,
    deduped: deduped.length,
    byType,
    executionMs: Date.now() - startTime
  });

  return {
    terms: params.terms,
    startDate: params.startDate,
    endDate: params.endDate,
    publications: deduped,
    byTerm,
    byType,
    totalFetched: deduped.length,
    errors,
    executionMs: Date.now() - startTime
  };
}

function dedupeBySourceAndHash(pubs: QueridoDiarioPublication[]): QueridoDiarioPublication[] {
  const seen = new Set<string>();
  const result: QueridoDiarioPublication[] = [];

  for (const pub of pubs) {
    const key = `${pub.source}:${pub.sourceRawId ?? ""}:${pub.publicationDate ?? ""}:${(pub.title ?? "").slice(0, 80)}`;
    const hash = simpleHash(key);
    if (!seen.has(hash)) {
      seen.add(hash);
      result.push(pub);
    }
  }

  return result;
}

export function simpleHash(input: string): string {
  let hash = 0;
  for (let i = 0; i < input.length; i++) {
    const chr = input.charCodeAt(i);
    hash = ((hash << 5) - hash) + chr;
    hash |= 0;
  }
  return Math.abs(hash).toString(16).padStart(8, "0");
}

export function getQueridoDiarioConnectorHealth() {
  const baseUrl = getQdBaseUrl();
  return {
    source: "QUERIDO_DIARIO",
    enabled: serverEnv.ENABLE_QUERIDO_DIARIO_CONNECTOR,
    status: serverEnv.ENABLE_QUERIDO_DIARIO_CONNECTOR ? "active" : "disabled",
    type: "OfficialGazetteConnector",
    featureFlag: "ENABLE_QUERIDO_DIARIO_CONNECTOR",
    apiBaseUrl: baseUrl,
    requiresCredentials: false
  };
}

export async function checkQueridoDiarioHealth() {
  const baseUrl = getQdBaseUrl();
  try {
    const resp = await fetch(`${baseUrl}/health`, {
      headers: { "Accept": "application/json" },
      signal: AbortSignal.timeout(10_000)
    });
    const contentType = resp.headers.get("content-type") ?? "";
    const isJson = contentType.includes("application/json");

    if (!isJson) {
      return {
        ok: false,
        status: resp.status,
        contentType,
        error: `API returned ${contentType} instead of JSON. Verify QUERIDO_DIARIO_API_URL.`,
        baseUrl
      };
    }

    const body = await resp.json();
    return {
      ok: resp.ok && body?.status === "healthy",
      status: resp.status,
      body,
      contentType,
      baseUrl
    };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Health check failed.",
      baseUrl
    };
  }
}

type GazetteConnectorEntry = {
  source: "QUERIDO_DIARIO";
  territoryId: string;
  date: string;
  rawText: string;
  rawPayload: unknown;
};

type GazetteConnectorMetadata = OfficialGazetteOpportunityMetadata & {
  source: "QUERIDO_DIARIO";
  territoryName?: string;
  state?: string;
};

export const queridoDiarioGazetteConnector: OfficialGazetteConnector<
  GazetteConnectorEntry,
  GazetteConnectorMetadata
> = {
  source: "QUERIDO_DIARIO",
  priority: 30,
  enabled: serverEnv.ENABLE_QUERIDO_DIARIO_CONNECTOR,

  async fetchEntries() {
    if (!serverEnv.ENABLE_QUERIDO_DIARIO_CONNECTOR) {
      return {
        entries: [],
        warnings: ["Querido Diario connector is disabled via ENABLE_QUERIDO_DIARIO_CONNECTOR."]
      };
    }

    return {
      entries: [],
      warnings: [
        "Querido Diario connector fetching is available via searchQueridoDiario() for manual/admin queries. " +
        "Automatic radar ingestion is not yet enabled."
      ]
    };
  },

  detectProcurementEntry(entry) {
    return /preg[aã]o|licita[cç][aã]o|concorr[eê]ncia|dispensa|inexigibilidade|edital|convoca[cç][aã]o/i.test(
      entry.rawText
    );
  },

  extractMetadata() {
    throw new AppError({
      message: "Conector Querido Diario: use searchQueridoDiario() para busca manual/admin.",
      code: "QUERIDO_DIARIO_MANUAL_SEARCH_ONLY",
      statusCode: 501,
      exposeMessage: true
    });
  },

  async saveOpportunity() {
    throw new AppError({
      message: "Conector Querido Diário ainda não persiste oportunidades no radar.",
      code: "QUERIDO_DIARIO_NO_RADAR_PERSIST",
      statusCode: 501,
      exposeMessage: true
    });
  }
};
