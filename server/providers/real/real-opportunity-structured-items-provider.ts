import { normalizeSearchText } from "@/lib/text";
import type {
  OpportunityStructuredItem,
  OpportunityStructuredItemsProvider
} from "@/server/providers/interfaces/opportunity-providers";
import { logger } from "@/server/logging/logger";
import { fetchJson } from "@/server/providers/shared/http-client";

type PncpContractItem = {
  numeroItem: number;
  descricao: string;
  quantidade: number | null;
  unidadeMedida: string | null;
  informacaoComplementar: string | null;
};

const providerLogger = logger.child({
  scope: "real-opportunity-structured-items-provider"
});

const PNCP_CONTROL_NUMBER_PATTERN = /\b\d{14}-1-\d{1,6}\/\d{4}\b/g;

function compactSpaces(value: string) {
  return value.replace(/\s+/g, " ").trim();
}

function normalizeUnit(value: string | null) {
  if (!value) {
    return null;
  }

  const normalized = normalizeSearchText(value);

  if (normalized.startsWith("un")) {
    return "unidade";
  }

  return normalized || null;
}

function extractPncpControlNumbers(text: string) {
  return [...new Set(text.match(PNCP_CONTROL_NUMBER_PATTERN) ?? [])];
}

function parsePncpControlNumber(controlNumber: string) {
  const match = controlNumber.match(/^(\d{14})-1-(\d+)\/(\d{4})$/);

  if (!match) {
    return null;
  }

  return {
    cnpj: match[1],
    sequencialCompra: Number(match[2]),
    anoCompra: match[3]
  };
}

function buildSourceUrl(controlNumber: string) {
  const parsed = parsePncpControlNumber(controlNumber);

  if (!parsed) {
    return null;
  }

  return `https://pncp.gov.br/app/editais/${parsed.cnpj}/${parsed.anoCompra}/${parsed.sequencialCompra}`;
}

async function fetchPncpItems(controlNumber: string) {
  const parsed = parsePncpControlNumber(controlNumber);

  if (!parsed) {
    return [];
  }

  const url = `https://pncp.gov.br/api/pncp/v1/orgaos/${parsed.cnpj}/compras/${parsed.anoCompra}/${parsed.sequencialCompra}/itens`;

  try {
    return await fetchJson<PncpContractItem[]>(url, {
      provider: "pncp-structured-items"
    });
  } catch (error) {
    providerLogger.warn("PNCP structured item lookup failed.", {
      controlNumber,
      error
    });

    return [];
  }
}

function mapPncpItem(
  controlNumber: string,
  item: PncpContractItem
): OpportunityStructuredItem | null {
  const description = compactSpaces(
    [item.descricao, item.informacaoComplementar].filter(Boolean).join(" ")
  );

  if (description.length < 12) {
    return null;
  }

  return {
    itemKind: "ITEM",
    itemCode: String(item.numeroItem),
    itemDescription: description,
    quantity:
      typeof item.quantidade === "number" && Number.isFinite(item.quantidade)
        ? item.quantidade
        : null,
    unit: normalizeUnit(item.unidadeMedida),
    confidence: 0.98,
    notes: [
      "Item estruturado obtido diretamente da API oficial do PNCP.",
      "Descricao, unidade e quantitativo priorizados a partir da publicacao estruturada do orgao."
    ],
    source: "PNCP_STRUCTURED",
    sourceReference: buildSourceUrl(controlNumber)
  };
}

export class RealOpportunityStructuredItemsProvider
  implements OpportunityStructuredItemsProvider
{
  async lookupStructuredItems(input: {
    editalText: string;
    termText: string;
    procurementObject: string;
  }): Promise<OpportunityStructuredItem[]> {
    const controlNumbers = extractPncpControlNumbers(
      [input.editalText, input.termText].filter(Boolean).join("\n")
    );

    for (const controlNumber of controlNumbers) {
      const items = await fetchPncpItems(controlNumber);
      const mappedItems = items
        .map((item) => mapPncpItem(controlNumber, item))
        .filter((item): item is OpportunityStructuredItem => item !== null);

      if (mappedItems.length > 0) {
        return mappedItems.slice(0, 50);
      }
    }

    return [];
  }
}
