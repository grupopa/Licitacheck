/**
 * PI Central de Compras Connector — Piauí state procurement portal.
 *
 * Scrapes the public WordPress pages that publish procurement documents.
 */

import type { TenderSourceConnector, TenderSearchParams, TenderSearchResult } from "../types";
import { tenderConfig } from "../config";
import { createConnectorLogger } from "../logger";
import { buildTenderFingerprint, normalizeDateBR, normalizeText } from "../normalizer";
import { classifyTenderRelevance } from "../relevanceClassifier";
import { fetchJson } from "@/server/infra/providers/shared/http-client";
import { stripHtmlToText } from "@/lib/text";

const log = createConnectorLogger("pi");

const BASE_URL = "https://centraldecompras.sead.pi.gov.br";

const PAGE_SOURCES = [
  { id: 4099, title: "Licitações", modalidade: "Licitação" },
  { id: 4350, title: "Contratações Diretas", modalidade: "Dispensa" },
  { id: 4629, title: "IRPs", modalidade: "IRP" },
  { id: 4754, title: "Registro de Preços", modalidade: "Registro de Preços" },
  { id: 4620, title: "Planejamento de Compras", modalidade: "Planejamento" },
  { id: 5908, title: "Levantamento de mercado", modalidade: "Levantamento de mercado" }
];

interface WpPageResponse {
  id: number;
  link: string;
  title?: { rendered?: string };
  content?: { rendered?: string };
}

export class PiCentralComprasConnector implements TenderSourceConnector {
  id = "pi";
  name = "Central de Compras SEAD-PI";
  uf = "PI";
  type = "hybrid" as const;
  baseUrl = BASE_URL;
  enabled = true;

  async search(params: TenderSearchParams): Promise<TenderSearchResult[]> {
    log.info("starting PI search", { dateFrom: params.dateFrom, dateTo: params.dateTo });

    const results: TenderSearchResult[] = [];

    for (const source of PAGE_SOURCES) {
      const page = await this.fetchPage(source.id);
      if (!page?.content?.rendered) continue;

      results.push(...this.parsePageContent(page, source, params));
      await this.sleep(tenderConfig.rateLimitMs);
    }

    const seen = new Set<string>();
    const deduped = results.filter((item) => {
      if (seen.has(item.fingerprint)) return false;
      seen.add(item.fingerprint);
      return true;
    });

    log.info("search completed", { totalFound: deduped.length });
    return deduped;
  }

  private async fetchPage(pageId: number): Promise<WpPageResponse | null> {
    try {
      return await fetchJson<WpPageResponse>(`${BASE_URL}/wp-json/wp/v2/pages/${pageId}`, {
        provider: "pi-central-compras",
        timeoutMs: 15_000
      });
    } catch (error) {
      log.warn("PI page fetch failed", { pageId, error: String(error) });
      return null;
    }
  }

  private parsePageContent(
    page: WpPageResponse,
    source: { id: number; title: string; modalidade: string },
    params: TenderSearchParams
  ): TenderSearchResult[] {
    const html = page.content?.rendered ?? "";
    const results: TenderSearchResult[] = [];
    const contentType = source.modalidade;
    const pageTitle = stripHtmlToText(page.title?.rendered ?? source.title).trim();

    const anchorRegex = /<a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
    let match: RegExpExecArray | null;

    while ((match = anchorRegex.exec(html)) !== null) {
      const href = match[1] ?? "";
      if (!/\.pdf(?:$|[?#])/i.test(href) && !/pncp\.gov\.br/i.test(href)) {
        continue;
      }

      const before = html.slice(0, match.index);
      const description = this.findNearestDescription(before) || stripHtmlToText(match[2] ?? "");
      const after = html.slice(match.index + match[0].length);
      const date = this.findNearestDate(after) || this.findNearestDate(before);
      const objeto = stripHtmlToText(description).trim();

      if (!objeto || objeto.length < 8) continue;
      if (!this.matchesFilters(objeto, params.keywords ?? [])) continue;

      const orgao = "Central de Compras SEAD-PI";
      const modalidade = contentType || pageTitle;
      const numero = this.extractNumero(stripHtmlToText(match[2] ?? "") || objeto);
      const dataPublicacao = normalizeDateBR(date ?? "") ?? undefined;

      const classification = classifyTenderRelevance(objeto);
      const fingerprint = buildTenderFingerprint({
        sourceId: this.id,
        uf: this.uf,
        orgao,
        modalidade,
        numero,
        ano: this.extractAno(numero, dataPublicacao),
        objeto,
        dataAbertura: dataPublicacao,
        pncpUrl: /pncp\.gov\.br/i.test(href) ? href : undefined
      });

      results.push({
        sourceId: this.id,
        sourceName: this.name,
        uf: this.uf,
        portalUrl: page.link || `${BASE_URL}/`,
        processUrl: new URL(href, BASE_URL).toString(),
        orgao,
        modalidade,
        numero: numero || undefined,
        objeto,
        dataPublicacao,
        detectedKeywords: classification.matchedKeywords,
        relevanceScore: classification.score,
        fingerprint
      });
    }

    return results;
  }

  private findNearestDescription(html: string): string | null {
    const boldParagraphRegex = /<p[^>]*style="[^"]*font-weight:\s*600;?[^"]*"[^>]*>([\s\S]*?)<\/p>/gi;
    const headingRegex = /<h[1-6][^>]*>([\s\S]*?)<\/h[1-6]>/gi;

    let last: string | null = null;
    for (const regex of [boldParagraphRegex, headingRegex]) {
      let match: RegExpExecArray | null;
      while ((match = regex.exec(html)) !== null) {
        const value = stripHtmlToText(match[1] ?? "").trim();
        if (value && value.length >= 20) {
          last = value;
        }
      }
    }

    return last;
  }

  private findNearestDate(html: string): string | null {
    const match = html.match(/<div class="data">([^<]+)<\/div>/i) ?? html.match(/\b\d{2}\/\d{2}\/\d{4}\b/);
    return match?.[1] ?? match?.[0] ?? null;
  }

  private matchesFilters(text: string, keywords: string[]): boolean {
    if (!keywords.length) return true;
    const normalized = normalizeText(text);
    return keywords.some((keyword) => normalized.includes(normalizeText(keyword)));
  }

  private extractNumero(text: string): string {
    const match = text.match(/\b(?:PNCP\s*-\s*)?(?:PE|ARP|IRP|PCA|DOE)?\s*([A-Z]{0,4}[-\s.]?\d{1,6}(?:\.\d{1,4})?\/\d{4})\b/i)
      ?? text.match(/\b(?:\d{1,6}\/\d{4})\b/);
    return match?.[1]?.trim() ?? match?.[0]?.trim() ?? "";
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

export const piCentralComprasConnector = new PiCentralComprasConnector();