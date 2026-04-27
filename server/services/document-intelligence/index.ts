import type { PdfTextExtractionResult } from "@/server/services/pdf-text/types";
import { countChars } from "@/server/services/pdf-text/quality";
import { detectEditalSections, detectSectionHints } from "./sections";
import { extractCriticalDates } from "./dates";
import { extractItemsPreview } from "./items-preview";
import { normalizeDocumentText, normalizeExtractedPages } from "./text-normalization";
import { scoreDocumentIntelligenceQuality } from "./quality";
import type { ExtractedDocumentIntelligence, ExtractedDocumentPage } from "./types";

export { normalizeDocumentText };
export type {
  DetectedEditalSection,
  DetectedEditalSections,
  DocumentIntelligenceQuality,
  ExtractedCriticalDate,
  ExtractedCriticalDates,
  ExtractedDocumentIntelligence,
  ExtractedDocumentPage,
  ExtractedItemsPreview
} from "./types";

export function buildDocumentIntelligence(
  extraction: PdfTextExtractionResult
): ExtractedDocumentIntelligence {
  const normalized = normalizeExtractedPages(extraction.pages);
  const pages: ExtractedDocumentPage[] = normalized.pages.map((page) => {
    const cleanText = page.cleanText;
    return {
      pageNumber: page.pageNumber,
      rawText: page.rawText,
      normalizedText: page.normalizedText,
      cleanText,
      charCount: countChars(cleanText),
      wordCount: cleanText.match(/[A-Za-zÀ-ÿ0-9]{2,}/g)?.length ?? 0,
      extractionWarnings: cleanText.trim() ? [] : ["page_clean_text_empty"],
      detectedSectionHints: detectSectionHints(cleanText)
    };
  });
  const sections = detectEditalSections(pages);
  const dates = extractCriticalDates(pages);
  const itemsPreview = extractItemsPreview(pages);
  const quality = scoreDocumentIntelligenceQuality({
    pages,
    sections,
    dates,
    itemsPreview,
    removedRepeatedLines: normalized.removedRepeatedLines
  });

  return {
    fullRawText: extraction.pages.map((page) => page.text).join("\n\n"),
    fullNormalizedText: pages.map((page) => page.normalizedText).join("\n\n").trim(),
    fullCleanText: pages.map((page) => page.cleanText).join("\n\n").trim(),
    pages,
    quality,
    sections,
    dates,
    itemsPreview,
    removedRepeatedLines: normalized.removedRepeatedLines,
    qualityNotes: normalized.qualityNotes
  };
}
