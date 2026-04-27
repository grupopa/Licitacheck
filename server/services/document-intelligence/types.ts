export type ExtractedDocumentPage = {
  pageNumber: number;
  rawText: string;
  normalizedText: string;
  cleanText: string;
  charCount: number;
  wordCount: number;
  extractionWarnings: string[];
  detectedSectionHints: string[];
};

export type DetectedEditalSection = {
  key: string;
  title: string;
  startPage: number;
  endPage?: number;
  startIndex: number;
  endIndex?: number;
  textPreview: string;
  confidence: number;
};

export type DetectedEditalSections = DetectedEditalSection[];

export type ExtractedCriticalDate = {
  label: string;
  value: string;
  normalizedDateTime?: string;
  type: string;
  sourcePage?: number;
  confidence: number;
  context: string;
};

export type ExtractedCriticalDates = {
  candidates: ExtractedCriticalDate[];
  operationalDate?: ExtractedCriticalDate;
  warnings: string[];
};

export type ExtractedItemsPreview = {
  likelyHasItemsTable: boolean;
  itemCountEstimate?: number;
  items: Array<{
    item?: string;
    description?: string;
    quantity?: string;
    unit?: string;
    estimatedUnitValue?: string;
    estimatedTotalValue?: string;
    sourcePage?: number;
    confidence: number;
  }>;
  warnings: string[];
};

export type DocumentIntelligenceQuality = {
  score: number;
  level: "high" | "medium" | "low";
  textCoverage: number;
  emptyPages: number[];
  suspiciousPages: number[];
  warnings: string[];
};

export type ExtractedDocumentIntelligence = {
  fullRawText: string;
  fullNormalizedText: string;
  fullCleanText: string;
  pages: ExtractedDocumentPage[];
  quality: DocumentIntelligenceQuality;
  sections: DetectedEditalSections;
  dates: ExtractedCriticalDates;
  itemsPreview?: ExtractedItemsPreview;
  removedRepeatedLines: string[];
  qualityNotes: string[];
};
