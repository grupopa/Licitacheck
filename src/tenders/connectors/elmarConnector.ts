/**
 * Elmar Tecnologia Connector.
 *
 * Covers ~174 public bodies (prefeituras) that use the multi-tenant
 * Elmar Tecnologia portal platform. Each entity is identified by a numeric
 * ECODE (range 201001–201301).
 *
 * Base URL: https://transparencia.elmartecnologia.com.br
 * Discovery: enumerate ECODEs, validate by HTTP response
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
import { downloadDocument } from "../documentDownloader";

const log = createConnectorLogger("elmar");
const BASE_URL = "https://transparencia.elmartecnologia.com.br";
const DISCOVERY_CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const ECODE_RANGE = { min: 201001, max: 201301 };
const RATE_LIMIT_MS = 2500; // Conservative: IIS 8.5 / ASP.NET (slow server)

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
  numero: string;      // e.g. "00042/2026"
  modalidade: string;  // e.g. "DISPENSA ELETRÔNICA"
  processo: string;    // e.g. "000062026"
  tipo: string;        // e.g. "16" (Lic_Tipo)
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

const UF_MAP: Record<string, string> = {
  // Known mappings from ECODE range analysis
  // PB range 201020-201060 roughly, we'll infer from orgao name
};

function inferUfFromOrgao(orgao: string): string {
  // Try to extract UF from the org name
  const match = orgao.match(/\b(PB|PE|AL|BA|CE|RN|PI|MA|SE|AL|PARA[ÍI]BA|PERNAMBUCO|ALAGOAS|CEARÁ|RIO\s*GRANDE\s*DO\s*NORTE|MARANHÃO|PIAUI|SERGIPE)\b/i);
  if (match) {
    const uf = match[1].toUpperCase();
    const map: Record<string, string> = {
      "PARAÍBA": "PB", "PERNAMBUCO": "PE", "ALAGOAS": "AL",
      "CEARÁ": "CE", "RIO GRANDE DO NORTE": "RN", "MARANHÃO": "MA",
      "PIAUI": "PI", "Sergipe": "SE"
    };
    return map[uf] ?? uf.slice(0, 2);
  }
  return "";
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

  // Batch discovery: probe ECODEs in parallel batches of 20
  // A valid ECODE returns ~300KB, invalid returns <5KB or 404
  const found: EcodeInfo[] = [];
  const batchSize = 20;
  const delayBetweenBatches = RATE_LIMIT_MS;

  for (let start = ECODE_RANGE.min; start <= ECODE_RANGE.max; start += batchSize) {
    const batch = Array.from({ length: Math.min(batchSize, ECODE_RANGE.max - start + 1) }, (_, i) => start + i);

    const results = await Promise.all(
      batch.map(async (ecode) => {
        try {
          const resp = await fetch(
            `${BASE_URL}/Licitacao?e=${ecode}&ctx=${ecode}`,
            {
              headers: {
                "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (compatible; LicitaCheckBot/1.0)",
                "Accept-Language": "pt-BR"
              },
              signal: AbortSignal.timeout(10000)
            }
          );
          if (!resp.ok) return null;
          const text = await resp.text();
          // Valid page has the grid table (~300KB) and contains "Licitaes"
          if (text.length > 100_000 && text.includes("Licitaes")) {
            // Extract org name
            const orgaoMatch = text.match(/PREFEITURA\s+MUNICIPAL\s+DE\s+([^<\"]{3,50})/i) ||
                               text.match(/CÂMARA\s+MUNICIPAL\s+DE\s+([^<\"]{3,50})/i) ||
                               text.match(/MUNICÍPIO\s+DE\s+([^<\"]{3,50})/i);
            const orgao = orgaoMatch ? orgaoMatch[0].trim().slice(0, 100) : `ECODE ${ecode}`;
            return { ecode, orgao } as EcodeInfo;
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

    if (start + batchSize <= ECODE_RANGE.max) {
      await sleep(delayBetweenBatches);
    }
  }

  log.info("ECODE discovery complete", { found: found.length });

  // Persist cache
  if (found.length > 0) {
    mkdirSync(cacheDir, { recursive: true });
    writeFileSync(cachePath, JSON.stringify({ clientes: found, fetchedAt: new Date().toISOString() }, null, 2));
    log.info("ECODE cache saved", { path: cachePath, count: found.length });
  }

  return found;
}

// ---------------------------------------------------------------------------
// Grid scraping
// ---------------------------------------------------------------------------

async function fetchGridPage(ecode: number, year: number, page = 1): Promise<ElmarGridRow[]> {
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
    headers: {
      "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36",
      "Content-Type": "application/x-www-form-urlencoded",
      "X-Requested-With": "XMLHttpRequest",
      "Referer": `${BASE_URL}/Licitacao?e=${ecode}&ctx=${ecode}`,
      "Accept": "text/html,application/xhtml+xml"
    },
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

  // Each data row has 19 cells based on observed structure:
  // 0: icon placeholder, 1: docs link, 2: edital link, 3: numero, 4: modalidade,
  // 5: processo (Lic_Num), 6: objeto, 7: dataAbertura, 8: horaAbertura,
  // 9: ECODE, 10: orgao, 11: portal ref, 12: valorEstimado, 13: valorHomologado,
  // 14: dataEncerramento, 15: status, 16: tipoCompra, 17: detail link, 18: detail link2, 19+: extra

  $("tr[class*='dxgvDataRow']").each((_, tr) => {
    const cells = $(tr).find("> td");
    if (cells.length < 8) return;

    const getText = (idx: number): string => {
      const cell = cells[idx];
      if (!cell) return "";
      return decodeHtmlEntities($(cell).text().trim());
    };

    const getLink = (idx: number): string => {
      const cell = cells[idx];
      if (!cell) return "";
      const link = $(cell).find("a[href]").first();
      return link.attr("href") ?? "";
    };

    const numero = getText(3);           // "00042/2026"
    const modalidade = getText(4);         // "DISPENSA ELETRÔNICA"
    const processo = getText(5);           // "000062026"
    const tipoMatch = getLink(3).match(/Lic_Tipo=(\d+)/) ?? getLink(5).match(/Lic_Tipo=(\d+)/);
    const tipo = tipoMatch?.[1] ?? "";
    const objeto = getText(6);
    const dataAbertura = getText(7) || null;
    const horaAbertura = getText(8) || null;
    const orgao = getText(10);
    const valorEstimadoRaw = getText(12);
    const valorHomologadoRaw = getText(13);
    const dataEncerramento = getText(14) || null;
    const status = getText(15);

    if (!numero || !objeto) return;

    const valorEstimado = normalizeCurrencyBR(valorEstimadoRaw) ?? null;
    const valorHomologado = normalizeCurrencyBR(valorHomologadoRaw) ?? null;

    rows.push({
      numero,
      modalidade,
      processo,
      tipo,
      objeto,
      dataAbertura,
      horaAbertura,
      valorEstimado,
      valorHomologado,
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

    // Filter by UF if requested
    const filteredClientes = clientes.filter((c) => {
      if (params.uf && c.uf !== params.uf.toUpperCase()) return false;
      return true;
    });

    log.info("Elmar search starting", { clientes: filteredClientes.length, years });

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

          seen.add(mapped.fingerprint);
          results.push(mapped);
        }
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
      if (rows.length < 30) break; // last page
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
      ? normalizeDateBR(row.dataAbertura) ? normalizeDateBR(row.dataAbertura)! + (row.horaAbertura ? "T" + row.horaAbertura : "") : undefined
      : undefined;
    const dataPublicacao = row.dataEncerramento ? normalizeDateBR(row.dataEncerramento) ?? undefined : undefined;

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
      dataAbertura: dataAbertura ?? undefined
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
