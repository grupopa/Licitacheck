/**
 * Connector Registry — manages all tender source connectors.
 *
 * Provides a unified interface to discover, enable/disable,
 * and execute searches across all registered connectors.
 */

import type { TenderSourceConnector, TenderSearchParams, TenderSearchResult, ConnectorRunLog } from "./types";
import { tenderConfig } from "./config";
import { tenderLogger } from "./logger";
import { pncpConnector } from "./connectors/pncpConnector";
import { scPortalComprasConnector } from "./connectors/scPortalComprasConnector";
import { alTransparenciaConnector } from "./connectors/alTransparenciaConnector";
import { dfComprasConnector } from "./connectors/dfComprasConnector";
import { maComprasConnector } from "./connectors/maComprasConnector";
import { licitarDigitalConnector } from "./connectors/licitarDigitalConnector";
import { piCentralComprasConnector } from "./connectors/piCentralComprasConnector";
import { mtSiagConnector } from "./connectors/mtSiagConnector";
import { roSupelConnector } from "./connectors/roSupelConnector";
import { mgComprasConnector } from "./connectors/mgComprasConnector";
import { baComprasnetConnector } from "./connectors/baComprasnetConnector";
import { paComprasParaConnector } from "./connectors/paComprasParaConnector";
import { peIntegradoConnector } from "./connectors/peIntegradoConnector";
import { pbCentralComprasConnector } from "./connectors/pbCentralComprasConnector";
import { amEComprasConnector } from "./connectors/amEComprasConnector";
import { rsCelicConnector } from "./connectors/rsCelicConnector";
import { seComprasNetConnector } from "./connectors/seComprasNetConnector";
import { toComprasConnector } from "./connectors/toComprasConnector";
import { comprasGovFallbackConnector } from "./connectors/comprasGovFallbackConnector";
import { rjSigaConnector } from "./connectors/rjSigaConnector";
import { esSiadesConnector } from "./connectors/esSiadesConnector";
import { fiemgConnector, firjanConnector, fiergsConnector, fiemsConnector, fiebConnector, fiescConnector, sfiemtConnector, sfiecConnector, senaiCetiqtConnector, itaipuConnector, sececConnector } from "./connectors/paradigmaConnector";

const log = tenderLogger.child({ module: "registry" });

// ---------------------------------------------------------------------------
// Stub connector for unimplemented states
// ---------------------------------------------------------------------------

class StubConnector implements TenderSourceConnector {
  constructor(
    public id: string,
    public name: string,
    public uf: string,
    public type: "api" | "html" | "browser" | "hybrid",
    public baseUrl: string
  ) {}

  enabled = false;

  async search(_params: TenderSearchParams): Promise<TenderSearchResult[]> {
    log.info("connector not implemented yet", { id: this.id, uf: this.uf });
    return [];
  }
}

// ---------------------------------------------------------------------------
// All registered connectors
// ---------------------------------------------------------------------------

const ALL_CONNECTORS: TenderSourceConnector[] = [
  // Implemented connectors
  pncpConnector,
  scPortalComprasConnector,
  alTransparenciaConnector,
  dfComprasConnector,
  maComprasConnector,
  licitarDigitalConnector,
  piCentralComprasConnector,
  seComprasNetConnector,
  toComprasConnector,
  mtSiagConnector,
  roSupelConnector,
  mgComprasConnector,
  baComprasnetConnector,
  paComprasParaConnector,
  peIntegradoConnector,
  pbCentralComprasConnector,
  amEComprasConnector,
  rsCelicConnector,
  comprasGovFallbackConnector,

  // Stub connectors for remaining states
  new StubConnector("ac", "Portal de Licitações do Acre", "AC", "hybrid", "https://licitacao.ac.gov.br/"),
  new StubConnector("ap", "Compras Amapá / SIGA", "AP", "browser", "https://compras.portal.ap.gov.br/"),
  new StubConnector("ce", "Portal Compras Ceará", "CE", "browser", "https://www.portalcompras.ce.gov.br/"),
  esSiadesConnector,
  new StubConnector("go", "SISLOG Goiás", "GO", "browser", "https://sislog.go.gov.br/"),
  new StubConnector("ms", "Compras MS", "MS", "browser", "https://www.compras.ms.gov.br/"),
  new StubConnector("pr", "Compras Paraná / GMS", "PR", "browser", "https://www.administracao.pr.gov.br/Compras/"),
  rjSigaConnector,
  new StubConnector("rn", "Portal de Compras RN", "RN", "browser", "https://www.compras.rn.gov.br/"),
  new StubConnector("rr", "SELC Roraima", "RR", "hybrid", "https://selc.rr.gov.br/"),
  new StubConnector("sp", "BEC-SP / Compras SP", "SP", "browser", "https://www.bec.sp.gov.br/"),
  

  // Paradigma platform connectors
  fiemgConnector,
  firjanConnector,
  fiergsConnector,
  fiemsConnector,
  fiebConnector,
  fiescConnector,
  sfiemtConnector,
  sfiecConnector,
  senaiCetiqtConnector,
  itaipuConnector,
  sececConnector,

  // MG-specific connectors (experimental, disabled by default)
  new StubConnector("prodemge", "Prodemge Compras MG", "MG", "api", "https://dadosabertos.mg.gov.br/"),
  new StubConnector("tcemg", "TCE-MG Dados Abertos", "MG", "api", "https://dadosabertos.tce.mg.gov.br/")
];

// ---------------------------------------------------------------------------
// Registry API
// ---------------------------------------------------------------------------

export function getConnector(id: string): TenderSourceConnector | undefined {
  return ALL_CONNECTORS.find((c) => c.id === id);
}

export function getEnabledConnectors(): TenderSourceConnector[] {
  const enabledIds = tenderConfig.connectorsEnabled;
  return ALL_CONNECTORS.filter(
    (c) => c.enabled && enabledIds.includes(c.id)
  );
}

export function getAllConnectors(): TenderSourceConnector[] {
  return ALL_CONNECTORS;
}

export function getConnectorsByIds(ids: string[]): TenderSourceConnector[] {
  const normalized = ids.map((id) => id.toLowerCase());
  return ALL_CONNECTORS.filter((c) => normalized.includes(c.id));
}

// ---------------------------------------------------------------------------
// Orchestrated search across multiple connectors
// ---------------------------------------------------------------------------

export type MultiSourceSearchResult = {
  results: TenderSearchResult[];
  runs: ConnectorRunLog[];
  summary: {
    totalFound: number;
    totalInserted: number;
    totalUpdated: number;
    totalErrors: number;
    highScoreCount: number;
    sourceBreakdown: Record<string, number>;
  };
};

export async function searchAllSources(
  params: TenderSearchParams,
  sourceIds?: string[]
): Promise<MultiSourceSearchResult> {
  const connectors = sourceIds
    ? getConnectorsByIds(sourceIds).filter((c) => c.enabled)
    : getEnabledConnectors();

  const allResults: TenderSearchResult[] = [];
  const runs: ConnectorRunLog[] = [];
  const sourceBreakdown: Record<string, number> = {};

  log.info("starting multi-source search", {
    connectors: connectors.map((c) => c.id),
    keywords: params.keywords.length,
    dateFrom: params.dateFrom,
    dateTo: params.dateTo
  });

  for (const connector of connectors) {
    const runLog: ConnectorRunLog = {
      sourceId: connector.id,
      startedAt: new Date(),
      status: "running",
      params,
      totalFound: 0,
      totalInserted: 0,
      totalUpdated: 0,
      totalErrors: 0
    };

    try {
      const results = await connector.search(params);
      runLog.totalFound = results.length;
      runLog.status = "completed";
      runLog.finishedAt = new Date();

      allResults.push(...results);
      sourceBreakdown[connector.id] = results.length;

      log.info("connector completed", {
        connector: connector.id,
        found: results.length
      });
    } catch (err) {
      runLog.status = "failed";
      runLog.totalErrors = 1;
      runLog.errorMessage = String(err);
      runLog.finishedAt = new Date();

      sourceBreakdown[connector.id] = 0;

      log.error("connector failed", {
        connector: connector.id,
        error: String(err)
      });
      // Continue with other connectors — one failure should not stop the cycle
    }

    runs.push(runLog);
  }

  // Deduplicate across sources
  const seen = new Set<string>();
  const deduplicated = allResults.filter((r) => {
    if (seen.has(r.fingerprint)) return false;
    seen.add(r.fingerprint);
    return true;
  });

  const highScoreCount = deduplicated.filter((r) => r.relevanceScore >= 10).length;

  log.info("multi-source search completed", {
    totalRaw: allResults.length,
    deduplicated: deduplicated.length,
    highScore: highScoreCount,
    errors: runs.filter((r) => r.status === "failed").length
  });

  return {
    results: deduplicated,
    runs,
    summary: {
      totalFound: deduplicated.length,
      totalInserted: 0, // Will be updated by persistence layer
      totalUpdated: 0,
      totalErrors: runs.filter((r) => r.status === "failed").length,
      highScoreCount,
      sourceBreakdown
    }
  };
}
