import { looksMostlyGarbage } from "@/server/services/pdf-text/quality";
import type { ExtractedCriticalDates, ExtractedDocumentPage, ExtractedItemsPreview } from "./types";
import type { DetectedEditalSections, DocumentIntelligenceQuality } from "./types";

export function scoreDocumentIntelligenceQuality(input: {
  pages: ExtractedDocumentPage[];
  sections: DetectedEditalSections;
  dates: ExtractedCriticalDates;
  itemsPreview?: ExtractedItemsPreview;
  removedRepeatedLines: string[];
}): DocumentIntelligenceQuality {
  const totalChars = input.pages.reduce((total, page) => total + page.charCount, 0);
  const avgChars = input.pages.length > 0 ? totalChars / input.pages.length : 0;
  const emptyPages = input.pages.filter((page) => page.charCount === 0).map((page) => page.pageNumber);
  const suspiciousPages = input.pages
    .filter((page) => page.charCount > 0 && (page.charCount < 120 || looksMostlyGarbage(page.cleanText || page.normalizedText)))
    .map((page) => page.pageNumber);
  const sectionKeys = new Set(input.sections.map((section) => section.key));
  const warnings: string[] = [];
  let score = 100;

  if (totalChars < 1200) score -= 35;
  else if (totalChars < 5000) score -= 12;
  if (avgChars < 250) score -= 18;
  if (input.pages.length > 0) score -= Math.round((emptyPages.length / input.pages.length) * 25);
  score -= Math.min(20, suspiciousPages.length * 4);
  if (input.removedRepeatedLines.length > 0) score -= Math.min(8, input.removedRepeatedLines.length);
  if (!sectionKeys.has("objeto")) score -= 14;
  if (!sectionKeys.has("habilitation")) score -= 8;
  if (!sectionKeys.has("technicalQualification")) score -= 5;
  if (!sectionKeys.has("proposalSubmission") && !sectionKeys.has("publicSession")) score -= 8;
  if (input.dates.candidates.length === 0) score -= 14;
  if (!input.dates.operationalDate || input.dates.operationalDate.type === "proposalSubmissionStart") score -= 8;
  if (!input.itemsPreview?.likelyHasItemsTable && !sectionKeys.has("items")) score -= 4;

  if (emptyPages.length > 0) warnings.push(`${emptyPages.length} pagina(s) sem texto extraido.`);
  if (suspiciousPages.length > 0) warnings.push(`${suspiciousPages.length} pagina(s) com texto curto ou suspeito.`);
  if (!sectionKeys.has("objeto")) warnings.push("Secao de objeto nao detectada com confianca.");
  if (input.dates.candidates.length === 0) warnings.push("Datas criticas nao detectadas deterministicamente.");
  warnings.push(...input.dates.warnings, ...(input.itemsPreview?.warnings ?? []));

  const bounded = Math.max(0, Math.min(100, score));
  return {
    score: bounded,
    level: bounded >= 75 ? "high" : bounded >= 45 ? "medium" : "low",
    textCoverage: input.pages.length > 0 ? 1 - emptyPages.length / input.pages.length : 0,
    emptyPages,
    suspiciousPages,
    warnings: [...new Set(warnings)]
  };
}
