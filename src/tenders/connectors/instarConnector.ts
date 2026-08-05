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

function decodeHtmlEntities(input: string): string {
  if (!input) return "";
  // Decode Instar's common HTML entities and strip remaining HTML tags.
  return input
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/g, "'")
    .replace(/&ordf;/gi, "º")
    .replace(/&ordm;/gi, "º")
    .replace(/&ccedil;/gi, "ç")
    .replace(/&CCEDIL;/gi, "Ç")
    .replace(/&atilde;/gi, "ã")
    .replace(/&eacute;/gi, "é")
    .replace(/&oacute;/gi, "ó")
    .replace(/&iacute;/gi, "í")
    .replace(/&uacute;/gi, "ú")
    .replace(/&aacute;/gi, "á")
    .replace(/&Eacute;/gi, "É")
    .replace(/&ntilde;/gi, "ñ")
    .replace(/&mdash;/gi, "\u2014")
    .replace(/&ndash;/gi, "\u2013")
    .replace(/&ldquo;/gi, "\u201C")
    .replace(/&rdquo;/gi, "\u201D")
    .replace(/&lsquo;/gi, "\u2018")
    .replace(/&rsquo;/gi, "\u2019")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&#[0-9]+;/g, (m) => String.fromCharCode(parseInt(m.slice(2, -1), 10)))
    .trim();
}

function stripHtml(input: string): string {
  return decodeHtmlEntities(input).replace(/\s+/g, " ").trim();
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

    let processed = 0;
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

          // Filter out tenders with publication date in the past (more than 30 days)
          if (mapped.dataPublicacao) {
            const pubDate = new Date(mapped.dataPublicacao);
            const cutoff = new Date();
            cutoff.setDate(cutoff.getDate() - 30);
            if (pubDate < cutoff) continue;
          }

          // Filter by status - only accept active/receiving statuses
          if (mapped.status) {
            const lowerStatus = mapped.status.toLowerCase();
            const acceptedStatuses = ["aberto", "publicado", "ativo", "em andamento", "recebendo", "disputa"];
            if (!acceptedStatuses.some((s) => lowerStatus.includes(s))) continue;
          }

          // Must have at least a value OR an opening date to be meaningful
          if (!mapped.valorEstimado && !mapped.dataAbertura) continue;

          seen.add(mapped.fingerprint);
          results.push(mapped);
        }
      }

      // Checkpoint every 10 clients
      processed++;
      if (processed % 10 === 0) {
        log.info("Instar progress", { processed, total: filtered.length, found: results.length });
      }
    }

    log.info("search completed", {
      clientes: filtered.length,
      total: results.length
    });

    return results;
  }

  /**
   * Disabled for bulk ingestion: fetchDetails makes multiple sequential HTTP requests
   * per tender (download path extraction + document resolution), which multiplies
   * the total duration by ~50x when ingestStatePortalOpportunities runs it in
   * parallel for the top 50 results. The JSON endpoint already provides all
   * required fields (objeto, modalidade, dataPublicacao, dataAbertura, etc.).
   * Use this only when downloading specific tender documents on demand.
   */
  async fetchDetails(_tender: TenderSearchResult): Promise<TenderDetails> {
    return _tender;
  }

  async downloadDocuments(_tender: TenderSearchResult): Promise<DownloadedDocument[]> {
    return [];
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
    const rawText = decodeHtmlEntities(item.descricao ?? "");

    const numeroEdital = Number(item.numeroEdital) || 0;
    const numeroProcesso = Number(item.numeroProcesso) || 0;
    // numeroProcesso is the stable unique identifier within a portal/year;
    // numeroEdital is frequently 0 or reused, so it alone is not safe for
    // fingerprinting (would cause collisions between unrelated tenders).
    const numeroFingerprint = `${numeroProcesso}-${numeroEdital}`;

    const dataPublicacao =
      normalizeDateBR(item.dataPostagem ?? "") ?? normalizeDateBR(item.dataAtualizacao ?? "") ?? undefined;
    const dataAbertura =
      normalizeDateBR(item.dataRealizacao ?? "") || undefined;

    const valorEstimado =
      typeof item.valorEstimado === "number"
        ? item.valorEstimado
        : normalizeCurrencyBR(String(item.valorEstimado ?? "")) || undefined;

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

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}

export const instarConnector = new InstarConnector();
