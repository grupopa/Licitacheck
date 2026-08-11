import type { Prisma } from "@prisma/client";
import type {
  OpportunityConfidence,
  OpportunityItemDataQuality,
  OpportunityProcessingStage,
  OpportunitySource,
  PortalEnrichmentStatus
} from "@prisma/client";

export type RadarSearchInput = {
  query?: string;
  uf?: string;
  ufs?: string[];
  city?: string;
  modality?: string;
  modalities?: string[];
  codigoModoDisputa?: number;
  cnpj?: string;
  codigoUnidadeAdministrativa?: string;
  idUsuario?: number;
  somenteAbertas?: boolean;
  closingSoon?: boolean;
  daysBack: number;
  page: number;
  pageSize: number;
  cnaeSegments?: string[];
};

export type PncpSearchResponse = {
  data?: PncpSearchItem[];
  totalRegistros?: number;
  totalPaginas?: number;
};

export type PncpIntegratedSearchResponse = {
  items?: PncpIntegratedSearchItem[];
  total?: number;
};

export type PncpIntegratedSearchItem = {
  numero_controle_pncp?: string;
  ano?: string | number;
  numero_sequencial?: string | number;
  numero?: string | number | null;
  description?: string | null;
  modalidade_licitacao_id?: string | number | null;
  modalidade_licitacao_nome?: string | null;
  valor_global?: string | number | null;
  data_publicacao_pncp?: string | null;
  data_atualizacao_pncp?: string | null;
  data_inicio_vigencia?: string | null;
  data_fim_vigencia?: string | null;
  item_url?: string | null;
  situacao_nome?: string | null;
  orgao_cnpj?: string | null;
  orgao_nome?: string | null;
  unidade_codigo?: string | number | null;
  unidade_nome?: string | null;
  municipio_id?: string | number | null;
  municipio_nome?: string | null;
  uf?: string | null;
};

export type PncpSearchItem = {
  numeroControlePNCP: string;
  anoCompra: number;
  sequencialCompra: number;
  dataAtualizacao?: string;
  dataAtualizacaoGlobal?: string;
  numeroCompra?: string;
  processo?: string;
  objetoCompra?: string;
  modalidadeId?: number;
  modalidadeNome?: string;
  modoDisputaId?: number;
  modoDisputaNome?: string;
  valorTotalEstimado?: number | null;
  dataPublicacaoPncp?: string;
  dataAberturaProposta?: string;
  dataEncerramentoProposta?: string;
  linkSistemaOrigem?: string | null;
  linkProcessoEletronico?: string | null;
  situacaoCompraNome?: string;
  orgaoEntidade?: {
    cnpj?: string;
    razaoSocial?: string;
  };
  unidadeOrgao?: {
    codigoUnidade?: string;
    codigoIbge?: string | number;
    ufSigla?: string;
    municipioNome?: string;
    nomeUnidade?: string;
  };
};

export type PncpPurchaseDetail = {
  numeroControlePNCP: string;
  anoCompra: number;
  sequencialCompra: number;
  numeroCompra?: string;
  processo?: string;
  objetoCompra?: string;
  modalidadeId?: number;
  modoDisputaNome?: string;
  modalidadeNome?: string;
  valorTotalEstimado?: number | null;
  dataPublicacaoPncp?: string;
  dataAberturaProposta?: string;
  dataEncerramentoProposta?: string;
  situacaoCompraNome?: string;
  linkSistemaOrigem?: string | null;
  linkProcessoEletronico?: string | null;
  registroPreco?: boolean | string | null;
  tipoInstrumentoConvocatorioNome?: string | null;
  tipoInstrumentoConvocatorioCodigo?: string | number | null;
  orgaoEntidade?: {
    cnpj?: string;
    razaoSocial?: string;
  };
  unidadeOrgao?: {
    ufSigla?: string;
    municipioNome?: string;
    nomeUnidade?: string;
  };
};

export type PncpPurchaseItem = {
  numeroItem?: number | string | null;
  materialOuServico?: string | null;           // "M" = material (CATMAT), "S" = serviço (CATSER)
  materialOuServicoNome?: string | null;       // "Material" ou "Serviço"
  descricao?: string | null;
  informacaoComplementar?: string | null;
  quantidade?: number | string | null;
  unidadeMedida?: string | null;
  valorUnitarioEstimado?: number | string | null;
  valorTotal?: number | string | null;
  criterioJulgamentoNome?: string | null;
  situacaoCompraItem?: string | null;
  temResultado?: boolean | null;
  catalogoCodigoItem?: string | number | null; // código CATMAT/CATSER oficial
  catalogo?: string | null;                     // nome do catálogo
  categoriaItemCatalogo?: string | null;        // categoria/subclasse
  nomeMaterial?: string | null;                 // nome padronizado (CATMAT)
  nomeServico?: string | null;                  // nome padronizado (CATSER)
};

export type PncpPurchaseItemResult = {
  niFornecedor?: string | null;
  nomeRazaoSocialFornecedor?: string | null;
  valorUnitarioHomologado?: number | string | null;
  valorTotalHomologado?: number | string | null;
  quantidadeHomologada?: number | string | null;
  dataResultado?: string | null;
};

export type PncpFileReference = {
  url: string;
  titulo?: string;
  tipoDocumentoNome?: string;
  tipoDocumentoId?: number;
  sequencialDocumento?: number;
};

export type PncpFieldProvenance = {
  value: unknown;
  source: "pncp" | "edital" | "inferred";
};

export type RadarPrefetchedDocument = {
  sourceFile: PncpFileReference;
  fileName: string;
  contentType: string | null;
  buffer: Buffer;
};

export type RadarPrefetchEntry = {
  numeroControlePncp: string;
  detail: PncpPurchaseDetail;
  files: PncpFileReference[];
  documents: RadarPrefetchedDocument[];
  warnings: string[];
  prefetchedAt: number;
};

export type RadarOpportunity = {
  numeroControlePncp: string;
  source: OpportunitySource;
  confidence: OpportunityConfidence;
  procurementNumber: string | null;
  publicBiddingLabel: string | null;
  publicBiddingNumber: string | null;
  publicBiddingYear: string | null;
  publicBiddingModality: string | null;
  publicBiddingType: string | null;
  publicBiddingIdentitySource: string | null;
  publicBiddingIdentityConfidence: string | null;
  pncpControlNumber: string | null;
  pncpVisibleTitle: string | null;
  caseName: string;
  agency: string;
  uf: string | null;
  city: string | null;
  distanceFromReferenceKm?: number | null;
  profileFitScore?: number | null;
  profileFitTier?: "HIGH" | "MEDIUM" | "LOW" | null;
  profileFitReasons?: string[] | null;
  segments?: string[] | null;
  modality: string | null;
  objectRaw: string | null;
  objectClean: string;
  objectSummary: string;
  objectCategory: string | null;
  objectSubtype: string | null;
  objectRemovedPrefix: string | null;
  estimatedValue: number | null;
  publishedAt: string | null;
  openingAt: string | null;
  closingAt: string | null;
  status: string | null;
  pncpUrl: string;
  sourceUrl: string | null;
  sourceRawText: string | null;
  externalProcessNumber: string | null;
  externalPortalName: string | null;
  editalAvailable: boolean;
  possibleDuplicateOf: string | null;
  duplicateCandidate: boolean;
  duplicateReason: string | null;
  duplicateScore: number | null;
  portalStatus: PortalEnrichmentStatus;
  portalSourceName: string | null;
  portalSourceUrl: string | null;
  portalRawMetadata: Prisma.JsonValue | null;
  portalEnrichedAt: string | null;
  enrichmentCandidate: Prisma.JsonValue | null;
  enrichmentError: string | null;
  normalizedItemCount: number;
  normalizedItemsEstimatedTotalValue: number | null;
  normalizedItemsQuality: OpportunityItemDataQuality | null;
  processingStage: OpportunityProcessingStage;
  lastProcessedAt: string | null;
  processUrl: string | null;
  analysisStatus?: RadarAnalysisPipelineStatus;
  analysisId?: string | null;
};

export type RadarOpportunityItemReference = {
  resultCount: number;
  suppliersCount: number;
  averageUnitValue: number | null;
  minimumUnitValue: number | null;
  maximumUnitValue: number | null;
  latestResultAt: string | null;
};

export type RadarOpportunityDetailItem = {
  itemNumber: number | null;
  description: string;
  additionalInfo: string | null;
  quantity: number | null;
  unit: string | null;
  estimatedUnitValue: number | null;
  estimatedTotalValue: number | null;
  judgmentCriteria: string | null;
  status: string | null;
  hasPublishedResult: boolean;
  reference: RadarOpportunityItemReference | null;
  requirementFlags?: Prisma.JsonValue | null;
  itemDataQuality?: OpportunityItemDataQuality | null;
  id?: string;
  catmatCode?: string | null;
  catserCode?: string | null;
  catalogCodeSource?: string | null;
  catalogCodeConfidence?: string | null;
};

export type RadarOpportunityDetailSummary = {
  itemsCount: number;
  totalEstimatedItemsValue: number | null;
  itemsWithPublishedResult: number;
  averageReferenceUnitValue: number | null;
  itemDataQuality: OpportunityItemDataQuality | null;
};

export type RadarOpportunityDocumentLink = {
  title: string;
  type: string | null;
  url: string;
  sequencialArquivo?: number;
  isPrimary?: boolean;
  downloadStatus?: string;
  storageKey?: string | null;
};

export type RadarOpportunityDetail = RadarOpportunity & {
  items: RadarOpportunityDetailItem[];
  portalItems: RadarOpportunityDetailItem[];
  summary: RadarOpportunityDetailSummary;
  portalItemSummary: RadarOpportunityDetailSummary;
  documents: RadarOpportunityDocumentLink[];
  warnings: string[];
};

export type RadarSearchStats = {
  openCount: number;
  closingSoonCount: number;
  highValueCount: number;
  totalEstimatedValue: number;
  prioritizeCount: number;
  avgDecisionConfidence: number;
  highConfidenceCount: number;
  actionDistribution: { PRIORIZAR: number; ANALISAR: number; MONITORAR: number };
};

export type RadarSearchResult = {
  items: RadarOpportunity[];
  total: number;
  page: number;
  pageSize: number;
  stats?: RadarSearchStats | null;
  queryExpansion?: {
    originalQuery: string | null;
    expandedTerms: string[];
    usedLLM: boolean;
  } | null;
};

export type RadarImportResult = {
  analysisId: string;
  importedFiles: number;
  warnings: string[];
  pncpUrl: string;
  asyncProcessing: boolean;
};

export type RadarAnalysisPipelineStatus = "NOT_ANALYZED" | "PROCESSING" | "ANALYZED";

export type RadarAnalysisStartResult = {
  editalId: string;
  analysisId: string | null;
  status: RadarAnalysisPipelineStatus;
  message: string;
};

export type RadarIndexStatus = {
  totalRows: number;
  lastSuccessAt: string | null;
  hasSuccessfulSync: boolean;
  isFresh: boolean;
  syncInFlight: boolean;
};

export type RadarSearchSource =
  | "memory-cache"
  | "index-fresh"
  | "index-stale"
  | "pncp-live"
  | "pncp-hybrid"
  | "pncp-search-live"
  | "pncp-stale-cache"
  | "index-empty"
  | "index-not-ready";

export type RadarSearchDiagnostics = {
  source: RadarSearchSource;
};
