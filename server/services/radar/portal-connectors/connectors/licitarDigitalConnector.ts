/**
 * Licitar Digital Connector.
 *
 * Uses the browser-based client to bypass Cloudflare protection.
 * Overrides the search method to use the browser client directly.
 */

import type { TenderSourceConnector, TenderSearchParams, TenderSearchResult } from "../types";
import { createConnectorLogger } from "../logger";
import { buildTenderFingerprint, normalizeDateBR } from "../normalizer";
import { classifyTenderRelevance } from "../relevanceClassifier";

const BASE_URL = "https://app2.licitardigital.com.br/pesquisa";

// Lazy-loaded browser client
let browserClientPromise: Promise<typeof import("@/server/integrations/licitar-digital/browser-client")> | null = null;

async function getBrowserClient() {
  if (!browserClientPromise) {
    browserClientPromise = import("@/server/integrations/licitar-digital/browser-client");
  }
  return browserClientPromise;
}

function mapAuctionType(type: string): string {
  const map: Record<string, string> = {
    R: "Concorrência",
    D: "Dispensa",
    E: "Pregão Eletrônico",
    C: "Credenciamento",
    I: "Inexigibilidade",
    L: "Leilão",
  };
  return map[type] ?? type;
}

function normalizeApiDate(dateStr: string | null): string | null {
  if (!dateStr) return null;
  if (dateStr.includes("T") || /^\d{4}-\d{2}-\d{2}/.test(dateStr)) {
    return dateStr.slice(0, 10);
  }
  return normalizeDateBR(dateStr);
}

function extractAno(numero: string, date?: string): string {
  const yearMatch = numero.match(/\/(\d{4})/);
  if (yearMatch) return yearMatch[1]!;
  if (date) {
    const m = date.match(/^(\d{4})/);
    if (m) return m[1]!;
  }
  return new Date().getFullYear().toString();
}

export class LicitarDigitalConnector implements TenderSourceConnector {
  readonly id = "licitardigital";
  readonly name = "Licitar Digital";
  readonly type = "api" as const;
  readonly baseUrl = BASE_URL;
  readonly enabled = true;

  private readonly log = createConnectorLogger("licitardigital");

  async search(params: TenderSearchParams): Promise<TenderSearchResult[]> {
    this.log.info("starting Licitar Digital search (browser client)", {
      sourceId: this.id,
      dateFrom: params.dateFrom,
      dateTo: params.dateTo,
    });

    try {
      const client = await getBrowserClient();
      const results: TenderSearchResult[] = [];
      const maxPages = params.maxPages ?? 5;
      const pageSize = 20;

      for (let page = 0; page < maxPages; page++) {
        const offset = page * pageSize;
        const searchText = params.keywords?.join(" ") ?? "";

        const result = await client.searchAuctions(
          {
            search: searchText || undefined,
            state: params.uf || undefined,
            startDate: params.dateFrom ? Date.parse(params.dateFrom) : undefined,
            endDate: params.dateTo ? Date.parse(params.dateTo) : undefined,
          },
          offset
        );

        if (!result.items.length) break;

        for (const item of result.items) {
          const mapped = this.mapItem(item);
          if (mapped) results.push(mapped);
        }

        if (offset + pageSize >= result.meta.count) break;

        // Rate limit
        await new Promise((r) => setTimeout(r, 1200));
      }

      // Deduplicate by fingerprint
      const seen = new Set<string>();
      const deduped = results.filter((item) => {
        if (seen.has(item.fingerprint)) return false;
        seen.add(item.fingerprint);
        return true;
      });

      this.log.info("search completed", { sourceId: this.id, totalFound: deduped.length });
      return deduped;
    } catch (error) {
      this.log.warn("Licitar Digital search failed", { error: String(error) });
      return [];
    }
  }

  private mapItem(item: {
    id: number;
    auctionType: string;
    auctionNumber: string | null;
    unenforceableNumber: string | null;
    accreditationNumber: string | null;
    simpleDescription: string | null;
    auctionStartDate: string | null;
    organizationName: string | null;
    organizationUnitName: string | null;
    auctionFinished: number;
    auctionCanceled: number;
    startDateTimeDispute: string | null;
  }): TenderSearchResult | null {
    const objeto = (item.simpleDescription ?? "").trim();
    if (!objeto || objeto.length < 8) return null;

    const modalidade = mapAuctionType(item.auctionType);
    const orgao = [item.organizationName, item.organizationUnitName]
      .filter(Boolean)
      .join(" - ") || "Licitar Digital";
    const numero = item.auctionNumber || item.accreditationNumber || item.unenforceableNumber || String(item.id);
    const dataAbertura = normalizeApiDate(item.auctionStartDate) ?? undefined;

    const classification = classifyTenderRelevance(objeto);
    const fingerprint = buildTenderFingerprint({
      sourceId: this.id,
      uf: undefined,
      orgao,
      modalidade,
      numero,
      ano: extractAno(numero, dataAbertura),
      objeto,
      dataAbertura,
    });

    const status =
      item.auctionCanceled
        ? "CANCELADO"
        : item.auctionFinished
          ? "ENCERRADO"
          : "ABERTA";

    return {
      sourceId: this.id,
      sourceName: this.name,
      portalUrl: this.baseUrl,
      processUrl: `${this.baseUrl}/${item.id}`,
      orgao: orgao || undefined,
      modalidade: modalidade || undefined,
      numero: numero || undefined,
      objeto,
      dataAbertura,
      dataPublicacao: normalizeApiDate(item.auctionStartDate) ?? undefined,
      status,
      detectedKeywords: classification.matchedKeywords,
      relevanceScore: classification.score,
      fingerprint,
    };
  }
}

export const licitarDigitalConnector = new LicitarDigitalConnector();
