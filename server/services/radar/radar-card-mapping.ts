import {
  OpportunityConfidence,
  OpportunityItemDataQuality,
  OpportunityProcessingStage,
  OpportunitySource,
  PortalEnrichmentStatus,
  Prisma
} from "@prisma/client";

import { normalizeSafeExternalUrl } from "@/lib/security/url";
import { normalizeOpportunityObject } from "@/lib/opportunity-object";
import {
  resolvePublicBiddingIdentity,
  type PublicBiddingIdentity
} from "@/server/domain/bidding/resolve-bidding-identity";
import {
  normalizeSearchText
} from "@/server/services/radar/opportunity-normalization";
import {
  buildOpportunityCaseName,
  mapPurchaseItemToRadarDetailItem,
  parseLooseNumber,
  normalizeTextOrNull
} from "@/server/services/radar/radar-detail-service";
import {
  sortPncpFilesForEditalDiscovery
} from "@/server/services/radar/radar-file-download";
import {
  buildPncpOpportunityUrl,
  inferPlatformFromSourceUrl
} from "@/server/services/radar/radar-search-helpers";
import {
  maxDocumentsToDownload
} from "@/server/services/radar/radar-constants";
import { sanitizePublicStatus } from "@/server/services/radar/radar-utils";
import type {
  PncpAttachmentCollection
} from "@/server/services/radar/pncp-attachments-store";
import type {
  PncpFieldProvenance,
  PncpFileReference,
  PncpPurchaseDetail,
  PncpPurchaseItem,
  PncpSearchItem,
  RadarOpportunity,
  RadarOpportunityDetailItem
} from "@/server/services/radar/radar-server-types";

export function sanitizeShortText(value: string | null, maxLength: number) {
  if (!value) {
    return null;
  }

  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }

  return trimmed.slice(0, maxLength);
}

export function sanitizeLongText(value: string | null, maxLength: number) {
  if (!value) {
    return null;
  }

  const compact = value.replace(/\s+/g, " ").trim();
  if (!compact) {
    return null;
  }

  return compact.slice(0, maxLength);
}

export function normalizePncpPriceRegistration(value: unknown) {
  if (typeof value === "boolean") return value;
  if (typeof value !== "string") return null;

  const normalized = normalizeSearchText(value);
  if (normalized === "sim" || normalized === "true") return true;
  if (normalized === "nao" || normalized === "não" || normalized === "false") return false;
  return null;
}

export function mapIdentityToRadarPersistence(identity: PublicBiddingIdentity) {
  return {
    publicBiddingLabel: identity.publicBiddingLabel,
    publicBiddingNumber: identity.publicBiddingNumber,
    publicBiddingYear: identity.publicBiddingYear,
    publicBiddingModality: identity.publicBiddingModality,
    publicBiddingType: identity.publicBiddingType,
    publicBiddingIdentitySource: identity.source,
    publicBiddingIdentityConfidence: identity.confidence,
    pncpControlNumber: identity.pncpControlNumber
  };
}

export function resolvePublicIdentityFromPncpItem(item: PncpSearchItem) {
  return resolvePublicBiddingIdentity({
    pncpApiData: item as unknown as Record<string, unknown>,
    objectText: item.objetoCompra,
    modalidadeNome: item.modalidadeNome,
    modalidadeId: item.modalidadeId,
    numeroCompra: item.numeroCompra,
    anoCompra: item.anoCompra,
    sequencialCompra: item.sequencialCompra,
    numeroControlePNCP: item.numeroControlePNCP
  });
}

export function toEstimatedCents(value: unknown) {
  const parsed = parseLooseNumber(value);
  return parsed != null && parsed > 0 ? Math.round(parsed * 100) : null;
}

export function buildPncpFieldProvenance(input: {
  detail: PncpPurchaseDetail;
  files: PncpFileReference[];
  items: PncpPurchaseItem[];
  sessionDate: string;
}): Record<string, PncpFieldProvenance> {
  return {
    objeto: { value: input.detail.objetoCompra ?? null, source: "pncp" },
    numeroContratacao: {
      value: input.detail.numeroCompra ?? input.detail.numeroControlePNCP,
      source: "pncp"
    },
    orgaoComprador: {
      value: input.detail.orgaoEntidade?.razaoSocial ?? input.detail.unidadeOrgao?.nomeUnidade ?? null,
      source: "pncp"
    },
    modalidade: { value: input.detail.modalidadeNome ?? null, source: "pncp" },
    modoDisputa: { value: input.detail.modoDisputaNome ?? null, source: "pncp" },
    dataSessao: { value: input.sessionDate, source: "pncp" },
    dataLimiteProposta: { value: input.detail.dataEncerramentoProposta ?? null, source: "pncp" },
    valorEstimado: { value: input.detail.valorTotalEstimado ?? null, source: "pncp" },
    itens: { value: input.items?.length ?? 0, source: "pncp" },
    criterioJulgamento: {
      value: (input.items ?? []).map((item) => item.criterioJulgamentoNome).find(Boolean) ?? null,
      source: (input.items ?? []).some((item) => item.criterioJulgamentoNome) ? "pncp" : "inferred"
    },
    situacao: { value: input.detail.situacaoCompraNome ?? null, source: "pncp" },
    linksDocumentos: { value: (input.files ?? []).map((file) => file.url).filter(Boolean), source: "pncp" }
  };
}

export function buildPreliminaryOpportunityDecision(input: {
  detail: PncpPurchaseDetail;
  files: PncpFileReference[];
  items: PncpPurchaseItem[];
  sessionDate: string;
}) {
  const normalizedObject = normalizeOpportunityObject(input.detail.objetoCompra ?? "", {
    modality: input.detail.modalidadeNome,
    publicBiddingLabel: input.detail.numeroCompra ?? null
  });
  const itemSnapshots = (input.items ?? [])
    .map((item) => mapPurchaseItemToRadarDetailItem(item, new Map()))
    .filter((item): item is RadarOpportunityDetailItem => item !== null)
    .slice(0, 30);
  const estimatedTotalCents =
    toEstimatedCents(input.detail.valorTotalEstimado) ??
    (() => {
      const itemTotal = itemSnapshots
        .map((item) => item.estimatedTotalValue)
        .filter((value): value is number => typeof value === "number" && Number.isFinite(value) && value > 0)
        .reduce((sum, value) => sum + value, 0);
      return itemTotal > 0 ? Math.round(itemTotal * 100) : null;
    })();
  const now = Date.now();
  const closingTime = input.detail.dataEncerramentoProposta
    ? Date.parse(input.detail.dataEncerramentoProposta)
    : null;
  const hoursToClose =
    closingTime != null && Number.isFinite(closingTime)
      ? (closingTime - now) / (1000 * 60 * 60)
      : null;
  const missingValidations = [
    "Validar habilitação jurídica, fiscal e trabalhista no edital/TR.",
    "Confirmar exigências técnicas, atestados, registros e certificações.",
    "Validar prazo, local de entrega, instalação, garantia e suporte.",
    "Conferir cláusulas restritivas e inconsistências entre anexos."
  ];
  const positiveSignals = [
    input.detail.objetoCompra ? "Objeto identificado diretamente nos dados oficiais do PNCP." : null,
    estimatedTotalCents ? "Valor estimado disponível para triagem comercial imediata." : null,
    itemSnapshots.length > 0 ? `${itemSnapshots.length} item(ns)/lote(s) estruturado(s) identificados no PNCP.` : null,
    input.detail.dataAberturaProposta || input.detail.dataEncerramentoProposta
      ? "Datas principais disponíveis para decisão inicial."
      : null
  ].filter((item): item is string => Boolean(item));
  const risks = [
    hoursToClose != null && hoursToClose < 48
      ? "Prazo curto para validação documental antes da disputa."
      : null,
    input.files.length === 0 ? "Anexos do edital ainda não foram listados pelo PNCP." : null,
    itemSnapshots.length === 0 ? "Itens detalhados ainda pendem de enriquecimento." : null
  ].filter((item): item is string => Boolean(item));
  const scoreBase = 58;
  const score =
    scoreBase +
    (estimatedTotalCents ? 12 : 0) +
    (itemSnapshots.length > 0 ? 10 : 0) +
    (input.detail.objetoCompra ? 8 : 0) +
    (hoursToClose != null && hoursToClose < 48 ? -18 : 0);
  const commercialScore = Math.max(35, Math.min(92, Math.round(score)));
  const executiveStatus =
    commercialScore >= 72
      ? ("PRIORIZAR" as const)
      : commercialScore >= 52
        ? ("ENTRAR_COM_CAUTELA" as const)
        : ("NAO_PRIORIZAR" as const);
  const provenance = buildPncpFieldProvenance(input);
  const itemSummary = itemSnapshots.slice(0, 12).map((item) => ({
    itemLabel: item.itemNumber != null ? `Item ${item.itemNumber}` : "Item PNCP",
    itemKind: "ITEM",
    itemCode: item.itemNumber != null ? String(item.itemNumber) : null,
    itemDescription: item.description,
    source: "PNCP_STRUCTURED",
    sourceReference: "PNCP",
    quantity: item.quantity,
    unit: item.unit,
    confidence: 0.82,
    notes: [
      item.estimatedTotalValue != null
        ? `Valor estimado PNCP: ${item.estimatedTotalValue}`
        : "Valor do item pendente de validação documental."
    ]
  }));

  return {
    executiveStatus,
    commercialScore,
    procurementObject:
      normalizedObject.clean || (normalizeTextOrNull(input.detail.objetoCompra) ?? buildOpportunityCaseName(input.detail)),
    procurementContext: [
      "Pré-análise pronta com base nos dados do PNCP.",
      `Modalidade: ${input.detail.modalidadeNome ?? "Não informada"}.`,
      `Situação: ${input.detail.situacaoCompraNome ?? "Não informada"}.`
    ].join(" "),
    competitionLevel: "MANUAL_REVIEW" as const,
    competitionSummary:
      "Concorrência ainda depende de validação documental e histórico; a triagem inicial usa metadados oficiais do PNCP.",
    commercialRecommendation:
      executiveStatus === "PRIORIZAR"
        ? "Pré-análise indica boa oportunidade. Validar edital antes da proposta final."
        : executiveStatus === "ENTRAR_COM_CAUTELA"
          ? "Pré-análise recomenda seguir para validação documental antes de confirmar participação."
          : "Pré-análise recomenda cautela. Validar restrições e prazo antes de avançar.",
    pricingPositioningSummary:
      estimatedTotalCents != null
        ? "Valor estimado informado pelo PNCP permite triagem comercial imediata."
        : "Valor estimado não foi localizado no PNCP; validação documental pendente.",
    marketSourceSummary: "Fonte primária: metadados oficiais do PNCP. Edital/TR em processamento para enriquecimento.",
    estimatedTotalValueCents: estimatedTotalCents,
    itemsSnapshot: itemSummary,
    pricingInsights: [],
    clarificationPoints: risks.map((risk) => ({
      title: risk,
      description: risk,
      severity: "attention",
      suggestedAction: "Validar no edital/TR durante o enriquecimento documental.",
      legalBasis: "Dados PNCP usados como pré-análise; edital/TR confirma obrigações específicas."
    })),
    impugnationPoints: [],
    strategyActions: [
      "analysis_stage:preliminary",
      "source:pncp",
      "Proveniência dos campos principais registrada: PNCP.",
      ...positiveSignals,
      ...missingValidations
    ],
    requiredDocumentHighlights: missingValidations,
    technicalQualificationNote: "Validação do edital em andamento. Informações documentais sendo complementadas automaticamente.",
    provenance
  };
}

export function mapIndexedOpportunityToRadarCard(item: {
  numeroControlePncp: string;
  source: OpportunitySource;
  confidence: OpportunityConfidence;
  procurementNumber: string | null;
  publicBiddingLabel: string | null;
  publicBiddingNumber: string | null;
  publicBiddingYear: string | null;
  publicBiddingModality: string | null;
  publicBiddingType: string | null;
  publicBiddingIdentitySource: string | null;
  publicBiddingIdentityConfidence: string | null;
  pncpControlNumber: string | null;
  pncpVisibleTitle: string | null;
  processo: string | null;
  sourceUrl: string | null;
  sourceRawText: string | null;
  externalProcessNumber: string | null;
  externalPortalName: string | null;
  editalAvailable: boolean;
  possibleDuplicateOf: string | null;
  duplicateCandidate: boolean;
  duplicateReason: string | null;
  duplicateScore: number | null;
  portalStatus: PortalEnrichmentStatus;
  portalSourceName: string | null;
  portalSourceUrl: string | null;
  portalRawMetadata: Prisma.JsonValue | null;
  portalEnrichedAt: Date | null;
  enrichmentCandidate: Prisma.JsonValue | null;
  enrichmentError: string | null;
  normalizedItemCount: number;
  normalizedItemsEstimatedTotalValue: number | null;
  normalizedItemsQuality: OpportunityItemDataQuality | null;
  processingStage: OpportunityProcessingStage;
  lastProcessedAt: Date | null;
  objetoCompra: string | null;
  agency: string | null;
  uf: string | null;
  city: string | null;
  modalidadeNome: string | null;
  valorTotalEstimado: number | null;
  dataPublicacaoPncp: Date | null;
  dataAberturaProposta: Date | null;
  dataEncerramentoProposta: Date | null;
  situacaoCompraNome: string | null;
  linkSistemaOrigem: string | null;
  linkProcessoEletronico: string | null;
  segments?: string[] | null;
}) {
  const normalizedObject = normalizeOpportunityObject(item.objetoCompra ?? item.sourceRawText ?? "", {
    modality: item.modalidadeNome,
    publicBiddingLabel: item.publicBiddingLabel
  });

  return {
    numeroControlePncp: item.numeroControlePncp,
    source: item.source,
    confidence: item.confidence,
    procurementNumber: item.procurementNumber,
    publicBiddingLabel: item.publicBiddingLabel,
    publicBiddingNumber: item.publicBiddingNumber,
    publicBiddingYear: item.publicBiddingYear,
    publicBiddingModality: item.publicBiddingModality,
    publicBiddingType: item.publicBiddingType,
    publicBiddingIdentitySource: item.publicBiddingIdentitySource,
    publicBiddingIdentityConfidence: item.publicBiddingIdentityConfidence,
    pncpControlNumber: item.pncpControlNumber ?? item.numeroControlePncp,
    pncpVisibleTitle: item.pncpVisibleTitle,
    caseName: buildOpportunityCaseName({
      numeroControlePNCP: item.numeroControlePncp,
      numeroCompra: item.procurementNumber ?? undefined,
      objetoCompra: item.objetoCompra ?? undefined,
      modalidadeNome: item.modalidadeNome ?? undefined
    }),
    agency: item.agency ?? "Orgao nao informado",
    uf: item.uf,
    city: item.city,
    segments: item.segments ?? null,
    modality: item.modalidadeNome,
    objectRaw: normalizedObject.raw || null,
    objectClean: normalizedObject.clean,
    objectSummary: normalizedObject.summary.slice(0, 420),
    objectCategory: normalizedObject.category ?? null,
    objectSubtype: normalizedObject.subtype ?? null,
    objectRemovedPrefix: normalizedObject.removedPrefix ?? null,
    estimatedValue: item.valorTotalEstimado,
    publishedAt: item.dataPublicacaoPncp?.toISOString() ?? null,
    openingAt: item.dataAberturaProposta?.toISOString() ?? null,
    closingAt: item.dataEncerramentoProposta?.toISOString() ?? null,
    status: sanitizePublicStatus(item.situacaoCompraNome ?? undefined),
    pncpUrl: buildPncpOpportunityUrl(item.numeroControlePncp),
    sourceUrl: item.sourceUrl ?? buildPncpOpportunityUrl(item.numeroControlePncp),
    sourceRawText: item.sourceRawText ?? (normalizedObject.raw || null),
    externalProcessNumber: item.externalProcessNumber ?? item.processo,
    externalPortalName: item.externalPortalName ?? "PNCP",
    editalAvailable: item.editalAvailable,
    possibleDuplicateOf: item.possibleDuplicateOf,
    duplicateCandidate: item.duplicateCandidate,
    duplicateReason: item.duplicateReason,
    duplicateScore: item.duplicateScore,
    portalStatus: item.portalStatus,
    portalSourceName: item.portalSourceName,
    portalSourceUrl: item.portalSourceUrl,
    portalRawMetadata: item.portalRawMetadata,
    portalEnrichedAt: item.portalEnrichedAt?.toISOString() ?? null,
    enrichmentCandidate: item.enrichmentCandidate,
    enrichmentError: item.enrichmentError,
    normalizedItemCount: item.normalizedItemCount,
    normalizedItemsEstimatedTotalValue: item.normalizedItemsEstimatedTotalValue,
    normalizedItemsQuality: item.normalizedItemsQuality,
    processingStage: item.processingStage,
    lastProcessedAt: item.lastProcessedAt?.toISOString() ?? null,
    processUrl: normalizeSafeExternalUrl(item.linkProcessoEletronico ?? item.linkSistemaOrigem)
  } satisfies RadarOpportunity;
}

export function mapSearchItemToRadarCard(item: PncpSearchItem): RadarOpportunity {
  const publicIdentity = resolvePublicIdentityFromPncpItem(item);
  const normalizedObject = normalizeOpportunityObject(item.objetoCompra ?? "", {
    modality: item.modalidadeNome,
    publicBiddingLabel: publicIdentity.publicBiddingLabel
  });

  return {
    numeroControlePncp: item.numeroControlePNCP,
    source: "PNCP",
    confidence: "HIGH",
    procurementNumber: item.numeroCompra ?? null,
    publicBiddingLabel: publicIdentity.publicBiddingLabel,
    publicBiddingNumber: publicIdentity.publicBiddingNumber,
    publicBiddingYear: publicIdentity.publicBiddingYear,
    publicBiddingModality: publicIdentity.publicBiddingModality,
    publicBiddingType: publicIdentity.publicBiddingType,
    publicBiddingIdentitySource: publicIdentity.source,
    publicBiddingIdentityConfidence: publicIdentity.confidence,
    pncpControlNumber: publicIdentity.pncpControlNumber ?? item.numeroControlePNCP,
    pncpVisibleTitle: null,
    caseName: buildOpportunityCaseName(item),
    agency:
      item.orgaoEntidade?.razaoSocial ?? item.unidadeOrgao?.nomeUnidade ?? "Órgão não informado",
    uf: item.unidadeOrgao?.ufSigla ?? null,
    city: item.unidadeOrgao?.municipioNome ?? null,
    modality: item.modalidadeNome ?? null,
    objectRaw: normalizedObject.raw || null,
    objectClean: normalizedObject.clean,
    objectSummary: normalizedObject.summary.slice(0, 420),
    objectCategory: normalizedObject.category ?? null,
    objectSubtype: normalizedObject.subtype ?? null,
    objectRemovedPrefix: normalizedObject.removedPrefix ?? null,
    estimatedValue: typeof item.valorTotalEstimado === "number" ? item.valorTotalEstimado : null,
    publishedAt: item.dataPublicacaoPncp ?? null,
    openingAt: item.dataAberturaProposta ?? null,
    closingAt: item.dataEncerramentoProposta ?? null,
    status: sanitizePublicStatus(item.situacaoCompraNome),
    pncpUrl: buildPncpOpportunityUrl(item.numeroControlePNCP),
    sourceUrl: buildPncpOpportunityUrl(item.numeroControlePNCP),
    sourceRawText: normalizedObject.raw || null,
    externalProcessNumber: item.processo ?? item.numeroCompra ?? null,
    externalPortalName: "PNCP",
    editalAvailable: true,
    possibleDuplicateOf: null,
    duplicateCandidate: false,
    duplicateReason: null,
    duplicateScore: null,
    portalStatus: "PENDING",
    portalSourceName: null,
    portalSourceUrl: null,
    portalRawMetadata: null,
    portalEnrichedAt: null,
    enrichmentCandidate: null,
    enrichmentError: null,
    normalizedItemCount: 0,
    normalizedItemsEstimatedTotalValue: null,
    normalizedItemsQuality: null,
    processingStage: "BASIC",
    lastProcessedAt: null,
    processUrl: normalizeSafeExternalUrl(
      item.linkProcessoEletronico ?? item.linkSistemaOrigem
    )
  };
}

export function buildSourceReferences(
  detail: PncpPurchaseDetail,
  files: PncpFileReference[],
  attachmentCollection?: PncpAttachmentCollection | null,
  items: PncpPurchaseItem[] = []
) {
  const pageUrl = buildPncpOpportunityUrl(detail.numeroControlePNCP);
  const judgmentCriteria = items.map((item) => item.criterioJulgamentoNome).find(Boolean) ?? null;
  const links: Array<{
    label: string;
    url: string;
    type?: "page" | "document";
    pageUrl?: string;
    documentUrl?: string;
    fileName?: string | null;
    isPrimary?: boolean;
    source?: "pncp" | "edital" | "inferred";
    pncp_raw?: PncpPurchaseDetail;
    pncp_normalized?: Record<string, unknown>;
    edital_fetch_status?: "pending" | "processing" | "completed" | "failed";
  }> = [
    {
      label: "Portal oficial (PNCP)",
      url: pageUrl,
      type: "page",
      pageUrl,
      source: "pncp",
      pncp_raw: detail,
      pncp_normalized: {
        procurementId: detail.numeroControlePNCP,
        objeto: detail.objetoCompra ?? null,
        numeroContratacao: detail.numeroCompra ?? detail.numeroControlePNCP,
        orgaoComprador: detail.orgaoEntidade?.razaoSocial ?? detail.unidadeOrgao?.nomeUnidade ?? null,
        modalidade: detail.modalidadeNome ?? null,
        modoDisputa: detail.modoDisputaNome ?? null,
        dataInicioProposta: detail.dataAberturaProposta ?? null,
        dataSessao:
          typeof (detail as Record<string, unknown>).dataSessao === "string"
            ? ((detail as Record<string, unknown>).dataSessao as string)
            : null,
        dataLimiteProposta: detail.dataEncerramentoProposta ?? null,
        valorEstimado: detail.valorTotalEstimado ?? null,
        criterioJulgamento: judgmentCriteria,
        plataforma: inferPlatformFromSourceUrl(detail.linkSistemaOrigem),
        registroPreco:
          typeof (detail as Record<string, unknown>).registroPreco === "boolean"
            ? (detail as Record<string, unknown>).registroPreco
              ? "Sim"
              : "Não"
            : typeof (detail as Record<string, unknown>).registroPreco === "string"
              ? (detail as Record<string, unknown>).registroPreco
              : null,
        situacao: detail.situacaoCompraNome ?? null,
        itemCount: items.length,
        linksAnexos: files.map((file) => file.url).filter(Boolean)
      },
      edital_fetch_status: files.length > 0 ? "pending" : "failed"
    }
  ];

  const processUrl = normalizeSafeExternalUrl(detail.linkProcessoEletronico);

  if (processUrl) {
    links.push({
      label: "Processo eletronico",
      url: processUrl
    });
  }

  const sourceSystemUrl = normalizeSafeExternalUrl(detail.linkSistemaOrigem);

  if (sourceSystemUrl) {
    links.push({
      label: "Sistema de origem",
      url: sourceSystemUrl
    });
  }

  const attachmentByUrl = new Map(
    (attachmentCollection?.attachments ?? []).map((attachment) => [attachment.downloadUrl, attachment])
  );
  const fallbackPrimaryFileUrl =
    attachmentCollection?.primaryAttachmentId
      ? null
      : normalizeSafeExternalUrl(sortPncpFilesForEditalDiscovery(files)[0]?.url ?? null);

  for (const file of files.slice(0, maxDocumentsToDownload)) {
    const fileUrl = normalizeSafeExternalUrl(file.url);

    if (!fileUrl) {
      continue;
    }
    const attachment = attachmentByUrl.get(fileUrl);

    links.push({
      label: `Arquivo da publicacao: ${file.titulo ?? `Documento ${file.sequencialDocumento ?? "-"}`}`,
      url: fileUrl,
      type: "document",
      pageUrl,
      documentUrl: fileUrl,
      fileName: attachment?.sanitizedName ?? file.titulo ?? null,
      isPrimary: attachment?.isPrimary ?? fileUrl === fallbackPrimaryFileUrl
    });
  }

   return links;
}
