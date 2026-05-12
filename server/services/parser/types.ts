import type { BusinessIntelligenceResult } from "@/server/services/business-intelligence/types";

export type DocumentExtractionProviderName =
  | "pdf-parse-text"
  | "pdfjs"
  | "poppler"
  | "mistral-ocr";

export type TextQualityStatus = "HIGH" | "MEDIUM" | "LOW";

export type TextQualityReport = {
  textQuality: TextQualityStatus;
  requiresOcr: boolean;
  characterDensity: number;
  readableWordPercentage: number;
  brokenEncodingPercentage: number;
  textLength: number;
  pageCount: number;
  warnings: string[];
};

export type TextDocumentBlock = {
  type: "title" | "section" | "paragraph";
  text: string;
};

export type TextDocumentPage = {
  pageNumber: number;
  text: string;
  lines: string[];
  blocks: TextDocumentBlock[];
};

export type TextDocumentStructure = {
  provider: DocumentExtractionProviderName;
  providerRequestId: string | null;
  rawText: string;
  fullText: string;
  normalizedText: string;
  pages: TextDocumentPage[];
  quality: TextQualityReport;
  readingOrder: string[];
  intelligence?: import("@/server/services/document-intelligence").ExtractedDocumentIntelligence;
};

export type ParsedFieldKey =
  | "organ"
  | "notice_number"
  | "process_number"
  | "modality"
  | "main_object"
  | "proposal_start"
  | "session_datetime"
  | "session_time"
  | "proposal_deadline"
  | "estimated_total_value"
  | "judgment_criteria"
  | "dispute_mode"
  | "platform"
  | "exclusive_me_epp"
  | "divided_items";

export type ExtractedFieldCandidate = {
  field: ParsedFieldKey;
  dateContextType?: "INICIO_PROPOSTAS" | "FIM_PROPOSTAS" | "DATA_SESSAO";
  normalizedValue: string | number | null;
  displayValue: string;
  confidence: number;
  sourcePage: number | null;
  sourceTextSnippet: string;
  matchedLabel: string;
  extractionMethod: string;
  score?: number;
  blockType?: TextDocumentBlock["type"];
  sectionLabel?: string | null;
  documentRegion?: "front_matter" | "main_body" | "late_body" | "annex" | "header_footer";
  rejectionReason?: string;
  contextRole?: "primary" | "header_footer" | "appendix" | "unit_value" | "lot_value";
};

export type ParsedField = {
  normalizedValue: string | number | null;
  displayValue: string;
  confidence: number;
  sourcePage: number | null;
  sourceTextSnippet: string;
  matchedLabel: string;
  alternatives: ExtractedFieldCandidate[];
  extractionMethod: string;
  status: "extracted" | "ambiguous" | "missing";
};

export type ParsedItem = {
  itemLabel: string;
  itemKind: "ITEM" | "LOTE" | "GRUPO" | "TRECHO";
  itemCode: string | null;
  description: string;
  quantity: number | null;
  unit: string | null;
  unitValue: ParsedField | null;
  totalValue: ParsedField | null;
  sourcePage: number | null;
  sourceTextSnippet: string;
  extractionMethod: string;
};

export type ParsedRequirement = {
  category: "fiscal" | "technical" | "economic" | "legal" | "other";
  title: string;
  description: string;
  confidence: number;
  sourcePage: number | null;
  sourceTextSnippet: string;
  matchedLabel: string;
  extractionMethod: string;
};

export type ParsedDocument = {
  documentId: string;
  provider: DocumentExtractionProviderName;
  providerRequestId: string | null;
  parsedAt: string;
  documentStructureVersion: string;
  textQuality: TextQualityStatus;
  requiresOcr: boolean;
  fields: Partial<Record<ParsedFieldKey, ParsedField>>;
  items: ParsedItem[];
  requirements: {
    fiscal: ParsedRequirement[];
    technical: ParsedRequirement[];
    economic: ParsedRequirement[];
    legal: ParsedRequirement[];
    other: ParsedRequirement[];
  };
  warnings: string[];
  ambiguities: Array<{
    field: ParsedFieldKey;
    reason: string;
    candidates: ExtractedFieldCandidate[];
  }>;
  audit: Partial<Record<ParsedFieldKey, {
    topCandidates: ExtractedFieldCandidate[];
    selectedCandidate: ExtractedFieldCandidate | null;
    rejectedAlternatives: ExtractedFieldCandidate[];
  }>>;
  structuredExtraction?: unknown;
  extractionJson?: unknown;
  markdownReport?: string;
  uiSummary?: unknown;
  businessIntelligence?: BusinessIntelligenceResult;
  commercialUiSummary?: unknown;
  structure: TextDocumentStructure;
};

export type PageTextBlock = {
  pageNumber: number;
  text: string;
  normalizedText: string;
  blockType: TextDocumentBlock["type"];
  sectionLabel: string | null;
  documentRegion: "front_matter" | "main_body" | "late_body" | "annex" | "header_footer";
  role: "body" | "header_footer" | "appendix";
};
