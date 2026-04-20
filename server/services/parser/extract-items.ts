import { normalizeSearchText } from "@/lib/text";
import type { ParsedField, ParsedItem } from "@/server/services/parser/types";
import type { TextDocumentStructure } from "@/server/services/parser/types";

const ROW_MONEY = /r\$\s*(\d{1,3}(?:\.\d{3})*(?:,\d{2})|\d+(?:,\d{2}))/gi;

function compact(value: string) {
  return value.replace(/\s+/g, " ").trim();
}

function parseMoneyCents(value: string) {
  const amount = Number(value.replace(/\./g, "").replace(",", "."));
  return Number.isFinite(amount) ? Math.round(amount * 100) : null;
}

function fieldFromMoney(input: {
  value: string;
  page: number | null;
  snippet: string;
  label: string;
  method: string;
}): ParsedField | null {
  const normalizedValue = parseMoneyCents(input.value);

  if (normalizedValue == null) {
    return null;
  }

  return {
    normalizedValue,
    displayValue: `R$ ${input.value}`,
    confidence: 0.72,
    sourcePage: input.page,
    sourceTextSnippet: input.snippet,
    matchedLabel: input.label,
    alternatives: [],
    extractionMethod: input.method,
    status: "extracted"
  };
}

export function extractItems(document: TextDocumentStructure): ParsedItem[] {
  const items: ParsedItem[] = [];

  for (const page of document.pages) {
    for (const line of page.lines) {
      const rowText = compact(line);
      const normalized = normalizeSearchText(rowText);

      if (
        !rowText ||
        !/(^|\b)(item|lote|grupo)\s*(?:n[ºo.]*)?\s*\d{1,4}\b/i.test(normalized)
      ) {
        continue;
      }

      const codeMatch = rowText.match(/(?:item|lote|grupo)\s*(?:n[ºo.]*)?\s*(\d{1,4})/i);
      const itemCode = codeMatch?.[1] ?? null;
      const description = rowText.replace(/^(?:item|lote|grupo)\s*(?:n[ºo.]*)?\s*\d{1,4}\s*[-:.)]?\s*/i, "");

      const moneyValues = [...rowText.matchAll(ROW_MONEY)].map((match) => match[1]).filter(Boolean);

      items.push({
        itemLabel: itemCode ? `Item ${itemCode} - ${description}` : description,
        itemKind: normalized.includes("lote") ? "LOTE" : "ITEM",
        itemCode,
        description,
        quantity: null,
        unit: null,
        unitValue:
          moneyValues.length >= 2
            ? fieldFromMoney({
                value: moneyValues[0] ?? "",
                page: page.pageNumber,
                snippet: rowText,
                label: "valor unitario",
                method: "table-row-unit-value"
              })
            : null,
        totalValue:
          moneyValues.length > 0
            ? fieldFromMoney({
                value: moneyValues[moneyValues.length - 1] ?? "",
                page: page.pageNumber,
                snippet: rowText,
                label: moneyValues.length >= 2 ? "valor total do item" : "valor do item/lote",
                method: "table-row-total-value"
              })
            : null,
        sourcePage: page.pageNumber,
        sourceTextSnippet: rowText,
        extractionMethod: "text-line-items"
      });
    }
  }

  return items.slice(0, 80);
}
