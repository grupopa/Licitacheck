/**
 * Shared connector for portals that use the Compras Manager backend.
 *
 * This covers endpoints with the shape:
 * POST /auction-notice/doSearchAuctionNotice
 * returning { status, data, meta }.
 */

import type { TenderSourceConnector, TenderSearchParams, TenderSearchResult } from "../types";
import { tenderConfig } from "../config";
import { createConnectorLogger } from "../logger";
import { buildTenderFingerprint, normalizeDateBR } from "../normalizer";
import { classifyTenderRelevance } from "../relevanceClassifier";
import { fetchJson } from "@/server/infra/providers/shared/http-client";

type AuctionType = "R" | "D" | "E" | "C" | string;

interface ComprasManagerAuctionNotice {
  id: number;
  auctionType?: AuctionType;
  auctionNumber?: string | null;
  unenforceableNumber?: string | null;
  accreditationNumber?: string | null;
  simpleDescription?: string | null;
  auctionStartDate?: string | null;
  organizationName?: string | null;
  organizationUnitName?: string | null;
  processUrl?: string | null;
  url?: string | null;
}

interface ComprasManagerSearchResponse {
  status?: string;
  data?: ComprasManagerAuctionNotice[];
  meta?: {
    count?: number;
    limit?: number;
    offset?: number;
  };
}

type ComprasManagerConnectorOptions = {
  id: string;
  name: string;
  uf?: string;
  baseUrl: string;
  apiUrl: string;
  referer: string;
  defaultOrgao: string;
  loggerId?: string;
  enabled?: boolean;
};

export class ComprasManagerConnector implements TenderSourceConnector {
  readonly id: string;
  readonly name: string;
  readonly uf?: string;
  readonly type = "api" as const;
  readonly baseUrl: string;
  readonly enabled: boolean;

  private readonly apiUrl: string;
  private readonly referer: string;
  private readonly defaultOrgao: string;
  private readonly log;

  constructor(options: ComprasManagerConnectorOptions) {
    this.id = options.id;
    this.name = options.name;
    this.uf = options.uf;
    this.baseUrl = options.baseUrl;
    this.apiUrl = options.apiUrl;
    this.referer = options.referer;
    this.defaultOrgao = options.defaultOrgao;
    this.enabled = options.enabled ?? true;
    this.log = createConnectorLogger(options.loggerId ?? options.id);
  }

  async search(params: TenderSearchParams): Promise<TenderSearchResult[]> {
    this.log.info("starting Compras Manager search", {
      sourceId: this.id,
      dateFrom: params.dateFrom,
      dateTo: params.dateTo
    });

    const results: TenderSearchResult[] = [];
    const maxPages = params.maxPages ?? tenderConfig.maxPagesPerSource;
    const pageSize = 20;
    const searchText = params.keywords?.join(" ") ?? "";

    for (let page = 0; page < maxPages; page++) {
      const response = await this.fetchPage({
        filter: {
          search: searchText || undefined,
          state: params.uf || this.uf || undefined,
          supliesProviders: [],
          startDate: params.dateFrom ? this.toEpochMs(params.dateFrom) : 0,
          endDate: params.dateTo ? this.toEpochMs(params.dateTo) : undefined,
          startDatePublication: params.dateFrom ? this.toEpochMs(params.dateFrom) : 0,
          endDatePublication: params.dateTo ? this.toEpochMs(params.dateTo) : undefined,
          isMarketplace: 0
        },
        offset: page * pageSize
      });

      const pageResults = response?.data?.map((item) => this.mapItem(item)).filter(Boolean) as TenderSearchResult[];

      if (!pageResults.length) break;

      results.push(...pageResults);

      const received = response?.data?.length ?? 0;
      const total = response?.meta?.count ?? 0;
      if (received < pageSize || (total > 0 && page * pageSize + received >= total)) break;

      await this.sleep(tenderConfig.rateLimitMs);
    }

    const seen = new Set<string>();
    const deduped = results.filter((item) => {
      if (seen.has(item.fingerprint)) return false;
      seen.add(item.fingerprint);
      return true;
    });

    this.log.info("search completed", { sourceId: this.id, totalFound: deduped.length });
    return deduped;
  }

  private async fetchPage(payload: Record<string, unknown>): Promise<ComprasManagerSearchResponse | null> {
    try {
      return await fetchJson<ComprasManagerSearchResponse>(this.apiUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json, text/plain, */*",
          Referer: this.referer,
          "User-Agent": "Mozilla/5.0 (compatible; LicitaCheck/1.0)"
        },
        body: JSON.stringify(payload),
        provider: `${this.id}-compras-manager-search`,
        timeoutMs: 20_000
      });
    } catch (error) {
      this.log.warn("Compras Manager search request failed", { sourceId: this.id, error: String(error) });
      return null;
    }
  }

  private mapItem(item: ComprasManagerAuctionNotice): TenderSearchResult | null {
    const objeto = (item.simpleDescription ?? "").trim();
    if (!objeto || objeto.length < 8) return null;

    const modalidade = this.mapAuctionType(item.auctionType);
    const orgao = [item.organizationName, item.organizationUnitName].filter(Boolean).join(" - ") || this.defaultOrgao;
    const numero = item.auctionNumber || item.accreditationNumber || item.unenforceableNumber || String(item.id);
    const dataAbertura = this.normalizeApiDate(item.auctionStartDate) ?? undefined;

    const classification = classifyTenderRelevance(objeto);
    const fingerprint = buildTenderFingerprint({
      sourceId: this.id,
      uf: this.uf,
      orgao,
      modalidade,
      numero,
      ano: this.extractAno(numero, dataAbertura),
      objeto,
      dataAbertura
    });

    return {
      sourceId: this.id,
      sourceName: this.name,
      uf: this.uf,
      portalUrl: this.baseUrl,
      processUrl: item.processUrl || item.url || `${this.baseUrl}/${item.id}`,
      orgao: orgao || undefined,
      modalidade: modalidade || undefined,
      numero: numero || undefined,
      objeto,
      dataAbertura,
      dataPublicacao: this.normalizeApiDate(item.auctionStartDate) ?? undefined,
      detectedKeywords: classification.matchedKeywords,
      relevanceScore: classification.score,
      fingerprint
    };
  }

  private mapAuctionType(type?: AuctionType): string {
    switch (type) {
      case "D":
        return "Dispensa";
      case "E":
        return "Pregão";
      case "R":
        return "Concorrência";
      case "C":
        return "Credenciamento";
      default:
        return type ? String(type) : "";
    }
  }

  private normalizeApiDate(dateStr?: string | null): string | null {
    if (!dateStr) return null;
    if (dateStr.includes("T") || /^\d{4}-\d{2}-\d{2}/.test(dateStr)) {
      return dateStr.slice(0, 10);
    }
    return normalizeDateBR(dateStr);
  }

  private toEpochMs(value: string): number {
    const parsed = Date.parse(value.includes("T") ? value : `${value}T00:00:00Z`);
    return Number.isFinite(parsed) ? parsed : 0;
  }

  private extractAno(numero: string, date?: string): string {
    const yearMatch = numero.match(/\/(\d{4})/);
    if (yearMatch) return yearMatch[1]!;
    if (date) {
      const m = date.match(/^(\d{4})/);
      if (m) return m[1]!;
    }
    return new Date().getFullYear().toString();
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}