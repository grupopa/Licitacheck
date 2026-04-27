import type {
  TextDocumentPage,
  TextDocumentStructure
} from "@/server/services/parser/types";
import type { ExtractedDocumentIntelligence } from "@/server/services/document-intelligence";

export type PdfExtractionMethod = "pdfjs" | "poppler";
export type PdfTextQuality = "good" | "medium" | "bad";

export type PdfValidationResult = {
  pdfValid: true;
  isEncrypted: boolean;
  isRestricted: boolean;
  restrictions: {
    print?: boolean | null;
    copy?: boolean | null;
  };
};

export type PdfTextPage = Pick<TextDocumentPage, "pageNumber" | "text"> & {
  charCount: number;
};

export type PdfTextExtractionResult = {
  pages: PdfTextPage[];
  totalChars: number;
  method: PdfExtractionMethod;
};

export type PdfTextQualityReport = {
  quality: PdfTextQuality;
  avgChars: number;
  emptyPages: number;
  totalChars: number;
};

export type PdfOcrPageResult = {
  pageNumber: number;
  text: string;
  charCount: number;
  orientationDegrees: number | null;
  confidence: number | null;
};

export type PdfPageDiagnostic = {
  pageNumber: number;
  nativeTextLength: number;
  normalizedTextLength: number;
  hasMeaningfulText: boolean;
  likelyScanned: boolean;
  usedOCR: boolean;
  extractionStatus: "native" | "ocr" | "failed";
  warnings: string[];
};

export type PdfTextPipelineResult = PdfTextExtractionResult & {
  validation: PdfValidationResult;
  quality: PdfTextQualityReport;
  usedFallback: boolean;
  nativeExtractorUsed: PdfExtractionMethod;
  ocrPages: PdfOcrPageResult[];
  pageDiagnostics: PdfPageDiagnostic[];
  structure: TextDocumentStructure;
  intelligence: ExtractedDocumentIntelligence;
  logs: {
    pdfValid: boolean;
    isEncrypted: boolean;
    isRestricted: boolean;
    pageCount: number;
    totalChars: number;
    avgCharsPerPage: number;
    extractionMethod: PdfExtractionMethod;
    usedFallback: boolean;
    nativeExtractorUsed: PdfExtractionMethod;
    ocrPagesCount: number;
    quality: PdfTextQuality;
    persisted: boolean;
    intelligenceQualityScore: number;
    intelligenceQualityLevel: "high" | "medium" | "low";
    detectedSectionsCount: number;
    criticalDatesCount: number;
    operationalDate: string | null;
    emptyPagesCount: number;
    warnings: string[];
  };
};
