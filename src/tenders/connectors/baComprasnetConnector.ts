/**
 * BA Comprasnet Connector — Bahia state procurement portal.
 *
 * Real endpoint: https://comprasnet3.ba.gov.br/Licitacao/ListaEditais.asp
 * Method: POST form with date range → returns HTML table with licitações.
 *
 * Table columns: Licitação (link), Órgão, Unidade, Data de Abertura, Objeto
 */

import * as cheerio from "cheerio";
import type {
  TenderSourceConnector,
  TenderSearchParams,
  TenderSearchResult
} from "../types";
import { tenderConfig } from "../config";
import { createConnectorLogger } from "../logger";
import { normalizeDateBR, buildTenderFingerprint } from "../normalizer";
import { classifyTenderRelevance } from "../relevanceClassifier";

const log = createConnectorLogger("ba");

const FORM_URL = "https://comprasnet3.ba.gov.br/Licitacao/ListaEditais.asp";
const DETAIL_BASE = "https://comprasnet3.ba.gov.br/Licitacao/";
const PORTAL_URL = "https://www.comprasnet.ba.gov.br";

export class BaComprasnetConnector implements TenderSourceConnector {
  id = "ba";
  name = "Comprasnet Bahia";
  uf = "BA";
  type = "html" as const;
  baseUrl = PORTAL_URL;
  enabled = true;

  async search(params: TenderSearchParams): Promise<TenderSearchResult[]> {
    log.info("starting form POST search", { dateFrom: params.dateFrom, dateTo: params.dateTo });

    const results: TenderSearchResult[] = [];

    try {
      const html = await this.fetchResults(params.dateFrom, params.dateTo);
      if (!html) {
        log.warn("empty response from BA portal");
        return results;
      }

      const pageResults = this.parsePage(html);
      log.info("search completed", { totalFound: pageResults.length });
      results.push(...pageResults);
    } catch (err) {
      log.error("error fetching BA licitações", { error: String(err) });
    }

    log.info("scrape completed", { totalFound: results.length });
    return results;
  }

  // ---------------------------------------------------------------------------
  // Fetching — POST form to comprasnet3.ba.gov.br
  // ---------------------------------------------------------------------------

  private async fetchResults(dateFrom?: string, dateTo?: string): Promise<string | null> {
    // Build date range: default to current year if not specified
    const now = new Date();
    const year = now.getFullYear();
    const startDate = dateFrom
      ? this.toDateBR(dateFrom)
      : `01/01/${year}`;
    const endDate = dateTo
      ? this.toDateBR(dateTo)
      : `31/12/${year}`;

    const body = new URLSearchParams({
      selCodigoSecretaria: "",
      selCodigoUnidade: "",
      txtDataAberturaInicial: startDate,
      txtDataAberturaFinal: endDate,
      selModalidade: "",
      txtNumeroLicitacao: "",
      txtObjeto: "",
      txtDescricaoItem: "",
      selGrupo: "",
      selFamilia: ""
    });

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), tenderConfig.browserTimeoutMs);

    try {
      const response = await fetch(FORM_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "User-Agent": "Mozilla/5.0 (compatible; LicitaCheck/1.0)",
          Accept: "text/html,application/xhtml+xml",
          Referer: "https://comprasnet3.ba.gov.br/Licitacao/FormularioConsultaEdital.asp"
        },
        body: body.toString(),
        signal: controller.signal
      });
      clearTimeout(timeout);

      if (!response.ok) {
        log.error("http error", { status: response.status });
        return null;
      }

      return await response.text();
    } catch (err: unknown) {
      clearTimeout(timeout);
      if (err instanceof Error && err.name === "AbortError") {
        log.error("request timed out");
        return null;
      }
      throw err;
    }
  }

  /**
   * Convert ISO date (YYYY-MM-DD) to BR format (DD/MM/YYYY).
   */
  private toDateBR(isoDate: string): string {
    const parts = isoDate.split("-");
    if (parts.length === 3) {
      return `${parts[2]}/${parts[1]}/${parts[0]}`;
    }
    return isoDate;
  }

  // ---------------------------------------------------------------------------
  // Parsing — table#tblListaEditais
  // ---------------------------------------------------------------------------

  private parsePage(html: string): TenderSearchResult[] {
    const $ = cheerio.load(html);
    const results: TenderSearchResult[] = [];

    // The table has columns: Licitação, Órgão, Unidade, Data de Abertura, Objeto
    $("#tblListaEditais tbody tr").each((_, row) => {
      const cells = $(row).find("td");
      if (cells.length < 5) return;

      const licitacaoCell = $(cells[0]);
      const link = licitacaoCell.find("a").attr("href");
      const numero = licitacaoCell.text().trim();
      const orgao = $(cells[1]).text().trim();
      const unidade = $(cells[2]).text().trim();
      const dataStr = $(cells[3]).text().trim();
      const objeto = $(cells[4]).text().trim();

      if (!objeto || objeto.length < 5) return;

      const processUrl = link
        ? `${DETAIL_BASE}${link}`
        : undefined;

      const modalidade = this.extractModalidade(numero);
      const numLicit = this.extractNumero(numero);
      const normalizedDate = normalizeDateBR(dataStr) || undefined;
      const orgaoFull = unidade ? `${orgao} - ${unidade}`.trim() : orgao;

      const classification = classifyTenderRelevance(objeto);

      const fingerprint = buildTenderFingerprint({
        sourceId: this.id,
        uf: "BA",
        orgao: orgaoFull,
        modalidade,
        numero: numLicit,
        ano: this.extractAno(numLicit, normalizedDate),
        objeto,
        dataAbertura: normalizedDate
      });

      results.push({
        sourceId: this.id,
        sourceName: this.name,
        uf: "BA",
        portalUrl: PORTAL_URL,
        processUrl,
        orgao: orgaoFull || undefined,
        modalidade: modalidade || undefined,
        numero: numLicit || undefined,
        objeto,
        dataAbertura: normalizedDate,
        detectedKeywords: classification.matchedKeywords,
        relevanceScore: classification.score,
        fingerprint
      });
    });

    return results;
  }

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------

  private extractModalidade(text: string): string {
    // BA uses abbreviations like PE-009/2026, CP-002/2026, CC-001/2026
    const abbrevMap: Record<string, string> = {
      PE: "Pregão Eletrônico",
      PP: "Pregão Presencial",
      CP: "Concorrência Pública",
      CC: "Concorrência",
      TP: "Tomada de Preços",
      CV: "Convite",
      DL: "Dispensa de Licitação",
      IN: "Inexigibilidade",
      LE: "Leilão",
      RDC: "RDC"
    };

    const match = text.match(/^([A-Z]{2,3})-/);
    if (match && abbrevMap[match[1]!]) {
      return abbrevMap[match[1]!]!;
    }

    return "";
  }

  private extractNumero(text: string): string {
    const match = text.match(/(\d{1,5}\/\d{4})/);
    return match ? match[1]! : text.trim();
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
}

export const baComprasnetConnector = new BaComprasnetConnector();
