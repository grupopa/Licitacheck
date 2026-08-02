import { PDFDocument, type PDFFont, type PDFImage, type PDFPage, StandardFonts, rgb } from "pdf-lib";
import type { Prisma, ProposalProfile, ProposalStatus } from "@prisma/client";

import { formatCurrencyBRL, formatDate } from "@/lib/format";
import {
  formatPublicBiddingDisplay,
  resolvePublicBiddingIdentityFromAnalysis
} from "@/server/domain/bidding/resolve-bidding-identity";
import { prisma } from "@/server/infra/database/db";
import { AppError } from "@/server/errors/app-error";
import { logger } from "@/server/infra/logging/logger";
import { resolveBusinessProfileSnapshotByCnpj } from "@/server/services/account/user-business-profile-service";
import { isValidProposalItem } from "@/server/services/proposal-item-validation";

const proposalLogger = logger.child({ scope: "proposal-assistant" });

export type ProposalMetadata = {
  orgao: string;
  orgaoCnpj: string | null;
  modalidade: string;
  numeroContratacao: string | null;
  numeroControlePncp: string | null;
  objeto: string;
  itens: ProposalItemInput[];
  quantidade: number | null;
  unidade: string | null;
  valorEstimado: number | null;
  dataSessao: string | null;
  local: string | null;
  criterioJulgamento: string | null;
  fonte: "pncp_estruturado" | "banco_dados" | "item_estruturado" | "edital_extraido" | "fallback";
};

export function resolveProposalMetadata(opportunity: {
  agency?: string | null;
  buyerCnpj?: string | null;
  pncpControlNumber?: string | null;
  publicBiddingModality?: string | null;
  publicBiddingType?: string | null;
  editalNumber?: string | null;
  caseName?: string | null;
  opportunityAssessment?: {
    procurementObject?: string | null;
    estimatedTotalValueCents?: number | null;
  } | null;
  sessionDate?: string | Date | null;
  location?: string | null;
  pncpBuyerUnit?: string | null;
  pncpDisputeMode?: string | null;
  sourceReferences?: unknown;
}, items: Array<{
  description?: string | null;
  quantity?: number | null;
  unit?: string | null;
  estimatedUnitValue?: number | null;
  estimatedTotalValue?: number | null;
}>): ProposalMetadata {
  const identity = resolvePublicBiddingIdentityFromAnalysis(opportunity);

  const orgao = opportunity.agency?.trim() || "Não identificado na fonte oficial";
  const orgaoCnpj = null;
  const modalidade = identity.publicBiddingType || identity.publicBiddingModality || opportunity.publicBiddingModality || "Não identificado na fonte oficial";
  const numeroContratacao = identity.publicBiddingLabel || opportunity.editalNumber || null;
  const numeroControlePncp = identity.pncpControlNumber || opportunity.pncpControlNumber || null;
  const objeto = opportunity.opportunityAssessment?.procurementObject || opportunity.caseName || "Não identificado na fonte oficial";
  const valorEstimado = opportunity.opportunityAssessment?.estimatedTotalValueCents != null
    ? opportunity.opportunityAssessment.estimatedTotalValueCents / 100
    : null;
  const dataSessao = opportunity.sessionDate
    ? (typeof opportunity.sessionDate === "string" ? opportunity.sessionDate : opportunity.sessionDate.toISOString())
    : null;
  const local = opportunity.location || null;
  const criterioJulgamento = identity.disputeMode || null;

  const mappedItems: ProposalItemInput[] = items
    .filter(item => item.description && item.description.trim().length > 0)
    .map((item, index) => ({
      sourceItemId: null,
      itemNumber: String(index + 1),
      description: item.description || "",
      originalDescription: item.description || "",
      unit: item.unit || undefined,
      quantity: item.quantity ?? 1,
      unitPrice: 0,
      totalPrice: 0,
      isService: false,
    }));

  const hasPncpIdentity = Boolean(
    opportunity.pncpControlNumber || identity.pncpControlNumber || identity.publicBiddingLabel
  );
  const fonte: ProposalMetadata["fonte"] = hasPncpIdentity
    ? "pncp_estruturado"
    : items.length > 0
      ? "item_estruturado"
      : "edital_extraido";

  return {
    orgao,
    orgaoCnpj,
    modalidade,
    numeroContratacao,
    numeroControlePncp,
    objeto,
    itens: mappedItems,
    quantidade: items.length > 0 ? items.reduce((sum, i) => sum + (i.quantity ?? 0), 0) : null,
    unidade: items[0]?.unit || null,
    valorEstimado,
    dataSessao,
    local,
    criterioJulgamento,
    fonte,
  };
}

export type ProposalProfileInput = {
  legalName: string;
  cnpj: string;
  address: string;
  phone: string;
  email: string;
  responsibleName: string;
  stateRegistration?: string | null;
  responsibleCpf?: string | null;
  responsibleRg?: string | null;
  responsibleRole?: string | null;
  bankDetails?: string;
  bankName?: string | null;
  bankCode?: string | null;
  bankAgency?: string | null;
  bankAccount?: string | null;
  pixKey?: string | null;
  simplesNational?: boolean | null;
  icmsHighlight?: boolean | null;
  defaultValidity: string;
  defaultDeliveryDeadline: string;
  defaultWarranty: string;
  defaultPaymentTerms: string;
  logoUrl?: string;
};

export type ProposalItemInput = {
  sourceItemId?: string | null;
  itemNumber?: string;
  description: string;
  originalDescription?: string | null;
  unit?: string;
  quantity: number;
  brand?: string;
  model?: string;
  unitPrice: number;
  totalPrice: number;
  technicalNotes?: string;
  technicalComplement?: string;
  isService?: boolean;
};

export type ProposalSaveInput = {
  proposalId?: string | null;
  variantName?: string | null;
  strategyNotes?: string | null;
  editalCompatibilityMode?: boolean;
  template?: "COMPLETE";
  proposalDate?: string | null;
  biddingIdentityLabel?: string | null;
  biddingModality?: string | null;
  buyingUnit?: string | null;
  location?: string | null;
  pncpControlNumber?: string | null;
  administrativeProcess?: string | null;
  proposalDeadline?: string | null;
  disputeMode?: string | null;
  priceRegistration?: boolean | null;
  estimatedValue?: number | null;
  freight?: string | null;
  deliveryLocation?: string | null;
  contractContact?: string | null;
  customDeclarations?: string[];
  simplesNational?: boolean | null;
  icmsHighlight?: boolean | null;
  validity: string;
  deliveryDeadline: string;
  warranty: string;
  paymentTerms: string;
  observations?: string;
  items: ProposalItemInput[];
};

const proposalInclude = {
  items: {
    orderBy: [{ itemNumber: "asc" as const }, { createdAt: "asc" as const }]
  }
};

type ProposalSourceItem = {
  id: string;
  source?: "portal" | "pncp" | "assessment";
  itemNumber: string | null;
  description: string;
  unit: string | null;
  quantity: number | null;
  referenceUnitPriceCents: number | null;
  referenceTotalPriceCents: number | null;
  catser?: string | null;
};

type ProposalItemImportDiagnostics = {
  sourceUsed: "PNCP estruturado" | "planilha/anexo estruturado" | "tabela PDF" | "fallback" | "nenhuma";
  candidatesFound: number;
  accepted: number;
  rejected: number;
  rejectionReasons: Record<string, number>;
  message?: string;
};

export async function getProposalWorkspace(userId: string, opportunityId: string) {
  const [profile, opportunity, latestProposal] = await Promise.all([
    prisma.proposalProfile.findUnique({ where: { userId } }),
    prisma.analysis.findFirst({
      where: { id: opportunityId, userId, kind: "OPPORTUNITY_SCOUT" },
      include: {
        editalItems: { orderBy: [{ itemNumber: "asc" }, { createdAt: "asc" }] },
        opportunityAssessment: true
      }
    }),
    prisma.proposal.findFirst({
      where: { userId, opportunityId },
      include: proposalInclude,
      orderBy: { updatedAt: "desc" }
    })
  ]);

  if (!opportunity) {
    throw new AppError({
      message: "Oportunidade não encontrada para geração de proposta.",
      code: "PROPOSAL_OPPORTUNITY_NOT_FOUND",
      statusCode: 404
    });
  }

  proposalLogger.info("[proposal-assistant] Loading opportunity", {
    opportunityId: opportunity.id
  });
  proposalLogger.info("[proposal-assistant] Source: PNCP", {
    opportunityId: opportunity.id,
    pncpControlNumber: opportunity.pncpControlNumber
  });

  const publicIdentity = resolvePublicBiddingIdentityFromAnalysis(opportunity);
  if (publicIdentity.publicBiddingLabel) {
    proposalLogger.info("[proposal-assistant] PNCP identity resolved: " + publicIdentity.publicBiddingLabel, {
      opportunityId: opportunity.id
    });
  } else {
    proposalLogger.info("[proposal-assistant] Public bidding number not found; using PNCP control number as reference only", {
      opportunityId: opportunity.id,
      pncpControlNumber: publicIdentity.pncpControlNumber
    });
  }
  proposalLogger.info("[proposal-assistant] PNCP modality: " + (publicIdentity.publicBiddingType ?? publicIdentity.publicBiddingModality ?? "não identificada"), {
    opportunityId: opportunity.id
  });
  proposalLogger.info("[proposal-assistant] PNCP control number: " + (publicIdentity.pncpControlNumber ?? "não informado"), {
    opportunityId: opportunity.id
  });

  const normalizedPortalItems = await findNormalizedPncpItemsForAnalysis(opportunity.sourceReferences, opportunity.pncpControlNumber);
  const isPncpOpportunity = Boolean(publicIdentity.pncpControlNumber ?? opportunity.pncpControlNumber);
  const sourceSelection =
    normalizedPortalItems.length > 0
      ? {
          sourceUsed: "PNCP estruturado" as const,
          items: normalizedPortalItems
        }
      : isPncpOpportunity
        ? {
            sourceUsed: "nenhuma" as const,
            items: []
          }
      : opportunity.editalItems.length > 0
        ? {
            sourceUsed: "planilha/anexo estruturado" as const,
            items: opportunity.editalItems.map((item) => ({ ...item, source: "pncp" as const }))
          }
        : {
            sourceUsed: "fallback" as const,
            items: normalizeAssessmentItems(opportunity.opportunityAssessment?.itemsSnapshot)
          };
  proposalLogger.info("[proposal-assistant] PNCP items found: " + normalizedPortalItems.length, {
    opportunityId: opportunity.id
  });
  if (normalizedPortalItems.length > 0) {
    proposalLogger.info("[proposal-assistant] Using PNCP structured items", {
      opportunityId: opportunity.id
    });
  }
  const { items: sourceItems, diagnostics: itemImportDiagnostics } = validateProposalSourceItems({
    opportunityId: opportunity.id,
    sourceUsed: sourceSelection.sourceUsed,
    items: sourceSelection.items
  });
  const suggestions = await getProposalSuggestions(userId, opportunity.id, sourceItems);

  return { profile, opportunity, proposal: latestProposal, sourceItems, suggestions, itemImportDiagnostics };
}

async function findNormalizedPncpItemsForAnalysis(
  sourceReferences: Prisma.JsonValue | null | undefined,
  pncpControlNumber?: string | null
): Promise<ProposalSourceItem[]> {
  const control = pncpControlNumber || extractPncpControlFromSourceReferences(sourceReferences);
  if (!control) {
    return [];
  }

  const items = await prisma.radarOpportunityItem.findMany({
    where: {
      opportunityId: control,
      source: { in: ["PNCP", "PORTAL"] }
    },
    orderBy: [{ itemNumber: "asc" }, { createdAt: "asc" }],
    take: 200
  });

  return items.map((item, index) => ({
    id: `radar:${item.id}`,
    source: "pncp",
    itemNumber: item.itemNumber ?? String(index + 1),
    description: item.description,
    unit: item.unit,
    quantity: item.quantity,
    referenceUnitPriceCents:
      typeof item.estimatedUnitValue === "number" ? Math.round(item.estimatedUnitValue * 100) : null,
    referenceTotalPriceCents:
      typeof item.estimatedTotalValue === "number" ? Math.round(item.estimatedTotalValue * 100) : null,
    catser: null
  }));
}

function extractPncpControlFromSourceReferences(sourceReferences: Prisma.JsonValue | null | undefined) {
  if (!Array.isArray(sourceReferences)) {
    return null;
  }

  for (const entry of sourceReferences) {
    const record = asRecord(entry);
    if (!record) continue;
    const normalized = asRecord(record.pncp_normalized);
    const procurementId = normalized ? readString(normalized, ["procurementId"]) : null;
    if (procurementId) return procurementId;
    const url = readString(record, ["url", "pageUrl"]);
    const match = url?.match(/(\d{14}-\d+-\d+\/\d{4})/);
    if (match?.[1]) return match[1];
  }

  return null;
}

function normalizeAssessmentItems(snapshot: Prisma.JsonValue | null | undefined): ProposalSourceItem[] {
  const rows = Array.isArray(snapshot) ? snapshot : [];

  const items: Array<ProposalSourceItem | null> = rows.map((entry, index) => {
    const record = asRecord(entry);
    if (!record) return null;

    const description = readString(record, ["description", "itemDescription", "descricao", "objeto"]);
    if (!description) return null;

    const itemNumber =
      readString(record, ["itemNumber", "itemCode", "numeroItem"]) ??
      readItemNumberFromLabel(readString(record, ["itemLabel"]));
    const quantity = readNumber(record, ["quantity", "quantidade", "qtd"]);
    const referenceUnitPriceCents =
      readCents(record, ["referenceUnitPriceCents"]) ??
      readMoneyAsCents(record, ["estimatedUnitValue", "valorUnitarioEstimado", "unitPrice", "precoUnitario"]);
    const referenceTotalPriceCents =
      readCents(record, ["referenceTotalPriceCents"]) ??
      readMoneyAsCents(record, ["estimatedTotalValue", "valorTotal", "totalPrice", "valorTotalEstimado"]);
    const itemKind = readString(record, ["itemKind", "materialOuServicoNome", "tipo", "type"]);
    const isService = itemKind ? /servi[cç]o/i.test(itemKind) : false;

    return {
      id: readString(record, ["id"]) ?? `assessment-item-${index + 1}`,
      source: "assessment",
      itemNumber: itemNumber ?? String(index + 1),
      description,
      unit: readString(record, ["unit", "unidadeMedida", "unidade"]),
      quantity,
      referenceUnitPriceCents,
      referenceTotalPriceCents,
      catser: isService ? "SERVICO" : null
    };
  });

  return items.filter((item): item is ProposalSourceItem => Boolean(item));
}

function validateProposalSourceItems(input: {
  opportunityId: string;
  sourceUsed: ProposalItemImportDiagnostics["sourceUsed"];
  items: ProposalSourceItem[];
}): { items: ProposalSourceItem[]; diagnostics: ProposalItemImportDiagnostics } {
  const rejectionReasons: Record<string, number> = {};
  const accepted: ProposalSourceItem[] = [];

  for (const item of input.items) {
    const validation = isValidProposalItem({
      itemNumber: item.itemNumber,
      description: item.description,
      unit: item.unit,
      quantity: item.quantity,
      referenceUnitPriceCents: item.referenceUnitPriceCents,
      referenceTotalPriceCents: item.referenceTotalPriceCents,
      source: item.source,
      inItemTable: item.source === "portal" || item.source === "pncp"
    });

    if (validation.valid) {
      accepted.push(item);
      continue;
    }

    rejectionReasons[validation.reason] = (rejectionReasons[validation.reason] ?? 0) + 1;
    proposalLogger.warn("Proposal source item rejected.", {
      opportunityId: input.opportunityId,
      sourceUsed: input.sourceUsed,
      itemNumber: item.itemNumber,
      reason: validation.reason,
      confidence: validation.confidence,
      descriptionPreview: item.description.slice(0, 140)
    });
  }

  const diagnostics: ProposalItemImportDiagnostics = {
    sourceUsed: input.items.length > 0 ? input.sourceUsed : "nenhuma",
    candidatesFound: input.items.length,
    accepted: accepted.length,
    rejected: input.items.length - accepted.length,
    rejectionReasons
  };

  if (accepted.length === 0 && input.items.length > 0) {
    diagnostics.message =
      "Não foi possível importar os itens da proposta automaticamente. Os dados encontrados parecem pertencer a cláusulas do edital, não à tabela de itens. Revise os anexos ou importe uma planilha.";
  }

  proposalLogger.info("Proposal item import validation completed.", {
    opportunityId: input.opportunityId,
    ...diagnostics
  });

  return { items: accepted, diagnostics };
}

export async function upsertProposalProfile(userId: string, input: ProposalProfileInput) {
  return prisma.proposalProfile.upsert({
    where: { userId },
    create: { userId, ...normalizeProfileInput(input) },
    update: normalizeProfileInput(input)
  });
}

export async function saveProposalDraft(
  userId: string,
  opportunityId: string,
  input: ProposalSaveInput,
  status: ProposalStatus = "DRAFT"
) {
  await assertOpportunity(userId, opportunityId);
  const validItems = validateProposalSaveItems(input.items, opportunityId);
  const totalValue = validItems.reduce((sum, item) => sum + normalizeMoney(item.totalPrice), 0);
  const proposalNumber = input.proposalId ? undefined : await generateProposalNumber(userId, new Date());

  if (input.proposalId) {
    await assertProposal(userId, opportunityId, input.proposalId);
  }

  return prisma.$transaction(async (tx) => {
    const proposal = input.proposalId
      ? await tx.proposal.update({
          where: { id: input.proposalId },
          data: {
            status,
            variantName: input.variantName || null,
            strategyNotes: input.strategyNotes || null,
            editalCompatibilityMode: Boolean(input.editalCompatibilityMode),
            ...normalizeProposalTemplateInput(input),
            validity: input.validity,
            deliveryDeadline: input.deliveryDeadline,
            warranty: input.warranty,
            paymentTerms: input.paymentTerms,
            observations: input.observations || null,
            totalValue
          }
        })
      : await tx.proposal.create({
          data: {
            opportunityId,
            userId,
            proposalNumber: proposalNumber ?? (await generateProposalNumber(userId, new Date())),
            status,
            variantName: input.variantName || null,
            strategyNotes: input.strategyNotes || null,
            editalCompatibilityMode: Boolean(input.editalCompatibilityMode),
            ...normalizeProposalTemplateInput(input),
            validity: input.validity,
            deliveryDeadline: input.deliveryDeadline,
            warranty: input.warranty,
            paymentTerms: input.paymentTerms,
            observations: input.observations || null,
            totalValue
          }
        });

    await tx.proposalItem.deleteMany({ where: { proposalId: proposal.id } });

    if (validItems.length > 0) {
      await tx.proposalItem.createMany({
        data: validItems.map((item, index) => {
          const totalPrice = normalizeMoney(item.totalPrice || item.quantity * item.unitPrice);
          return {
            proposalId: proposal.id,
            sourceItemId: item.sourceItemId?.startsWith("radar:") ? null : item.sourceItemId || null,
            itemNumber: item.itemNumber || String(index + 1),
            description: item.description,
            originalDescription: item.originalDescription || item.description,
            unit: item.unit || null,
            quantity: item.quantity,
            brand: item.brand || null,
            model: item.model || null,
            unitPrice: normalizeMoney(item.unitPrice),
            totalPrice,
            technicalNotes: item.technicalNotes || null,
            technicalComplement: item.technicalComplement || null,
            isService: Boolean(item.isService)
          };
        })
      });
    }

    return tx.proposal.findUniqueOrThrow({ where: { id: proposal.id }, include: proposalInclude });
  });
}

function validateProposalSaveItems(items: ProposalItemInput[], opportunityId: string) {
  const rejected: Array<{ itemNumber: string; reason: string }> = [];
  const valid = items.filter((item, index) => {
    const validation = isValidProposalItem({
      itemNumber: item.itemNumber || String(index + 1),
      description: item.description || item.originalDescription,
      unit: item.unit,
      quantity: item.quantity,
      referenceUnitPriceCents: item.unitPrice,
      referenceTotalPriceCents: item.totalPrice,
      inItemTable: true
    });
    if (!validation.valid) {
      rejected.push({ itemNumber: item.itemNumber || String(index + 1), reason: validation.reason });
      return false;
    }
    return true;
  });

  if (rejected.length > 0) {
    proposalLogger.warn("Proposal save rejected invalid items.", {
      opportunityId,
      candidatesFound: items.length,
      accepted: valid.length,
      rejected: rejected.length,
      rejectionReasons: rejected.reduce(
        (accumulator, item) => {
          accumulator[item.reason] = (accumulator[item.reason] ?? 0) + 1;
          return accumulator;
        },
        {} as Record<string, number>
      )
    });
  }

  return valid;
}

export async function duplicateProposalDraft(input: {
  userId: string;
  opportunityId: string;
  baseProposalId?: string | null;
  variantName: string;
  strategyNotes?: string | null;
  draft: ProposalSaveInput;
}) {
  await assertOpportunity(input.userId, input.opportunityId);
  if (input.baseProposalId) {
    await assertProposal(input.userId, input.opportunityId, input.baseProposalId);
  }

  const duplicated = await saveProposalDraft(input.userId, input.opportunityId, {
    ...input.draft,
    proposalId: null,
    variantName: input.variantName,
    strategyNotes: input.strategyNotes ?? input.draft.strategyNotes,
    editalCompatibilityMode: input.draft.editalCompatibilityMode
  });

  return prisma.proposal.update({
    where: { id: duplicated.id },
    data: { baseProposalId: input.baseProposalId || input.draft.proposalId || null, status: "DRAFT" },
    include: proposalInclude
  });
}

// createFreeProposal, getFreeProposalWorkspace, importOpportunityDataToProposal
// DISABLED until Proposal model supports type field and nullable opportunityId.
// These functions reference schema fields not yet deployed to production.

export async function generateProposalPdf(userId: string, opportunityId: string, input: ProposalSaveInput) {
  const [profile, workspace] = await Promise.all([
    prisma.proposalProfile.findUnique({ where: { userId } }),
    getProposalWorkspace(userId, opportunityId)
  ]);
  const validation = validateProposalForGeneration(profile, input);

  if (!validation.isValid) {
    throw new AppError({
      message: "A proposta ainda não pode ser gerada.",
      code: "PROPOSAL_VALIDATION_FAILED",
      statusCode: 400,
      details: validation
    });
  }

  const proposal = await saveProposalDraft(userId, opportunityId, input, "GENERATED");
  const pdfBytes = await renderProposalPdf({ profile: profile!, proposal, opportunity: workspace.opportunity });
  const pdfUrl = `data:application/pdf;base64,${Buffer.from(pdfBytes).toString("base64")}`;

  return prisma.proposal.update({
    where: { id: proposal.id },
    data: { status: "GENERATED", pdfUrl },
    include: proposalInclude
  });
}

export async function getProposalDownload(userId: string, proposalId: string) {
  return prisma.proposal.findFirst({
    where: { id: proposalId, userId, pdfUrl: { not: null } },
    select: { proposalNumber: true, pdfUrl: true }
  });
}

export async function getProposalSuggestions(userId: string, opportunityId: string, items: Array<{ id: string; description: string }>) {
  const descriptionFilters = items
    .flatMap((item) => buildDescriptionTerms(item.description).map((term) => ({ description: { contains: term, mode: "insensitive" as const } })))
    .slice(0, 20);
  const previousItems = descriptionFilters.length > 0
    ? await prisma.proposalItem.findMany({
        where: {
          proposal: { userId, opportunityId: { not: opportunityId } },
          OR: descriptionFilters
        },
        include: { proposal: { select: { proposalNumber: true, validity: true, warranty: true, paymentTerms: true, deliveryDeadline: true, updatedAt: true } } },
        orderBy: { updatedAt: "desc" },
        take: 30
      })
    : [];
  const latestProposal = await prisma.proposal.findFirst({
    where: { userId },
    orderBy: { updatedAt: "desc" },
    select: { validity: true, warranty: true, paymentTerms: true, deliveryDeadline: true }
  });

  const itemSuggestions = items
    .map((item) => {
      const terms = buildDescriptionTerms(item.description);
      const match = previousItems.find((candidate) => terms.some((term) => candidate.description.toLowerCase().includes(term.toLowerCase())));
      if (!match) return null;
      return {
        sourceItemId: item.id,
        proposalNumber: match.proposal.proposalNumber,
        brand: match.brand,
        model: match.model,
        unitPrice: match.unitPrice,
        description: match.description
      };
    })
    .filter(Boolean);

  return { itemSuggestions, lastConditions: latestProposal };
}

function validateProposalForGeneration(profile: ProposalProfile | null, input: ProposalSaveInput) {
  const issues = {
    bidding: [] as string[],
    company: [] as string[],
    items: [] as string[],
    conditions: [] as string[],
    values: [] as string[]
  };

  if (!input.biddingModality?.trim()) issues.bidding.push("Informe a modalidade da licitação.");
  if (!input.buyingUnit?.trim() && !input.location?.trim()) issues.bidding.push("Informe o órgão/unidade compradora.");
  if (input.items.length === 0) issues.items.push("Adicione ao menos um item à proposta.");

  if (!profile) issues.company.push("Cadastre os dados da empresa.");
  if (!profile?.legalName?.trim()) issues.company.push("Informe a razão social da empresa.");
  if (!profile?.cnpj?.trim()) issues.company.push("Informe o CNPJ da empresa.");

  input.items.forEach((item, index) => {
    const label = item.itemNumber || String(index + 1);
    if (!item.description?.trim()) issues.items.push(`O item ${label} está sem descrição.`);
    if (!Number.isFinite(item.quantity) || item.quantity <= 0) issues.items.push(`O item ${label} está sem quantidade válida.`);
    if (!Number.isFinite(item.unitPrice) || item.unitPrice <= 0) issues.items.push(`O item ${label} está sem preço unitário.`);
  });

  if (!input.validity?.trim()) issues.conditions.push("Informe a validade da proposta.");
  if (!input.deliveryDeadline?.trim()) issues.conditions.push("Informe o prazo de entrega.");
  if (!input.warranty?.trim()) issues.conditions.push("Informe a garantia.");
  if (!input.paymentTerms?.trim()) issues.conditions.push("Informe as condições de pagamento.");

  const total = input.items.reduce((sum, item) => sum + normalizeMoney(item.totalPrice || item.quantity * item.unitPrice), 0);
  if (total <= 0) issues.values.push("O valor total da proposta deve ser maior que zero.");

  return { isValid: Object.values(issues).every((group) => group.length === 0), issues };
}

function normalizeProfileInput(input: ProposalProfileInput) {
  return {
    legalName: input.legalName,
    cnpj: input.cnpj,
    address: input.address,
    phone: input.phone,
    email: input.email,
    responsibleName: input.responsibleName,
    stateRegistration: input.stateRegistration || null,
    responsibleCpf: input.responsibleCpf || null,
    responsibleRg: input.responsibleRg || null,
    responsibleRole: input.responsibleRole || null,
    bankDetails: input.bankDetails || null,
    bankName: input.bankName || null,
    bankCode: input.bankCode || null,
    bankAgency: input.bankAgency || null,
    bankAccount: input.bankAccount || null,
    pixKey: input.pixKey || null,
    simplesNational: input.simplesNational ?? null,
    icmsHighlight: input.icmsHighlight ?? null,
    defaultValidity: input.defaultValidity,
    defaultDeliveryDeadline: input.defaultDeliveryDeadline,
    defaultWarranty: input.defaultWarranty,
    defaultPaymentTerms: input.defaultPaymentTerms,
    logoUrl: input.logoUrl || null
  };
}

function parseOptionalProposalDate(value: string | null | undefined) {
  if (!value?.trim()) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function normalizeProposalTemplateInput(input: ProposalSaveInput) {
  return {
    template: "COMPLETE",
    proposalDate: parseOptionalProposalDate(input.proposalDate) ?? new Date(),
    biddingIdentityLabel: input.biddingIdentityLabel || null,
    biddingModality: input.biddingModality || null,
    buyingUnit: input.buyingUnit || null,
    location: input.location || null,
    pncpControlNumber: input.pncpControlNumber || null,
    administrativeProcess: input.administrativeProcess || null,
    proposalDeadline: parseOptionalProposalDate(input.proposalDeadline),
    disputeMode: input.disputeMode || null,
    priceRegistration: input.priceRegistration ?? null,
    estimatedValue: input.estimatedValue ?? null,
    freight: input.freight || null,
    deliveryLocation: input.deliveryLocation || null,
    contractContact: input.contractContact || null,
    customDeclarations: (input.customDeclarations ?? []).filter((item) => item.trim().length > 0),
    simplesNational: input.simplesNational ?? null,
    icmsHighlight: input.icmsHighlight ?? null
  };
}

async function assertOpportunity(userId: string, opportunityId: string) {
  const opportunity = await prisma.analysis.findFirst({ where: { id: opportunityId, userId, kind: "OPPORTUNITY_SCOUT" }, select: { id: true } });
  if (!opportunity) {
    throw new AppError({ message: "Oportunidade não encontrada para salvar a proposta.", code: "PROPOSAL_OPPORTUNITY_NOT_FOUND", statusCode: 404 });
  }
}

async function assertProposal(userId: string, opportunityId: string, proposalId: string) {
  const proposal = await prisma.proposal.findFirst({ where: { id: proposalId, userId, opportunityId }, select: { id: true } });
  if (!proposal) {
    throw new AppError({ message: "Proposta não encontrada para atualização.", code: "PROPOSAL_NOT_FOUND", statusCode: 404 });
  }
}

async function generateProposalNumber(userId: string, date: Date) {
  const year = date.getFullYear();
  const count = await prisma.proposal.count({ where: { userId, proposalNumber: { startsWith: `LC-${year}-` } } });
  return `LC-${year}-${String(count + 1).padStart(4, "0")}`;
}

function normalizeMoney(value: number) {
  return Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function readString(record: Record<string, unknown>, keys: string[]) {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "string" && value.trim()) return value.trim();
    if (typeof value === "number" && Number.isFinite(value)) return String(value);
  }
  return null;
}

function readNumber(record: Record<string, unknown>, keys: string[]) {
  for (const key of keys) {
    const value = parseNumberLike(record[key]);
    if (value != null) return value;
  }
  return null;
}

function readCents(record: Record<string, unknown>, keys: string[]) {
  for (const key of keys) {
    const value = parseNumberLike(record[key]);
    if (value != null) return Math.max(0, Math.round(value));
  }
  return null;
}

function readMoneyAsCents(record: Record<string, unknown>, keys: string[]) {
  for (const key of keys) {
    const value = parseNumberLike(record[key]);
    if (value != null) return Math.max(0, Math.round(value * 100));
  }
  return null;
}

function parseNumberLike(value: unknown) {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value !== "string" || !value.trim()) return null;

  const compact = value.replace(/[^\d,.-]/g, "");
  if (!compact) return null;
  const lastComma = compact.lastIndexOf(",");
  const lastDot = compact.lastIndexOf(".");
  const decimalIndex = Math.max(lastComma, lastDot);
  const normalized =
    decimalIndex >= 0
      ? `${compact.slice(0, decimalIndex).replace(/[^\d-]/g, "")}.${compact.slice(decimalIndex + 1).replace(/[^\d]/g, "")}`
      : compact.replace(/[^\d-]/g, "");
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

function readItemNumberFromLabel(label: string | null) {
  const match = label?.match(/\d+/);
  return match?.[0] ?? null;
}

function buildDescriptionTerms(description: string) {
  return description
    .split(/\s+/)
    .map((word) => word.replace(/[^\p{L}\p{N}]/gu, ""))
    .filter((word) => word.length >= 5)
    .slice(0, 4);
}

type PdfInput = {
  profile: ProposalProfile;
  proposal: Prisma.ProposalGetPayload<{ include: typeof proposalInclude }>;
  opportunity: Awaited<ReturnType<typeof getProposalWorkspace>>["opportunity"];
};

async function renderProposalPdf({ profile, proposal, opportunity }: PdfInput) {
  return renderCompleteProposalPdf({ profile, proposal, opportunity });
}

async function renderCompleteProposalPdf({ profile, proposal, opportunity }: PdfInput) {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`Proposta ${proposal.proposalNumber}`);
  pdf.setSubject(`LicitaCheck - proposta completa`);
  pdf.setProducer("LicitaCheck");
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const logo = await loadProfileLogo(pdf, profile.logoUrl);
  const signerLocation = await resolveProposalSignerLocation(profile);
  const compactLayout = proposal.items.length <= 1;
  let page = pdf.addPage([595.28, 841.89]);
  const margin = 38;
  const width = page.getWidth();
  let y = 792;

  const drawText = (text: string, x: number, currentY: number, size = 9, font = regular, color = rgb(0.08, 0.11, 0.18)) => {
    page.drawText(safePdfText(text), { x, y: currentY, size, font, color });
  };
  const drawWrapped = (text: string, x: number, currentY: number, maxWidth: number, size = 9, font = regular) => {
    for (const line of wrapText(safePdfText(text || "-"), maxWidth, size, font)) {
      drawText(line, x, currentY, size, font);
      currentY -= size + 4;
    }
    return currentY;
  };
  const addPage = () => {
    page = pdf.addPage([595.28, 841.89]);
    drawCompleteHeader(page, profile, proposal, margin, bold, regular, logo);
    y = compactLayout ? 660 : 654;
  };
  const ensureSpace = (space: number) => {
    if (y <= space) addPage();
  };
  const section = (title: string) => {
    ensureSpace(compactLayout ? 78 : 110);
    page.drawRectangle({ x: margin, y: y - 7, width: width - margin * 2, height: 20, color: rgb(0.92, 0.95, 0.99) });
    drawText(title.toUpperCase(), margin + 8, y - 1, 9, bold, rgb(0.04, 0.07, 0.12));
    y -= compactLayout ? 24 : 28;
  };
  const line = (label: string, value: unknown, options?: { bold?: boolean }) => {
    const text = normalizePdfValue(value);
    if (!text) return;
    y = drawWrapped(`${label}: ${text}`, margin, y, width - margin * 2, 9, options?.bold ? bold : regular);
  };

  drawCompleteHeader(page, profile, proposal, margin, bold, regular, logo);
  y = compactLayout ? 660 : 654;

  section("Dados da licitação");
  const publicIdentity = resolvePublicBiddingIdentityFromAnalysis(opportunity);
  line("Licitação", proposal.biddingIdentityLabel || formatPublicBiddingDisplay(publicIdentity), { bold: true });
  line("Modalidade", proposal.biddingModality || publicIdentity.publicBiddingType || publicIdentity.publicBiddingModality);
  line("Órgão comprador", opportunity.agency);
  line("Unidade compradora", proposal.buyingUnit);
  line("Local", proposal.location);
  line("Objeto", opportunity.opportunityAssessment?.procurementObject ?? opportunity.caseName);
  line("Processo administrativo", proposal.administrativeProcess);
  y -= compactLayout ? 4 : 8;

  section("Itens e valores");
  const columns = [margin, 64, 248, 310, 366, 402, 442, 498];
  drawCompleteTableHeader(page, columns, y, bold);
  y -= compactLayout ? 20 : 24;
  for (const item of proposal.items) {
    const description = proposal.editalCompatibilityMode ? item.originalDescription || item.description : item.description;
    const descText = [description, item.technicalComplement ? `Complemento: ${item.technicalComplement}` : ""].filter(Boolean).join(" ");
    const itemFontSize = compactLayout ? 6.8 : 7.2;
    const descLines = wrapText(descText, 178, itemFontSize, regular).slice(0, compactLayout ? 5 : 6);
    const rowHeight = Math.max(compactLayout ? 32 : 38, descLines.length * (compactLayout ? 8 : 9) + 14);
    if (y - rowHeight <= 86) {
      addPage();
      drawCompleteTableHeader(page, columns, y, bold);
      y -= compactLayout ? 20 : 24;
    }
    page.drawRectangle({ x: margin, y: y - rowHeight + 10, width: width - margin * 2, height: rowHeight, borderColor: rgb(0.82, 0.86, 0.92), borderWidth: 0.5 });
    drawText(item.itemNumber ?? "-", columns[0] + 3, y, itemFontSize);
    let descY = y;
    descLines.forEach((descLine) => {
      drawText(descLine, columns[1] + 3, descY, itemFontSize);
      descY -= compactLayout ? 8 : 9;
    });
    drawText(item.brand ?? "-", columns[2] + 3, y, itemFontSize);
    drawText(item.model ?? "-", columns[3] + 3, y, itemFontSize);
    drawText(item.unit ?? "-", columns[4] + 3, y, itemFontSize);
    drawText(String(item.quantity).replace(".", ","), columns[5] + 3, y, itemFontSize);
    drawText(formatCurrencyBRL(item.unitPrice), columns[6] + 3, y, itemFontSize);
    drawText(formatCurrencyBRL(item.totalPrice), columns[7] + 3, y, itemFontSize);
    y -= rowHeight + (compactLayout ? 4 : 7);
  }
  ensureSpace(compactLayout ? 82 : 120);
  page.drawRectangle({ x: width - 238, y: y - 28, width: 200, height: 30, color: rgb(0.04, 0.07, 0.12) });
  drawText(`VALOR GLOBAL: ${formatCurrencyBRL(proposal.totalValue)}`, width - 228, y - 17, 10, bold, rgb(1, 1, 1));
  y -= compactLayout ? 42 : 56;

  section("Condições comerciais");
  line("Validade da proposta", proposal.validity || "Conforme edital ou 60 dias");
  line("Prazo de entrega", proposal.deliveryDeadline || "Conforme edital");
  line("Prazo de pagamento", proposal.paymentTerms || "Conforme edital");
  line("Garantia", proposal.warranty || "Conforme edital e legislação aplicável");
  line("Frete", proposal.freight);
  line("Local de entrega/execução", proposal.deliveryLocation);
  line("Contato para assinatura/contrato", proposal.contractContact);
  line("Observações", proposal.observations);
  y -= 8;

  const bankRows = ([
    ["Banco", profile.bankName],
    ["Código do banco", profile.bankCode],
    ["Agência", profile.bankAgency],
    ["Conta corrente", profile.bankAccount],
    ["Chave Pix", profile.pixKey],
    ["Dados bancários", profile.bankDetails]
  ] as Array<[string, unknown]>).filter(([, value]) => normalizePdfValue(value));
  if (bankRows.length > 0) {
    section("Dados bancários");
    bankRows.forEach(([label, value]) => line(label, value));
    y -= 8;
  }

  section("Declarações");
  for (const declaration of readProposalDeclarations(proposal.customDeclarations)) {
    ensureSpace(compactLayout ? 48 : 78);
    y = drawWrapped(declaration, margin, y, width - margin * 2, compactLayout ? 8 : 8.5);
    y -= compactLayout ? 2 : 4;
  }

  y -= compactLayout ? 4 : 8;
  section("Dados do licitante");
  line("Razão social", profile.legalName, { bold: true });
  line("CNPJ", profile.cnpj);
  line("Inscrição estadual", profile.stateRegistration);
  line("Endereço", profile.address);
  line("E-mail", profile.email);
  line("Telefone", profile.phone);
  line("Representante legal", profile.responsibleName);
  line("CPF", profile.responsibleCpf);
  line("RG", profile.responsibleRg);
  line("Cargo/Função", profile.responsibleRole);
  line("Optante pelo Simples Nacional", formatNullableBoolean(proposal.simplesNational ?? profile.simplesNational));
  line("Destaque de ICMS nos documentos fiscais", formatNullableBoolean(proposal.icmsHighlight ?? profile.icmsHighlight));

  ensureSpace(compactLayout ? 160 : 190);
  const signatureDate = proposal.proposalDate ?? proposal.updatedAt;
  y -= compactLayout ? 12 : 20;
  y = drawWrapped(`${signerLocation ?? "Local"}, ${formatDateInWords(signatureDate)}.`, margin, y, width - margin * 2, 9);
  y -= compactLayout ? 28 : 34;
  page.drawLine({ start: { x: margin, y }, end: { x: margin + 240, y }, thickness: 0.8, color: rgb(0.25, 0.31, 0.39) });
  drawText(profile.responsibleName, margin, y - 16, 10, bold);
  drawText(profile.responsibleRole || "Responsável legal", margin, y - 30, 9);
  drawText(profile.legalName, margin, y - 44, 9);
  const docs = [profile.responsibleCpf ? `CPF ${profile.responsibleCpf}` : "", profile.responsibleRg ? `RG ${profile.responsibleRg}` : ""].filter(Boolean).join(" | ");
  if (docs) drawText(docs, margin, y - 58, 8.5);

  pdf.getPages().forEach((currentPage, index) => {
    drawFooter(currentPage, regular, profile, index + 1, margin);
  });

  return pdf.save();
}

function drawFooter(page: PDFPage, font: PDFFont, profile: ProposalProfile, pageNumber: number, margin: number) {
  const width = page.getWidth();
  page.drawLine({ start: { x: margin, y: 44 }, end: { x: width - margin, y: 44 }, thickness: 0.5, color: rgb(0.84, 0.88, 0.94) });
  page.drawText(safePdfText(`${profile.legalName} | ${profile.phone} | ${profile.email}`), { x: margin, y: 26, size: 8, font, color: rgb(0.39, 0.45, 0.55) });
  page.drawText(`Página ${pageNumber}`, { x: width - margin - 44, y: 26, size: 8, font, color: rgb(0.39, 0.45, 0.55) });
}

function drawCompleteHeader(
  page: PDFPage,
  profile: ProposalProfile,
  proposal: Prisma.ProposalGetPayload<{ include: typeof proposalInclude }>,
  margin: number,
  bold: PDFFont,
  regular: PDFFont,
  logo: PDFImage | null
) {
  const width = page.getWidth();
  page.drawRectangle({ x: 0, y: 754, width, height: 88, color: rgb(0.04, 0.07, 0.12) });
  const companyX = logo ? margin + 128 : margin;
  if (logo) {
    const dimensions = fitImage(logo, 108, 76);
    page.drawImage(logo, {
      x: margin,
      y: 760,
      width: dimensions.width,
      height: dimensions.height
    });
  }
  page.drawText(safePdfText(profile.legalName), { x: companyX, y: 812, size: 12, font: bold, color: rgb(1, 1, 1) });
  page.drawText(safePdfText(`${profile.cnpj} | ${profile.phone}`), { x: companyX, y: 794, size: 8.5, font: regular, color: rgb(0.82, 0.88, 0.96) });
  page.drawText(safePdfText(profile.email), { x: companyX, y: 778, size: 8.5, font: regular, color: rgb(0.82, 0.88, 0.96) });
  page.drawText("PROPOSTA COMERCIAL", { x: margin, y: 724, size: 18, font: bold, color: rgb(0.04, 0.07, 0.12) });
  page.drawText(safePdfText(`Nº ${proposal.proposalNumber}`), { x: margin, y: 704, size: 9.5, font: regular, color: rgb(0.16, 0.22, 0.32) });
  page.drawText(safePdfText(`Data: ${formatDate(proposal.proposalDate ?? proposal.updatedAt)}`), { x: margin, y: 690, size: 9.5, font: regular, color: rgb(0.16, 0.22, 0.32) });
}

function drawCompleteTableHeader(page: PDFPage, columns: number[], y: number, font: PDFFont) {
  page.drawRectangle({ x: 38, y: y - 8, width: 519.28, height: 22, color: rgb(0.04, 0.07, 0.12) });
  ["Item", "Descrição", "Marca", "Modelo", "Un.", "Qtd.", "Unit.", "Total"].forEach((label, index) => {
    page.drawText(label, { x: columns[index] + 3, y: y - 1, size: 6.8, font, color: rgb(1, 1, 1) });
  });
}

function normalizePdfValue(value: unknown) {
  if (value == null) return "";
  if (typeof value === "boolean") return value ? "Sim" : "Não";
  const normalized = String(value).replace(/\s+/g, " ").trim();
  return normalized && normalized !== "-" ? normalized : "";
}

function formatNullableBoolean(value: boolean | null | undefined) {
  if (value === true) return "Sim";
  if (value === false) return "Não";
  return null;
}

function readProposalDeclarations(value: Prisma.JsonValue | null) {
  if (Array.isArray(value)) {
    const custom = value.filter((item): item is string => typeof item === "string" && item.trim().length > 0);
    if (custom.length > 0) return custom;
  }

  return [
    "Declaro que serão atendidas todas as condições comerciais estabelecidas no edital, termo de referência e seus anexos.",
    "Declaro que nos preços propostos encontram-se incluídos todos os tributos, encargos sociais, trabalhistas, previdenciários, fiscais, comerciais e financeiros, taxas, seguros, frete até o destino e quaisquer outros custos que incidam direta ou indiretamente sobre o fornecimento do objeto.",
    "Declaro que esta proposta foi elaborada de forma independente.",
    "Declaro estar ciente e de acordo com todas as normas e condições da licitação.",
    "Declaro que a empresa cumpre as condições de habilitação exigidas no edital, quando aplicável.",
    "Declaro que a empresa não possui impedimentos para contratar com a Administração Pública, nos termos da legislação aplicável."
  ];
}

async function embedLogo(pdf: PDFDocument, dataUrl: string) {
  const [header, base64] = dataUrl.split(",");
  const bytes = Buffer.from(base64 ?? "", "base64");
  return header.includes("image/png") ? pdf.embedPng(bytes) : pdf.embedJpg(bytes);
}

async function loadProfileLogo(pdf: PDFDocument, logoUrl: string | null | undefined) {
  if (!logoUrl?.trim()) return null;
  try {
    return await embedLogo(pdf, logoUrl);
  } catch (error) {
    proposalLogger.warn("Failed to embed proposal logo.", {
      error
    });
    return null;
  }
}

function fitImage(image: PDFImage, maxWidth: number, maxHeight: number) {
  const scale = Math.min(maxWidth / image.width, maxHeight / image.height);
  return {
    width: image.width * scale,
    height: image.height * scale
  };
}

async function resolveProposalSignerLocation(profile: ProposalProfile) {
  const cnpj = profile.cnpj.replace(/\D/g, "");
  if (cnpj.length === 14) {
    const snapshot = await resolveBusinessProfileSnapshotByCnpj(cnpj).catch((error) => {
      proposalLogger.warn("Failed to resolve proposal signer city from CNPJ.", {
        cnpj,
        error
      });
      return null;
    });
    const location = [snapshot?.locationCity, snapshot?.locationUf].filter(Boolean).join("/");
    if (location) return location;
  }

  return extractCityUfFromAddress(profile.address);
}

function extractCityUfFromAddress(address: string | null | undefined) {
  const normalized = address?.replace(/\s+/g, " ").trim();
  if (!normalized) return null;
  const cityUf = normalized.match(/([A-Za-zÀ-ÿ\s.'-]{2,})\s*\/\s*([A-Z]{2})\b/);
  if (cityUf?.[1] && cityUf[2]) return `${cityUf[1].trim()}/${cityUf[2]}`;
  const trailingUf = normalized.match(/(?:-|,)\s*([A-Za-zÀ-ÿ\s.'-]{2,})\s*-\s*([A-Z]{2})\b/);
  if (trailingUf?.[1] && trailingUf[2]) return `${trailingUf[1].trim()}/${trailingUf[2]}`;
  return null;
}

function formatDateInWords(value: Date | string) {
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "long",
    year: "numeric"
  }).format(value instanceof Date ? value : new Date(value));
}

function safePdfText(text: string) {
  return String(text ?? "").replace(/[^\u0009\u000A\u000D\u0020-\u00FF]/g, "");
}

function wrapText(text: string, maxWidth: number, size: number, font: Pick<PDFFont, "widthOfTextAtSize">) {
  const words = String(text || "-").replace(/\s+/g, " ").trim().split(" ");
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, size) <= maxWidth) line = candidate;
    else {
      if (line) lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  return lines.length > 0 ? lines : ["-"];
}
