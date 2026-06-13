export type AnalysisKindView = "COMPETITOR_REVIEW" | "OPPORTUNITY_SCOUT";

export type SourceCheckView = {
  id: string;
  source: "PNCP" | "CEIS_CNEP" | "TCU" | "SICAF";
  status: "CLEAR" | "ALERT" | "RESTRICTED" | "NOT_FOUND" | "MANUAL_REVIEW";
  summary: string;
  findings: string[];
  checkedAt: string;
};

export type CompanyCheckView = {
  cnpj: string;
  companyName: string;
  tradeName: string | null;
  legalNature: string | null;
  primaryActivity: string | null;
  registrationStatus: string | null;
  address: string | null;
  riskSummary: string | null;
  redFlags: string[];
  checkedAt: string;
};

export type UploadedDocumentView = {
  id: string;
  originalName: string;
  storagePath: string;
  mimeType: string;
  bucket: "EDITAL" | "TERMO_REFERENCIA" | "QUALIFICACAO" | "PROPOSTA_CATALOGO";
  category:
    | "CARTAO_CNPJ"
    | "CERTIDAO_FEDERAL"
    | "CERTIDAO_ESTADUAL"
    | "CERTIDAO_MUNICIPAL"
    | "FGTS"
    | "CNDT"
    | "FALENCIA_CONCORDATA"
    | "ATESTADO_CAPACIDADE_TECNICA"
    | "DECLARACAO"
    | "CONTRATO_SOCIAL"
    | "BALANCO_PATRIMONIAL"
    | "EDITAL"
    | "TERMO_REFERENCIA"
    | "PROPOSTA_CATALOGO"
    | "UNKNOWN";
  extractionStatus: "PENDING" | "EXTRACTED" | "FAILED" | "MANUAL_REVIEW";
  classificationConfidence: number;
  parsedIssueDate: string | null;
  parsedExpiryDate: string | null;
  unreadable: boolean;
  fileSizeBytes: number;
  notes: string | null;
  uploadedAt: string;
};

export type RequirementMatchView = {
  status: "COMPLIANT" | "PARTIALLY_COMPLIANT" | "NON_COMPLIANT" | "MANUAL_REVIEW";
  matchedDocumentIds: string[];
  explanation: string;
  confidenceScore: number;
  warnings: string[];
};

export type ExtractedRequirementView = {
  id: string;
  category:
    | "HABILITACAO_JURIDICA"
    | "REGULARIDADE_FISCAL_TRABALHISTA"
    | "QUALIFICACAO_ECONOMICO_FINANCEIRA"
    | "QUALIFICACAO_TECNICA"
    | "DECLARACOES"
    | "OUTROS";
  title: string;
  description: string;
  sourceSection: string | null;
  sourceExcerpt: string | null;
  isRequired: boolean;
  confidence: number;
  manualEdited: boolean;
  requirementMatch: RequirementMatchView | null;
};

export type AnalysisSnapshotView = {
  id: string;
  title: string;
  status: "DRAFT" | "READY";
  summary: string | null;
  generatedAt: string | null;
  storagePath: string | null;
  aiInsight: {
    provider: "ollama" | "gemini" | "groq" | "deepseek" | "openai";
    model: string;
    generatedAt: string;
    executiveHeadline?: string;
    executiveSummary: string;
    fullReport?: string;
    structuredAnalysis?: EditalStructuredAnalysisView;
    finalDecision?: FinalDecisionV2View;
    difficultyLevel?: "BAIXO" | "MEDIO" | "ALTO";
    riskOutlook?: string;
    evidenceHighlights?: string[];
    criticalFindings: string[];
    manualReviewFocus: string[];
    appealSupportPoints: string[];
    nextSteps: string[];
    professionalReport?: Record<string, unknown>;
    sectionAnalyses?: Array<{
      section: string;
      status?: "OK" | "ATENCAO" | "RISCO" | "INSUFICIENTE";
      confidence: number;
      summary: string;
      evidence: string[];
    }>;
    cautionNote: string;
  } | null;
};

export type EditalStructuredAnalysisView = {
  resumo: {
    orgao: string | null;
    numero_edital: string | null;
    modalidade: string | null;
    objeto: string | null;
    valor_estimado: string | null;
    criterio_julgamento: string | null;
    modo_disputa: string | null;
    plataforma: string | null;
  };
  execucao: string;
  prazos: {
    data_inicio_propostas: string | null;
    data_fim_propostas: string | null;
    data_sessao: string | null;
  };
  classificacao: {
    exclusivo_me_epp: string | null;
    dividido_itens: string | null;
  };
  analise: {
    pontos_criticos: string[];
    pontos_favoraveis: string[];
    lacunas: string[];
  };
  decisao: FinalDecisionV2View;
};

export type FinalDecisionV2View = {
  decision: "PARTICIPAR" | "PARTICIPAR_COM_ATENCAO" | "ANALISAR_MANUALMENTE" | "NAO_PRIORIZAR" | "NAO_PARTICIPAR";
  summary: string;
  favorPoints: string[];
  attentionPoints: string[];
  basicInfo: {
    objeto: string | null;
    orgao: string | null;
    dataSessao: string | null;
    valorEstimado: string | null;
  };
  sourceVersion: "v2";
};

export type OpportunityCompetitionLevelView =
  | "LOW"
  | "MEDIUM"
  | "HIGH"
  | "MANUAL_REVIEW";

export type OpportunityExecutiveStatusView =
  | "PRIORIZAR"
  | "ENTRAR_COM_CAUTELA"
  | "NAO_PRIORIZAR";

export type OpportunityItemView = {
  itemLabel: string;
  itemKind: "ITEM" | "LOTE" | "GRUPO" | "TRECHO";
  itemCode: string | null;
  itemDescription: string;
  source: "DOCUMENT_TEXT" | "PNCP_STRUCTURED";
  sourceReference: string | null;
  quantity: number | null;
  unit: string | null;
  confidence: number;
  notes: string[];
};

export type PricingInsightView = {
  itemTitle: string;
  familyKey: string;
  familyLabel: string;
  familyAliases: string[];
  familyConfidence: number;
  competitionLevel: OpportunityCompetitionLevelView;
  averagePublishedSuppliers: number | null;
  averageUnitPriceCents: number | null;
  priceRangeMinCents: number | null;
  priceRangeMaxCents: number | null;
  estimatedTotalPriceCents: number | null;
  referenceCount: number;
  homologatedReferenceCount: number;
  ataReferenceCount: number;
  contractReferenceCount: number;
  matchedItemLabel: string | null;
  lastReferenceDate: string | null;
  officialSourceUrl: string | null;
  recentReferences: string[];
  summary: string;
  confidence: number;
  source: "mock_catalog" | "pncp_api";
};

export type OpportunityFindingView = {
  title: string;
  description: string;
  severity: "attention" | "critical";
  suggestedAction: string;
  legalBasis: string;
};

export type DealBreakerFlagView = {
  requirementId: string;
  title: string;
  category: string;
  risk: "IMPEDITIVO" | "ATENCAO";
  reason: string;
};

export type GoNoGoDimensionView = {
  score: number;
  reason: string;
};

export type GoNoGoScoreView = {
  total: number;
  tier: "alto" | "medio" | "baixo";
  objetoAderencia: GoNoGoDimensionView;
  riscoHabilitacao: GoNoGoDimensionView;
  viabilidadePrazo: GoNoGoDimensionView;
  competitividade: GoNoGoDimensionView;
  saudeContrato: GoNoGoDimensionView;
};

export type OpportunityAssessmentView = {
  procurementObject: string | null;
  procurementContext: string | null;
  competitionLevel: OpportunityCompetitionLevelView;
  competitionSummary: string | null;
  executiveStatus: OpportunityExecutiveStatusView | null;
  commercialScore: number | null;
  finalDecision: FinalDecisionV2View;
  commercialRecommendation: string | null;
  pricingPositioningSummary: string | null;
  marketSourceSummary: string | null;
  estimatedTotalValueCents: number | null;
  items: OpportunityItemView[];
  pricingInsights: PricingInsightView[];
  clarificationPoints: OpportunityFindingView[];
  impugnationPoints: OpportunityFindingView[];
  strategyActions: string[];
  requiredDocumentHighlights: string[];
  technicalQualificationNote: string | null;
  goNoGoScore: GoNoGoScoreView | null;
  dealBreakerFlags: DealBreakerFlagView[];
  submissionMethod: "ONLINE" | "EMAIL" | "IN_PERSON" | "UNKNOWN" | null;
  submissionUrl: string | null;
  submissionEmail: string | null;
  submissionInstructions: string | null;
};

export type AnalysisDetailView = {
  id: string;
  kind: AnalysisKindView;
  caseName: string;
  agency: string;
  editalNumber: string;
  publicBiddingLabel: string | null;
  publicBiddingNumber: string | null;
  publicBiddingYear: string | null;
  publicBiddingModality: string | null;
  publicBiddingType: string | null;
  publicBiddingIdentitySource: string | null;
  publicBiddingIdentityConfidence: string | null;
  pncpControlNumber: string | null;
  sessionDate: string;
  competitorCnpj: string | null;
  notes: string | null;
  sourceReferences: Array<{
    label: string;
    url: string;
    type?: "page" | "document";
    documentUrl?: string;
    fileName?: string | null;
    isPrimary?: boolean;
    source?: "pncp" | "edital" | "inferred";
    pncp_raw?: Record<string, unknown>;
    pncp_normalized?: Record<string, unknown>;
    edital_fetch_status?: "pending" | "processing" | "completed" | "failed";
  }>;
  status: "OPEN" | "PENDING_REVIEW" | "COMPLETED";
  overallRisk: "LOW" | "MEDIUM" | "HIGH";
  companyCheck: CompanyCheckView | null;
  opportunityAssessment: OpportunityAssessmentView | null;
  publicSourceChecks: SourceCheckView[];
  uploadedDocuments: UploadedDocumentView[];
  extractedRequirements: ExtractedRequirementView[];
  analysisSnapshots: AnalysisSnapshotView[];
  parsedDocument: unknown | null;
};
