import type { ExtractedDocumentPage } from "./types";
import type { ExtractedItemsPreview } from "./types";

const headerPattern = /\b(item|lote|grupo)\b.{0,80}\b(descricao|descrição|objeto)\b|\bcatmat\b|\bcatser\b/i;
const rowPattern =
  /^(?<item>\d{1,4}|lote\s*\d+|grupo\s*\d+)\s+[:.)-]?\s*(?<description>.{12,220}?)\s+(?<quantity>\d+(?:[.,]\d+)?)\s+(?<unit>un|und|unid|kg|m|m2|m3|cx|pct|serv|mes|dia)\b(?:\s+R?\$?\s*(?<unitValue>\d{1,3}(?:\.\d{3})*,\d{2}))?(?:\s+R?\$?\s*(?<totalValue>\d{1,3}(?:\.\d{3})*,\d{2}))?/i;

export function extractItemsPreview(pages: ExtractedDocumentPage[]): ExtractedItemsPreview {
  const items: ExtractedItemsPreview["items"] = [];
  const warnings: string[] = [];
  let likelyHasItemsTable = false;

  for (const page of pages) {
    const text = page.cleanText || page.normalizedText;
    if (headerPattern.test(text)) {
      likelyHasItemsTable = true;
    }

    for (const line of text.split("\n")) {
      const trimmed = line.replace(/\s+/g, " ").trim();
      const match = trimmed.match(rowPattern);
      if (!match?.groups) {
        continue;
      }

      items.push({
        item: match.groups.item?.trim(),
        description: match.groups.description?.trim(),
        quantity: match.groups.quantity?.trim(),
        unit: match.groups.unit?.trim(),
        estimatedUnitValue: match.groups.unitValue?.trim(),
        estimatedTotalValue: match.groups.totalValue?.trim(),
        sourcePage: page.pageNumber,
        confidence: match.groups.unitValue || match.groups.totalValue ? 0.78 : 0.64
      });

      if (items.length >= 20) {
        break;
      }
    }
  }

  if (likelyHasItemsTable && items.length === 0) {
    warnings.push("Marcadores de tabela de itens encontrados, mas linhas nao foram estruturadas com confianca.");
  }

  return {
    likelyHasItemsTable: likelyHasItemsTable || items.length > 0,
    itemCountEstimate: items.length || undefined,
    items,
    warnings
  };
}
