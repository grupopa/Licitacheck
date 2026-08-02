import { normalizeSearchText } from "@/lib/text";
import { logger } from "@/server/infra/logging/logger";
import { isValidProposalItem } from "@/server/services/proposal-item-validation";
import type { ParsedField, ParsedItem } from "@/server/services/parser/types";
import type { TextDocumentStructure } from "@/server/services/parser/types";

const ROW_MONEY = /r\$\s*(\d{1,3}(?:\.\d{3})*(?:,\d{2})|\d+(?:,\d{2}))/gi;
const itemParserLogger = logger.child({ scope: "document-item-parser" });
const ITEM_TABLE_HEADER_TERMS = [
  "item",
  "lote",
  "grupo",
  "descricao",
  "especificacao",
  "unidade",
  "und",
  "qtd",
  "quantidade",
  "valor unitario",
  "valor total",
  "preco estimado",
  "valor estimado"
];
const UNIT_PATTERN = /\b(un|und|unid|unidade|serv|servico|mes|hora|h|dia|m|m2|m²|m3|m³|kg|g|l|lt|cx|caixa|pct|pacote|par|kit)\b/i;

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
  let candidatesFound = 0;
  const rejectionReasons: Record<string, number> = {};

  for (const page of document.pages) {
    let tableContextLinesRemaining = 0;

    for (const line of page.lines) {
      const rowText = compact(line);
      const normalized = normalizeSearchText(rowText);

      if (isCompatibleItemTableHeader(normalized)) {
        tableContextLinesRemaining = 30;
        continue;
      }

      if (tableContextLinesRemaining > 0) {
        tableContextLinesRemaining -= 1;
      }

      if (
        !rowText ||
        tableContextLinesRemaining <= 0 ||
        !/(^|\b)(item|lote|grupo)?\s*(?:n[ºo.]*)?\s*\d{1,4}\b/i.test(normalized)
      ) {
        continue;
      }

      candidatesFound += 1;
      const codeMatch = rowText.match(/(?:item|lote|grupo)?\s*(?:n[ºo.]*)?\s*(\d{1,4})/i);
      const itemCode = codeMatch?.[1] ?? null;
      const parsedQuantityAndUnit = parseQuantityAndUnit(rowText);
      const description = cleanDescription(
        rowText.replace(/^(?:item|lote|grupo)?\s*(?:n[ºo.]*)?\s*\d{1,4}\s*[-:.)]?\s*/i, "")
      );

      const moneyValues = [...rowText.matchAll(ROW_MONEY)].map((match) => match[1]).filter(Boolean);
      const validation = isValidProposalItem({
        itemNumber: itemCode,
        description,
        quantity: parsedQuantityAndUnit.quantity,
        unit: parsedQuantityAndUnit.unit,
        referenceUnitPriceCents: moneyValues.length >= 2 ? parseMoneyCents(moneyValues[0] ?? "") : null,
        referenceTotalPriceCents: moneyValues.length > 0 ? parseMoneyCents(moneyValues[moneyValues.length - 1] ?? "") : null,
        source: "tabela PDF",
        extractionMethod: "pdf-item-table-row",
        inItemTable: true
      });

      if (!validation.valid) {
        rejectionReasons[validation.reason] = (rejectionReasons[validation.reason] ?? 0) + 1;
        itemParserLogger.warn("PDF item candidate rejected.", {
          reason: validation.reason,
          confidence: validation.confidence,
          page: page.pageNumber,
          rowPreview: rowText.slice(0, 160)
        });
        continue;
      }

      items.push({
        itemLabel: itemCode ? `Item ${itemCode} - ${description}` : description,
        itemKind: normalized.includes("lote") ? "LOTE" : "ITEM",
        itemCode,
        description,
        quantity: parsedQuantityAndUnit.quantity,
        unit: parsedQuantityAndUnit.unit,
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
        extractionMethod: "pdf-item-table-row"
      });
    }
  }

  itemParserLogger.info("PDF item extraction completed.", {
    sourceUsed: "tabela PDF",
    candidatesFound,
    accepted: items.length,
    rejected: candidatesFound - items.length,
    rejectionReasons
  });

  return items.slice(0, 80);
}

function isCompatibleItemTableHeader(normalized: string) {
  const hits = ITEM_TABLE_HEADER_TERMS.filter((term) => normalized.includes(term));
  const hasItemIdentity = normalized.includes("item") || normalized.includes("lote") || normalized.includes("grupo");
  const hasDescription = normalized.includes("descricao") || normalized.includes("especificacao");
  const hasQuantity = normalized.includes("qtd") || normalized.includes("quantidade");
  const hasUnit = normalized.includes("unidade") || normalized.includes("und");

  return hits.length >= 4 && hasItemIdentity && hasDescription && hasQuantity && hasUnit;
}

function parseQuantityAndUnit(rowText: string) {
  const tokens = rowText.split(/\s+/).map((token) => token.trim()).filter(Boolean);

  for (let index = 0; index < tokens.length - 1; index += 1) {
    const quantity = parseBrazilianNumber(tokens[index] ?? "");
    const unit = tokens[index + 1]?.replace(/[^\p{L}\d²³]/gu, "");
    if (quantity != null && quantity > 0 && unit && UNIT_PATTERN.test(unit)) {
      return {
        quantity,
        unit: unit.toUpperCase()
      };
    }
  }

  return { quantity: null, unit: null };
}

function cleanDescription(value: string) {
  return compact(value)
    .replace(ROW_MONEY, " ")
    .replace(/\b\d+(?:[.,]\d+)?\s*(?:un|und|unid|unidade|serv|servico|mes|hora|h|dia|m|m2|m²|m3|m³|kg|g|l|lt|cx|caixa|pct|pacote|par|kit)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function parseBrazilianNumber(value: string) {
  const compactValue = value.replace(/[^\d,.-]/g, "");
  if (!compactValue) return null;
  const lastComma = compactValue.lastIndexOf(",");
  const lastDot = compactValue.lastIndexOf(".");
  const decimalIndex = Math.max(lastComma, lastDot);
  const normalized =
    decimalIndex >= 0
      ? `${compactValue.slice(0, decimalIndex).replace(/[^\d-]/g, "") || "0"}.${compactValue.slice(decimalIndex + 1).replace(/[^\d]/g, "")}`
      : compactValue.replace(/[^\d-]/g, "");
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}
