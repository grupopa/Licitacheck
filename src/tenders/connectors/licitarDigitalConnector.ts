/**
 * Licitar Digital Connector.
 *
 * Uses the browser-based client to bypass Cloudflare protection.
 * Fetches ALL active auctions (no page limit) that are receiving proposals.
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

/**
 * Check if auction is RECEIVING PROPOSALS (propostas sendo aceitas agora).
 *
 * Criteria:
 * 1. Not finished (auctionFinished = 0)
 * 2. Not canceled (auctionCanceled = 0)
 * 3. Has a dispute start date (startDateTimeDispute)
 * 4. Dispute start date is in the FUTURE (proposals still being accepted)
 */
function isRecebendoPropostas(item: {
  auctionFinished: number;
  auctionCanceled: number;
  startDateTimeDispute: string | null;
}): boolean {
  // Must not be finished or canceled
  if (item.auctionFinished === 1) return false;
  if (item.auctionCanceled === 1) return false;

  // MUST have a dispute start date
  if (!item.startDateTimeDispute) return false;

  // Dispute start must be in the FUTURE (proposals still being accepted)
  const disputeStart = new Date(item.startDateTimeDispute);
  const now = new Date();

  return disputeStart > now;
}

export class LicitarDigitalConnector implements TenderSourceConnector {
  readonly id = "licitardigital";
  readonly name = "Licitar Digital";
  readonly type = "api" as const;
  readonly baseUrl = BASE_URL;
  readonly enabled = true;

  private readonly log = createConnectorLogger("licitardigital");

  async search(params: TenderSearchParams): Promise<TenderSearchResult[]> {
    // UFs with data in Licitar Digital
    const UFS_WITH_DATA = ["MG", "SP", "PE", "SC", "PR", "GO", "BA", "CE"];
    const ufsToSearch = params.uf ? [params.uf] : UFS_WITH_DATA;

    this.log.info("starting Licitar Digital search", {
      sourceId: this.id,
      ufs: ufsToSearch,
    });

    const allResults: TenderSearchResult[] = [];
    const seen = new Set<string>();
    const pageSize = 20;
    const batchMaxItems = 800;

    for (const uf of ufsToSearch) {
      this.log.info("searching UF", { uf });

      // Split into 30-day windows
      const now = Date.now();
      const ninetyDaysAgo = now - 90 * 24 * 60 * 60 * 1000;
      const windows: Array<{ start: number; end: number }> = [];

      for (let end = now; end > ninetyDaysAgo; end -= 30 * 24 * 60 * 60 * 1000) {
        windows.push({
          start: Math.max(end - 30 * 24 * 60 * 60 * 1000, ninetyDaysAgo),
          end,
        });
      }

      for (const window of windows) {
        let offset = 0;
        let windowItems = 0;

        while (windowItems < batchMaxItems) {
          try {
            const client = await getBrowserClient();
            const result = await client.searchAuctions(
              {
                state: uf,
                startDatePublication: window.start,
                endDatePublication: window.end,
              },
              offset
            );

            if (!result.items.length) break;

            for (const item of result.items) {
              if (!isRecebendoPropostas(item)) continue;
              const mapped = this.mapItem(item, uf);
              if (mapped && !seen.has(mapped.fingerprint)) {
                seen.add(mapped.fingerprint);
                allResults.push(mapped);
                windowItems++;
              }
            }

            if (offset + pageSize >= result.meta.count) break;
            offset += pageSize;
            await new Promise((r) => setTimeout(r, 1200));
          } catch {
            try {
              const client = await getBrowserClient();
              await client.closeBrowser();
            } catch { /* ignore */ }
            await new Promise((r) => setTimeout(r, 3000));
            break;
          }
        }
      }

      this.log.info("UF done", { uf, totalSoFar: allResults.length });
    }

    this.log.info("search completed", {
      sourceId: this.id,
      total: allResults.length,
    });

    return allResults;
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
    auctionFile?: string | null;
  }, uf: string): TenderSearchResult | null {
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

    // Determine detailed status
    let status: string;
    if (item.auctionCanceled) {
      status = "CANCELADO";
    } else if (item.auctionFinished) {
      status = "ENCERRADO";
    } else if (item.startDateTimeDispute) {
      const disputeStart = new Date(item.startDateTimeDispute);
      const now = new Date();
      if (disputeStart > now) {
        status = "RECEBENDO_PROPOSTAS";
      } else {
        status = "EM_DISPUTA";
      }
    } else {
      status = "ABERTA";
    }

    // Build edital URL if auctionFile exists
    const editalUrl = item.auctionFile
      ? `https://arquivos.licitardigital.com.br/${item.auctionFile}`
      : undefined;

    // startDateTimeDispute is the actual deadline for proposals
    const dataEncerramento = normalizeApiDate(item.startDateTimeDispute) ?? undefined;

    return {
      sourceId: this.id,
      sourceName: this.name,
      uf: uf,
      portalUrl: this.baseUrl,
      processUrl: `${this.baseUrl}/${item.id}`,
      editalUrl,
      orgao: orgao || undefined,
      modalidade: modalidade || undefined,
      numero: numero || undefined,
      objeto,
      dataAbertura,
      dataEncerramento,
      dataPublicacao: normalizeApiDate(item.auctionStartDate) ?? undefined,
      status,
      detectedKeywords: classification.matchedKeywords,
      relevanceScore: classification.score,
      fingerprint,
    };
  }
}

export const licitarDigitalConnector = new LicitarDigitalConnector();
