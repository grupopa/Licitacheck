import { PDFDocument, type PDFFont, type PDFPage, StandardFonts, rgb } from "pdf-lib";
import type { Prisma, ProposalProfile, ProposalStatus } from "@prisma/client";

import { formatCurrencyBRL, formatDate } from "@/lib/format";
import { prisma } from "@/server/db";
import { AppError } from "@/server/errors/app-error";
import { logger } from "@/server/logging/logger";
import { isValidProposalItem } from "@/server/services/proposal-item-validation";

const proposalLogger = logger.child({ scope: "proposal-service" });

export type ProposalProfileInput = {
  legalName: string;
  cnpj: string;
  address: string;
  phone: string;
  email: string;
  responsibleName: string;
  bankDetails?: string;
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

  const normalizedPortalItems = await findNormalizedPortalItemsForAnalysis(opportunity.sourceReferences);
  const sourceSelection =
    normalizedPortalItems.length > 0
      ? {
          sourceUsed: "PNCP estruturado" as const,
          items: normalizedPortalItems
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
  const { items: sourceItems, diagnostics: itemImportDiagnostics } = validateProposalSourceItems({
    opportunityId: opportunity.id,
    sourceUsed: sourceSelection.sourceUsed,
    items: sourceSelection.items
  });
  const suggestions = await getProposalSuggestions(userId, opportunity.id, sourceItems);

  return { profile, opportunity, proposal: latestProposal, sourceItems, suggestions, itemImportDiagnostics };
}

async function findNormalizedPortalItemsForAnalysis(sourceReferences: Prisma.JsonValue | null | undefined): Promise<ProposalSourceItem[]> {
  const control = extractPncpControlFromSourceReferences(sourceReferences);
  if (!control) {
    return [];
  }

  const items = await prisma.radarOpportunityItem.findMany({
    where: {
      opportunityId: control,
      source: "PORTAL"
    },
    orderBy: [{ itemNumber: "asc" }, { createdAt: "asc" }],
    take: 200
  });

  return items.map((item, index) => ({
    id: `radar:${item.id}`,
    source: "portal",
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
    company: [] as string[],
    items: [] as string[],
    conditions: [] as string[],
    values: [] as string[]
  };

  if (!profile) issues.company.push("Cadastre os dados da empresa.");
  if (!profile?.legalName?.trim()) issues.company.push("Informe a razão social da empresa.");
  if (!profile?.cnpj?.trim()) issues.company.push("Informe o CNPJ da empresa.");
  if (input.items.length === 0) issues.items.push("Adicione ao menos um item à proposta.");

  input.items.forEach((item, index) => {
    const label = item.itemNumber || String(index + 1);
    if (!item.description?.trim()) issues.items.push(`O item ${label} está sem descrição.`);
    if (!Number.isFinite(item.quantity) || item.quantity <= 0) issues.items.push(`O item ${label} está sem quantidade válida.`);
    if (!Number.isFinite(item.unitPrice) || item.unitPrice <= 0) issues.items.push(`O item ${label} está sem preço unitário.`);
    if (!item.isService && !item.brand?.trim()) issues.items.push(`O item ${label} precisa de marca.`);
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
    bankDetails: input.bankDetails || null,
    defaultValidity: input.defaultValidity,
    defaultDeliveryDeadline: input.defaultDeliveryDeadline,
    defaultWarranty: input.defaultWarranty,
    defaultPaymentTerms: input.defaultPaymentTerms,
    logoUrl: input.logoUrl || null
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
  const pdf = await PDFDocument.create();
  pdf.setTitle(`Proposta ${proposal.proposalNumber}`);
  pdf.setSubject(`LicitaCheck - ${opportunity.editalNumber}`);
  pdf.setProducer("LicitaCheck");
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  let page = pdf.addPage([595.28, 841.89]);
  const margin = 42;
  const width = page.getWidth();
  let y = 790;

  const drawText = (text: string, x: number, currentY: number, size = 10, font = regular, color = rgb(0.08, 0.11, 0.18)) => {
    page.drawText(safePdfText(text), { x, y: currentY, size, font, color });
  };
  const drawWrapped = (text: string, x: number, currentY: number, maxWidth: number, size = 10, font = regular) => {
    for (const line of wrapText(safePdfText(text || "-"), maxWidth, size, font)) {
      drawText(line, x, currentY, size, font);
      currentY -= size + 4;
    }
    return currentY;
  };
  const addPage = () => {
    page = pdf.addPage([595.28, 841.89]);
    y = 790;
    drawFooter(page, regular, profile, pdf.getPageCount(), margin);
  };
  const ensureSpace = (space: number) => {
    if (y <= space) addPage();
  };

  page.drawRectangle({ x: 0, y: 760, width, height: 82, color: rgb(0.04, 0.07, 0.12) });
  if (profile.logoUrl?.startsWith("data:image/")) {
    const image = await embedLogo(pdf, profile.logoUrl).catch(() => null);
    if (image) {
      const ratio = Math.min(92 / image.width, 46 / image.height);
      page.drawImage(image, { x: margin, y: 778, width: image.width * ratio, height: image.height * ratio });
    }
  }
  drawText(profile.legalName, 154, 812, 14, bold, rgb(1, 1, 1));
  drawText(`${profile.cnpj} | ${profile.phone} | ${profile.email}`, 154, 794, 8.5, regular, rgb(0.82, 0.88, 0.96));
  drawText(profile.address, 154, 779, 8.5, regular, rgb(0.82, 0.88, 0.96));
  y = 724;

  drawText("PROPOSTA COMERCIAL", margin, y, 20, bold);
  drawText(`Nº ${proposal.proposalNumber}`, width - 160, y + 3, 11, bold);
  if (proposal.variantName) drawText(`Versão: ${proposal.variantName}`, width - 160, y - 12, 9);
  y -= 26;
  drawText(`Data: ${formatDate(proposal.updatedAt)}`, width - 160, y, 9);
  y = drawWrapped(`Edital: ${opportunity.editalNumber}`, margin, y, width - 230, 10, bold);
  y = drawWrapped(`Órgão comprador: ${opportunity.agency}`, margin, y, width - margin * 2, 10);
  y = drawWrapped(`Objeto: ${opportunity.opportunityAssessment?.procurementObject ?? opportunity.caseName}`, margin, y, width - margin * 2, 10);
  y -= 18;

  const columns = [margin, 72, 258, 304, 342, 398, 458, 520];
  drawTableHeader(page, columns, y, bold);
  y -= 26;
  for (const item of proposal.items) {
    const description = proposal.editalCompatibilityMode ? item.originalDescription || item.description : item.description;
    const detailLines = [
      item.brand ? `Marca: ${item.brand}` : "",
      item.model ? `Modelo: ${item.model}` : "",
      item.technicalComplement ? `Complemento: ${item.technicalComplement}` : "",
      item.technicalNotes ? `Observações: ${item.technicalNotes}` : ""
    ].filter(Boolean);
    const descLines = [...wrapText(description, 178, 8, regular).slice(0, 5), ...detailLines.flatMap((line) => wrapText(line, 178, 7, regular)).slice(0, 4)];
    const rowHeight = Math.max(42, descLines.length * 11 + 14);
    ensureSpace(rowHeight + 96);
    page.drawRectangle({ x: margin, y: y - rowHeight + 12, width: width - margin * 2, height: rowHeight, borderColor: rgb(0.84, 0.88, 0.94), borderWidth: 0.6 });
    drawText(item.itemNumber ?? "-", columns[0] + 4, y, 8);
    let descY = y;
    descLines.forEach((line, lineIndex) => {
      drawText(line, columns[1] + 4, descY, lineIndex === 0 ? 8 : 7, lineIndex === 0 ? regular : regular);
      descY -= 11;
    });
    drawText(String(item.quantity).replace(".", ","), columns[2] + 4, y, 8);
    drawText(item.unit ?? "-", columns[3] + 4, y, 8);
    drawText(item.brand ?? "-", columns[4] + 4, y, 8);
    drawText(item.model ?? "-", columns[5] + 4, y, 8);
    drawText(formatCurrencyBRL(item.unitPrice), columns[6] + 4, y, 8);
    drawText(formatCurrencyBRL(item.totalPrice), columns[7] + 4, y, 8);
    y -= rowHeight + 8;
  }

  ensureSpace(250);
  page.drawRectangle({ x: width - 230, y: y - 34, width: 188, height: 36, color: rgb(0.04, 0.07, 0.12) });
  drawText(`TOTAL ${formatCurrencyBRL(proposal.totalValue)}`, width - 218, y - 20, 13, bold, rgb(1, 1, 1));
  y -= 68;
  page.drawRectangle({ x: margin, y: y - 102, width: width - margin * 2, height: 116, borderColor: rgb(0.75, 0.81, 0.9), borderWidth: 0.8, color: rgb(0.97, 0.98, 1) });
  drawText("Condições comerciais", margin + 14, y - 8, 12, bold);
  y -= 28;
  y = drawWrapped(`Validade: ${proposal.validity}`, margin + 14, y, width - margin * 2 - 28, 9);
  y = drawWrapped(`Prazo de entrega: ${proposal.deliveryDeadline}`, margin + 14, y, width - margin * 2 - 28, 9);
  y = drawWrapped(`Garantia: ${proposal.warranty}`, margin + 14, y, width - margin * 2 - 28, 9);
  y = drawWrapped(`Pagamento: ${proposal.paymentTerms}`, margin + 14, y, width - margin * 2 - 28, 9);
  if (proposal.observations) y = drawWrapped(`Observações: ${proposal.observations}`, margin + 14, y, width - margin * 2 - 28, 9);

  y -= 48;
  page.drawLine({ start: { x: margin, y }, end: { x: margin + 220, y }, thickness: 0.8, color: rgb(0.25, 0.31, 0.39) });
  drawText(profile.responsibleName, margin, y - 16, 10, bold);
  drawText("Responsável legal", margin, y - 30, 9);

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

function drawTableHeader(page: PDFPage, columns: number[], y: number, font: PDFFont) {
  page.drawRectangle({ x: 42, y: y - 8, width: 511.28, height: 22, color: rgb(0.04, 0.07, 0.12) });
  ["Item", "Descrição", "Qtd.", "Un.", "Marca", "Modelo", "Unitário", "Total"].forEach((label, index) => {
    page.drawText(label, { x: columns[index] + 4, y: y - 1, size: 7.5, font, color: rgb(1, 1, 1) });
  });
}

async function embedLogo(pdf: PDFDocument, dataUrl: string) {
  const [header, base64] = dataUrl.split(",");
  const bytes = Buffer.from(base64 ?? "", "base64");
  return header.includes("image/png") ? pdf.embedPng(bytes) : pdf.embedJpg(bytes);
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
