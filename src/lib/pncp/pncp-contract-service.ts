import { resolvePublicBiddingIdentity } from "@/src/lib/bidding/resolve-public-bidding-identity";

export type PncpContractLookupParams = {
  cnpj?: string | null;
  anoCompra?: string | number | null;
  sequencialCompra?: string | number | null;
  numeroControlePNCP?: string | null;
  idContratacaoPncp?: string | null;
  publicUrl?: string | null;
};

export type NormalizedPncpContractDetails = {
  numeroControlePNCP: string | null;
  anoCompra: number | null;
  sequencialCompra: number | null;
  numeroCompra: string | null;
  objetoCompra: string | null;
  modalidadeId: number | null;
  modalidadeNome: string | null;
  modoDisputaNome: string | null;
  tipoInstrumentoConvocatorioNome: string | null;
  registroPreco: boolean | string | null;
  buyerName: string | null;
  buyerUnit: string | null;
  location: string | null;
  proposalStartAt: string | null;
  proposalEndAt: string | null;
  estimatedValue: number | null;
  rawPncpData: Record<string, unknown>;
};

export type NormalizedPncpContractItem = {
  source: "pncp";
  sourceItemId: string | null;
  itemNumber: string;
  description: string;
  detailedDescription: string | null;
  unit: string | null;
  quantity: number;
  estimatedUnitValue: number | null;
  estimatedTotalValue: number | null;
  isService: boolean | null;
  category: string | null;
  judgmentCriteria: string | null;
  benefitType: string | null;
  rawPncpData: Record<string, unknown>;
};

export async function getPncpContractDetails(params: PncpContractLookupParams) {
  const control = resolveControlParts(params);
  if (!control) return null;
  const response = await fetch(
    `https://pncp.gov.br/api/pncp/v1/orgaos/${control.cnpj}/compras/${control.ano}/${control.sequencial}`,
    { cache: "no-store", signal: AbortSignal.timeout(12_000) }
  );
  if (!response.ok) return null;
  return response.json() as Promise<Record<string, unknown>>;
}

export async function getPncpContractItems(params: PncpContractLookupParams) {
  const control = resolveControlParts(params);
  if (!control) return [];
  const response = await fetch(
    `https://pncp.gov.br/api/pncp/v1/orgaos/${control.cnpj}/compras/${control.ano}/${control.sequencial}/itens`,
    { cache: "no-store", signal: AbortSignal.timeout(12_000) }
  );
  if (!response.ok) return [];
  const payload = await response.json();
  return Array.isArray(payload) ? payload : [];
}

export function normalizePncpContractDetails(raw: unknown): NormalizedPncpContractDetails | null {
  const record = asRecord(raw);
  if (!record) return null;
  const unit = asRecord(record.unidadeOrgao);
  const buyer = asRecord(record.orgaoEntidade);
  const city = readString(unit, ["municipioNome"]);
  const uf = readString(unit, ["ufSigla"]);
  return {
    numeroControlePNCP: readString(record, ["numeroControlePNCP", "numeroControlePncp"]),
    anoCompra: readNumber(record, ["anoCompra"]),
    sequencialCompra: readNumber(record, ["sequencialCompra"]),
    numeroCompra: readString(record, ["numeroCompra"]),
    objetoCompra: readString(record, ["objetoCompra", "objeto"]),
    modalidadeId: readNumber(record, ["modalidadeId"]),
    modalidadeNome: readString(record, ["modalidadeNome", "modalidade"]),
    modoDisputaNome: readString(record, ["modoDisputaNome", "modoDisputa"]),
    tipoInstrumentoConvocatorioNome: readString(record, ["tipoInstrumentoConvocatorioNome", "tipo"]),
    registroPreco: readBooleanLike(record, ["registroPreco"]),
    buyerName: readString(buyer, ["razaoSocial", "nome"]) ?? readString(record, ["orgaoComprador", "buyerName"]),
    buyerUnit: formatBuyerUnit(unit),
    location: [city, uf].filter(Boolean).join("/") || null,
    proposalStartAt: readString(record, ["dataAberturaProposta", "proposalStartAt"]),
    proposalEndAt: readString(record, ["dataEncerramentoProposta", "proposalEndAt"]),
    estimatedValue: readNumber(record, ["valorTotalEstimado", "estimatedValue"]),
    rawPncpData: record
  };
}

export function normalizePncpContractItems(rawItems: unknown[]): NormalizedPncpContractItem[] {
  return rawItems
    .map((raw, index): NormalizedPncpContractItem | null => {
      const record = asRecord(raw);
      if (!record) return null;
      const description = readString(record, ["descricao", "description", "itemDescription"]);
      const quantity = readNumber(record, ["quantidade", "quantity"]);
      if (!description || quantity == null || quantity <= 0) return null;
      const unitValue = readNumber(record, ["valorUnitarioEstimado", "estimatedUnitValue"]);
      return {
        source: "pncp" as const,
        sourceItemId: readString(record, ["id", "itemId", "numeroItem"]) ?? `pncp-item-${index + 1}`,
        itemNumber: readString(record, ["numeroItem", "itemNumber"]) ?? String(index + 1),
        description,
        detailedDescription: readString(record, ["informacaoComplementar", "detailedDescription"]),
        unit: readString(record, ["unidadeMedida", "unit"]),
        quantity,
        estimatedUnitValue: unitValue,
        estimatedTotalValue:
          readNumber(record, ["valorTotal", "valorTotalEstimado", "estimatedTotalValue"]) ??
          (unitValue != null ? roundMoney(unitValue * quantity) : null),
        isService: inferService(record, description),
        category: readString(record, ["categoriaItemCatalogoNome", "materialOuServicoNome", "categoria"]),
        judgmentCriteria: readString(record, ["criterioJulgamentoNome", "judgmentCriteria"]),
        benefitType: readString(record, ["tipoBeneficioNome", "benefitType"]),
        rawPncpData: record
      };
    })
    .filter((item): item is NormalizedPncpContractItem => Boolean(item));
}

export function resolvePncpBiddingIdentity(rawDetails: unknown, pncpVisibleTitle?: string | null) {
  const details = normalizePncpContractDetails(rawDetails);
  return resolvePublicBiddingIdentity({
    rawPncpData: asRecord(rawDetails),
    normalizedContract: details?.rawPncpData ?? null,
    pncpVisibleTitle,
    objectText: details?.objetoCompra,
    modalidadeId: details?.modalidadeId,
    modalidadeNome: details?.modalidadeNome,
    modoDisputaNome: details?.modoDisputaNome,
    tipoInstrumentoConvocatorioNome: details?.tipoInstrumentoConvocatorioNome,
    numeroCompra: details?.numeroCompra,
    anoCompra: details?.anoCompra,
    sequencialCompra: details?.sequencialCompra,
    numeroControlePNCP: details?.numeroControlePNCP,
    registroPreco: details?.registroPreco
  });
}

function resolveControlParts(params: PncpContractLookupParams) {
  const fromControl = parseControl(params.numeroControlePNCP ?? params.idContratacaoPncp ?? null);
  if (fromControl) return fromControl;
  const fromUrl = parseControl(params.publicUrl ?? null);
  if (fromUrl) return fromUrl;
  const cnpj = params.cnpj?.replace(/\D/g, "");
  const ano = Number(params.anoCompra);
  const sequencial = Number(params.sequencialCompra);
  if (cnpj?.length === 14 && Number.isInteger(ano) && Number.isInteger(sequencial)) return { cnpj, ano, sequencial };
  return null;
}

function parseControl(value: string | null) {
  const match = value?.match(/(\d{14})-\d+-(\d+)\/(20\d{2})/);
  if (!match) return null;
  return { cnpj: match[1], sequencial: Number(match[2]), ano: Number(match[3]) };
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function readString(record: Record<string, unknown> | null, keys: string[]) {
  if (!record) return null;
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "string" && value.trim()) return value.replace(/\s+/g, " ").trim();
    if (typeof value === "number" && Number.isFinite(value)) return String(value);
  }
  return null;
}

function readNumber(record: Record<string, unknown> | null, keys: string[]) {
  const value = readString(record, keys);
  if (!value) return null;
  const compact = value.replace(/[^\d,.-]/g, "");
  const lastComma = compact.lastIndexOf(",");
  const lastDot = compact.lastIndexOf(".");
  const decimalIndex = Math.max(lastComma, lastDot);
  const normalized =
    decimalIndex >= 0
      ? `${compact.slice(0, decimalIndex).replace(/[^\d-]/g, "") || "0"}.${compact.slice(decimalIndex + 1).replace(/[^\d]/g, "")}`
      : compact.replace(/[^\d-]/g, "");
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

function readBooleanLike(record: Record<string, unknown>, keys: string[]) {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "boolean") return value;
    if (typeof value === "string") return value;
  }
  return null;
}

function formatBuyerUnit(unit: Record<string, unknown> | null) {
  const code = readString(unit, ["codigoUnidade"]);
  const name = readString(unit, ["nomeUnidade"]);
  return [code, name].filter(Boolean).join(" - ") || null;
}

function inferService(record: Record<string, unknown>, description: string) {
  const category = [readString(record, ["materialOuServicoNome", "categoria"]), description].filter(Boolean).join(" ");
  if (/servi[cç]o/i.test(category)) return true;
  if (/material|produto/i.test(category)) return false;
  return null;
}

function roundMoney(value: number) {
  return Number(value.toFixed(2));
}
