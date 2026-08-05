/**
 * Instar Tecnologia Connector.
 *
 * Covers 490 public bodies (prefeituras, câmaras and others) across
 * 17 Brazilian states that use the Instar Tecnologia portal platform.
 * All Instar portals expose the same public open-data JSON endpoint:
 *
 *   GET https://{dominio}/portal/dados-abertos/licitacoes/{ano}
 *
 * The client list (clFantasia, clEstado, siDominio, dominios) is
 * sourced from https://www.instar.com.br/getClientes.php and cached
 * locally at data/instar/clientes.json.
 */

import { readFile } from "node:fs/promises";
import path from "node:path";
import * as cheerio from "cheerio";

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

const log = createConnectorLogger("instar");

const CLIENTES_PATH = path.join(process.cwd(), "data", "instar", "clientes.json");

type InstarCliente = {
  clFantasia: string;
  clEstado: string;
  siDominio: string;
  dominios: string[];
};

type InstarLicitacao = {
  titulo: string;
  dataAtualizacao: string;
  dataPostagem: string;
  dataRealizacao: string;
  numeroEdital: number;
  numeroProcesso: number;
  modalidade: string;
  situacao: string;
  descricao: string;
  valorEstimado: number | string;
  valorHomologado: number | string;
};

const MODALITY_MAP: Record<string, string> = {
  "pregao eletronico": "Pregão Eletrônico",
  "pregao presencial": "Pregão Presencial",
  "tomada de preco": "Tomada de Preço",
  "tomada de precos": "Tomada de Preço",
  "concorrencia": "Concorrência",
  "concorrencia presencial": "Concorrência",
  "concorrencia eletronica": "Concorrência Eletrônica",
  "convite": "Convite",
  "dispensa": "Dispensa de Licitação",
  "dispensa de licitacao": "Dispensa de Licitação",
  "inexigibilidade": "Inexigibilidade",
  "concurso publico": "Concurso Público",
  "processo seletivo": "Processo Seletivo",
  "leilao": "Leilão",
  "credenciamento": "Credenciamento"
};

function normalizeModalityName(raw: string): string {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return "";
  const key = trimmed
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
  return MODALITY_MAP[key] ?? trimmed;
}

function decodeHtml(input: string): string {
  if (!input) return "";
  // cheerio decodes HTML entities when reading .text()
  return cheerio.load(`<div>${input}</div>`)("div").text().trim();
}

function stripHtml(input: string): string {
  return decodeHtml(input).replace(/\s+/g, " ").trim();
}

const CURRENT_YEAR = new Date().getFullYear();

export class InstarConnector implements TenderSourceConnector {
  readonly id = "instar";
  readonly name = "Instar Tecnologia (Prefeituras e Câmaras)";
  readonly type = "api" as const;
  readonly baseUrl = "https://www.instar.com.br";
  readonly enabled = true;

  private clientesCache: InstarCliente[] | null = null;

  async search(params: TenderSearchParams): Promise<TenderSearchResult[]> {
    const clientes = await this.loadClientes();
    const filtered = clientes.filter((c) => {
      if (params.uf && c.clEstado !== params.uf.toUpperCase()) return false;
      if (params.sourceIds && params.sourceIds.length > 0) {
        return params.sourceIds.includes(c.siDominio);
      }
      return true;
    });

    const years = this.resolveYears(params);

    log.info("starting search", {
      clientes: filtered.length,
      uf: params.uf,
      years
    });

    const results: TenderSearchResult[] = [];
    const seen = new Set<string>();
    const maxResults = params.maxResults;

    for (const cliente of filtered) {
      if (maxResults && results.length >= maxResults) break;

      for (const year of years) {
        if (maxResults && results.length >= maxResults) break;

        const licitacoes = await this.fetchLicitacoes(cliente, year);
        await this.sleep(tenderConfig.rateLimitMs);

        for (const item of licitacoes) {
          if (maxResults && results.length >= maxResults) break;

          const mapped = this.mapItem(item, cliente, String(year));
          if (!mapped) continue;
          if (seen.has(mapped.fingerprint)) continue;

          if (!this.withinDateRange(mapped, params)) continue;

          seen.add(mapped.fingerprint);
          results.push(mapped);
        }
      }
    }

    log.info("search completed", {
      clientes: filtered.length,
      total: results.length
    });

    return results;
  }

  async fetchDetails(tender: TenderSearchResult): Promise<TenderDetails> {
    if (!tender.processUrl) return tender;

    try {
      // Some portals redirect bare domains to their "www." counterpart via
      // a meta-refresh instead of an HTTP redirect (e.g. juatuba.mg.gov.br
      // -> www.juatuba.mg.gov.br), so we follow it once before parsing.
      let html = await this.fetchText(tender.processUrl);
      let portalOrigin = this.originFromUrl(tender.processUrl);

      const metaRefreshUrl = html ? this.extractMetaRefreshUrl(html) : null;
      if (metaRefreshUrl) {
        html = await this.fetchText(metaRefreshUrl);
        portalOrigin = this.originFromUrl(metaRefreshUrl);
      }

      if (!html) return tender;

      const downloadPaths = this.extractDownloadPaths(html);

      const documentUrls: string[] = [];
      for (const downloadPath of downloadPaths) {
        const resolved = await this.resolveDocumentUrl(portalOrigin, downloadPath);
        if (resolved) documentUrls.push(resolved);
        await this.sleep(tenderConfig.rateLimitMs);
      }

      return { ...tender, editalUrl: documentUrls[0] ?? tender.editalUrl, rawData: { documentUrls } };
    } catch (err) {
      log.warn("failed to fetch details", { processUrl: tender.processUrl, error: String(err) });
      return tender;
    }
  }

  async downloadDocuments(tender: TenderSearchResult): Promise<DownloadedDocument[]> {
    if (!tender.processUrl) return [];

    const details = await this.fetchDetails(tender);
    const documentUrls = (details.rawData as { documentUrls?: string[] } | undefined)?.documentUrls ?? [];

    const downloaded: DownloadedDocument[] = [];
    for (const url of documentUrls) {
      const doc = await downloadDocument(url, tender.fingerprint, this.id);
      if (doc) downloaded.push(doc);
      await this.sleep(tenderConfig.rateLimitMs);
    }

    return downloaded;
  }

  // ---------------------------------------------------------------------------
  // Private helpers
  // ---------------------------------------------------------------------------

  private async loadClientes(): Promise<InstarCliente[]> {
    if (this.clientesCache) return this.clientesCache;

    const raw = await readFile(CLIENTES_PATH, "utf-8");
    const parsed = JSON.parse(raw) as { dados: InstarCliente[] };
    this.clientesCache = parsed.dados;
    return this.clientesCache;
  }

  private resolveYears(params: TenderSearchParams): number[] {
    const years = new Set<number>();
    if (params.dateFrom) {
      const from = normalizeDateBR(params.dateFrom);
      if (from) years.add(parseInt(from.slice(0, 4), 10));
    }
    if (params.dateTo) {
      const to = normalizeDateBR(params.dateTo);
      if (to) years.add(parseInt(to.slice(0, 4), 10));
    }
    if (years.size === 0) {
      return [CURRENT_YEAR];
    }
    return [...years].sort();
  }

  private async fetchLicitacoes(cliente: InstarCliente, year: number): Promise<InstarLicitacao[]> {
    const domainsToTry = [cliente.siDominio, ...cliente.dominios.filter((d) => d !== cliente.siDominio)];

    for (const domain of domainsToTry) {
      const url = `https://${domain}/portal/dados-abertos/licitacoes/${year}`;
      const data = await this.fetchJson<{ dados: InstarLicitacao[] }>(url);
      if (data?.dados && data.dados.length > 0) {
        return data.dados;
      }
    }
    return [];
  }

  private mapItem(item: InstarLicitacao, cliente: InstarCliente, ano: string): TenderSearchResult | null {
    const objeto = stripHtml(item.titulo ?? "");
    if (!objeto || objeto.length < 8) return null;

    const modalidade = normalizeModalityName(item.modalidade ?? "");
    const orgao = cliente.clFantasia;
    const rawText = decodeHtml(item.descricao ?? "");

    const numeroEdital = Number(item.numeroEdital) || 0;
    const numeroProcesso = Number(item.numeroProcesso) || 0;
    // numeroProcesso is the stable unique identifier within a portal/year;
    // numeroEdital is frequently 0 or reused, so it alone is not safe for
    // fingerprinting (would cause collisions between unrelated tenders).
    const numeroFingerprint = `${numeroProcesso}-${numeroEdital}`;

    const dataPublicacao =
      normalizeDateBR(item.dataPostagem ?? "") ?? normalizeDateBR(item.dataAtualizacao ?? "") ?? undefined;
    const dataAbertura = normalizeDateBR(item.dataRealizacao ?? "") ?? undefined;

    const valorEstimado =
      typeof item.valorEstimado === "number"
        ? item.valorEstimado
        : normalizeCurrencyBR(String(item.valorEstimado ?? "")) ?? undefined;

    if (item.valorHomologado) {
      log.debug("valorHomologado present, not mapped", { orgao, numeroProcesso });
    }

    const classification = classifyTenderRelevance(objeto + " " + rawText);

    const fingerprint = buildTenderFingerprint({
      sourceId: this.id,
      uf: cliente.clEstado,
      orgao,
      modalidade,
      numero: numeroFingerprint,
      ano,
      objeto,
      dataAbertura
    });

    return {
      sourceId: this.id,
      sourceName: this.name,
      uf: cliente.clEstado,
      portalUrl: `https://${cliente.siDominio}`,
      processUrl: `https://${cliente.siDominio}/portal/editais/0/1/${numeroProcesso}/`,

      orgao,
      modalidade: modalidade || undefined,
      numero: numeroEdital > 0 ? String(numeroEdital) : undefined,
      ano,
      processo: numeroProcesso > 0 ? String(numeroProcesso) : undefined,

      objeto,
      dataPublicacao,
      dataAbertura,
      valorEstimado,

      status: item.situacao || undefined,
      rawText: rawText || undefined,

      detectedKeywords: classification.matchedKeywords,
      relevanceScore: classification.score,
      fingerprint
    };
  }

  private withinDateRange(tender: TenderSearchResult, params: TenderSearchParams): boolean {
    if (!params.dateFrom && !params.dateTo) return true;

    const reference = tender.dataPublicacao ?? tender.dataAbertura;
    if (!reference) return true;

    if (params.dateFrom) {
      const from = normalizeDateBR(params.dateFrom);
      if (from && reference < from) return false;
    }
    if (params.dateTo) {
      const to = normalizeDateBR(params.dateTo);
      if (to && reference > to) return false;
    }
    return true;
  }

  private extractDownloadPaths(html: string): string[] {
    const matches = html.matchAll(/href="(\/portal\/download\/licitacoes\/[^"/]+)\/?"/g);
    const paths = new Set<string>();
    for (const m of matches) {
      if (m[1]) paths.add(m[1]);
    }
    return [...paths];
  }

  private async resolveDocumentUrl(origin: string, downloadPath: string): Promise<string | null> {
    const html = await this.fetchText(`${origin}${downloadPath}/`);
    if (!html) return null;

    const target = this.extractMetaRefreshUrl(html);
    if (!target) return null;

    return target.startsWith("http") ? target : `${origin}${target}`;
  }

  private extractMetaRefreshUrl(html: string): string | null {
    const match = html.match(/<meta\s+http-equiv="refresh"\s+content="0;\s*url=([^"]+)"/i);
    return match?.[1] ?? null;
  }

  private originFromUrl(url: string): string {
    const u = new URL(url);
    return `${u.protocol}//${u.host}`;
  }

  private async fetchJson<T>(url: string): Promise<T | null> {
    try {
      const resp = await fetch(url, {
        headers: { "User-Agent": "LicitaCheck-TenderMonitor/1.0" },
        signal: AbortSignal.timeout(tenderConfig.browserTimeoutMs)
      });
      if (!resp.ok) return null;
      return (await resp.json()) as T;
    } catch (err) {
      log.debug("fetchJson failed", { url, error: String(err) });
      return null;
    }
  }

  private async fetchText(url: string): Promise<string | null> {
    try {
      const resp = await fetch(url, {
        headers: { "User-Agent": "LicitaCheck-TenderMonitor/1.0" },
        signal: AbortSignal.timeout(tenderConfig.browserTimeoutMs)
      });
      if (!resp.ok) return null;
      return await resp.text();
    } catch (err) {
      log.debug("fetchText failed", { url, error: String(err) });
      return null;
    }
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}

export const instarConnector = new InstarConnector();
