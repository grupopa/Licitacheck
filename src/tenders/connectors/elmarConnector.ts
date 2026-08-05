/**
 * Elmar Tecnologia Connector.
 *
 * Covers ~174 public bodies (prefeituras) that use the multi-tenant
 * Elmar Tecnologia portal platform. Each entity is identified by a numeric
 * ECODE (range 201001–201301).
 *
 * Base URL: https://transparencia.elmartecnologia.com.br
 * Discovery: enumerate ECODEs, validate by HTTP HEAD + content-length
 * List: POST /DevHelper/GridViewPartial with gridName=Licitaes{ANO}
 * Detail: GET /Licitacao/LicitacaoView?Lic_Num={}&Lic_Tipo={}&ECODE={}
 */

import * as cheerio from "cheerio";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import type {
  TenderSourceConnector,
  TenderSearchParams,
  TenderSearchResult,
  TenderDetails,
  DownloadedDocument
} from "../types";
import { tenderConfig } from "../config";
import { createConnectorLogger } from "../logger";
import { buildTenderFingerprint, normalizeDateBR, normalizeCurrencyBR } from "../normalizer";
import { classifyTenderRelevance } from "../relevanceClassifier";

const log = createConnectorLogger("elmar");
const BASE_URL = "https://transparencia.elmartecnologia.com.br";
const DISCOVERY_CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const ECODE_RANGE = { min: 201001, max: 201301 };
const RATE_LIMIT_MS = 2500; // Conservative: IIS 8.5 / ASP.NET

const MODALITY_MAP: Record<string, string> = {
  "pregao": "Pregão Presencial",
  "pregao eletronico": "Pregão Eletrônico",
  "pregao presencial": "Pregão Presencial",
  "tomada de preco": "Tomada de Preço",
  "tomada de precos": "Tomada de Preço",
  "concorrencia": "Concorrência",
  "concorrencia publica": "Concorrência",
  "concurso": "Concurso Público",
  "concurso publico": "Concurso Público",
  "concurso público": "Concurso Público",
  "convite": "Convite",
  "dispensa": "Dispensa de Licitação",
  "dispensa eletronica": "Dispensa de Licitação",
  "dispensa eletrônica": "Dispensa de Licitação",
  "inexigibilidade": "Inexigibilidade",
  "leilao": "Leilão",
  "leilão": "Leilão",
  "chamamento publico": "Chamamento Público",
  "chamamento público": "Chamamento Público",
  "credenciamento": "Credenciamento",
};

function normalizeModality(raw: string): string {
  if (!raw?.trim()) return "";
  const key = raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
  return MODALITY_MAP[key] ?? raw.trim();
}

function decodeHtmlEntities(input: string): string {
  if (!input) return "";
  return input
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/gi, "'")
    .replace(/&#x2F;/gi, "/")
    .replace(/&#[0-9]+;/g, (m) => String.fromCharCode(parseInt(m.slice(2, -1), 10)))
    .trim();
}

type EcodeInfo = {
  ecode: number;
  orgao: string;
  uf: string;
};

type ElmarGridRow = {
  numero: string;
  modalidade: string;
  processo: string;
  tipo: string;
  objeto: string;
  dataAbertura: string | null;
  horaAbertura: string | null;
  valorEstimado: number | null;
  valorHomologado: number | null;
  status: string;
  dataEncerramento: string | null;
  ecode: number;
  orgao: string;
};

function inferUfFromOrgao(orgao: string): string {
  const match = orgao.match(
    /\b(PB|PE|AL|BA|CE|RN|PI|MA|SE|PARAÍBA|PERNAMBUCO|ALAGOAS|CEARÁ|RIO\s*GRANDE\s*DO\s*NORTE|MARANHÃO|PIAUI|SERGIPE)\b/i
  );
  if (!match) return "";
  const uf = match[1].toUpperCase();
  const map: Record<string, string> = {
    "PARAÍBA": "PB", "PERNAMBUCO": "PE", "ALAGOAS": "AL",
    "CEARÁ": "CE", "RIO GRANDE DO NORTE": "RN", "MARANHÃO": "MA",
    "PIAUI": "PI", "SERGIPE": "SE"
  };
  return map[uf] ?? uf.slice(0, 2);
}

// ---------------------------------------------------------------------------
// Discovery
// ---------------------------------------------------------------------------

async function discoverClientes(): Promise<EcodeInfo[]> {
  const cachePath = path.join(process.cwd(), "data", "elmar", "clientes.json");
  const cacheDir = path.dirname(cachePath);
  const CACHE_MAX_AGE_MS = DISCOVERY_CACHE_TTL_MS;

  if (existsSync(cachePath)) {
    try {
      const raw = readFileSync(cachePath, "utf-8");
      const cached = JSON.parse(raw) as { clientes: EcodeInfo[]; fetchedAt: string };
      const age = Date.now() - new Date(cached.fetchedAt).getTime();
      if (age < CACHE_MAX_AGE_MS && cached.clientes.length > 0) {
        log.info("Using cached ECODE list", { count: cached.clientes.length, ageMs: age });
        return cached.clientes;
      }
    } catch {
      // cache invalid, re-discover
    }
  }

  log.info("Discovering Elmar ECODEs (201001-201301)...", {});

  const found: EcodeInfo[] = [];
  const batchSize = 100;
  const discoveryTimeout = 4000;

  for (let start = ECODE_RANGE.min; start <= ECODE_RANGE.max; start += batchSize) {
    const batch = Array.from(
      { length: Math.min(batchSize, ECODE_RANGE.max - start + 1) },
      (_, i) => start + i
    );

    const results = await Promise.all(
      batch.map(async (ecode) => {
        try {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), discoveryTimeout);

          const resp = await fetch(
            `${BASE_URL}/Licitacao?e=${ecode}&ctx=${ecode}`,
            {
              method: "HEAD",
              headers: {
                "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36",
                "Accept-Language": "pt-BR"
              },
              signal: controller.signal
            }
          );
          clearTimeout(timer);
          if (!resp.ok) return null;

          const contentLength = parseInt(resp.headers.get("content-length") ?? "0", 10);
          if (contentLength > 100_000) {
            const detailResp = await fetch(
              `${BASE_URL}/Licitacao?e=${ecode}&ctx=${ecode}`,
              {
                headers: { "User-Agent": "Mozilla/5.0", "Accept-Language": "pt-BR" },
                signal: AbortSignal.timeout(5000)
              }
            );
            if (!detailResp.ok) return null;
            const text = await detailResp.text();
            const orgaoMatch =
              text.match(/PREFEITURA\s+MUNICIPAL\s+DE\s+([^<"]{3,60})/i) ||
              text.match(/CÂMARA\s+MUNICIPAL\s+DE\s+([^<"]{3,60})/i) ||
              text.match(/MUNICÍPIO\s+DE\s+([^<"]{3,60})/i);
            const orgao = orgaoMatch
              ? orgaoMatch[1].trim().slice(0, 100)
              : `ECODE ${ecode}`;
            return { ecode, orgao, uf: "" } as EcodeInfo;
          }
          return null;
        } catch {
          return null;
        }
      })
    );

    for (const r of results) {
      if (r) {
        r.uf = inferUfFromOrgao(r.orgao);
        found.push(r);
        log.debug("Found ECODE", { ecode: r.ecode, orgao: r.orgao });
      }
    }
  }

  log.info("ECODE discovery complete", { found: found.length });

  if (found.length > 0) {
    mkdirSync(cacheDir, { recursive: true });
    writeFileSync(
      cachePath,
      JSON.stringify({ clientes: found, fetchedAt: new Date().toISOString() }, null, 2)
    );
    log.info("ECODE cache saved", { path: cachePath, count: found.length });
  }

  return found;
}

// ---------------------------------------------------------------------------
// Session cookie manager (ASP.NET requires SessionId cookie)
// ---------------------------------------------------------------------------

const sessionCookies = new Map<number, string>(); // ecode → ASP.NET_SessionId

function getSessionHeaders(ecode: number, referer: string): Record<string, string> {
  const cookie = sessionCookies.get(ecode);
  return {
    "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36",
    "Content-Type": "application/x-www-form-urlencoded",
    "X-Requested-With": "XMLHttpRequest",
    "Referer": referer,
    "Accept": "text/html,application/xhtml+xml",
    ...(cookie ? { Cookie: cookie } : {})
  };
}

// ---------------------------------------------------------------------------
// Grid scraping
// ---------------------------------------------------------------------------

async function fetchGridPage(ecode: number, year: number, page = 1): Promise<ElmarGridRow[]> {
  const referer = `${BASE_URL}/Licitacao?e=${ecode}&ctx=${ecode}`;

  // Step 1: GET to establish ASP.NET session (if not cached)
  if (!sessionCookies.has(ecode)) {
    try {
      const getResp = await fetch(referer, {
        headers: { "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36", "Accept-Language": "pt-BR" },
        signal: AbortSignal.timeout(10000)
      });
      if (getResp.ok) {
        const setCookie = getResp.headers.get("set-cookie");
        if (setCookie) {
          // Extract the cookie value after the "HttpOnly_" prefix.
          // Header format: "HttpOnly_Name=Value; path=/; HttpOnly"
          const match = setCookie.match(/HttpOnly_([^=]+=[^;]+)/);
          if (match) sessionCookies.set(ecode, match[1]);
        }
      }
    } catch {
      // Continue without session cookie
    }
  }

  const formData = new URLSearchParams({
    CallbackRoute: "Custom",
    isCallBack: "True",
    dtSource: "System.Data.DataView",
    gridName: `Licitaes${year}`,
    gridKey: "Lic_Codigo",
    tamPagina: "30",
    Tema: "Moderno",
    refreshData: "False",
    Totalizadores: "Valor;Valor Estimado",
    ColunasOcultas: "Lic_Codigo;ECODE;Lic_Tipo;Lic_Num;LIC_ANO;LIC_NUM1;data1;",
    ColunasLinks: "Acessar na íntegra|http|TextLink",
    ColunasActions:
      "Docs|http|Documentos da Licitação&600&600|false|document-open.png;" +
      "Edital|http|Visualizar Edital|false|IconLupa.png;" +
      "Nº Processo|LicitacaoView|Licitacao|Detalhamento da Licitação&900&570|true|TextLink|Lic_Num|Lic_Tipo|ECODE;" +
      "Nº Licitação|LicitacaoView|Licitacao|Detalhamento da Licitação&900&570|true|TextLink|Lic_Num|Lic_Tipo|ECODE;",
    ColunasCurrency: "Valor;Valor Estimado;",
    ExibeLinhaFiltro: "True",
    PersonalizarFiltro: "True",
    ExibeExportador: "True",
    ExportadorPosicao: "Rodape",
    ExibeAgrupador: "True",
    Info: "* Para detalhar a licitação clique na 'lupa' ao lado de cada linha de registro",
    Altura: "100%",
    Largura: "100%",
    bdConnection: "ConexaoPgl",
    Expanded: "True",
    SelectRowMode: "Single",
    autoScroll: "True",
    customGrouping: "True",
    showFooter: "True",
    adaptativeMode: "False",
    CTX: String(ecode),
    Tab: "1",
    page: String(page)
  });

  const resp = await fetch(`${BASE_URL}/DevHelper/GridViewPartial`, {
    method: "POST",
    headers: getSessionHeaders(ecode, referer),
    body: formData.toString(),
    signal: AbortSignal.timeout(30000)
  });

  if (!resp.ok) return [];
  const html = await resp.text();
  if (!html.includes("dxgvDataRow")) return [];

  return parseGridHtml(html, ecode);
}

function parseGridHtml(html: string, ecode: number): ElmarGridRow[] {
  const $ = cheerio.load(html);
  const rows: ElmarGridRow[] = [];

  $("tr[class*='dxgvDataRow']").each((_, tr) => {
    const cells = $(tr).find("> td");
    if (cells.length < 8) return;

    const getText = (idx: number): string => {
      const cell = cells[idx];
      if (!cell) return "";
      return decodeHtmlEntities($(cell).text().trim());
    };

    const getLinkTipo = (): string => {
      for (let i = 0; i < cells.length; i++) {
        const href = $(cells[i]).find("a[href]").first().attr("href") ?? "";
        const match = href.match(/Lic_Tipo=(\d+)/);
        if (match) return match[1];
      }
      return "";
    };

    const numero = getText(3);
    const modalidade = getText(4);
    const processo = getText(5);
    const tipo = getLinkTipo();
    const objeto = getText(6);
    const dataAbertura = getText(7) || null;
    const horaAbertura = getText(8) || null;
    const orgao = getText(10);
    const valorEstimadoRaw = getText(12);
    const valorHomologadoRaw = getText(13);
    const dataEncerramento = getText(14) || null;
    const status = getText(15);

    if (!numero || !objeto) return;

    rows.push({
      numero,
      modalidade,
      processo,
      tipo,
      objeto,
      dataAbertura,
      horaAbertura,
      valorEstimado: normalizeCurrencyBR(valorEstimadoRaw) ?? null,
      valorHomologado: normalizeCurrencyBR(valorHomologadoRaw) ?? null,
      status,
      dataEncerramento,
      ecode,
      orgao
    });
  });

  return rows;
}

// ---------------------------------------------------------------------------
// Connector
// ---------------------------------------------------------------------------

export class ElmarConnector implements TenderSourceConnector {
  readonly id = "elmar";
  readonly name = "Elmar Tecnologia (Portal de Transparência)";
  readonly type = "browser" as const;
  readonly baseUrl = BASE_URL;
  readonly enabled = true;

  private clientesCache: EcodeInfo[] | null = null;

  async search(params: TenderSearchParams): Promise<TenderSearchResult[]> {
    if (this.clientesCache === null) {
      this.clientesCache = await discoverClientes();
    }
    const clientes = this.clientesCache;

    const years = this.resolveYears(params);
    const results: TenderSearchResult[] = [];
    const seen = new Set<string>();
    const maxResults = params.maxResults;

    const filteredClientes = clientes.filter((c) => {
      if (params.uf && c.uf !== params.uf.toUpperCase()) return false;
      return true;
    });

    log.info("Elmar search starting", { clientes: filteredClientes.length, years });

    let processed = 0;
    for (const cliente of filteredClientes) {
      if (maxResults && results.length >= maxResults) break;

      for (const year of years) {
        if (maxResults && results.length >= maxResults) break;

        const rows = await this.fetchAllPages(cliente, year);
        await sleep(RATE_LIMIT_MS);

        for (const row of rows) {
          if (maxResults && results.length >= maxResults) break;

          const mapped = this.mapRow(row, String(year));
          if (!mapped) continue;
          if (seen.has(mapped.fingerprint)) continue;
          if (!this.withinDateRange(mapped, params)) continue;

          // Filter out results with past opening dates
          if (mapped.dataAbertura && new Date(mapped.dataAbertura) < new Date()) continue;

          // Filter out results with inactive status
          const activeStatuses = ["aberto", "publicado", "ativo", "em andamento", "recebendo", "disputa"];
          if (
            mapped.status &&
            !activeStatuses.some((s) => mapped.status!.toLowerCase().includes(s))
          ) continue;

          // Must have at least a value OR an opening date to be meaningful
          if (!mapped.valorEstimado && !mapped.dataAbertura) continue;

          seen.add(mapped.fingerprint);
          results.push(mapped);
        }
      }

      // Checkpoint every 10 clients
      processed++;
      if (processed % 10 === 0) {
        log.info("Elmar progress", { processed, total: filteredClientes.length, found: results.length });
      }
    }

    log.info("Elmar search completed", { results: results.length });
    return results;
  }

  private async fetchAllPages(cliente: EcodeInfo, year: number): Promise<ElmarGridRow[]> {
    const allRows: ElmarGridRow[] = [];
    let page = 1;

    while (true) {
      const rows = await fetchGridPage(cliente.ecode, year, page);
      if (rows.length === 0) break;
      allRows.push(...rows);
      if (rows.length < 30) break;
      page++;
      await sleep(RATE_LIMIT_MS);
    }

    return allRows;
  }

  private mapRow(row: ElmarGridRow, ano: string): TenderSearchResult | null {
    const objeto = row.objeto.replace(/\s+/g, " ").trim();
    if (!objeto || objeto.length < 8) return null;

    const modality = normalizeModality(row.modalidade);
    const dataAbertura = row.dataAbertura
      ? (normalizeDateBR(row.dataAbertura) ?? "") + (row.horaAbertura ? "T" + row.horaAbertura : "")
      : undefined;
    const dataPublicacao = row.dataEncerramento
      ? normalizeDateBR(row.dataEncerramento) ?? undefined
      : undefined;

    const uf = inferUfFromOrgao(row.orgao) || undefined;
    const classification = classifyTenderRelevance(objeto);
    const [numeroBase] = row.numero.split("/");

    const fingerprint = buildTenderFingerprint({
      sourceId: this.id,
      uf: uf ?? "BR",
      orgao: row.orgao,
      modalidade: modality,
      numero: `${row.processo}-${numeroBase}`,
      ano,
      objeto,
      dataAbertura
    });

    return {
      sourceId: this.id,
      sourceName: this.name,
      uf,
      portalUrl: `${BASE_URL}/Licitacao?e=${row.ecode}&ctx=${row.ecode}`,
      processUrl: `${BASE_URL}/Licitacao/LicitacaoView?Lic_Num=${row.processo}&Lic_Tipo=${row.tipo}&ECODE=${row.ecode}&isPartial=true`,
      orgao: row.orgao,
      modalidade: modality || undefined,
      numero: numeroBase || undefined,
      processo: row.processo || undefined,
      ano,
      objeto,
      dataPublicacao,
      dataAbertura,
      valorEstimado: row.valorEstimado ?? undefined,
      status: row.status || undefined,
      detectedKeywords: classification.matchedKeywords,
      relevanceScore: classification.score,
      fingerprint
    };
  }

  private withinDateRange(tender: TenderSearchResult, params: TenderSearchParams): boolean {
    if (!params.dateFrom && !params.dateTo) return true;
    const ref = tender.dataPublicacao ?? tender.dataAbertura;
    if (!ref) return true;
    if (params.dateFrom) {
      const from = normalizeDateBR(params.dateFrom);
      if (from && ref < from) return false;
    }
    if (params.dateTo) {
      const to = normalizeDateBR(params.dateTo);
      if (to && ref > to) return false;
    }
    return true;
  }

  private resolveYears(params: TenderSearchParams): number[] {
    const years = new Set<number>();
    const currentYear = new Date().getFullYear();
    if (params.dateFrom) {
      const d = normalizeDateBR(params.dateFrom);
      if (d) years.add(parseInt(d.slice(0, 4), 10));
    }
    if (params.dateTo) {
      const d = normalizeDateBR(params.dateTo);
      if (d) years.add(parseInt(d.slice(0, 4), 10));
    }
    if (years.size === 0) return [currentYear];
    return [...years].sort();
  }

  async fetchDetails(_tender: TenderSearchResult): Promise<TenderDetails> {
    return _tender;
  }

  async downloadDocuments(_tender: TenderSearchResult): Promise<DownloadedDocument[]> {
    return [];
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export const elmarConnector = new ElmarConnector();
