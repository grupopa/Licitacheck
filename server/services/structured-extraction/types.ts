import type { TextDocumentBlock, TextDocumentStructure } from "@/server/services/parser/types";

export type StructuredFieldKey =
  | "tipo_procedimento"
  | "numero_processo"
  | "numero_compra"
  | "uasg"
  | "orgao"
  | "objeto"
  | "valor_estimado"
  | "criterio_julgamento"
  | "plataforma"
  | "propostas_inicio"
  | "propostas_fim"
  | "lances_inicio"
  | "lances_fim"
  | "sessao_inicio"
  | "sessao_fim"
  | "exclusivo_me_epp"
  | "modo_disputa"
  | "itens_lotes"
  | "prazo_execucao"
  | "prazo_vigencia"
  | "local_execucao"
  | "pagamento_resumo"
  | "habilitacao_resumo"
  | "observacoes_relevantes";

export type StructuredFieldValue = string | number | boolean | string[] | null;

export type StructuredField = {
  value: StructuredFieldValue;
  rawValue?: string;
  sourceText: string;
  page: number | null;
  confidence: number;
  evidence?: {
    label: string;
    reason: string;
    method: string;
    blockId?: string;
    candidateCount: number;
    discardedCount: number;
  };
};

export type SemanticBlock = {
  id: string;
  heading: string | null;
  page: number;
  rawText: string;
  normalizedText: string;
  normalizedTextNoAccents: string;
  uppercaseText: string;
  blockType: TextDocumentBlock["type"] | "line" | "table";
  position: number;
};

export type EvidenceCandidate = {
  field: StructuredFieldKey;
  value: StructuredFieldValue;
  rawValue?: string;
  sourceText: string;
  page: number | null;
  confidence: number;
  score: number;
  label: string;
  reason: string;
  blockId?: string;
  rejectedReason?: string;
  metadata?: Record<string, unknown>;
};

export type CandidateDate = {
  raw: string;
  normalized: string;
  page: number | null;
  context: string;
  label: string | null;
  accepted: boolean;
  reason: string;
};

export type FieldConflict = {
  field: StructuredFieldKey;
  severity: "low" | "medium" | "high";
  selectedValue: StructuredFieldValue;
  alternativeValue: StructuredFieldValue;
  selectedSourceText: string;
  alternativeSourceText: string;
  selectedPage: number | null;
  alternativePage: number | null;
  reason: string;
};

export type BusinessAlert = {
  type: "risco" | "oportunidade" | "atencao";
  field?: StructuredFieldKey;
  title: string;
  message: string;
  sourceText: string;
  page: number | null;
  confidence: number;
};

export type StructuredDiagnostics = {
  usedOCR: boolean;
  pagesRead: number;
  conflicts: string[];
  fieldConflicts: Partial<Record<StructuredFieldKey, FieldConflict[]>>;
  missingFields: StructuredFieldKey[];
  warnings: string[];
  alerts: BusinessAlert[];
  candidateDates: CandidateDate[];
  evidenceLog: Array<{
    field: StructuredFieldKey;
    selected: EvidenceCandidate | null;
    candidates: EvidenceCandidate[];
    discarded: EvidenceCandidate[];
  }>;
};

export type StructuredExtractionResult = {
  extractionStatus: "success" | "partial" | "failed";
  confidence: number;
  fields: Record<StructuredFieldKey, StructuredField>;
  diagnostics: StructuredDiagnostics;
  uiSummary: {
    objeto: string;
    orgao: string;
    valorEstimado: string;
    propostas: string;
    sessaoLances: string;
    criterio: string;
    plataforma: string;
    exclusivoMeEpp: string;
    principaisExigencias: string;
    prazosImportantes: string;
    alertas: string[];
  };
};

export type StructuredExtractionInput = {
  documentId: string;
  structure: TextDocumentStructure;
};
