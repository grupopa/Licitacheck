import { normalizeSearchText } from "@/lib/text";
import type {
  OpportunityStructuredItem,
  OpportunityStructuredItemsProvider
} from "@/server/infra/providers/interfaces/opportunity-providers";
import { logger } from "@/server/infra/logging/logger";
import { fetchJson } from "@/server/infra/providers/shared/http-client";
import { deriveOpportunityIntakeMetadata } from "@/server/services/opportunity/opportunity-intake-metadata";
import {
  buildOpportunityCoreTokens,
  buildOpportunityMarketTokens
} from "@/server/services/opportunity/opportunity-market-normalizer";

type PncpContractItem = {
  numeroItem: number;
  descricao: string;
  quantidade: number | null;
  unidadeMedida: string | null;
  informacaoComplementar: string | null;
};

type PncpContractRecord = {
  numeroControlePNCP: string;
  numeroCompra: string | null;
  processo: string | null;
  objetoCompra: string;
  dataPublicacaoPncp: string;
  dataAberturaProposta: string | null;
  modalidadeId: number;
  modalidadeNome: string;
  anoCompra: number;
  orgaoEntidade: {
    cnpj: string;
    razaoSocial: string;
  };
  unidadeOrgao?: {
    nomeUnidade?: string | null;
  } | null;
};

type PncpContractListResponse = {
  data: PncpContractRecord[];
};

type CandidateContract = {
  contract: PncpContractRecord;
  score: number;
};

const providerLogger = logger.child({
  scope: "real-opportunity-structured-items-provider"
});

const PNCP_CONTROL_NUMBER_PATTERN = /\b\d{14}-1-\d{1,6}\/\d{4}\b/g;
const MODALITIES_TO_SCAN = [6, 8];
const PAGE_SIZE = 10;
const MAX_PAGES_PER_MODALITY = 4;
const METADATA_MATCH_THRESHOLD = 10;
const AGENCY_STOPWORDS = new Set([
  "municipio",
  "municipal",
  "prefeitura",
  "fundo",
  "secretaria",
  "estado",
  "federal",
  "nacional",
  "de",
  "do",
  "da",
  "dos",
  "das"
]);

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

  if (normalized.startsWith("serv")) {
    return "servico";
  }

  return normalized || null;
}

function extractPncpControlNumbers(text: string) {
  return [...new Set(text.match(PNCP_CONTROL_NUMBER_PATTERN) ?? [])];
}

function parsePncpControlNumber(controlNumber: string) {
  const match = controlNumber.match(/^(\d{14})-\d+-(\d+)\/(\d{4})$/);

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

function formatPncpDate(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}${month}${day}`;
}

function countTokenOverlap(left: string[], right: string[]) {
  const rightSet = new Set(right);

  return left.filter((token) => rightSet.has(token)).length;
}

function buildAgencyTokens(value: string) {
  return buildOpportunityCoreTokens(value).filter((token) => !AGENCY_STOPWORDS.has(token));
}

function parseEditalIdentity(value: string | null | undefined) {
  if (!value) {
    return null;
  }

  const match = value.match(/(\d{1,4})\s*\/\s*(\d{4})/);

  if (!match) {
    return null;
  }

  return {
    numero: String(Number(match[1])),
    ano: match[2]
  };
}

function normalizeProcurementNumber(value: string | null | undefined) {
  if (!value) {
    return null;
  }

  const digits = value.match(/\d+/g)?.join("") ?? "";

  if (!digits) {
    return null;
  }

  return String(Number(digits));
}

function buildContractSearchWindow(sessionDate: string | null) {
  const anchor = sessionDate ? new Date(sessionDate) : new Date();

  if (Number.isNaN(anchor.getTime())) {
    return buildContractSearchWindow(null);
  }

  const startDate = new Date(anchor);
  const endDate = new Date(anchor);

  if (sessionDate) {
    startDate.setDate(startDate.getDate() - 45);
    endDate.setDate(endDate.getDate() + 15);
  } else {
    startDate.setDate(startDate.getDate() - 180);
  }

  return {
    startDate,
    endDate
  };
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

async function fetchCandidateContracts(input: {
  agency: string | null;
  editalNumber: string | null;
  sessionDate: string | null;
}) {
  const { startDate, endDate } = buildContractSearchWindow(input.sessionDate);

  const responses = await Promise.all(
    MODALITIES_TO_SCAN.flatMap((modalidadeId) =>
      Array.from({ length: MAX_PAGES_PER_MODALITY }, (_, index) =>
        fetchJson<PncpContractListResponse>(
          "https://pncp.gov.br/api/consulta/v1/contratacoes/publicacao" +
            `?dataInicial=${formatPncpDate(startDate)}` +
            `&dataFinal=${formatPncpDate(endDate)}` +
            `&codigoModalidadeContratacao=${modalidadeId}` +
            `&pagina=${index + 1}` +
            `&tamanhoPagina=${PAGE_SIZE}`,
          {
            provider: "pncp-structured-contract-search",
            timeoutMs: 30000
          }
        ).catch((error) => {
          providerLogger.warn("PNCP contract lookup page failed.", {
            modalidadeId,
            page: index + 1,
            error
          });

          return {
            data: []
          };
        })
      )
    )
  );

  const uniqueContracts = new Map<string, PncpContractRecord>();

  for (const contract of responses.flatMap((response) => response.data)) {
    if (!uniqueContracts.has(contract.numeroControlePNCP)) {
      uniqueContracts.set(contract.numeroControlePNCP, contract);
    }
  }

  return [...uniqueContracts.values()];
}

function scoreMetadataCandidate(input: {
  contract: PncpContractRecord;
  agency: string | null;
  editalNumber: string | null;
  sessionDate: string | null;
  procurementObject: string;
}) {
  let score = 0;
  const agencyTokens = buildAgencyTokens(input.agency ?? "");
  const contractAgencyTokens = buildAgencyTokens(
    [input.contract.orgaoEntidade.razaoSocial, input.contract.unidadeOrgao?.nomeUnidade]
      .filter(Boolean)
      .join(" ")
  );
  const procurementTokens = buildOpportunityMarketTokens(input.procurementObject);
  const contractObjectTokens = buildOpportunityMarketTokens(input.contract.objetoCompra);
  const editalIdentity = parseEditalIdentity(input.editalNumber);
  const numeroCompra = normalizeProcurementNumber(input.contract.numeroCompra);
  const modalidade = normalizeSearchText(input.contract.modalidadeNome);

  const agencyOverlap = countTokenOverlap(contractAgencyTokens, agencyTokens);

  if (agencyTokens.length > 0 && agencyOverlap === 0) {
    return 0;
  }

  score += agencyOverlap * 6;
  score += countTokenOverlap(contractObjectTokens, procurementTokens) * 2;

  if (editalIdentity) {
    if (String(input.contract.anoCompra) !== editalIdentity.ano) {
      return 0;
    }

    if (numeroCompra !== editalIdentity.numero) {
      return 0;
    }

    score += 10;
  }

  if (input.sessionDate && input.contract.dataAberturaProposta) {
    const sessionTime = new Date(input.sessionDate).getTime();
    const contractTime = new Date(input.contract.dataAberturaProposta).getTime();

    if (Number.isFinite(sessionTime) && Number.isFinite(contractTime)) {
      const diffDays = Math.abs(sessionTime - contractTime) / (1000 * 60 * 60 * 24);

      if (diffDays <= 3) {
        score += 4;
      } else if (diffDays <= 15) {
        score += 2;
      }
    }
  }

  if (normalizeSearchText(input.procurementObject).includes("pregao") || modalidade.includes("pregao")) {
    if (modalidade.includes("pregao")) {
      score += 2;
    }
  }

  return score;
}

function mapPncpItem(
  controlNumber: string,
  item: PncpContractItem,
  strategy: "explicit" | "metadata"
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
    confidence: strategy === "explicit" ? 0.98 : 0.95,
    notes: [
      strategy === "explicit"
        ? "Item estruturado obtido diretamente da API oficial do PNCP."
        : "Item estruturado localizado no PNCP por metadados do edital (orgao, numero e objeto).",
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
    const combinedText = [input.editalText, input.termText].filter(Boolean).join("\n");
    const controlNumbers = extractPncpControlNumbers(combinedText);

    for (const controlNumber of controlNumbers) {
      const items = await fetchPncpItems(controlNumber);
      const mappedItems = items
        .map((item) => mapPncpItem(controlNumber, item, "explicit"))
        .filter((item): item is OpportunityStructuredItem => item !== null);

      if (mappedItems.length > 0) {
        return mappedItems.slice(0, 50);
      }
    }

    const metadata = deriveOpportunityIntakeMetadata({
      editalText: input.editalText,
      termText: input.termText
    });
    const candidateContracts = await fetchCandidateContracts({
      agency: metadata.inferredAgency ?? metadata.agency,
      editalNumber: metadata.inferredEditalNumber ?? metadata.editalNumber,
      sessionDate: metadata.inferredSessionDate ?? metadata.sessionDate
    });

    const rankedCandidates: CandidateContract[] = candidateContracts
      .map((contract) => ({
        contract,
        score: scoreMetadataCandidate({
          contract,
          agency: metadata.inferredAgency ?? metadata.agency,
          editalNumber: metadata.inferredEditalNumber ?? metadata.editalNumber,
          sessionDate: metadata.inferredSessionDate ?? metadata.sessionDate,
          procurementObject: input.procurementObject
        })
      }))
      .filter((candidate) => candidate.score >= METADATA_MATCH_THRESHOLD)
      .sort((left, right) => right.score - left.score)
      .slice(0, 3);

    for (const candidate of rankedCandidates) {
      const items = await fetchPncpItems(candidate.contract.numeroControlePNCP);
      const mappedItems = items
        .map((item) => mapPncpItem(candidate.contract.numeroControlePNCP, item, "metadata"))
        .filter((item): item is OpportunityStructuredItem => item !== null);

      if (mappedItems.length > 0) {
        providerLogger.info("PNCP structured items located by metadata candidate.", {
          numeroControlePNCP: candidate.contract.numeroControlePNCP,
          agency: candidate.contract.orgaoEntidade.razaoSocial,
          numeroCompra: candidate.contract.numeroCompra,
          score: candidate.score
        });

        return mappedItems.slice(0, 50);
      }
    }

    return [];
  }
}
