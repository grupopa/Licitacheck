/**
 * contracts.ts
 *
 * Tipos de entrada/saída para integração com o AI Lab.
 * Estes tipos definem o contrato entre o LicitaCheck e o serviço externo.
 */

// ---------------------------------------------------------------------------
// Document Upload
// ---------------------------------------------------------------------------

export interface AiLabDocumentUpload {
  buffer: Buffer;
  filename: string;
  mimeType?: string | null;
  documentId?: string | null;
  bucket?: string | null;
  category?: string | null;
}

// ---------------------------------------------------------------------------
// Radar: Opportunities Search
// ---------------------------------------------------------------------------

export interface RadarSearchInput {
  query?: string;
  source?: string;
  uf?: string;
  modalidade?: number;
  minRelevance?: number;
  limit?: number;
  offset?: number;
  somenteAbertas?: boolean;
  daysBack?: number;
}

export interface RadarOpportunity {
  id: string;
  source: string;
  externalId?: string;
  numeroControlePNCP: string | null;
  orgao: string | null;  // Nome do órgão (e.g. "MUNICIPIO DE MARACANAU")
  cnpj?: string | null;  // Extraído de rawData.orgaoEntidade.cnpj se disponível
  uf: string;
  municipio: string | null;
  modalidade: string | null;
  numero?: string | null;
  objeto: string;  // Objeto da compra
  valorTotalEstimado: number | null;
  dataPublicacao: string | null;
  dataAberturaProposta: string | null;
  dataEncerramentoProposta?: string | null;
  status?: string;
  linkProcesso?: string | null;  // Link para o processo
  linkEdital?: string | null;
  linkSistemaOrigem?: string | null;  // Alias para linkProcesso
  relevanceScore?: number | null;  // Alias para confidence (0-1)
  confidence?: number | null;  // Confiança da AI (0-1)
  filterId?: string | null;
  rawText?: string | null;
  rawData?: Record<string, unknown>;
  queryTextNormalized?: string | null;
  createdAt: string;
}

export interface RadarSearchOutput {
  editais: RadarOpportunity[];
  total: number;
  limit: number;
  offset: number;
  bySource: Record<string, number>;
}

// ---------------------------------------------------------------------------
// Radar: Contracts
// ---------------------------------------------------------------------------

export interface RadarContract {
  id: string;
  numeroControlePNCP: string;
  numeroContrato: string;
  cnpjOrgao: string;
  razaoSocialOrgao: string;
  cnpjFornecedor: string;
  razaoSocialFornecedor: string;
  objetoContrato: string;
  valorGlobal: number;
  dataAssinatura: string;
  dataFimVigencia: string;
  uf: string;
}

export interface RadarContractsOutput {
  contracts: RadarContract[];
  total: number;
  limit: number;
  offset: number;
}

// ---------------------------------------------------------------------------
// Radar: PCA
// ---------------------------------------------------------------------------

export interface RadarPcaItem {
  id: string;
  codigoItemPca: string;
  cnpjOrgao: string;
  razaoSocialOrgao: string;
  anoElaboracao: number;
  descricaoItem: string;
  quantidadeEstimada: number;
  valorEstimado: number;
  dataEstimadaCompra: string | null;
  uf: string;
}

export interface RadarPcaOutput {
  pcaItems: RadarPcaItem[];
  total: number;
  limit: number;
  offset: number;
}

// ---------------------------------------------------------------------------
// Radar: Gazette Search
// ---------------------------------------------------------------------------

export interface GazetteSearchInput {
  query?: string;
  terms?: string[];
  startDate?: string;
  endDate?: string;
  territoryIds?: string[];
  limit?: number;
  save?: boolean;
}

export interface GazetteSearchOutput {
  query: string | undefined;
  terms: string[];
  publications: unknown[];
  totalFetched: number;
  byTerm: Record<string, number>;
  byType: Record<string, number>;
  errors: string[];
  executionMs: number;
  publicationsSaved?: number;
  duplicatesSkipped?: number;
}

// ---------------------------------------------------------------------------
// Radar: Gazette Health
// ---------------------------------------------------------------------------

export interface GazetteConnectorHealth {
  source: string;
  enabled: boolean;
  apiBaseUrl?: string;
  requiresCredentials?: boolean;
  status?: string;
  note?: string;
}

// ---------------------------------------------------------------------------
// Radar: Alerta Licitação
// ---------------------------------------------------------------------------

export interface AlertaLicitacaoItem {
  id_licitacao: number;
  uf: string;
  municipio: string;
  orgao: string;
  tipo: string;
  id_tipo: string;
  titulo: string;
  objeto: string;
  abertura_datetime: string;
  processo: string;
  link: string;
  linkExterno: string;
  palavra_chave: string;
}

export interface AlertaLicitacaoSearchInput {
  uf?: string;
  palavra_chave?: string;
  pagina?: number;
  licitacoesPorPagina?: number;
  municipio_ibge?: string;
  modalidade?: string;
}

export interface AlertaLicitacaoSearchOutput {
  totalLicitacoes: number;
  paginas: number;
  licitacoes: AlertaLicitacaoItem[];
  erros: Array<{ codigo: number; descricao: string }>;
  executionMs: number;
}

export interface AlertaLicitacaoSyncInput {
  uf?: string;
  palavra_chave?: string;
  municipio_ibge?: string;
  modalidade?: string;
  licitacoesPorPagina?: number;
  maxPages?: number;
}

export interface AlertaLicitacaoSyncOutput {
  success: boolean;
  totalLicitacoes: number;
  licitacoesEncontradas: number;
  publicationsSaved: number;
  duplicatesSkipped: number;
  licitacoes?: AlertaLicitacaoItem[];
  erros: Array<{ codigo: number; descricao: string }>;
  executionMs: number;
}

// ---------------------------------------------------------------------------
// Edital Analysis
// ---------------------------------------------------------------------------

export interface AnalyzeEditalInput {
  analysisId: string;
  documents: AiLabDocumentUpload[];
  metadata?: {
    objeto?: string;
    orgao?: string;
    modalidade?: string;
    valorEstimado?: number;
    numeroControlePNCP?: string;
  };
  userPlan?: string;
}

export interface AnalyzeEditalOutput {
  status: "completed" | "failed";
  analysisRunId?: string | null;
  jobId?: string | null;
  decision: string;
  confidence: number;
  summary: string;
  risks: string[];
  requirements: string[];
  professionalReport?: Record<string, unknown>;
  documentSelection?: Record<string, unknown>;
  rawResponse?: Record<string, unknown>;
  metadata?: {
    provider?: string;
    model?: string;
    latencyMs?: number;
  };
}

// ---------------------------------------------------------------------------
// Compliance: Audit + Due Diligence
// ---------------------------------------------------------------------------

export interface AuditEditalInput {
  texto: string;
}

export interface DueDiligenceInput {
  cnpj: string;
  dados_receita?: unknown;
  ceis?: unknown;
  cnep?: unknown;
}

// ---------------------------------------------------------------------------
// Chat
// ---------------------------------------------------------------------------

export interface ChatInput {
  message: string;
  pageType: string;
  analysisMode: "quick" | "deep";
  quickActionId?: string;
  context?: {
    opportunity?: Record<string, unknown>;
    analysis?: Record<string, unknown>;
  };
}

export interface ChatOutput {
  answer: string;
  confidence: number;
  limitations?: string[];
  sources?: string[];
}

// ---------------------------------------------------------------------------
// Knowledge Search
// ---------------------------------------------------------------------------

export interface SearchInput {
  query: string;
  filters?: {
    topic?: string;
    limit?: number;
  };
}

export interface SearchResult {
  title: string;
  excerpt: string;
  relevance: number;
  source: string;
  chunkId?: string;
}

export interface SearchOutput {
  results: SearchResult[];
  totalResults: number;
}

// ---------------------------------------------------------------------------
// Recurso (Administrative Appeal)
// ---------------------------------------------------------------------------

export interface AnalyzeRecursoInput {
  editalDocuments: AiLabDocumentUpload[];
  concorrenteZipBuffer: Buffer;
  concorrenteZipFilename: string;
  analysisId: string;
  dadosEmpresa?: {
    razaoSocial?: string;
    cnpj?: string;
  };
}

export interface AnalyzeRecursoOutput {
  decision: "RECURSO_VIAVEL" | "RECURSO_IMPROVAVEL" | "CONSULTAR_ADVOGADO";
  confidence: number;
  resumo: string;
  irregularidades: string[];
  fundamentosJuridicos: string[];
  recomendacoes: string[];
  minutaRecurso?: string;
  prazoRecurso?: string;
  checklistHabilitacao?: string[];
  validadeCertidoes?: string[];
  conformidadeProposta?: string[];
  dadosEdital?: Record<string, unknown>;
}

// ---------------------------------------------------------------------------
// PNCP Analysis
// ---------------------------------------------------------------------------

export interface AnalyzePncpInput {
  numeroControlePNCP: string;
  pncpId?: string;
  ano?: number;
  sequencialCompra?: number;
  analysisId: string;
}

export interface AnalyzePncpOutput {
  status: "completed" | "failed" | "queued";
  jobId?: string | null;
  result?: AnalyzeEditalOutput;
}

// ---------------------------------------------------------------------------
// Knowledge Stats
// ---------------------------------------------------------------------------

export interface KnowledgeStats {
  documents: number;
  chunks: number;
  embeddings: number;
}

// ---------------------------------------------------------------------------
// Health Check
// ---------------------------------------------------------------------------

export interface AiLabHealthStatus {
  status: "healthy" | "unhealthy";
  version?: string;
  uptime?: number;
}
