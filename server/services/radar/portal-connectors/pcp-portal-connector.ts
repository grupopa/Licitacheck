import {
  inferPortalUrl,
  isPortalConnectorEnabled,
  type PortalConnector,
  type PortalLightweightMetadata,
  type PortalOpportunityMatch,
  type PortalOpportunitySnapshot
} from "@/server/services/radar/portal-connectors/portal-connector";
import {
  compareOpportunityObjects,
  normalizeModalityName,
  normalizeAgencyName,
  normalizeNoticeNumber,
  normalizeObjectText,
  normalizeProcessNumber,
  tokenOverlapSimilarity
} from "@/server/services/radar/opportunity-normalization";
import { normalizePcpOpportunityItem } from "@/server/services/radar/opportunity-item-normalization";
import { logger } from "@/server/infra/logging/logger";

const pcpApiBaseUrl = "https://compras.api.portaldecompraspublicas.com.br";
const pcpSiteBaseUrl = "https://www.portaldecompraspublicas.com.br";
const pcpHostPattern = /portal(?:de)?compraspublicas|portaldecompraspublicas\.com/i;
const requestCache = new Map<string, Promise<unknown>>();
const opportunitySearchCache = new Map<string, Promise<PortalOpportunityMatch[]>>();
const pcpConnectorLogger = logger.child({ scope: "pcp-portal-connector" });

const pcpObjectStopWords = new Set([
  "aquisicao",
  "aquisicoes",
  "contratacao",
  "contratacoes",
  "empresa",
  "eventual",
  "futura",
  "fornecimento",
  "material",
  "materiais",
  "parcelada",
  "preco",
  "precos",
  "prestacao",
  "registro",
  "servico",
  "servicos",
  "sistema",
  "sistemas",
  "municipio",
  "municipal",
  "secretaria",
  "secretarias",
  "orgao",
  "orgaos",
  "destinado",
  "destinados",
  "diversos",
  "diversas",
  "necessidades",
  "atender",
  "atendimento",
  "para",
  "com",
  "dos",
  "das",
  "pela",
  "pelo",
  "por",
  "uma",
  "seu",
  "sua"
]);

type PcpSearchResponse = {
  result?: PcpSearchItem[] | null;
  total?: number | null;
};

type PcpSearchItem = {
  codigoLicitacao?: number | null;
  identificacao?: string | null;
  numero?: string | null;
  resumo?: string | null;
  razaoSocial?: string | null;
  nomeUnidade?: string | null;
  dataHoraPublicacao?: string | null;
  dataHoraInicioLances?: string | null;
  dataHoraInicioPropostas?: string | null;
  dataHoraFinalPropostas?: string | null;
  tipoLicitacao?: {
    modalidadeLicitacao?: string | null;
    tipoLicitacao?: string | null;
    siglaTipoLicitacao?: string | null;
  } | null;
  unidadeCompradora?: {
    uf?: string | null;
    cidade?: string | null;
  } | null;
  urlReferencia?: string | null;
};

type PcpDetail = {
  codigoLicitacao?: number | null;
  numeroProcesso?: string | null;
  razaoSocialComprador?: string | null;
  cidadeEstadoComprador?: string | null;
  tipoPregao?: string | null;
  tipoLicitacao?: string | null;
  resumo?: string | null;
  dataHoraPublicacao?: string | null;
  dataHoraAbertura?: string | null;
  dataHoraInicioRecebimentoPropostas?: string | null;
  dataHoraFinalRecebimentoPropostas?: string | null;
  operacao?: string | null;
  statusProcesso?: {
    codigo?: number | null;
    descricao?: string | null;
  } | null;
};

type PcpDocument = {
  nome?: string | null;
  url?: string | null;
  tipo?: string | null;
  dataHora?: string | null;
  tituloDocumento?: string | null;
  idArquivo?: string | null;
  codigoArquivoLicitacao?: number | null;
};

type PcpItemsResponse = {
  isLote?: boolean;
  itens?: {
    result?: PcpItem[] | null;
  } | null;
  lotes?: {
    result?: PcpItem[] | null;
  } | null;
};

type PcpItem = {
  codigo?: number | null;
  descricao?: string | null;
  unidade?: string | null;
  quantidade?: number | null;
  valorReferencia?: number | null;
  situacao?: {
    descricao?: string | null;
  } | null;
};

type PcpRawMetadata = {
  matchSource: string;
  searchAttempts: string[];
  keyword?: string | null;
  ranking?: PcpRanking | null;
  searchItem: PcpSearchItem | null;
  detail: PcpDetail | null;
  documents?: PcpDocument[];
  detailApiUrl?: string | null;
};

type PcpRanking = {
  classification: "HIGH" | "MEDIUM" | "LOW";
  score: number;
  objectScore: number;
  agencyScore: number;
  modalityScore: number;
  dateScore: number;
  processScore: number;
  reasons: string[];
};

export const portalComprasPublicasConnector: PortalConnector = {
  key: "pcp",
  name: "PCP",
  status: "active",
  timeoutMs: 8_000,
  isEnabled() {
    return isPortalConnectorEnabled("pcp", true);
  },
  async searchOpportunity(opportunity) {
    const cacheKey = buildOpportunitySearchCacheKey(opportunity);
    const cached = opportunitySearchCache.get(cacheKey);
    if (cached) {
      return cached;
    }

    const promise = searchPcpOpportunity(opportunity);
    opportunitySearchCache.set(cacheKey, promise);
    return promise;
  },
  async extractLightweightMetadata(match): Promise<PortalLightweightMetadata> {
    const raw = readPcpRawMetadata(match);
    const documents = await fetchPcpDocuments(match).catch(() => []);
    const itemList = await this.getItemList(match);
    return {
      sourceUrl: match.sourceUrl,
      portalName: this.name,
      rawMetadata: {
        ...raw,
        documents
      },
      objectSummary: match.objectSummary,
      itemList
    };
  },
  async getEditalLinks(match) {
    const documents = await fetchPcpDocuments(match).catch(() => []);
    return documents
      .filter((document) => {
        const label = normalizeObjectText(`${document.tipo ?? ""} ${document.nome ?? ""} ${document.tituloDocumento ?? ""}`);
        return Boolean(document.url) && (label.includes("edital") || label.includes("instrumento convocatorio"));
      })
      .map((document) => document.url)
      .filter((url): url is string => typeof url === "string" && url.length > 0);
  },
  async getItemList(match) {
    const codigoLicitacao = readCodigoLicitacao(match);
    if (!codigoLicitacao) {
      return [];
    }

    const payload = await fetchJson<PcpItemsResponse>(
      `${pcpApiBaseUrl}/v2/licitacao/${codigoLicitacao}/itens?pagina=1&limitePagina=25`
    ).catch(() => null);
    const rows = payload?.itens?.result ?? payload?.lotes?.result ?? [];
    pcpConnectorLogger.info("PCP raw items fetched.", {
      codigoLicitacao,
      rawItemsFetched: rows.length,
      limitedTo: Math.min(rows.length, 50)
    });
    return rows
      .slice(0, 50)
      .map((item, index) =>
        normalizePcpOpportunityItem(
          {
            ...item,
            situacao: item.situacao?.descricao ?? null
          },
          index
        )
      )
      .filter((item): item is NonNullable<ReturnType<typeof normalizePcpOpportunityItem>> => item !== null)
      .map((item) => ({ ...item }));
  },
  getSourceUrl(match) {
    return match.sourceUrl;
  }
};

async function searchPcpOpportunity(opportunity: PortalOpportunitySnapshot) {
    const searchAttempts: string[] = [];
    const matches: PortalOpportunityMatch[] = [];
    const originUrl = inferPortalUrl(opportunity, pcpHostPattern);

    if (originUrl) {
      searchAttempts.push("pncp-origin-url");
      const detailPath = extractDetailPathFromPublicUrl(originUrl);
      const detail = detailPath ? await fetchPcpDetailByPath(detailPath).catch(() => null) : null;
      matches.push(buildPcpMatch(opportunity, {
        matchSource: "pncp-origin-url",
        sourceUrl: normalizePcpPublicUrl(originUrl),
        detailPath,
        detail,
        searchItem: null,
        searchAttempts,
        keyword: null
      }));
      if (detail) {
        return matches;
      }
    }

    const seen = new Set(matches.map((match) => match.sourceUrl).filter(Boolean));
    const scoredMatches: PortalOpportunityMatch[] = [];
    for (const query of buildSearchQueries(opportunity)) {
      searchAttempts.push(query.description);
      const rows = await searchPcpProcesses(query.params).catch(() => []);
      pcpConnectorLogger.info("PCP keyword/process search completed.", {
        numeroControlePncp: opportunity.numeroControlePncp,
        keyword: query.keyword,
        strategy: query.description,
        resultsFound: rows.length
      });

      for (const row of rows.slice(0, query.maxResults)) {
        const sourceUrl = buildPublicUrlFromReference(row.urlReferencia);
        if (!sourceUrl || seen.has(sourceUrl)) {
          continue;
        }
        seen.add(sourceUrl);
        const preliminaryRanking = scorePcpMatch(opportunity, row, null);
        if (preliminaryRanking.classification === "LOW") {
          pcpConnectorLogger.info("PCP candidate ignored after lightweight score.", {
            numeroControlePncp: opportunity.numeroControlePncp,
            keyword: query.keyword,
            sourceUrl,
            score: preliminaryRanking.score,
            classification: preliminaryRanking.classification,
            objectScore: preliminaryRanking.objectScore,
            agencyScore: preliminaryRanking.agencyScore,
            modalityScore: preliminaryRanking.modalityScore,
            dateScore: preliminaryRanking.dateScore
          });
          continue;
        }

        const detail = row.urlReferencia ? await fetchPcpDetailByPath(row.urlReferencia).catch(() => null) : null;
        const ranking = scorePcpMatch(opportunity, row, detail);
        pcpConnectorLogger.info("PCP candidate scored.", {
          numeroControlePncp: opportunity.numeroControlePncp,
          keyword: query.keyword,
          sourceUrl,
          score: ranking.score,
          classification: ranking.classification,
          objectScore: ranking.objectScore,
          agencyScore: ranking.agencyScore,
          modalityScore: ranking.modalityScore,
          dateScore: ranking.dateScore
        });

        if (ranking.classification === "LOW") {
          continue;
        }

        scoredMatches.push(buildPcpMatch(opportunity, {
          matchSource: query.description,
          sourceUrl,
          detailPath: row.urlReferencia ?? null,
          detail,
          searchItem: row,
          searchAttempts,
          keyword: query.keyword,
          ranking
        }));
      }
    }

    const ranked = scoredMatches.sort(
      (left, right) => (readPcpRanking(right)?.score ?? 0) - (readPcpRanking(left)?.score ?? 0)
    );
    pcpConnectorLogger.info("PCP search selected matches.", {
      numeroControlePncp: opportunity.numeroControlePncp,
      selected: ranked.slice(0, 3).map((match) => ({
        sourceUrl: match.sourceUrl,
        score: readPcpRanking(match)?.score ?? null,
        classification: readPcpRanking(match)?.classification ?? null,
        keyword: readPcpRawMetadata(match).keyword ?? null
      }))
    });

    return [...matches, ...ranked.slice(0, 5)];
}

function buildPcpMatch(
  opportunity: PortalOpportunitySnapshot,
  input: {
    matchSource: string;
    sourceUrl: string | null;
    detailPath: string | null;
    detail: PcpDetail | null;
    searchItem: PcpSearchItem | null;
    searchAttempts: string[];
    keyword: string | null;
    ranking?: PcpRanking | null;
  }
): PortalOpportunityMatch {
  const detail = input.detail;
  const searchItem = input.searchItem;
  const codigoLicitacao = detail?.codigoLicitacao ?? searchItem?.codigoLicitacao ?? extractCodigoLicitacao(input.sourceUrl);
  const sourceUrl = input.sourceUrl ?? buildPublicUrlFromReference(searchItem?.urlReferencia) ?? null;
  const rawMetadata: PcpRawMetadata = {
    matchSource: input.matchSource,
    searchAttempts: input.searchAttempts.slice(),
    keyword: input.keyword,
    ranking: input.ranking ?? null,
    searchItem,
    detail,
    detailApiUrl: input.detailPath ? `${pcpApiBaseUrl}/v2/licitacao${normalizeReferencePath(input.detailPath)}` : null
  };

  return {
    portal: "pcp",
    portalName: "PCP",
    status: "active",
    sourceUrl,
    processNumber: detail?.numeroProcesso ?? searchItem?.identificacao ?? opportunity.processo ?? opportunity.externalProcessNumber,
    procurementNumber: searchItem?.numero ?? opportunity.procurementNumber,
    agency: detail?.razaoSocialComprador ?? searchItem?.razaoSocial ?? searchItem?.nomeUnidade ?? opportunity.agency,
    modality: detail?.tipoPregao ?? detail?.tipoLicitacao ?? searchItem?.tipoLicitacao?.tipoLicitacao ?? opportunity.modalidadeNome,
    objectSummary: chooseBetterObject(detail?.resumo, searchItem?.resumo, opportunity.objetoCompra),
    publicationDate: parseDate(detail?.dataHoraPublicacao ?? searchItem?.dataHoraPublicacao),
    openingDate: parseDate(
      detail?.dataHoraAbertura ??
        detail?.dataHoraInicioRecebimentoPropostas ??
        searchItem?.dataHoraInicioLances ??
        searchItem?.dataHoraInicioPropostas
    ),
    rawMetadata: {
      ...rawMetadata,
      codigoLicitacao,
      publicUrl: sourceUrl
    }
  };
}

function buildSearchQueries(opportunity: PortalOpportunitySnapshot) {
  const queries: Array<{ description: string; params: URLSearchParams; keyword: string | null; maxResults: number }> = [];
  const processNumbers = unique([
    opportunity.processo,
    opportunity.externalProcessNumber,
    opportunity.procurementNumber,
    normalizeProcessNumber(opportunity.processo),
    normalizeNoticeNumber(opportunity.procurementNumber)
  ]);
  for (const processNumber of processNumbers) {
    const params = baseSearchParams(opportunity);
    params.set("processo", processNumber);
    queries.push({ description: `processo:${processNumber}`, params, keyword: processNumber, maxResults: 8 });
  }

  const agency = normalizeAgencyName(opportunity.agency);
  if (agency.length >= 5) {
    const params = baseSearchParams(opportunity);
    params.set("orgao", agency);
    queries.push({ description: `orgao:${agency}`, params, keyword: agency, maxResults: 8 });
  }

  const objectQueries = buildObjectKeywordQueries(opportunity.objetoCompra);
  for (const objectQuery of objectQueries) {
    const params = baseSearchParams(opportunity);
    params.set("objeto", objectQuery);
    queries.push({ description: `objeto:${objectQuery}`, params, keyword: objectQuery, maxResults: 10 });
  }

  if (agency.length >= 5) {
    for (const objectQuery of objectQueries.slice(0, 3)) {
      const params = baseSearchParams(opportunity);
      params.set("orgao", agency);
      params.set("objeto", objectQuery);
      queries.push({ description: `orgao+objeto:${agency}|${objectQuery}`, params, keyword: objectQuery, maxResults: 10 });
    }
  }

  return queries.slice(0, 12);
}

function baseSearchParams(opportunity: PortalOpportunitySnapshot) {
  const params = new URLSearchParams({
    pagina: "1",
    limitePagina: "10"
  });
  return params;
}

async function searchPcpProcesses(params: URLSearchParams) {
  const payload = await fetchJson<PcpSearchResponse>(`${pcpApiBaseUrl}/v2/licitacao/processos?${params.toString()}`);
  return payload.result ?? [];
}

async function fetchPcpDetailByPath(path: string) {
  return fetchJson<PcpDetail>(`${pcpApiBaseUrl}/v2/licitacao${normalizeReferencePath(path)}`);
}

async function fetchPcpDocuments(match: PortalOpportunityMatch) {
  const codigoLicitacao = readCodigoLicitacao(match);
  if (!codigoLicitacao) {
    return [];
  }

  return fetchJson<PcpDocument[]>(`${pcpApiBaseUrl}/v2/licitacao/${codigoLicitacao}/documentos/processo`);
}

async function fetchJson<T>(url: string): Promise<T> {
  const cacheKey = `GET ${url}`;
  if (requestCache.has(cacheKey)) {
    return requestCache.get(cacheKey) as Promise<T>;
  }

  const promise = fetch(url, {
    headers: {
      Accept: "application/json",
      "User-Agent": "LicitaCheck/1.0 portal-enrichment"
    },
    signal: AbortSignal.timeout(6_000)
  }).then(async (response) => {
    if (!response.ok) {
      throw new Error(`PCP request failed with HTTP ${response.status}`);
    }
    return (await response.json()) as T;
  });
  requestCache.set(cacheKey, promise);
  return promise;
}

function readPcpRawMetadata(match: PortalOpportunityMatch) {
  return match.rawMetadata as PcpRawMetadata & { codigoLicitacao?: number | null };
}

function readPcpRanking(match: PortalOpportunityMatch) {
  return readPcpRawMetadata(match).ranking ?? null;
}

function readCodigoLicitacao(match: PortalOpportunityMatch) {
  const raw = readPcpRawMetadata(match);
  return raw.codigoLicitacao ?? raw.detail?.codigoLicitacao ?? raw.searchItem?.codigoLicitacao ?? extractCodigoLicitacao(match.sourceUrl);
}

function extractDetailPathFromPublicUrl(value: string) {
  try {
    const url = new URL(value);
    const match = url.pathname.match(/\/processos\/(.+)$/i);
    return match?.[1] ? `/${match[1]}` : null;
  } catch {
    const match = value.match(/\/processos\/(.+)$/i);
    return match?.[1] ? `/${match[1]}` : null;
  }
}

function buildPublicUrlFromReference(reference: string | null | undefined) {
  if (!reference) {
    return null;
  }
  return `${pcpSiteBaseUrl}/processos${normalizeReferencePath(reference)}`;
}

function normalizePcpPublicUrl(value: string) {
  const detailPath = extractDetailPathFromPublicUrl(value);
  return detailPath ? buildPublicUrlFromReference(detailPath) : value;
}

function normalizeReferencePath(path: string) {
  return `/${path.replace(/^\/+/, "")}`;
}

function extractCodigoLicitacao(value: string | null | undefined) {
  const match = value?.match(/-(\d+)(?:[/?#]|$)/);
  return match ? Number(match[1]) : null;
}

function chooseBetterObject(...values: Array<string | null | undefined>) {
  return values
    .filter((value): value is string => typeof value === "string" && value.trim().length > 0)
    .sort((left, right) => right.length - left.length)[0] ?? null;
}

function buildObjectKeywordQueries(value: string | null | undefined) {
  const tokens = normalizeObjectText(value)
    .split(/\s+/)
    .map(normalizeObjectKeywordToken)
    .filter((token) => token.length >= 4)
    .filter((token) => !pcpObjectStopWords.has(token));

  const uniqueTokens = [...new Set(tokens)].slice(0, 10);
  const phraseQueries = extractKeywordPhrases(value).slice(0, 3);
  const tokenQueries = [
    uniqueTokens.slice(0, 4).join(" "),
    uniqueTokens.slice(0, 3).join(" "),
    ...uniqueTokens.slice(0, 4)
  ].filter((query) => query.trim().length >= 4);

  return [...new Set([...phraseQueries, ...tokenQueries])].slice(0, 6);
}

function normalizeObjectKeywordToken(token: string) {
  return token
    .replace(/ares$/i, "ar")
    .replace(/eis$/i, "el")
    .replace(/(oes|aes)$/i, "ao")
    .replace(/ais$/i, "al")
    .replace(/is$/i, "il")
    .replace(/(res|ras|ros|ses)$/i, (suffix) => suffix.slice(0, -1))
    .replace(/s$/i, "");
}

function extractKeywordPhrases(value: string | null | undefined) {
  const normalized = normalizeObjectText(value);
  const normalizedTokens = normalized.split(/\s+/).filter((token) => token.length >= 4);
  const originalPhrases = buildContiguousPhrases(normalizedTokens)
    .filter((phrase) => phrase.split(/\s+/).some((token) => !pcpObjectStopWords.has(normalizeObjectKeywordToken(token))))
    .slice(0, 4);
  const candidates = [
    "ar condicionado",
    "equipamentos hospitalares",
    "switch",
    "servidor",
    "painel",
    "tenda",
    "locacao",
    "software",
    "notebook",
    "computador",
    "impressora",
    "veiculo",
    "medicamento",
    "equipamento hospitalar",
    "genero alimenticio",
    "material permanente"
  ];

  return [...new Set([...candidates.filter((candidate) => normalized.includes(candidate)), ...originalPhrases])];
}

function buildContiguousPhrases(tokens: string[]) {
  const phrases: string[] = [];
  for (let size = 3; size >= 2; size -= 1) {
    for (let index = 0; index <= tokens.length - size; index += 1) {
      const slice = tokens.slice(index, index + size);
      if (slice.some((token) => pcpObjectStopWords.has(normalizeObjectKeywordToken(token)))) {
        continue;
      }
      phrases.push(slice.join(" "));
    }
  }
  return phrases;
}

function scorePcpMatch(opportunity: PortalOpportunitySnapshot, searchItem: PcpSearchItem, detail: PcpDetail | null): PcpRanking {
  const objectSummary = chooseBetterObject(detail?.resumo, searchItem.resumo);
  const agency = detail?.razaoSocialComprador ?? searchItem.razaoSocial ?? searchItem.nomeUnidade;
  const modality = detail?.tipoPregao ?? detail?.tipoLicitacao ?? searchItem.tipoLicitacao?.tipoLicitacao;
  const objectScore = compareOpportunityObjects(opportunity.objetoCompra, objectSummary);
  const agencyScore = tokenOverlapSimilarity(normalizeAgencyName(opportunity.agency), normalizeAgencyName(agency));
  const modalityScore =
    normalizeModalityName(opportunity.modalidadeNome ?? opportunity.modalidadeNormalized) === normalizeModalityName(modality)
      ? 1
      : tokenOverlapSimilarity(normalizeModalityName(opportunity.modalidadeNome), normalizeModalityName(modality));
  const dateScore = scoreDateProximity(opportunity, detail, searchItem);
  const processScore = scoreProcessNumber(opportunity, detail, searchItem);
  const score =
    processScore * 0.3 +
    objectScore * 0.35 +
    agencyScore * 0.2 +
    modalityScore * 0.1 +
    dateScore * 0.05;
  const reasons = [
    processScore >= 1 ? "same process/notice number" : null,
    objectScore >= 0.55 ? "similar object" : null,
    agencyScore >= 0.55 ? "similar agency" : null,
    modalityScore >= 0.75 ? "same modality" : null,
    dateScore >= 0.7 ? "close dates" : null
  ].filter((reason): reason is string => Boolean(reason));

  const classification =
    processScore >= 1 && agencyScore >= 0.5
      ? "HIGH"
      : agencyScore >= 0.75 && modalityScore >= 0.75 && dateScore >= 0.7 && objectScore >= 0.42
        ? "HIGH"
        : score >= 0.68 && agencyScore >= 0.45 && objectScore >= 0.5
        ? "HIGH"
        : agencyScore >= 0.55 && objectScore >= 0.35 && (modalityScore >= 0.75 || dateScore >= 0.7)
          ? "MEDIUM"
          : score >= 0.5 && objectScore >= 0.42
          ? "MEDIUM"
          : "LOW";

  return {
    classification,
    score: Number(score.toFixed(4)),
    objectScore: Number(objectScore.toFixed(4)),
    agencyScore: Number(agencyScore.toFixed(4)),
    modalityScore: Number(modalityScore.toFixed(4)),
    dateScore: Number(dateScore.toFixed(4)),
    processScore: Number(processScore.toFixed(4)),
    reasons
  };
}

function scoreProcessNumber(opportunity: PortalOpportunitySnapshot, detail: PcpDetail | null, searchItem: PcpSearchItem) {
  const opportunityNumbers = [
    normalizeProcessNumber(opportunity.processo),
    normalizeProcessNumber(opportunity.externalProcessNumber),
    normalizeNoticeNumber(opportunity.procurementNumber)
  ].filter(Boolean);
  const portalNumbers = [
    normalizeProcessNumber(detail?.numeroProcesso),
    normalizeProcessNumber(searchItem.identificacao),
    normalizeNoticeNumber(searchItem.numero)
  ].filter(Boolean);

  return opportunityNumbers.some((left) => portalNumbers.includes(left)) ? 1 : 0;
}

function scoreDateProximity(opportunity: PortalOpportunitySnapshot, detail: PcpDetail | null, searchItem: PcpSearchItem) {
  const opportunityDates = [opportunity.dataPublicacaoPncp, opportunity.dataAberturaProposta].filter(
    (date): date is Date => date instanceof Date && !Number.isNaN(date.getTime())
  );
  const portalDates = [
    parseDate(detail?.dataHoraPublicacao ?? searchItem.dataHoraPublicacao),
    parseDate(detail?.dataHoraAbertura ?? searchItem.dataHoraInicioLances ?? searchItem.dataHoraInicioPropostas)
  ].filter((date): date is Date => date !== null);

  let best = 0;
  for (const left of opportunityDates) {
    for (const right of portalDates) {
      const diffDays = Math.abs(left.getTime() - right.getTime()) / 86_400_000;
      if (diffDays <= 3) best = Math.max(best, 1);
      else if (diffDays <= 10) best = Math.max(best, 0.75);
      else if (diffDays <= 30) best = Math.max(best, 0.35);
    }
  }
  return best;
}

function buildOpportunitySearchCacheKey(opportunity: PortalOpportunitySnapshot) {
  return [
    opportunity.numeroControlePncp,
    normalizeProcessNumber(opportunity.processo ?? opportunity.externalProcessNumber),
    normalizeNoticeNumber(opportunity.procurementNumber),
    normalizeObjectText(opportunity.objetoCompra).slice(0, 140),
    normalizeAgencyName(opportunity.agency)
  ].join("|");
}

function unique(values: Array<string | null | undefined>) {
  return [...new Set(values.map((value) => value?.trim()).filter((value): value is string => Boolean(value)))];
}

function parseDate(value: string | null | undefined) {
  if (!value) {
    return null;
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}
