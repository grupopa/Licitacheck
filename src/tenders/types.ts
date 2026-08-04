/**
 * Shared types for the Tender Monitoring System.
 *
 * These types define the contract between connectors, normalizers,
 * classifiers, and the persistence layer.
 */

// ---------------------------------------------------------------------------
// Connector interface
// ---------------------------------------------------------------------------

export type ConnectorType = "api" | "html" | "browser" | "hybrid";

export interface TenderSourceConnector {
  id: string;
  name: string;
  uf?: string;
  type: ConnectorType;
  baseUrl: string;
  enabled: boolean;

  search(params: TenderSearchParams): Promise<TenderSearchResult[]>;
  fetchDetails?(tender: TenderSearchResult): Promise<TenderDetails>;
  downloadDocuments?(tender: TenderSearchResult): Promise<DownloadedDocument[]>;
}

// ---------------------------------------------------------------------------
// Search parameters
// ---------------------------------------------------------------------------

export type TenderSearchParams = {
  keywords: string[];
  dateFrom?: string;
  dateTo?: string;
  uf?: string;
  sourceIds?: string[];
  maxPages?: number;
  maxResults?: number;
  ignoreCache?: boolean;
  /** Start offset for pagination (used by Licitar Digital connector). */
  startOffset?: number;
};

// ---------------------------------------------------------------------------
// Search result
// ---------------------------------------------------------------------------

export type TenderSearchResult = {
  sourceId: string;
  sourceName: string;
  uf?: string;
  portalUrl?: string;
  processUrl?: string;
  editalUrl?: string;
  pncpUrl?: string;

  orgao?: string;
  uasg?: string;
  modalidade?: string;
  numero?: string;
  ano?: string;
  processo?: string;

  objeto: string;
  dataPublicacao?: string;
  dataAbertura?: string;
  dataEncerramento?: string;
  valorEstimado?: number;

  status?: string;
  rawText?: string;
  rawHtml?: string;
  rawData?: unknown;

  detectedKeywords: string[];
  relevanceScore: number;
  fingerprint: string;
};

// ---------------------------------------------------------------------------
// Tender details (extended result)
// ---------------------------------------------------------------------------

export type TenderDetails = TenderSearchResult & {
  documentos?: DownloadedDocument[];
  textoExtraido?: string;
  itens?: unknown[];
  exigencias?: string[];
};

// ---------------------------------------------------------------------------
// Downloaded document
// ---------------------------------------------------------------------------

export type DownloadedDocument = {
  sourceId: string;
  tenderFingerprint: string;
  url?: string;
  filename: string;
  mimeType?: string;
  localPath?: string;
  sizeBytes?: number;
  sha256?: string;
  extractedText?: string;
};

// ---------------------------------------------------------------------------
// State portal registry entry
// ---------------------------------------------------------------------------

export type StatePortalEntry = {
  uf: string;
  name: string;
  baseUrl: string;
  type: ConnectorType;
  priority: "alta" | "media" | "baixa";
  enabled: boolean;
  requiresAuth?: boolean;
  notes?: string;
};

// ---------------------------------------------------------------------------
// Connector run log
// ---------------------------------------------------------------------------

export type ConnectorRunStatus = "running" | "completed" | "failed";

export type ConnectorRunLog = {
  sourceId: string;
  startedAt: Date;
  finishedAt?: Date;
  status: ConnectorRunStatus;
  params: TenderSearchParams;
  totalFound: number;
  totalInserted: number;
  totalUpdated: number;
  totalErrors: number;
  errorMessage?: string;
};

// ---------------------------------------------------------------------------
// Relevance classification
// ---------------------------------------------------------------------------

export type RelevanceLevel = "alta" | "media" | "baixa" | "ignorar";

export function classifyRelevanceLevel(score: number): RelevanceLevel {
  if (score >= 10) return "alta";
  if (score >= 6) return "media";
  if (score >= 3) return "baixa";
  return "ignorar";
}

// ---------------------------------------------------------------------------
// Monitor cycle options
// ---------------------------------------------------------------------------

export type MonitorCycleOptions = {
  segment?: string;
  keywords?: string[];
  dateFrom?: string;
  dateTo?: string;
  daysAhead?: number;
  uf?: string;
  sourceIds?: string[];
  maxPages?: number;
  maxResults?: number;
  ignoreCache?: boolean;
  minScore?: number;
};
