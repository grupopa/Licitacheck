"use client";

import type { ReactNode } from "react";
import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  Bot,
  Building2,
  CalendarClock,
  ChevronDown,
  ClipboardList,
  Download,
  DollarSign,
  Eye,
  ExternalLink,
  FileArchive,
  FileText,
  Gavel,
  Loader2,
  MapPin,
  MessageSquareText,
  PlusCircle,
  Send,
  ShieldCheck,
  Sparkles,
  Target,
  X
} from "lucide-react";

import { cn } from "@/lib/utils";
import { PriceIntelligenceCard } from "@/components/radar/price-intelligence-card";
import { OrganConsolidatedScoreCard } from "@/components/radar/organ-consolidated-score-card";
import { OpportunityScoreCardApi } from "@/components/radar/opportunity-score-card-api";
import { AnalysisProgressModal } from "@/components/shared/analysis-progress-modal";
import { OpportunityAssistantSection } from "@/components/opportunities/opportunity-assistant-section";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Progress } from "@/components/ui/progress";
import { readRadarDetailSnapshot, writeRadarDetailSnapshot } from "@/lib/radar-detail-cache";
import {
  parsePncpAnalysisPayload,
  resolveRadarAnalysisLifecycleStatus,
  resolveRadarAnalysisPipelineStatus,
  type RadarAnalysisLifecycleStatus,
  type RadarAnalysisPipelineStatus,
  type RadarAnalysisReportSource
} from "@/lib/radar-analysis";
import { normalizeSafeExternalUrl } from "@/lib/security/url";
import { stripHtmlToText } from "@/lib/text";
import { normalizeOpportunityObject, generateBusinessObjectSummary, normalizeItemDescription, OpportunityItem, BusinessObjectSummary } from "@/lib/opportunity-object";
import { ItemCatmatSelector } from "@/components/radar/item-catmat-selector";

type RadarOpportunity = {
  numeroControlePncp: string;
  cnpj?: string | null;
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
  caseName: string;
  agency: string;
  uf: string | null;
  city: string | null;
  modality: string | null;
  objectRaw?: string | null;
  objectClean?: string | null;
  objectSummary: string;
  objectCategory?: string | null;
  objectSubtype?: string | null;
  objectRemovedPrefix?: string | null;
  estimatedValue: number | null;
  publishedAt: string | null;
  openingAt: string | null;
  closingAt: string | null;
  status: string | null;
  pncpUrl: string;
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
  portalRawMetadata: unknown;
  portalEnrichedAt: string | null;
  enrichmentCandidate: unknown;
  enrichmentError: string | null;
  normalizedItemCount: number;
  normalizedItemsEstimatedTotalValue: number | null;
  normalizedItemsQuality: OpportunityItemDataQuality | null;
  processingStage: OpportunityProcessingStage;
  lastProcessedAt: string | null;
  processUrl: string | null;
  analysisStatus?: AnalysisPipelineStatus;
  analysisId?: string | null;
  analysisDocumentBundle?: AnalysisDocumentBundle | null;
  items: RadarOpportunityItem[];
  portalItems: RadarOpportunityItem[];
  summary: {
    itemsCount: number;
    totalEstimatedItemsValue: number | null;
    itemsWithPublishedResult: number;
    averageReferenceUnitValue: number | null;
    itemDataQuality: OpportunityItemDataQuality | null;
  };
  portalItemSummary: {
    itemsCount: number;
    totalEstimatedItemsValue: number | null;
    itemsWithPublishedResult: number;
    averageReferenceUnitValue: number | null;
    itemDataQuality: OpportunityItemDataQuality | null;
  };
  documents: RadarOpportunityDocument[];
  warnings: string[];
};

type OpportunitySource = "PNCP" | "DOU" | "DOE_SP" | "DOE_MG" | "QUERIDO_DIARIO" | "LICITANET" | "PORTAL"
  | "SC" | "AL" | "DF" | "MA" | "PI" | "SE" | "TO" | "MT" | "RO" | "MG" | "BA" | "PA" | "PE" | "PB"
  | "AM" | "RS" | "AC" | "AP" | "CE" | "ES" | "GO" | "MS" | "PR" | "RJ" | "RN" | "RR" | "SP"
  | "LICITARDIGITAL";
type OpportunityConfidence = "HIGH" | "MEDIUM" | "LOW";
type PortalEnrichmentStatus = "NONE" | "PENDING" | "ENRICHED" | "CANDIDATE" | "FAILED" | "DISABLED";
type OpportunityItemDataQuality = "HIGH" | "MEDIUM" | "LOW";
type OpportunityProcessingStage = "BASIC" | "ENRICHING" | "ENRICHED" | "ANALYZED";

type RadarOpportunityItem = {
  itemNumber: number | null;
  description: string;
  additionalInfo: string | null;
  quantity: number | null;
  unit: string | null;
  estimatedUnitValue: number | null;
  estimatedTotalValue: number | null;
  judgmentCriteria: string | null;
  status: string | null;
  hasPublishedResult: boolean;
  requirementFlags?: unknown;
  itemDataQuality?: OpportunityItemDataQuality | null;
  reference: {
    resultCount: number;
    suppliersCount: number;
    averageUnitValue: number | null;
    minimumUnitValue: number | null;
    maximumUnitValue: number | null;
    latestResultAt: string | null;
  } | null;
  id?: string;
  catmatCode?: string | null;
  catserCode?: string | null;
  catalogCodeSource?: string | null;
  catalogCodeConfidence?: string | null;
};

type RadarOpportunityDocument = {
  title: string;
  type: string | null;
  url: string;
  sequencialArquivo?: number;
};

type DetailImportStage =
  | "importing"
  | "success"
  | "error";

type AnalysisPipelineStatus = RadarAnalysisPipelineStatus;

type AnalysisDocumentDownloadStatus = "BAIXADO" | "ERRO";
type AnalysisDocumentReadStatus = "PENDENTE" | "LIDO" | "ERRO" | "IGNORADO";

type AnalysisDocumentBundleDocument = {
  id: string;
  fileName: string;
  url?: string;
  downloadStatus: AnalysisDocumentDownloadStatus;
  readStatus: AnalysisDocumentReadStatus;
  extractedFromZip: boolean;
  usedInAnalysis?: boolean;
  error?: string;
  order?: number;
};

type AnalysisDocumentBundle = {
  source: string;
  procurementId?: string;
  warnings: string[];
  documents: AnalysisDocumentBundleDocument[];
};

type AdvisoryEntry = {
  title: string;
  detail: string;
  level: "baixo" | "médio" | "alto" | "atenção";
};

type AnalysisStartResponse = {
  success?: boolean;
  editalId: string;
  analysisId: string | null;
  analysisRunId?: string | null;
  jobId?: string | null;
  status?: string;
  pipelineStatus?: RadarAnalysisPipelineStatus;
  message?: string;
};

type AnalysisStatusResponse = {
  success?: boolean;
  analysisId: string;
  analysisRunId?: string | null;
  jobId?: string | null;
  status?: RadarAnalysisLifecycleStatus | string;
  pipelineStatus?: RadarAnalysisPipelineStatus;
  reportSource?: RadarAnalysisReportSource | string | null;
  reportReady?: boolean;
  pdfAvailable?: boolean;
  reportUrl?: string | null;
  pdfUrl?: string | null;
  decision?: string | null;
  summary?: string | null;
  professionalReport?: Record<string, unknown> | null;
  analysisDocumentBundle?: unknown;
  updatedAt?: string;
};

const detailImportSteps: Array<{
  stage: Exclude<DetailImportStage, "error" | "success">;
  label: string;
}> = [
  { stage: "importing", label: "Enviando edital para a fila de análise" }
];

const analysisPollingIntervalMs = 4_000;
const analysisPollingTimeoutMs = 8 * 60 * 1000;
// Tolerância: só exibe "Erro na verificação" após N falhas consecutivas
// (evita ruído de blips transitórios 500/timeout rápido no início da análise).
const analysisPollingMaxConsecutiveErrors = 6;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function asString(value: unknown, fallback = ""): string {
  return typeof value === "string" && value.trim().length > 0 ? value : fallback;
}

function normalizeAnalysisDocumentBundle(value: unknown): AnalysisDocumentBundle | null {
  if (!isRecord(value)) {
    return null;
  }

  return {
    source: asString(value.source, "desconhecido"),
    procurementId: typeof value.procurementId === "string" ? value.procurementId : undefined,
    warnings: Array.isArray(value.warnings)
      ? value.warnings.filter((item): item is string => typeof item === "string" && item.trim().length > 0)
      : [],
    documents: Array.isArray(value.documents)
      ? value.documents
          .filter(isRecord)
          .map((document) => ({
            id: asString(document.id),
            fileName: asString(document.fileName, "Documento não informado"),
            url: typeof document.url === "string" ? document.url : undefined,
            downloadStatus: asString(document.downloadStatus, "BAIXADO") as AnalysisDocumentDownloadStatus,
            readStatus: asString(document.readStatus, "PENDENTE") as AnalysisDocumentReadStatus,
            extractedFromZip: Boolean(document.extractedFromZip),
            usedInAnalysis: typeof document.usedInAnalysis === "boolean" ? document.usedInAnalysis : undefined,
            error: typeof document.error === "string" ? document.error : undefined,
            order: typeof document.order === "number" ? document.order : undefined,
          }))
      : [],
  };
}

function normalizeDocumentToken(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, " ")
    .trim()
    .toLowerCase();
}

function findBundleDocument(
  bundle: AnalysisDocumentBundle | null | undefined,
  document: RadarOpportunityDocument
) {
  if (!bundle) {
    return null;
  }

  const normalizedTitle = normalizeDocumentToken(document.title);

  return bundle.documents.find((bundleDocument) => {
    if (typeof document.sequencialArquivo === "number" && bundleDocument.order === document.sequencialArquivo) {
      return true;
    }

    if (bundleDocument.url && bundleDocument.url === document.url) {
      return true;
    }

    const normalizedFileName = normalizeDocumentToken(bundleDocument.fileName);
    return Boolean(
      normalizedTitle &&
      normalizedFileName &&
      (normalizedTitle === normalizedFileName ||
        normalizedTitle.includes(normalizedFileName) ||
        normalizedFileName.includes(normalizedTitle))
    );
  }) ?? null;
}

export type RadarOpportunityDetailPageProps = {
  /** When provided, overrides the `controle` query param (used when rendered inside a modal). */
  controlNumberOverride?: string;
  /** Renders the detail in embedded mode (for modal/drawer): no full-width borders, internal scroll handled by container. */
  embedded?: boolean;
  /** Called instead of router navigation when the user clicks the back/close button in embedded mode. */
  onClose?: () => void;
};

export function RadarOpportunityDetailPage({
  controlNumberOverride,
  embedded = false,
  onClose
}: RadarOpportunityDetailPageProps = {}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [isLoading, setIsLoading] = useState(false);
  const [isImporting, startImportTransition] = useTransition();
  const [isEnrichingPortal, startPortalEnrichmentTransition] = useTransition();
  const [isAddingAgenda, startAgendaTransition] = useTransition();
  const [isMonitoring, startMonitoringTransition] = useTransition();
  const [item, setItem] = useState<RadarOpportunity | null>(null);
  const [businessSummary, setBusinessSummary] = useState<BusinessObjectSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [importExperience, setImportExperience] = useState<{
    title: string;
    stage: DetailImportStage;
  } | null>(null);
  const [analysisState, setAnalysisState] = useState<{
    status: AnalysisPipelineStatus;
    analysisId: string | null;
  }>({
    status: "NOT_ANALYZED",
    analysisId: null
  });
  const [analysisStatusDetail, setAnalysisStatusDetail] = useState<AnalysisStatusResponse | null>(null);
  const [analysisPollingError, setAnalysisPollingError] = useState<string | null>(null);
  const [analysisPollingTimedOut, setAnalysisPollingTimedOut] = useState(false);
  const [analysisPollingGeneration, setAnalysisPollingGeneration] = useState(0);
  const [pollingElapsedSeconds, setPollingElapsedSeconds] = useState(0);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const controlNumber = useMemo(
    () => (controlNumberOverride ?? searchParams?.get("controle") ?? "").trim(),
    [controlNumberOverride, searchParams]
  );

  useEffect(() => {
    if (!controlNumber) {
      return;
    }

    const cached = readRadarDetailSnapshot(controlNumber);
    if (!cached) {
      return;
    }

    setItem((current) =>
      current && current.numeroControlePncp === controlNumber
        ? current
        : {
            ...cached,
            items: [],
            portalItems: [],
            analysisDocumentBundle: null,
            summary: {
              itemsCount: 0,
              totalEstimatedItemsValue: null,
              itemsWithPublishedResult: 0,
              averageReferenceUnitValue: null,
              itemDataQuality: null
            },
            portalItemSummary: {
              itemsCount: 0,
              totalEstimatedItemsValue: null,
              itemsWithPublishedResult: 0,
              averageReferenceUnitValue: null,
              itemDataQuality: null
            },
            documents: [],
            warnings: []
          }
    );
    setAnalysisState({
      status: cached.analysisStatus ?? "NOT_ANALYZED",
      analysisId: cached.analysisId ?? null
    });
  }, [controlNumber]);

  function cacheDetail(detail: RadarOpportunity) {
    writeRadarDetailSnapshot({
      numeroControlePncp: detail.numeroControlePncp,
      source: detail.source,
      confidence: detail.confidence,
      procurementNumber: detail.procurementNumber,
      publicBiddingLabel: detail.publicBiddingLabel,
      publicBiddingNumber: detail.publicBiddingNumber,
      publicBiddingYear: detail.publicBiddingYear,
      publicBiddingModality: detail.publicBiddingModality,
      publicBiddingType: detail.publicBiddingType,
      publicBiddingIdentitySource: detail.publicBiddingIdentitySource,
      publicBiddingIdentityConfidence: detail.publicBiddingIdentityConfidence,
      pncpControlNumber: detail.pncpControlNumber,
      pncpVisibleTitle: detail.pncpVisibleTitle,
      caseName: detail.caseName,
      agency: detail.agency,
      uf: detail.uf,
      city: detail.city,
      modality: detail.modality,
      objectRaw: detail.objectRaw,
      objectClean: detail.objectClean,
      objectSummary: detail.objectSummary,
      objectCategory: detail.objectCategory,
      objectSubtype: detail.objectSubtype,
      objectRemovedPrefix: detail.objectRemovedPrefix,
      estimatedValue: detail.estimatedValue,
      publishedAt: detail.publishedAt,
      openingAt: detail.openingAt,
      closingAt: detail.closingAt,
      status: detail.status,
      pncpUrl: detail.pncpUrl,
      sourceUrl: detail.sourceUrl,
      sourceRawText: detail.sourceRawText,
      externalProcessNumber: detail.externalProcessNumber,
      externalPortalName: detail.externalPortalName,
      editalAvailable: detail.editalAvailable,
      possibleDuplicateOf: detail.possibleDuplicateOf,
      duplicateCandidate: detail.duplicateCandidate,
      duplicateReason: detail.duplicateReason,
      duplicateScore: detail.duplicateScore,
      portalStatus: detail.portalStatus,
      portalSourceName: detail.portalSourceName,
      portalSourceUrl: detail.portalSourceUrl,
      portalRawMetadata: detail.portalRawMetadata,
      portalEnrichedAt: detail.portalEnrichedAt,
      enrichmentCandidate: detail.enrichmentCandidate,
      enrichmentError: detail.enrichmentError,
      normalizedItemCount: detail.normalizedItemCount,
      normalizedItemsEstimatedTotalValue: detail.normalizedItemsEstimatedTotalValue,
      normalizedItemsQuality: detail.normalizedItemsQuality,
      processingStage: detail.processingStage,
      lastProcessedAt: detail.lastProcessedAt,
      processUrl: detail.processUrl,
      analysisStatus: detail.analysisStatus ?? "NOT_ANALYZED",
      analysisId: detail.analysisId ?? null
    });
  }

  function applyDetail(detail: RadarOpportunity) {
    cacheDetail(detail);
    setItem(detail);

    // Generate business summary
    const summary = generateBusinessObjectSummary({
      objectRaw: detail.objectRaw,
      objectClean: detail.objectClean,
      items: detail.items.map(item => ({
        itemNumber: item.itemNumber?.toString(),
        description: item.description,
        cleanDescription: normalizeItemDescription(item.description || ""),
        quantity: item.quantity,
        unit: item.unit,
        estimatedUnitValue: item.estimatedUnitValue,
        estimatedTotalValue: item.estimatedTotalValue,
        source: "PNCP" as const,
        quality: item.itemDataQuality || "MEDIUM" as const
      }))
    }, {
      modality: detail.modality,
      categoryHint: detail.objectCategory
    });

    setBusinessSummary(summary);

    setAnalysisState({
      status: detail.analysisStatus ?? "NOT_ANALYZED",
      analysisId: detail.analysisId ?? null
    });
  }

  async function fetchRadarDetail(forceFresh = false) {
    if (!controlNumber) {
      throw new Error("Número de controle PNCP não informado para abrir o detalhe.");
    }

    const params = new URLSearchParams({
      numeroControlePncp: controlNumber
    });

    if (forceFresh) {
      params.set("_ts", String(Date.now()));
    }

    const result = await fetch(`/api/radar/opportunity?${params.toString()}`, {
      method: "GET",
      credentials: "include"
    });
    const payload = (await result.json().catch(() => null)) as
      | (RadarOpportunity & { error?: string })
      | null;

    if (!result.ok) {
      if (result.status === 401) {
        router.push("/login");
        return null;
      }

      throw new Error(
        payload?.error
          ? `${payload.error} (HTTP ${result.status})`
          : `Falha ao carregar os detalhes desta licitação. (HTTP ${result.status})`
      );
    }

    return {
      ...(payload as RadarOpportunity),
      analysisDocumentBundle: normalizeAnalysisDocumentBundle(
        (payload as RadarOpportunity & { analysisDocumentBundle?: unknown }).analysisDocumentBundle
      )
    } satisfies RadarOpportunity;
  }

  useEffect(() => {
    let active = true;

    async function loadDetail() {
      setIsLoading(true);
      setError(null);
      setImportError(null);

      try {
        const detail = await fetchRadarDetail();
        if (active && detail) {
          applyDetail(detail);
        }
      } catch (loadError) {
        if (active) {
          setItem(null);
          setError(
            loadError instanceof Error
              ? loadError.message
              : "Falha de comunicação ao carregar o detalhe da licitação."
          );
        }
      } finally {
        if (active) {
          setIsLoading(false);
        }
      }
    }

    void loadDetail();

    return () => {
      active = false;
    };
  }, [controlNumber, router]);

  function showToast(message: string) {
    setToastMessage(message);
    window.setTimeout(() => {
      setToastMessage((current) => (current === message ? null : current));
    }, 2600);
  }

  useEffect(() => {
    if (!analysisState.analysisId || analysisState.status === "ANALYZED") {
      setAnalysisStatusDetail(null);
      setAnalysisPollingError(null);
      setAnalysisPollingTimedOut(false);
      return;
    }

    let cancelled = false;
    let timeoutId: number | null = null;
    let consecutiveErrors = 0;
    const startedAt = Date.now();

    async function pollAnalysisStatus() {
      try {
        const response = await fetch(`/api/analysis/status/${analysisState.analysisId}`, {
          method: "GET",
          credentials: "include",
          cache: "no-store"
        });
        const payload = (await response.json().catch(() => null)) as
          | (AnalysisStatusResponse & { error?: string })
          | null;

        if (!response.ok || !payload) {
          throw new Error(payload?.error ?? "Não foi possível consultar o status da análise.");
        }

        if (cancelled) {
          return;
        }

        // Reset consecutive errors on success
        consecutiveErrors = 0;
        // Limpa qualquer erro transitório anterior assim que receber uma resposta OK
        setAnalysisPollingError(null);

        const pipelineStatus = resolveRadarAnalysisPipelineStatus(payload);
        const lifecycleStatus = resolveRadarAnalysisLifecycleStatus(payload);
        setAnalysisStatusDetail({
          ...payload,
          status: lifecycleStatus,
          pipelineStatus
        });

        if (lifecycleStatus === "completed") {
          setAnalysisPollingTimedOut(false);
          setAnalysisState((current) => ({
            ...current,
            status: "ANALYZED"
          }));
          setItem((current) =>
            current
              ? {
                  ...current,
                  analysisStatus: "ANALYZED",
                  analysisDocumentBundle:
                    normalizeAnalysisDocumentBundle(payload.analysisDocumentBundle) ?? current.analysisDocumentBundle
                }
              : current
          );
          void fetchRadarDetail(true)
            .then((detail) => {
              if (!cancelled && detail) {
                applyDetail(detail);
              }
            })
            .catch(() => {
              // Keep the status response visible even if the detail refresh fails.
            });
          return;
        }

        if (lifecycleStatus === "completed_preliminary") {
          setAnalysisState((current) => ({
            ...current,
            status: "PROCESSING"
          }));

          if (Date.now() - startedAt >= analysisPollingTimeoutMs) {
            setAnalysisPollingTimedOut(true);
            return;
          }

          timeoutId = window.setTimeout(pollAnalysisStatus, analysisPollingIntervalMs);
          return;
        }

        if (lifecycleStatus === "failed") {
          setAnalysisPollingTimedOut(false);
          setAnalysisPollingError("A análise não pôde ser concluída. Você pode tentar reenviar o edital.");
          return;
        }

        if (Date.now() - startedAt >= analysisPollingTimeoutMs) {
          setAnalysisPollingTimedOut(true);
          return;
        }

        timeoutId = window.setTimeout(pollAnalysisStatus, analysisPollingIntervalMs);
      } catch (statusError) {
        if (cancelled) {
          return;
        }

        consecutiveErrors += 1;

        // Limite atingido: agora sim exibimos a UI de erro.
        if (consecutiveErrors >= analysisPollingMaxConsecutiveErrors) {
          setAnalysisPollingError(
            statusError instanceof Error
              ? statusError.message
              : "Não foi possível consultar o status da análise."
          );

          // Continuar mostrando processamento se ainda dentro do timeout.
          if (Date.now() - startedAt < analysisPollingTimeoutMs) {
            timeoutId = window.setTimeout(pollAnalysisStatus, analysisPollingIntervalMs);
            return;
          }

          setAnalysisPollingTimedOut(true);
          return;
        }

        // Ainda dentro da tolerância: não mexer na UI, mantém in-progress.
        // Continua tentando silenciosamente até voltar a receber uma resposta OK.
        if (Date.now() - startedAt < analysisPollingTimeoutMs) {
          timeoutId = window.setTimeout(pollAnalysisStatus, analysisPollingIntervalMs);
        } else {
          setAnalysisPollingTimedOut(true);
        }
      }
    }

    void pollAnalysisStatus();

    return () => {
      cancelled = true;
      if (timeoutId) {
        window.clearTimeout(timeoutId);
      }
    };
  }, [analysisState.analysisId, analysisState.status, analysisPollingGeneration]);

  useEffect(() => {
    if (analysisState.status !== "PROCESSING") {
      setPollingElapsedSeconds(0);
      return;
    }

    const startedAt = Date.now();
    const interval = setInterval(() => {
      setPollingElapsedSeconds(Math.floor((Date.now() - startedAt) / 1000));
    }, 1000);
    return () => clearInterval(interval);
  }, [analysisState.status, analysisPollingGeneration]);

  function handleAddToAgenda() {
    if (!item || isAddingAgenda) {
      return;
    }

    startAgendaTransition(async () => {
      try {
        const response = await fetch("/api/agenda", {
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            opportunityId: item.numeroControlePncp,
            createdFrom: "radar-detail"
          })
        });

        if (!response.ok) {
          const payload = (await response.json().catch(() => null)) as { error?: string } | null;
          showToast(payload?.error ?? "Não foi possível adicionar esta licitação à Agenda.");
          return;
        }

        showToast("Licitação adicionada à Agenda.");
      } catch {
        showToast("Falha de comunicação ao adicionar à Agenda.");
      }
    });
  }

  function handleMonitor() {
    if (!item || isMonitoring) {
      return;
    }

    const sourceUrl = safePortalUrl ?? safeProcessUrl ?? safePncpUrl;

    if (!sourceUrl) {
      showToast("Nenhum portal oficial disponível para monitoramento.");
      return;
    }

    startMonitoringTransition(async () => {
      try {
        const response = await fetch("/api/monitoring-v2/items", {
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            sourceUrl,
            priority: resolveMonitoringPriority(item),
            title: formatRadarObjectTitle(item),
            description: getOpportunityObjectDisplay(item).clean,
            matchKeywords: extractKeywords(item).slice(0, 8)
          })
        });

        if (!response.ok) {
          const payload = (await response.json().catch(() => null)) as { error?: string } | null;
          showToast(payload?.error ?? "Não foi possível iniciar o monitoramento.");
          return;
        }

        showToast("Monitoramento iniciado para esta licitação.");
      } catch {
        showToast("Falha de comunicação ao iniciar monitoramento.");
      }
    });
  }

  function handleProposalAction() {
    if (analysisState.analysisId) {
      router.push(`/opportunities/${analysisState.analysisId}/proposal`);
      return;
    }

    showToast("Envie o edital para análise; a proposta será liberada após criar a licitação.");
    handleImport();
  }

  function handleImport(options?: { reanalyze?: boolean; sequencialArquivo?: number }) {
    if (!item) {
      return;
    }

    setImportError(null);
    setImportExperience({
      title: formatRadarEditalTitle(item),
      stage: "importing"
    });
    startImportTransition(async () => {
      try {
        const result = await fetch("/api/analysis/start", {
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            ...parsePncpAnalysisPayload(item.numeroControlePncp, options?.sequencialArquivo),
            reanalyze: Boolean(options?.reanalyze)
          })
        });

        if (!result.ok) {
          const payload = (await result.json().catch(() => null)) as
            | { error?: string; details?: unknown }
            | null;
          const message = formatStartAnalysisError(payload);
          setImportError(message);
          showToast(message);
          setImportExperience((current) =>
            current
              ? {
                  ...current,
                  stage: "error"
                }
              : null
          );
          return;
        }

        const payload = (await result.json()) as AnalysisStartResponse;
        const pipelineStatus = resolveRadarAnalysisPipelineStatus(payload);
        const lifecycleStatus = resolveRadarAnalysisLifecycleStatus(payload);
        setAnalysisState({
          status: pipelineStatus,
          analysisId: payload.analysisId
        });
        setAnalysisStatusDetail((current) =>
          payload.analysisId
            ? {
                ...current,
                analysisId: payload.analysisId,
                analysisRunId: payload.analysisRunId ?? current?.analysisRunId ?? null,
                jobId: payload.jobId ?? current?.jobId ?? null,
                status: lifecycleStatus,
                pipelineStatus
              }
            : current
        );
        setAnalysisPollingError(null);
        setAnalysisPollingTimedOut(false);
        setImportExperience((current) =>
          current
            ? {
                ...current,
                stage: "success"
              }
            : null
        );
        showToast(payload.message ?? "Edital enviado para análise");
        await pause(240);
        window.setTimeout(() => setImportExperience(null), 900);
        if (pipelineStatus === "ANALYZED") {
          const detail = await fetchRadarDetail(true).catch(() => null);
          if (detail) {
            applyDetail(detail);
          }
        } else if (payload.analysisId) {
          setAnalysisPollingGeneration((current) => current + 1);
        }
      } catch {
        const message = "Falha de comunicação ao enviar edital para análise.";
        setImportError(message);
        showToast(message);
        setImportExperience((current) =>
          current
            ? {
                ...current,
                stage: "error"
              }
            : null
        );
      }
    });
  }

  const safePncpUrl = normalizeSafeExternalUrl(item?.pncpUrl ?? null);
  const safeProcessUrl = normalizeSafeExternalUrl(item?.processUrl ?? null);
  const safePortalUrl = normalizeSafeExternalUrl(item?.portalSourceUrl ?? item?.sourceUrl ?? null);
  const analysisDocumentBundle = item?.analysisDocumentBundle
    ?? normalizeAnalysisDocumentBundle(analysisStatusDetail?.analysisDocumentBundle);

  function handleBack() {
    if (onClose) {
      onClose();
      return;
    }

    if (typeof window !== "undefined" && window.history.length > 1) {
      router.back();
      return;
    }

    router.push("/radar");
  }

  function handlePortalEnrichment() {
    if (!item || isEnrichingPortal) {
      return;
    }

    startPortalEnrichmentTransition(async () => {
      try {
        const response = await fetch("/api/radar/opportunity/enrich", {
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            opportunityId: item.numeroControlePncp
          })
        });
        const payload = (await response.json().catch(() => null)) as {
          result?: { status?: PortalEnrichmentStatus; error?: string | null };
          error?: string;
        } | null;

        if (!response.ok || !payload?.result) {
          setImportError(payload?.error ?? "Falha ao enriquecer dados do portal.");
          return;
        }

        setItem((current) =>
          current
            ? {
                ...current,
                portalStatus: payload.result?.status ?? current.portalStatus,
                enrichmentError: payload.result?.error ?? current.enrichmentError
              }
            : current
        );
      } catch {
        setImportError("Falha de comunicação ao enriquecer dados do portal.");
      }
    });
  }

  return (
    <div className={embedded ? "" : "space-y-4"}>
      <Card
        className={
          embedded
            ? "border-0 bg-transparent shadow-none"
            : "overflow-hidden rounded-none border-x-0 border-y border-neutral-200/30 shadow-none"
        }
      >
        <div className={cn("border-b border-neutral-200 flex flex-col gap-3 overflow-hidden", embedded ? "px-4 py-3 sm:px-5" : "px-4 py-3 sm:px-5")}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <Button type="button" variant="outline" size="sm" className="h-7 gap-1.5 rounded-lg px-2.5 border-neutral-200 bg-white/8 text-neutral-900 hover:bg-neutral-50 shrink-0" onClick={handleBack}>
                {embedded ? <X className="h-3.5 w-3.5" /> : <ArrowLeft className="h-3.5 w-3.5" />}
                {embedded ? "Fechar" : "Voltar"}
              </Button>
              {controlNumber ? (
                <span className="text-xs text-neutral-500">ID: {controlNumber}</span>
              ) : null}
            </div>
            {item ? (
              <div className="flex items-center gap-1.5">
                {analysisState.status === "NOT_ANALYZED" && !isImporting ? (
                  <span className="rounded-full border border-warning/30 bg-warning/10 px-2 py-0.5 text-xs font-medium text-amber-600">Pendente</span>
                ) : analysisState.status === "PROCESSING" ? (
                  <span className="rounded-full border border-primary/30 bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary animate-pulse">Analisando</span>
                ) : analysisState.status === "ANALYZED" ? (
                  <span className="rounded-full border border-success/30 bg-success/10 px-2 py-0.5 text-xs font-medium text-emerald-600">Analisado</span>
                ) : null}
              </div>
            ) : null}
          </div>
          
          <CardTitle className={cn(
            "leading-snug tracking-tight text-neutral-900 break-words w-full",
            embedded ? "text-base" : "text-sm sm:text-xl max-h-[4.5rem] line-clamp-2"
          )}>
            {item ? (getOpportunityObjectDisplay(item).clean || getOpportunityObjectDisplay(item).summary || item.caseName) : "Detalhe da licitação"}
          </CardTitle>

          {item ? (
            <div className={cn("grid grid-cols-2 gap-1.5 sm:grid-cols-4 overflow-hidden", embedded ? "gap-1" : "gap-2")}>
              {item.estimatedValue != null ? (
                <div className="group relative flex items-center gap-1.5 rounded-lg border border-neutral-200 bg-neutral-50 px-2 py-1.5 sm:px-2.5 sm:py-2 overflow-hidden" title={`Valor estimado: ${formatCurrency(item.estimatedValue)}`}>
                  <DollarSign className={cn("shrink-0 text-emerald-600", embedded ? "h-3 w-3" : "h-3.5 w-3.5")} />
                  <div className="min-w-0">
                    <p className={cn("font-medium text-neutral-500", embedded ? "text-xs" : "text-xs")}>Valor</p>
                    <p className={cn("font-semibold text-emerald-600 truncate", embedded ? "text-xs" : "text-xs sm:text-sm")}>{formatCurrency(item.estimatedValue)}</p>
                  </div>
                </div>
              ) : null}
              {(item.closingAt || item.openingAt) ? (
                <div className="group relative flex items-center gap-1.5 rounded-lg border border-neutral-200 bg-neutral-50 px-2 py-1.5 sm:px-2.5 sm:py-2 overflow-hidden" title={item.closingAt ? `Encerramento: ${formatCompactDateTime(item.closingAt)}` : `Abertura: ${formatCompactDateTime(item.openingAt!)}`}>
                  <CalendarClock className={cn("shrink-0 text-neutral-500", embedded ? "h-3 w-3" : "h-3.5 w-3.5")} />
                  <div className="min-w-0">
                    <p className={cn("font-medium text-neutral-500", embedded ? "text-xs" : "text-xs")}>Prazo</p>
                    <p className={cn("font-semibold text-neutral-900 truncate", embedded ? "text-xs" : "text-xs sm:text-sm")}>{item.closingAt ? formatCompactDateTime(item.closingAt) : formatCompactDateTime(item.openingAt!)}</p>
                  </div>
                </div>
              ) : null}
              {item.modality ? (
                <div className="flex items-center gap-1.5 rounded-lg border border-neutral-200 bg-neutral-50 px-2 py-1.5 sm:px-2.5 sm:py-2 overflow-hidden" title={`Modalidade: ${item.modality}`}>
                  <Gavel className={cn("shrink-0 text-neutral-500", embedded ? "h-3 w-3" : "h-3.5 w-3.5")} />
                  <div className="min-w-0">
                    <p className={cn("font-medium text-neutral-500", embedded ? "text-xs" : "text-xs")}>Modalidade</p>
                    <p className={cn("font-semibold text-neutral-900 truncate", embedded ? "text-xs" : "text-xs sm:text-sm")}>{item.modality}</p>
                  </div>
                </div>
              ) : null}
              <div className="flex items-center gap-1.5 rounded-lg border border-neutral-200 bg-neutral-50 px-2 py-1.5 sm:px-2.5 sm:py-2 overflow-hidden" title={`${item.agency} — ${[item.city, item.uf].filter(Boolean).join(", ") || "Local não informado"}`}>
                <Building2 className={cn("shrink-0 text-neutral-500", embedded ? "h-3 w-3" : "h-3.5 w-3.5")} />
                <div className="min-w-0">
                  <p className={cn("font-medium text-neutral-500 truncate", embedded ? "text-xs" : "text-xs")}>{item.agency}</p>
                  <p className={cn("font-semibold text-neutral-900 truncate", embedded ? "text-xs" : "text-xs sm:text-sm")}>{[item.city, item.uf].filter(Boolean).join(", ") || "Local não informado"}</p>
                </div>
              </div>
            </div>
          ) : null}
        </div>

        <CardContent className={cn("space-y-4", embedded ? "p-3" : "p-4")}>
          {isLoading ? (
            <div className="flex items-center gap-2 rounded-xl border border-primary/25 bg-primary/10 px-3 py-2 text-xs text-primary">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              {item ? "Atualizando dados do edital..." : "Carregando dados..."}
            </div>
          ) : null}

          {error ? (
            <div className="rounded-xl border border-destructive/25 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              {error}
            </div>
          ) : null}

          {importError ? (
            <div className="rounded-xl border border-destructive/25 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              {importError}
            </div>
          ) : null}

          {item ? (
            <>
              <div className="grid gap-3 lg:grid-cols-[1fr_auto]">
                <OpportunityDecisionPanel
                  item={item}
                  analysisState={analysisState}
                  analysisStatusDetail={analysisStatusDetail}
                  analysisPollingTimedOut={analysisPollingTimedOut}
                  analysisPollingError={analysisPollingError}
                  pollingElapsedSeconds={pollingElapsedSeconds}
                  isImporting={isImporting}
                  onAnalyze={() =>
                    handleImport({
                      reanalyze: analysisState.status === "ANALYZED"
                    })
                  }
                  onRetryPolling={() => {
                    setAnalysisPollingTimedOut(false);
                    setAnalysisPollingError(null);
                    setAnalysisPollingGeneration((g) => g + 1);
                  }}
                  onRetryAnalysis={() =>
                    handleImport({ reanalyze: true })
                  }
                />

                <ActionBar
                  item={item}
                  safePncpUrl={safePncpUrl}
                  safeProcessUrl={safeProcessUrl}
                  safePortalUrl={safePortalUrl}
                  analysisState={analysisState}
                  isImporting={isImporting}
                  isEnrichingPortal={isEnrichingPortal}
                  isAddingAgenda={isAddingAgenda}
                  isMonitoring={isMonitoring}
                  onAnalyze={() =>
                    handleImport({
                      reanalyze: analysisState.status === "ANALYZED"
                    })
                  }
                  onAddAgenda={handleAddToAgenda}
                  onMonitor={handleMonitor}
                  onEnrichPortal={handlePortalEnrichment}
                  onProposal={handleProposalAction}
                />
              </div>

              <div className={cn("flex flex-wrap items-center gap-1.5 text-xs", embedded && "hidden")}>
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full font-medium border border-blue-400/30 bg-primary/10 text-primary">
                  PNCP
                </span>
                {item.source && item.source !== "PNCP" && (
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full font-medium border border-violet-200 bg-violet-50 text-violet-700">
                    {item.source}
                  </span>
                )}
                {item.portalStatus === "ENRICHED" && (
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full font-medium border border-emerald-200 bg-emerald-50 text-emerald-700">
                    Dados complementares
                  </span>
                )}
                {item.estimatedValue == null && (
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full font-medium border border-amber-200 bg-amber-50 text-amber-700">
                    Orcamento nao informado
                  </span>
                )}
              </div>

              {/* Assistente IA — sempre visível, chat completo após análise */}
              {item && (
                <OpportunityAssistantSection
                  analysisId={analysisState.analysisId || null}
                  agency={item.agency}
                  object={item.objectSummary}
                  modality={item.modality}
                  estimatedValue={item.estimatedValue ? String(item.estimatedValue) : null}
                  sessionDate={item.closingAt}
                  controlNumber={item.numeroControlePncp}
                  uf={item.uf}
                  city={item.city}
                />
              )}

              {/* Score real via API — disponível em todas as visualizações } */}
              {item && (
                <OpportunityScoreCardApi
                  oportunidadeId={item.numeroControlePncp}
                />
              )}

              {/* Score do órgão - dados fiscais e operacionais */}
              {item && item.uf && (item.cnpj || item.city) && (
                <OrganConsolidatedScoreCard
                  cnpj={item.cnpj ?? undefined}
                  uf={item.uf}
                  municipio={item.city ?? undefined}
                />
              )}

              {/*
              ObjectSummaryCard e OpportunityScoreCard originais ocultos.
              Conteúdo substituído por OpportunityScoreCardApi (score real)
              e DetailTabs (informações de itens e resumidas).
              */}


              <section className={cn("mt-3", embedded && "hidden")}>
                <PriceIntelligenceCard numeroControlePncp={item.numeroControlePncp} />
              </section>

              <DetailTabs
                item={item}
                analysisState={analysisState}
                analysisDocumentBundle={analysisDocumentBundle}
                safePncpUrl={safePncpUrl}
                safeProcessUrl={safeProcessUrl}
                safePortalUrl={safePortalUrl}
                isImporting={isImporting}
                onAnalyze={() =>
                  handleImport({
                    reanalyze: analysisState.status === "ANALYZED"
                  })
                }
                onAnalyzeDocument={() =>
                  handleImport({
                    reanalyze: analysisState.status === "ANALYZED"
                  })
                }
                onProposal={handleProposalAction}
                className={embedded ? "pt-0" : ""}
              />
            </>
          ) : null}
        </CardContent>
      </Card>
      {importExperience ? (
        <AnalysisProgressModal
          open
          title={
            importExperience.stage === "error"
              ? "Falha ao enviar esta licitação"
              : importExperience.stage === "success"
                ? "Edital enviado"
                : "Enviando edital para análise"
          }
          subtitle={importExperience.title}
          steps={[]}
          activeStep={resolveDetailImportStepIndex(importExperience.stage)}
          status={
            importExperience.stage === "error"
              ? "error"
              : importExperience.stage === "success"
                ? "success"
                : "running"
          }
          progressPercent={resolveDetailImportProgress(importExperience.stage)}
          errorMessage={importError ?? "Não foi possível concluir a análise agora. Tente novamente."}
          successMessage="Edital enviado para análise"
          onClose={() => setImportExperience(null)}
          zIndexClassName="z-[90]"
        />
      ) : null}
      {toastMessage ? (
        <div className="fixed bottom-5 right-5 z-[91] max-w-sm rounded-lg border border-emerald-200 bg-white px-3 py-2 text-xs font-medium text-neutral-900 shadow-xl">
          {toastMessage}
        </div>
      ) : null}
    </div>
  );
}

function OpportunityDecisionPanel({
  item,
  analysisState,
  analysisStatusDetail,
  analysisPollingTimedOut,
  analysisPollingError,
  pollingElapsedSeconds,
  isImporting,
  onAnalyze,
  onRetryPolling,
  onRetryAnalysis,
}: {
  item: RadarOpportunity;
  analysisState: { status: AnalysisPipelineStatus; analysisId: string | null };
  analysisStatusDetail: AnalysisStatusResponse | null;
  analysisPollingTimedOut: boolean;
  analysisPollingError: string | null;
  pollingElapsedSeconds: number;
  isImporting: boolean;
  onAnalyze: () => void;
  onRetryPolling: () => void;
  onRetryAnalysis: () => void;
}) {
  const isPreliminary = analysisStatusDetail?.status === "completed_preliminary";
  const isProcessing = analysisState.status === "PROCESSING" && !analysisPollingTimedOut && !analysisPollingError && !isPreliminary;
  const isTimedOutOrError = analysisState.status === "PROCESSING" && (analysisPollingTimedOut || Boolean(analysisPollingError));
  const isCompleted = analysisState.status === "ANALYZED";

  if (isProcessing) {
    return (
      <section className="rounded-xl border border-primary/25 bg-primary/10 p-4 flex-1">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">
          Analise em andamento
        </p>
        <h3 className="mt-1 text-base font-semibold text-neutral-900">
          {pollingElapsedSeconds < 10
            ? "Aguardando inicio..."
            : pollingElapsedSeconds < 45
              ? "Baixando documentos..."
              : pollingElapsedSeconds < 120
                ? "Lendo edital..."
                : "Gerando análise..."}
        </h3>
        <div className="mt-2">
          <Progress
            value={
              pollingElapsedSeconds < 10
                ? 8
                : pollingElapsedSeconds < 45
                  ? 25
                  : pollingElapsedSeconds < 120
                    ? 55
                    : Math.min(92, 25 + (pollingElapsedSeconds / ((5 * 60) / 100)) * 0.75)
            }
            className="h-1.5"
          />
          <p className="mt-1 text-xs text-primary/60">
            {Math.floor(pollingElapsedSeconds / 60)}min {pollingElapsedSeconds % 60}s
          </p>
        </div>
      </section>
    );
  }

  if (isPreliminary) {
    return (
      <section className="rounded-xl border border-amber-300/25 bg-amber-50 p-4 flex-1">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-amber-700">
          Analise preliminar
        </p>
        <h3 className="mt-1 text-base font-semibold text-neutral-900">
          Analise inicial disponivel
        </h3>
        <p className="mt-1 text-xs text-amber-700/80">
          A analise completa ainda esta sendo finalizada.
        </p>
        {analysisStatusDetail?.reportUrl ? (
          <div className="mt-2">
            <Button asChild size="sm" className="gap-1.5 bg-amber-500 text-neutral-900 hover:bg-amber-400 rounded-lg text-xs">
              <a href={analysisStatusDetail.reportUrl}>Abrir análise atual</a>
            </Button>
          </div>
        ) : null}
      </section>
    );
  }

  if (isCompleted) {
    return (
      <section className="rounded-xl border border-emerald-400/25 bg-emerald-50 p-4 flex-1">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-emerald-700">
              Edital analisado
            </p>
            <h3 className="mt-1 text-base font-semibold text-neutral-900">
              {analysisStatusDetail?.decision ?? "Análise concluída"}
            </h3>
            {analysisStatusDetail?.summary ? (
              <p className="mt-1 text-xs leading-relaxed text-emerald-700/80 line-clamp-2">
                {analysisStatusDetail.summary}
              </p>
            ) : null}
          </div>
          {analysisState.analysisId ? (
            <Button asChild size="sm" className="gap-1.5 bg-emerald-600 text-white hover:bg-emerald-500 rounded-lg text-xs shrink-0">
              <a href={`/opportunities/${analysisState.analysisId}`}>
                <FileText className="h-3.5 w-3.5" />
                Ver análise
              </a>
            </Button>
          ) : null}
        </div>
      </section>
    );
  }

  if (isTimedOutOrError) {
    const isFailedPermanent = Boolean(analysisPollingError) && !analysisPollingTimedOut;
    return (
      <section className="rounded-xl border border-amber-200 bg-amber-50 p-4 flex-1">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-amber-700">
          {analysisPollingTimedOut
            ? "Verificação demorada"
            : isFailedPermanent
              ? "Análise interrompida"
              : "Erro na verificação"}
        </p>
        <h3 className="mt-1 text-base font-semibold text-neutral-900">
          {analysisPollingTimedOut
            ? "A análise ainda não foi concluída. Ela pode continuar processando em segundo plano."
            : isFailedPermanent
              ? "Não foi possível concluir a análise agora."
              : "Não foi possível verificar o status."}
        </h3>
        <div className="mt-2 flex flex-wrap gap-1.5">
          <Button type="button" size="sm" variant="outline" className="gap-1 rounded-lg text-xs" onClick={onRetryPolling}>
            Verificar novamente
          </Button>
          <Button type="button" size="sm" className="gap-1 bg-blue-600 text-white hover:bg-blue-500 rounded-lg text-xs" onClick={onRetryAnalysis}>
            Tentar novamente
          </Button>
        </div>
      </section>
    );
  }

  return (
    <section className="rounded-xl border border-neutral-200 bg-neutral-50 p-4 flex-1">
      <h3 className="text-base font-semibold text-neutral-900">
        Posso participar?
      </h3>
      <p className="mt-1 text-xs leading-relaxed text-neutral-500">
        {item.editalAvailable !== false
          ? "Clique em Analisar edital para obter decisão, riscos e documentos exigidos."
          : "O edital não foi encontrado. Você pode fazer upload manual ao analisar."}
      </p>
    </section>
  );
}

function OpportunityScoreCard({
  item,
  analysisState,
}: {
  item: RadarOpportunity;
  analysisState: { status: AnalysisPipelineStatus; analysisId: string | null };
}) {
  const daysUntil = getDaysUntil(item.closingAt);
  const recommendation = resolvePreliminaryRecommendation(item, analysisState);

  const score = useMemo(() => {
    let s = 0;

    if (daysUntil !== null) {
      if (daysUntil > 30) s += 30;
      else if (daysUntil > 14) s += 22;
      else if (daysUntil > 7) s += 14;
      else if (daysUntil > 2) s += 7;
      else s += 3;
    } else {
      s += 15;
    }

    if (item.normalizedItemsQuality === "HIGH") s += 25;
    else if (item.normalizedItemsQuality === "MEDIUM") s += 15;
    else s += 5;

    if (item.editalAvailable !== false) s += 20;
    else s += 5;

    const warningCount = item.warnings.length;
    if (warningCount === 0) s += 15;
    else if (warningCount <= 2) s += 8;
    else s += 3;

    if (analysisState.status === "ANALYZED") s += 10;
    else if (analysisState.status === "PROCESSING") s += 6;
    else s += 3;

    return Math.min(100, Math.max(0, s));
  }, [daysUntil, item, analysisState.status]);

  const gaugeAngle = (score / 100) * 180;
  const gaugeColor =
    score >= 70 ? "#22c55e" : score >= 45 ? "#eab308" : "#ef4444";

  const riskLabel = recommendation.risk;
  const riskColor =
    riskLabel === "Baixo"
      ? "border-emerald-200 bg-emerald-50 text-emerald-700"
      : riskLabel === "Médio"
        ? "border-amber-200 bg-amber-50 text-amber-700"
        : "border-rose-200 bg-destructive/10 text-destructive";

  const prazoLabel =
    daysUntil !== null
      ? daysUntil <= 0
        ? "Encerrado"
        : `${daysUntil}d`
      : "--";

  const prazoColor =
    daysUntil !== null
      ? daysUntil <= 2
        ? "border-rose-200 bg-destructive/10 text-destructive"
        : daysUntil <= 7
          ? "border-amber-200 bg-amber-50 text-amber-700"
          : "border-emerald-200 bg-emerald-50 text-emerald-700"
      : "border-neutral-200 bg-neutral-50 text-neutral-500";

  const aderenciaLabel = inferFitLabel(item);
  const aderenciaColor =
    aderenciaLabel === "Alta"
      ? "border-emerald-200 bg-emerald-50 text-emerald-700"
      : aderenciaLabel === "Baixa"
        ? "border-rose-200 bg-destructive/10 text-destructive"
        : "border-amber-200 bg-amber-50 text-amber-700";

  const r = 70;
  const cx = 80;
  const cy = 80;

  function polarToCartesian(angle: number) {
    const rad = ((180 - angle) * Math.PI) / 180;
    return { x: cx + r * Math.cos(rad), y: cy - r * Math.sin(rad) };
  }

  function describeArc(startAngle: number, endAngle: number) {
    const start = polarToCartesian(startAngle);
    const end = polarToCartesian(endAngle);
    const largeArc = endAngle - startAngle > 180 ? 1 : 0;
    return `M ${start.x} ${start.y} A ${r} ${r} 0 ${largeArc} 1 ${end.x} ${end.y}`;
  }

  const arcPath = describeArc(0, gaugeAngle);

  return (
    <section className="rounded-xl border border-neutral-200 bg-neutral-50 p-4 shadow-sm">
      <p className="text-xs font-semibold uppercase tracking-[0.16em] text-neutral-500">
        Score de Oportunidade
      </p>

      <div className="mt-3 flex flex-col items-center">
        <svg viewBox="0 0 160 100" className="w-36 h-auto">
          <path
            d={describeArc(0, 180)}
            fill="none"
            stroke="rgba(255,255,255,0.06)"
            strokeWidth="10"
            strokeLinecap="round"
          />
          <path
            d={arcPath}
            fill="none"
            stroke={gaugeColor}
            strokeWidth="10"
            strokeLinecap="round"
          />
          <text
            x={cx}
            y={cy - 8}
            textAnchor="middle"
            className="fill-foreground"
            style={{ fontSize: "28px", fontWeight: 700 }}
          >
            {score}
          </text>
          <text
            x={cx}
            y={cy + 6}
            textAnchor="middle"
            className="fill-muted-foreground"
            style={{ fontSize: "9px" }}
          >
            /100
          </text>
        </svg>
      </div>

      <div className="mt-3 flex flex-wrap justify-center gap-1.5">
        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border ${riskColor}`}>
          Risco: {riskLabel}
        </span>
        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border ${prazoColor}`}>
          Prazo: {prazoLabel}
        </span>
        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border ${aderenciaColor}`}>
          Aderencia: {aderenciaLabel}
        </span>
      </div>

      <div className="mt-3 rounded-lg border border-neutral-200 bg-neutral-50 p-2.5">
        <p className="text-xs font-medium text-neutral-900 leading-snug">
          {recommendation.status}
        </p>
        <p className="mt-0.5 text-xs leading-relaxed text-neutral-500 line-clamp-2">
          {recommendation.justification}
        </p>
      </div>
    </section>
  );
}

function ActionBar({
  item,
  safePncpUrl,
  safeProcessUrl,
  safePortalUrl,
  analysisState,
  isImporting,
  isEnrichingPortal,
  isAddingAgenda,
  isMonitoring,
  onAnalyze,
  onAddAgenda,
  onMonitor,
  onEnrichPortal,
  onProposal
}: {
  item: RadarOpportunity;
  safePncpUrl: string | null;
  safeProcessUrl: string | null;
  safePortalUrl: string | null;
  analysisState: { status: AnalysisPipelineStatus; analysisId: string | null };
  isImporting: boolean;
  isEnrichingPortal: boolean;
  isAddingAgenda: boolean;
  isMonitoring: boolean;
  onAnalyze: () => void;
  onAddAgenda: () => void;
  onMonitor: () => void;
  onEnrichPortal: () => void;
  onProposal: () => void;
}) {
  const [linksOpen, setLinksOpen] = useState(false);
  const externalLinks = [
    safePncpUrl ? { label: "Portal oficial", href: safePncpUrl } : null,
    safeProcessUrl ? { label: "Processo", href: safeProcessUrl } : null,
    safePortalUrl ? { label: "Portal da licitação", href: safePortalUrl } : null,
  ].filter(Boolean) as { label: string; href: string }[];

  return (
    <div className="flex flex-col gap-2 rounded-xl border border-neutral-200 bg-neutral-50 p-3">
      <Button
        type="button"
        size="sm"
        className="gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-500 w-full justify-center"
        disabled={isImporting}
        onClick={onAnalyze}
      >
        {isImporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
        {isImporting ? "Analisando..." : analysisState.status === "ANALYZED" ? "Reanalisar edital" : "Analisar edital"}
      </Button>

      <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-1.5">
        {analysisState.analysisId ? (
          <Button asChild type="button" size="sm" variant="ghost" className="h-7 gap-1 rounded-lg px-2 text-xs text-neutral-500 hover:bg-neutral-50 hover:text-neutral-900 justify-start">
            <a href={`/opportunities/${analysisState.analysisId}`}>
              <PlusCircle className="h-3 w-3" />
              Minhas Licitacoes
            </a>
          </Button>
        ) : null}

        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="h-7 gap-1 rounded-lg px-2 text-xs text-neutral-500 hover:bg-neutral-50 hover:text-neutral-900 justify-start"
          disabled={isAddingAgenda}
          onClick={onAddAgenda}
        >
          {isAddingAgenda ? <Loader2 className="h-3 w-3 animate-spin" /> : <CalendarClock className="h-3 w-3" />}
          Agenda
        </Button>

        <Button type="button" size="sm" variant="ghost" className="h-7 gap-1 rounded-lg px-2 text-xs text-neutral-500 hover:bg-neutral-50 hover:text-neutral-900 justify-start" onClick={onProposal}>
          <ClipboardList className="h-3 w-3" />
          Proposta
        </Button>

        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="h-7 gap-1 rounded-lg px-2 text-xs text-neutral-500 hover:bg-neutral-50 hover:text-neutral-900 justify-start"
          disabled={isMonitoring}
          onClick={onMonitor}
        >
          {isMonitoring ? <Loader2 className="h-3 w-3 animate-spin" /> : <Target className="h-3 w-3" />}
          Monitorar
        </Button>

        {externalLinks.length > 0 ? (
          <div className="relative col-span-2 sm:col-span-1">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-7 gap-1 rounded-lg px-2 text-xs text-neutral-500 hover:bg-neutral-50 hover:text-neutral-500 justify-start w-full"
              onClick={() => setLinksOpen((v) => !v)}
            >
              <ExternalLink className="h-3 w-3" />
              Links
              <ChevronDown className={`h-2.5 w-2.5 transition-transform ${linksOpen ? "rotate-180" : ""}`} />
            </Button>
            {linksOpen ? (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setLinksOpen(false)} />
                <div className="absolute right-0 top-full z-50 mt-1 min-w-[180px] overflow-hidden rounded-lg border border-neutral-200 bg-white py-1 shadow-2xl">
                  {externalLinks.map((link) => (
                    <a
                      key={link.href}
                      href={link.href}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center justify-between gap-2 px-3 py-1.5 text-xs text-neutral-500 hover:bg-neutral-50"
                      onClick={() => setLinksOpen(false)}
                    >
                      {link.label}
                      <ExternalLink className="h-3 w-3 shrink-0 text-neutral-500" />
                    </a>
                  ))}
                </div>
              </>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}

function RecommendationBanner({
  item,
  analysisState
}: {
  item: RadarOpportunity;
  analysisState: { status: AnalysisPipelineStatus; analysisId: string | null };
}) {
  const recommendation = resolvePreliminaryRecommendation(item, analysisState);

  return (
    <section className={`rounded-xl border p-3 ${recommendation.surface}`}>
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-neutral-500">
            Recomendação preliminar
          </p>
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <span className={`rounded-full border px-2 py-0.5 text-xs font-semibold ${recommendation.badge}`}>
              {recommendation.status}
            </span>
            <span className="text-xs text-neutral-500">{recommendation.justification}</span>
          </div>
        </div>
        <div className="grid gap-1.5 sm:grid-cols-2 lg:min-w-[420px] lg:grid-cols-4">
          <CompactSignal label="Valor estimado" value={formatCurrency(item.estimatedValue)} />
          <CompactSignal label="Prazo" value={formatDeadlineSignal(item.closingAt)} />
          <CompactSignal label="Risco" value={recommendation.risk} />
          <CompactSignal label="Aderência" value={recommendation.fit} />
        </div>
      </div>
      {analysisState.status !== "NOT_ANALYZED" ? (
        <div className="mt-2">
          <SourceMetaBadge tone={analysisState.status === "ANALYZED" ? "success" : "warning"}>
            {formatAnalysisBadge(analysisState.status, item)}
          </SourceMetaBadge>
        </div>
      ) : null}
    </section>
  );
}

function ObjectSummaryCard({
  item,
  analysisState
}: {
  item: RadarOpportunity;
  analysisState: { status: AnalysisPipelineStatus; analysisId: string | null };
}) {
  const officialObject = getOpportunityObjectDisplay(item);

  const businessSummary = generateBusinessObjectSummary({
    objectRaw: item.objectRaw,
    objectClean: item.objectClean,
    items: item.items.map(i => ({
      itemNumber: i.itemNumber?.toString(),
      description: i.description,
      cleanDescription: normalizeItemDescription(i.description || ""),
      quantity: i.quantity,
      unit: i.unit,
      estimatedUnitValue: i.estimatedUnitValue,
      estimatedTotalValue: i.estimatedTotalValue,
      source: "PNCP" as const,
      quality: i.itemDataQuality || "MEDIUM" as const
    }))
  }, {
    modality: item.modality,
    categoryHint: item.objectCategory
  });

  const hasAttentionPoints = businessSummary.attentionPoints.length > 0;

  return (
    <section className="rounded-xl border border-neutral-200 bg-neutral-50 p-4 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-neutral-500">
          Resumo do objeto
        </p>
        <SourceMetaBadge tone={analysisState.status === "ANALYZED" ? "success" : "warning"}>
          {analysisState.status === "ANALYZED" ? "Analisado" : "Pendente"}
        </SourceMetaBadge>
      </div>

      <p className="mt-2 text-sm leading-6 text-neutral-900">
        {businessSummary.summary}
      </p>

      <div className="mt-3 flex flex-wrap gap-1.5">
        {businessSummary.category ? (
          <span className="rounded-full border border-neutral-200 bg-neutral-50 px-2 py-0.5 text-xs font-medium text-neutral-500">
            {businessSummary.category}
          </span>
        ) : null}
        {businessSummary.subtype ? (
          <span className="rounded-full border border-neutral-200 bg-neutral-50 px-2 py-0.5 text-xs font-medium text-neutral-500">
            {businessSummary.subtype}
          </span>
        ) : null}
        {item.modality ? (
          <span className="rounded-full border border-neutral-200 bg-neutral-50 px-2 py-0.5 text-xs font-medium text-neutral-500">
            {item.modality}
          </span>
        ) : null}
      </div>

      {hasAttentionPoints ? (
        <div className="mt-3 space-y-1.5">
          {businessSummary.attentionPoints.slice(0, 3).map((point: string) => (
            <div key={point} className="flex items-start gap-1.5 text-xs text-amber-700/80">
              <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0 text-amber-600" />
              <span>{point}</span>
            </div>
          ))}
        </div>
      ) : null}
    </section>
  );
}

function PrimaryInformation({
  item,
  analysisState
}: {
  item: RadarOpportunity;
  analysisState: { status: AnalysisPipelineStatus; analysisId: string | null };
}) {
  return (
    <section className="space-y-2">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-neutral-500">
            Informações principais
          </p>
          <h3 className="text-sm font-semibold text-neutral-900">
            Dados operacionais da licitação
          </h3>
        </div>
        <SourceMetaBadge tone={analysisState.status === "ANALYZED" ? "success" : "warning"}>
          {formatAnalysisBadge(analysisState.status, item)}
        </SourceMetaBadge>
      </div>
      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        <MiniMeta icon={CalendarClock} label="Abertura" value={formatCompactDate(item.openingAt)} />
        <MiniMeta icon={CalendarClock} label="Encerramento" value={formatCompactDate(item.closingAt)} />
        <MiniMeta icon={CalendarClock} label="Publicação" value={formatCompactDate(item.publishedAt)} />
        <MiniMeta icon={ShieldCheck} label="Situação" value={item.status ?? "Não informado"} />
        <MiniMeta icon={FileText} label="Itens" value={formatInteger(item.summary.itemsCount)} />
        <MiniMeta icon={DollarSign} label="Total dos itens" value={formatCurrency(item.summary.totalEstimatedItemsValue)} highlight />
        <MiniMeta icon={ShieldCheck} label="Com resultado" value={formatInteger(item.summary.itemsWithPublishedResult)} />
        <MiniMeta icon={DollarSign} label="Média unitária" value={formatCurrency(item.summary.averageReferenceUnitValue)} />
        <MiniMeta icon={Gavel} label="Órgão" value={item.agency} />
        <MiniMeta icon={MapPin} label="Local" value={formatLocation(item.city, item.uf)} />
        <MiniMeta icon={FileText} label="ID PNCP" value={item.pncpControlNumber ?? item.numeroControlePncp} />
        <MiniMeta icon={DollarSign} label="Valor estimado" value={formatCurrency(item.estimatedValue)} highlight />
      </div>
    </section>
  );
}

function DetailTabs({
  item,
  analysisState,
  analysisDocumentBundle,
  safePncpUrl,
  safeProcessUrl,
  safePortalUrl,
  isImporting,
  onAnalyze,
  onAnalyzeDocument,
  onProposal,
  className
}: {
  item: RadarOpportunity;
  analysisState: { status: AnalysisPipelineStatus; analysisId: string | null };
  analysisDocumentBundle: AnalysisDocumentBundle | null;
  safePncpUrl: string | null;
  safeProcessUrl: string | null;
  safePortalUrl: string | null;
  isImporting: boolean;
  onAnalyze: () => void;
  onAnalyzeDocument: (document: RadarOpportunityDocument) => void;
  onProposal: () => void;
  className?: string;
}) {
  const [itemsRefreshKey, setItemsRefreshKey] = useState(0);
  const displayItems = selectDisplayItems(item);
  const risks = buildRiskItems(item, analysisState);
  const habilitationItems = buildHabilitationItems(item, analysisState);
  const allRiskAndHabilitation = [...habilitationItems, ...risks];

  return (
    <section className={cn("rounded-xl border border-neutral-200 bg-neutral-50 p-4 shadow-sm", className)}>
      <Tabs defaultValue="overview" className="space-y-3">
        <TabsList className="h-auto flex-wrap justify-start gap-1 p-1">
          <TabsTrigger value="overview">Resumo</TabsTrigger>
          <TabsTrigger value="items">Itens</TabsTrigger>
          <TabsTrigger value="risks">Riscos e Habilitação</TabsTrigger>
          <TabsTrigger value="files">Documentos</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="space-y-3">
          <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
            <OverviewField label="Órgão" value={item.agency} />
            <OverviewField label="Local" value={formatLocation(item.city, item.uf)} />
            <OverviewField label="Modalidade" value={item.modality ?? item.publicBiddingModality ?? "Não informada"} />
            <OverviewField label="Situação" value={item.status ?? "Não informada"} />
            <OverviewField label="Abertura" value={formatCompactDate(item.openingAt)} />
            <OverviewField label="Encerramento" value={formatCompactDate(item.closingAt)} />
            <OverviewField label="Valor estimado" value={formatCurrency(item.estimatedValue)} />
            <OverviewField label="Controle PNCP" value={item.numeroControlePncp} />
            <OverviewField label="Fonte" value={formatOpportunitySource(item.source)} />
          </div>
          <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-3">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-neutral-500">
              Objeto
            </p>
            <p className="mt-1.5 text-sm leading-6 text-neutral-900">
              {getOpportunityObjectDisplay(item).clean || "Objeto não informado no retorno público."}
            </p>
          </div>
          {item.warnings.length > 0 ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-amber-700">
              <p className="text-xs font-semibold">Observações relevantes</p>
              <ul className="mt-1.5 space-y-1 text-xs leading-5 text-amber-700/80">
                {item.warnings.map((warning) => (
                  <li key={warning}>• {warning}</li>
                ))}
              </ul>
            </div>
          ) : null}
        </TabsContent>

        <TabsContent value="items" className="space-y-3">
          <SectionHeader
            title="Itens e valores"
            description={`${displayItems.length} item(ns) estruturados a partir do PNCP ou portal.`}
          />
          <ItemsTable
            items={displayItems}
            numeroControlePncp={item.numeroControlePncp}
            refreshKey={itemsRefreshKey}
            onRefresh={() => setItemsRefreshKey((k) => k + 1)}
          />
        </TabsContent>

        <TabsContent value="risks" className="space-y-3">
          <SectionHeader
            title="Riscos e habilitação"
            description="Exigências documentais, riscos e pontos de atenção para decisão."
          />
          {analysisState.status !== "ANALYZED" && allRiskAndHabilitation.length === 0 ? (
            <EmptyAnalysisPrompt
              title="Analise o edital para identificar riscos e exigências."
              actionLabel={isImporting ? "Analisando..." : "Analisar edital"}
              loading={isImporting}
              onAction={onAnalyze}
            />
          ) : (
            <div className="grid gap-2 md:grid-cols-2">
              {allRiskAndHabilitation.map((entry) => (
                <RiskOrRequirementCard key={entry.title} {...entry} />
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="files" className="space-y-3">
          <SectionHeader
            title="Documentos"
            description="Editais, anexos e páginas oficiais usados para análise."
          />
          <FilesPanel
            item={item}
            analysisDocumentBundle={analysisDocumentBundle}
            safePncpUrl={safePncpUrl}
            safeProcessUrl={safeProcessUrl}
            safePortalUrl={safePortalUrl}
            analysisState={analysisState}
            isImporting={isImporting}
            onAnalyzeDocument={onAnalyzeDocument}
          />
        </TabsContent>
      </Tabs>
    </section>
  );
}

function ItemsTable({ items, numeroControlePncp, refreshKey, onRefresh }: { items: RadarOpportunityItem[]; numeroControlePncp: string; refreshKey?: number; onRefresh?: () => void }) {

  if (items.length === 0) {
    return (
      <div className="rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-8 text-center">
        <FileText className="mx-auto h-5 w-5 text-neutral-500" />
        <p className="mt-2 text-xs font-semibold text-neutral-900">Nenhum item estruturado</p>
        <p className="mt-0.5 text-xs text-neutral-500">
          O PNCP não retornou itens para este processo.
        </p>
      </div>
    );
  }

  return (
    <div className="overflow-x-auto rounded-lg border border-neutral-200">
      <table className="min-w-[1000px] text-left text-xs">
        <thead className="bg-neutral-50 text-xs uppercase tracking-[0.06em] text-neutral-500">
          <tr>
            <th className="px-2.5 py-2">Item</th>
            <th className="px-2.5 py-2">Descrição</th>
            <th className="px-2.5 py-2">Qtd</th>
            <th className="px-2.5 py-2">Unidade</th>
            <th className="px-2.5 py-2">Valor unit.</th>
            <th className="px-2.5 py-2">Valor total</th>
            <th className="px-2.5 py-2">CATMAT</th>
            <th className="px-2.5 py-2">Qualidade</th>
          </tr>
        </thead>
        <tbody key={refreshKey}>
          {items.map((entry, index) => (
            <tr key={`${entry.itemNumber ?? "na"}-${index}`} className="border-t border-neutral-200 align-top">
              <td className="px-2.5 py-2 font-medium text-neutral-900">
                {entry.itemNumber != null ? String(entry.itemNumber) : "-"}
              </td>
              <td className="px-2.5 py-2 text-neutral-900">
                <p className="line-clamp-2 max-w-[320px]">
                  {stripHtmlToText(entry.description) || "-"}
                </p>
                {entry.additionalInfo ? (
                  <p className="mt-0.5 line-clamp-2 text-xs text-neutral-500">
                    {stripHtmlToText(entry.additionalInfo)}
                  </p>
                ) : null}
              </td>
              <td className="px-2.5 py-2 text-neutral-900">{formatDecimal(entry.quantity)}</td>
              <td className="px-2.5 py-2 text-neutral-900">{entry.unit ?? "-"}</td>
              <td className="px-2.5 py-2 text-neutral-900">{formatCurrency(entry.estimatedUnitValue)}</td>
              <td className="px-2.5 py-2 text-neutral-900">{formatCurrency(entry.estimatedTotalValue)}</td>
              <td className="px-2.5 py-2">
                {entry.id ? (
                  <ItemCatmatSelector
                    itemId={entry.id}
                    itemDescription={entry.description}
                    currentCatmat={entry.catmatCode ?? null}
                    currentCatser={entry.catserCode ?? null}
                    currentSource={entry.catalogCodeSource ?? null}
                    currentConfidence={entry.catalogCodeConfidence ?? null}
                    numeroControlePncp={numeroControlePncp}
                    onRecalculate={() => onRefresh?.()}
                  />
                ) : (
                  <span className="rounded-full border border-neutral-200 bg-neutral-50 px-1.5 py-0.5 text-xs text-neutral-500">
                    {entry.catmatCode ? `CATMAT ${entry.catmatCode}` : entry.catserCode ? `CATSER ${entry.catserCode}` : "Sem código"}
                  </span>
                )}
              </td>
              <td className="px-2.5 py-2">
                <span className={`rounded-full border px-1.5 py-0.5 text-xs font-medium ${
                  entry.itemDataQuality === "HIGH"
                    ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                    : entry.itemDataQuality === "MEDIUM"
                    ? "border-amber-200 bg-amber-50 text-amber-700"
                    : "border-rose-300/40 bg-rose-300/10 text-destructive"
                }`}>
                  {entry.itemDataQuality === "HIGH" ? "Alta" : entry.itemDataQuality === "MEDIUM" ? "Média" : "Baixa"}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function FilesPanel({
  item,
  analysisDocumentBundle,
  safePncpUrl,
  safeProcessUrl,
  safePortalUrl,
  analysisState,
  isImporting,
  onAnalyzeDocument
}: {
  item: RadarOpportunity;
  analysisDocumentBundle: AnalysisDocumentBundle | null;
  safePncpUrl: string | null;
  safeProcessUrl: string | null;
  safePortalUrl: string | null;
  analysisState: { status: AnalysisPipelineStatus; analysisId: string | null };
  isImporting: boolean;
  onAnalyzeDocument: (document: RadarOpportunityDocument) => void;
}) {
  const [showAllDocs, setShowAllDocs] = useState(false);
  const visibleDocs = showAllDocs ? item.documents : item.documents.slice(0, 3);
  const hasMoreDocs = item.documents.length > 3;

  return (
    <div className="space-y-2">
      {item.documents.length > 1 ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-700">
          {item.documents.length} documentos disponiveis. A análise completa usará edital, TR, ETP e anexos.
        </div>
      ) : null}
      {analysisDocumentBundle?.warnings.length ? (
        <div className="rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-2 text-xs text-neutral-900">
          {analysisDocumentBundle.warnings[0]}
        </div>
      ) : null}
      <div className="flex flex-wrap gap-1.5">
        {safePncpUrl ? (
          <Button asChild variant="outline" size="sm" className="h-7 gap-1 rounded-lg text-xs">
            <a href={safePncpUrl} target="_blank" rel="noreferrer">
              Portal oficial
              <ExternalLink className="h-3 w-3" />
            </a>
          </Button>
        ) : null}
        {safeProcessUrl ? (
          <Button asChild variant="outline" size="sm" className="h-7 gap-1 rounded-lg text-xs">
            <a href={safeProcessUrl} target="_blank" rel="noreferrer">
              Processo
              <ExternalLink className="h-3 w-3" />
            </a>
          </Button>
        ) : null}
        {safePortalUrl ? (
          <Button asChild variant="outline" size="sm" className="h-7 gap-1 rounded-lg text-xs">
            <a href={safePortalUrl} target="_blank" rel="noreferrer">
              Abrir no portal
              <ExternalLink className="h-3 w-3" />
            </a>
          </Button>
        ) : null}
      </div>

      {item.documents.length > 0 ? (
        <>
          <div className="grid gap-2 md:grid-cols-2">
            {visibleDocs.map((document) => {
              const bundleDocument = findBundleDocument(analysisDocumentBundle, document);

              return (
            <div key={document.url} className="rounded-lg border border-neutral-200 bg-neutral-50 p-3">
              <div className="flex items-start gap-2.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-blue-400/20 bg-primary/10 text-primary">
                  <FileArchive className="h-3.5 w-3.5" />
                </span>
                <div className="min-w-0">
                  <p className="line-clamp-1 text-xs font-semibold text-neutral-900">{document.title}</p>
                  <p className="mt-0.5 text-xs text-neutral-500">{document.type ?? "Documento oficial"} • PNCP</p>
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {bundleDocument?.usedInAnalysis ? (
                      <SourceMetaBadge tone="success">Analisado</SourceMetaBadge>
                    ) : null}
                    {bundleDocument?.readStatus === "LIDO" ? (
                      <SourceMetaBadge tone="success">Lido</SourceMetaBadge>
                    ) : bundleDocument?.readStatus === "ERRO" ? (
                      <SourceMetaBadge tone="danger">Erro</SourceMetaBadge>
                    ) : (
                      <SourceMetaBadge tone={analysisState.status === "ANALYZED" ? "success" : "warning"}>
                        {analysisState.status === "ANALYZED" ? "Lido" : "Pendente"}
                      </SourceMetaBadge>
                    )}
                  </div>
                </div>
              </div>
              <div className="mt-2 flex flex-wrap gap-1">
                <a
                  href={document.url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded-md border border-neutral-200 bg-neutral-50 px-2 py-1 text-xs font-medium text-neutral-900 hover:bg-neutral-100/60"
                >
                  <Eye className="h-3 w-3" />
                  Abrir
                </a>
                <a
                  href={document.url}
                  target="_blank"
                  rel="noreferrer"
                  download
                  className="inline-flex items-center gap-1 rounded-md border border-neutral-200 bg-neutral-50 px-2 py-1 text-xs font-medium text-neutral-900 hover:bg-neutral-100/60"
                >
                  <Download className="h-3 w-3" />
                  Baixar
                </a>
                <button
                  type="button"
                  className="inline-flex items-center gap-1 rounded-md border border-neutral-200 bg-neutral-50 px-2 py-1 text-xs font-medium text-neutral-900 hover:bg-neutral-100/60 disabled:opacity-55"
                  disabled={isImporting}
                  onClick={() => onAnalyzeDocument(document)}
                >
                  {isImporting ? <Loader2 className="h-3 w-3 animate-spin" /> : <Sparkles className="h-3 w-3" />}
                  Processar
                </button>
              </div>
            </div>
            );
          })}
          </div>
          {hasMoreDocs ? (
            <button
              type="button"
              onClick={() => setShowAllDocs(!showAllDocs)}
              className="w-full text-center text-xs text-primary hover:text-primary py-1.5 rounded-lg hover:bg-neutral-100 transition-colors"
            >
              {showAllDocs ? "Mostrar menos" : `Mostrar mais ${item.documents.length - 3} documentos`}
            </button>
          ) : null}
        </>
      ) : (
        <div className="rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-6 text-center">
          <FileArchive className="mx-auto h-4 w-4 text-neutral-500" />
          <p className="mt-1.5 text-xs text-neutral-500">
            Nenhum arquivo público retornado pelo PNCP.
          </p>
        </div>
      )}
    </div>
  );
}

function ProposalPanel({
  item,
  items,
  analysisState,
  onProposal
}: {
  item: RadarOpportunity;
  items: RadarOpportunityItem[];
  analysisState: { status: AnalysisPipelineStatus; analysisId: string | null };
  onProposal: () => void;
}) {
  return (
    <div className="grid gap-3 xl:grid-cols-[1fr_260px]">
      <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-3">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-neutral-500">
          Dados que serão usados
        </p>
        <div className="mt-2 grid gap-1.5 text-xs text-neutral-500 md:grid-cols-2">
          <p><span className="font-semibold text-neutral-900">Licitação:</span> {formatRadarEditalTitle(item)}</p>
          <p><span className="font-semibold text-neutral-900">Modalidade:</span> {item.modality ?? item.publicBiddingModality ?? "Não informada"}</p>
          <p><span className="font-semibold text-neutral-900">Órgão:</span> {item.agency}</p>
          <p><span className="font-semibold text-neutral-900">Valor:</span> {formatCurrency(item.estimatedValue)}</p>
          <p className="md:col-span-2"><span className="font-semibold text-neutral-900">Objeto:</span> {getOpportunityObjectDisplay(item).clean || "Objeto não informado."}</p>
          <p><span className="font-semibold text-neutral-900">Itens:</span> {formatInteger(items.length)}</p>
          <p><span className="font-semibold text-neutral-900">Base:</span> PNCP e dados salvos</p>
        </div>
      </div>
      <div className="rounded-xl border border-blue-400/20 bg-blue-400/[0.06] p-3">
        <p className="text-xs font-semibold text-primary">Geração de proposta</p>
        <p className="mt-1 text-xs leading-5 text-primary/70">
          A proposta usa número, órgão, modalidade, objeto, itens e valores do PNCP.
        </p>
        {analysisState.analysisId ? (
          <div className="mt-3 grid gap-1.5">
            <Button type="button" size="sm" className="gap-1.5 rounded-lg text-xs" onClick={onProposal}>
              <ClipboardList className="h-3.5 w-3.5" />
              Gerar proposta
            </Button>
            <Button type="button" size="sm" variant="outline" className="gap-1.5 rounded-lg text-xs" onClick={onProposal}>
              Pré-visualizar
            </Button>
          </div>
        ) : (
          <EmptyAnalysisPrompt
            title="Envie para análise antes de gerar proposta."
            actionLabel="Analisar edital"
            loading={false}
            onAction={onProposal}
          />
        )}
      </div>
    </div>
  );
}

function CompactSignal({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-neutral-200 bg-neutral-50 px-2.5 py-2">
      <p className="text-xs font-semibold uppercase tracking-[0.12em] text-neutral-500">
        {label}
      </p>
      <p className="mt-0.5 line-clamp-1 text-xs font-semibold text-neutral-900">{value}</p>
    </div>
  );
}

function ObjectAttribute({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-neutral-200 bg-neutral-50 p-3">
      <p className="text-xs font-semibold uppercase tracking-[0.14em] text-neutral-500">
        {label}
      </p>
      <p className="mt-1 text-xs font-semibold leading-5 text-neutral-900">{value}</p>
    </div>
  );
}

function PanelMessage({
  icon,
  title,
  text
}: {
  icon: ReactNode;
  title: string;
  text: string;
}) {
  return (
    <div className="flex min-h-[120px] flex-col items-center justify-center gap-1.5 text-center">
      {icon}
      <p className="text-xs font-semibold text-neutral-900">{title}</p>
      <p className="max-w-md text-xs leading-5 text-neutral-500">{text}</p>
    </div>
  );
}

function SimpleMarkdown({ text }: { text: string }) {
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);

  return (
    <div className="space-y-1.5 text-xs leading-5 text-neutral-500">
      {lines.map((line, index) => {
        if (line.startsWith("### ")) {
          return (
            <p key={`${line}-${index}`} className="pt-1 text-xs font-semibold text-neutral-900">
              {line.replace(/^###\s+/, "")}
            </p>
          );
        }

        if (line.startsWith("- ") || line.startsWith("* ")) {
          return (
            <p key={`${line}-${index}`} className="pl-2.5 text-neutral-500">
              <span className="mr-1.5 text-primary">•</span>
              {line.replace(/^[-*]\s+/, "")}
            </p>
          );
        }

        return <p key={`${line}-${index}`}>{line}</p>;
      })}
    </div>
  );
}

function OverviewField({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-neutral-200 bg-neutral-50 px-2.5 py-2">
      <p className="text-xs font-semibold uppercase tracking-[0.14em] text-neutral-500">
        {label}
      </p>
      <p className="mt-1 line-clamp-2 break-words text-sm font-medium text-neutral-900">{value}</p>
    </div>
  );
}

function SectionHeader({ title, description }: { title: string; description: string }) {
  return (
    <div>
      <p className="text-sm font-semibold text-neutral-900">{title}</p>
      <p className="mt-0.5 text-xs leading-5 text-neutral-500">{description}</p>
    </div>
  );
}

function EmptyAnalysisPrompt({
  title,
  actionLabel,
  loading,
  onAction
}: {
  title: string;
  actionLabel: string;
  loading: boolean;
  onAction: () => void;
}) {
  return (
    <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-4 text-center">
      <Sparkles className="mx-auto h-4 w-4 text-primary" />
      <p className="mt-1.5 text-xs font-semibold text-neutral-900">{title}</p>
      <Button
        type="button"
        size="sm"
        className="mt-3 gap-1.5 bg-blue-600 text-white hover:bg-blue-500 rounded-lg text-xs"
        disabled={loading}
        onClick={onAction}
      >
        {loading ? <Loader2 className="h-3 w-3 animate-spin" /> : <Sparkles className="h-3 w-3" />}
        {actionLabel}
      </Button>
    </div>
  );
}

function RiskOrRequirementCard({ title, detail, level }: AdvisoryEntry) {
  const tone =
    level === "alto"
      ? "border-rose-300/40 bg-rose-300/10 text-destructive"
      : level === "médio" || level === "atenção"
        ? "border-amber-200 bg-amber-50 text-amber-700"
        : "border-emerald-200 bg-emerald-50 text-emerald-700";

  return (
    <div className="rounded-lg border border-neutral-200 bg-neutral-50 p-3">
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs font-semibold text-neutral-900">{title}</p>
        <span className={`shrink-0 rounded-full border px-1.5 py-0.5 text-xs font-semibold uppercase ${tone}`}>
          {level}
        </span>
      </div>
      <p className="mt-1 text-xs leading-5 text-neutral-500">{detail}</p>
    </div>
  );
}

function MiniMeta({
  icon: Icon,
  label,
  value,
  highlight = false
}: {
  icon: typeof FileText;
  label: string;
  value: string;
  highlight?: boolean;
}) {
  return (
    <div className="rounded-lg border border-neutral-200 bg-neutral-50 px-2.5 py-2">
      <div className="flex items-center gap-1.5">
        <Icon className={highlight ? "h-3 w-3 text-emerald-600" : "h-3 w-3 text-neutral-500"} />
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-neutral-500">
        {label}
        </p>
      </div>
      <p className={highlight ? "mt-1 line-clamp-1 break-all text-sm font-semibold text-emerald-600" : "mt-1 line-clamp-1 break-all text-sm text-neutral-900"}>
        {value}
      </p>
    </div>
  );
}

function SourceMetaBadge({
  children,
  tone = "neutral"
}: {
  children: ReactNode;
  tone?: "neutral" | "success" | "warning" | "danger";
}) {
  const toneClass =
    tone === "success"
      ? "border-emerald-200 bg-emerald-50 text-emerald-700"
      : tone === "warning"
        ? "border-amber-200 bg-amber-50 text-amber-700"
        : tone === "danger"
          ? "border-rose-300/40 bg-rose-300/10 text-destructive"
          : "border-neutral-200 bg-neutral-50 text-neutral-500";

  return (
    <span className={`inline-flex rounded-full border px-2 py-0.5 text-xs font-medium ${toneClass}`}>
      {children}
    </span>
  );
}

function resolvePreliminaryRecommendation(
  item: RadarOpportunity,
  analysisState: { status: AnalysisPipelineStatus; analysisId: string | null }
) {
  const daysUntilClose = getDaysUntil(item.closingAt);
  const hasOperationalWarning =
    item.warnings.length > 0 ||
    item.portalStatus === "FAILED" ||
    item.duplicateCandidate ||
    item.normalizedItemsQuality === "LOW";
  const hasDeadlineRisk = daysUntilClose !== null && daysUntilClose <= 2;

  if (hasDeadlineRisk) {
    return {
      status: "Risco elevado",
      justification: "Prazo muito próximo. Valide edital, documentos e proposta antes de avançar.",
      risk: "Alto",
      fit: inferFitLabel(item),
      badge: "border-rose-300/30 bg-rose-300/10 text-destructive",
      surface: "border-rose-300/20 bg-rose-300/[0.07]"
    };
  }

  if (analysisState.status !== "ANALYZED" || item.editalAvailable === false) {
    return {
      status: "Exige validação",
      justification: "A decisão ainda depende da leitura do edital e das exigências oficiais.",
      risk: hasOperationalWarning ? "Médio" : "A validar",
      fit: inferFitLabel(item),
      badge: "border-amber-200 bg-amber-50 text-amber-700",
      surface: "border-amber-300/20 bg-amber-300/[0.07]"
    };
  }

  if (hasOperationalWarning) {
    return {
      status: "Analisar com atenção",
      justification: "Há pontos operacionais que precisam entrar no balanço antes da proposta.",
      risk: "Médio",
      fit: inferFitLabel(item),
      badge: "border-amber-200 bg-amber-50 text-amber-700",
      surface: "border-amber-300/20 bg-amber-300/[0.07]"
    };
  }

  return {
    status: "Boa oportunidade",
    justification: "Dados principais organizados e sem alerta crítico evidente nesta leitura inicial.",
    risk: "Baixo",
    fit: inferFitLabel(item),
    badge: "border-emerald-300/30 bg-emerald-50 text-emerald-700",
    surface: "border-emerald-300/20 bg-emerald-300/[0.07]"
  };
}

function formatDeadlineSignal(value: string | null) {
  const days = getDaysUntil(value);

  if (days === null) {
    return "Sem prazo";
  }

  if (days < 0) {
    return "Prazo encerrado";
  }

  if (days === 0) {
    return "Encerra hoje";
  }

  if (days === 1) {
    return "1 dia";
  }

  return `${days} dias`;
}

function formatAnalysisBadge(
  status: AnalysisPipelineStatus,
  item: RadarOpportunity
) {
  if (status === "ANALYZED") {
    return "Edital analisado";
  }

  if (status === "PROCESSING") {
    return "Análise em andamento";
  }

  if (item.editalAvailable === false) {
    return "Edital pendente";
  }

  return "Dados PNCP";
}

function buildSmartObjectSummary(
  item: RadarOpportunity,
  analysisState: { status: AnalysisPipelineStatus; analysisId: string | null }
) {
  const normalizedObject = getOpportunityObjectDisplay(item);
  const objectText = normalizedObject.clean || normalizedObject.summary || stripHtmlToText(item.objectSummary || item.caseName || "").trim();
  const normalizedText = normalizeComparableText(objectText);
  const category = normalizedObject.category ?? detectObjectCategory(normalizedText);
  const contractType = normalizedObject.subtype ?? detectContractType(normalizedText);
  const limited = analysisState.status !== "ANALYZED";

  return {
    text:
      normalizedObject.summary.length > 0
        ? normalizedObject.summary
        : objectText.length > 0
        ? summarizeObjectText(objectText)
        : "Resumo inteligente será aprimorado após a análise do edital.",
    category,
    contractType,
    limited
  };
}

function extractKeywords(item: RadarOpportunity) {
  const normalizedObject = getOpportunityObjectDisplay(item);
  const text = stripHtmlToText(
    [normalizedObject.summary, normalizedObject.clean, item.objectSummary, item.caseName, item.modality, item.publicBiddingType]
      .filter(Boolean)
      .join(" ")
  );
  const normalizedText = normalizeComparableText(text);
  const dictionary: Array<{ label: string; tokens: string[] }> = [
    { label: "SaaS", tokens: ["saas", "software como servico"] },
    { label: "Software", tokens: ["software", "sistema", "plataforma"] },
    { label: "Gestão pública", tokens: ["gestao publica", "municipal", "prefeitura"] },
    { label: "Implantação", tokens: ["implantacao", "parametrizacao", "migracao"] },
    { label: "Suporte técnico", tokens: ["suporte tecnico", "manutencao", "treinamento"] },
    { label: "Serviço continuado", tokens: ["servico continuado", "licenciamento"] },
    { label: "Obras", tokens: ["obra", "engenharia", "reforma"] },
    { label: "Saúde", tokens: ["saude", "hospital", "medicamento"] },
    { label: "Alimentação", tokens: ["alimentacao", "merenda", "generos alimenticios"] },
    { label: "Equipamentos", tokens: ["equipamento", "maquina", "mobiliario"] }
  ];
  const detected = dictionary
    .filter((entry) => entry.tokens.some((token) => normalizedText.includes(token)))
    .map((entry) => entry.label);
  const fallbackWords = normalizeComparableText(text)
    .split(/[^a-z0-9]+/i)
    .filter((word) => word.length > 4)
    .filter((word) => !["contratacao", "aquisicao", "servicos", "publica", "municipio"].includes(word))
    .slice(0, 8)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1));

  return [...new Set([...detected, ...fallbackWords])].slice(0, 8);
}

function buildAttentionPoints(
  item: RadarOpportunity,
  analysisState: { status: AnalysisPipelineStatus; analysisId: string | null }
) {
  const text = normalizeComparableText(getOpportunityObjectDisplay(item).clean || item.objectSummary);
  const points = [
    item.editalAvailable === false ? "Confirmar disponibilidade do edital e anexos oficiais." : null,
    analysisState.status !== "ANALYZED" ? "Validar exigências de qualificação técnica no edital." : null,
    item.normalizedItemsQuality === "LOW" ? "Itens retornaram com qualidade baixa e podem exigir conferência manual." : null,
    item.duplicateCandidate ? "Pode existir duplicidade com outro registro público." : null,
    item.portalStatus === "FAILED" ? "O portal de origem não respondeu corretamente nesta consulta." : null,
    text.includes("implantacao") || text.includes("migracao") || text.includes("conversao")
      ? "Pode exigir implantação, migração ou conversão de dados."
      : null,
    text.includes("atestado") || text.includes("capacidade tecnica")
      ? "Pode exigir comprovação técnica ou atestado de capacidade."
      : null,
    getDaysUntil(item.closingAt) !== null && (getDaysUntil(item.closingAt) ?? 99) <= 3
      ? "Prazo próximo para decisão, documentos e proposta."
      : null,
    ...item.items.flatMap(formatItemAlerts).slice(0, 3),
    ...item.warnings.slice(0, 2)
  ].filter((point): point is string => Boolean(point));

  const defaults = [
    "Validar documentação exigida antes de reservar equipe.",
    "Conferir valores e quantidades na tabela de itens.",
    "Confirmar prazos de proposta, esclarecimento e sessão pública."
  ];

  return [...new Set([...points, ...defaults])].slice(0, 6);
}


function selectDisplayItems(item: RadarOpportunity) {
  return item.portalItems.length > 0 ? item.portalItems : item.items;
}

function buildRiskItems(
  item: RadarOpportunity,
  analysisState: { status: AnalysisPipelineStatus; analysisId: string | null }
): AdvisoryEntry[] {
  const risks: AdvisoryEntry[] = [];
  const daysUntilClose = getDaysUntil(item.closingAt);
  const text = normalizeComparableText(getOpportunityObjectDisplay(item).clean || item.objectSummary);

  if (daysUntilClose !== null && daysUntilClose <= 2) {
    risks.push({
      title: "Prazo crítico",
      detail: "O encerramento está muito próximo. Priorize decisão, documentos e proposta.",
      level: "alto"
    });
  }

  if (item.editalAvailable === false) {
    risks.push({
      title: "Edital pendente",
      detail: "A oportunidade precisa do edital ou anexos oficiais para validar exigências e riscos.",
      level: "médio"
    });
  }

  if (item.portalStatus === "FAILED" || item.portalStatus === "DISABLED") {
    risks.push({
      title: "Portal exige validação manual",
      detail: "Os dados enriquecidos do portal não foram confirmados automaticamente nesta consulta.",
      level: "médio"
    });
  }

  if (item.duplicateCandidate) {
    risks.push({
      title: "Possível duplicidade",
      detail: item.duplicateReason ?? "Existe sinal de registro semelhante. Confira antes de criar ações duplicadas.",
      level: "atenção"
    });
  }

  if (text.includes("visita tecnica")) {
    risks.push({
      title: "Visita técnica",
      detail: "Verifique se há visita técnica obrigatória e prazo para agendamento.",
      level: "alto"
    });
  }

  if (text.includes("garantia")) {
    risks.push({
      title: "Garantia",
      detail: "Pode haver exigência de garantia contratual ou garantia de proposta.",
      level: "médio"
    });
  }

  if (text.includes("implantacao") || text.includes("migracao") || text.includes("conversao")) {
    risks.push({
      title: "Implantação complexa",
      detail: "O objeto indica implantação, parametrização ou migração de dados. Avalie esforço e cronograma.",
      level: "médio"
    });
  }

  item.warnings.slice(0, 3).forEach((warning) => {
    risks.push({
      title: "Alerta operacional",
      detail: warning,
      level: "atenção"
    });
  });

  item.items.flatMap(formatItemAlerts).slice(0, 4).forEach((alert) => {
    risks.push({
      title: alert,
      detail: "Alerta detectado nos itens. Confirme no edital antes de precificar.",
      level: alert.includes("amostra") || alert.includes("marca") ? "alto" : "médio"
    });
  });

  if (risks.length === 0 && analysisState.status === "ANALYZED") {
    risks.push({
      title: "Sem risco crítico evidente",
      detail: "A leitura atual não encontrou alerta crítico, mas a decisão deve considerar o edital completo.",
      level: "baixo"
    });
  }

  return dedupeAdvisoryEntries(risks).slice(0, 9);
}

function buildHabilitationItems(
  item: RadarOpportunity,
  analysisState: { status: AnalysisPipelineStatus; analysisId: string | null }
): AdvisoryEntry[] {
  if (analysisState.status !== "ANALYZED") {
    return [];
  }

  const text = normalizeComparableText(getOpportunityObjectDisplay(item).clean || item.objectSummary);

  return [
    {
      title: "Habilitação jurídica",
      detail: "Confirmar contrato social, poderes de representação e documentos societários exigidos no edital.",
      level: "atenção"
    },
    {
      title: "Regularidade fiscal e trabalhista",
      detail: "Validar certidões federais, estaduais, municipais, FGTS e trabalhista antes da proposta.",
      level: "atenção"
    },
    {
      title: "Qualificação técnica",
      detail:
        text.includes("software") || text.includes("implantacao") || text.includes("sistema")
          ? "Atenção a atestados de capacidade técnica, implantação, suporte e experiência em sistemas similares."
          : "Conferir atestados, comprovações e exigências específicas da atividade contratada.",
      level: "médio"
    },
    {
      title: "Qualificação econômico-financeira",
      detail: "Conferir balanço, índices, patrimônio líquido mínimo ou garantia quando previstos no edital.",
      level: "baixo"
    },
    {
      title: "Declarações",
      detail: "Preparar declarações obrigatórias, enquadramento e impedimentos antes do envio da proposta.",
      level: "baixo"
    }
  ];
}

function resolveMonitoringPriority(item: RadarOpportunity): "LOW" | "MEDIUM" | "HIGH" | "CRITICAL" {
  const daysUntilClose = getDaysUntil(item.closingAt);

  if (daysUntilClose !== null && daysUntilClose <= 1) {
    return "CRITICAL";
  }

  if (daysUntilClose !== null && daysUntilClose <= 3) {
    return "HIGH";
  }

  if (item.warnings.length > 0 || item.duplicateCandidate) {
    return "MEDIUM";
  }

  return "LOW";
}

function getDaysUntil(value: string | null) {
  if (!value) {
    return null;
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return null;
  }

  const diffMs = date.getTime() - Date.now();
  return Math.floor(diffMs / (1000 * 60 * 60 * 24));
}

function inferFitLabel(item: RadarOpportunity) {
  if (item.normalizedItemsQuality === "HIGH" && item.editalAvailable !== false) {
    return "Alta";
  }

  if (item.confidence === "LOW" || item.normalizedItemsQuality === "LOW") {
    return "Baixa";
  }

  return "Média";
}

function normalizeComparableText(value: string | null | undefined) {
  return stripHtmlToText(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function summarizeObjectText(value: string) {
  const clean = stripHtmlToText(value).replace(/\s+/g, " ").trim();

  if (clean.length <= 360) {
    return clean;
  }

  return `${clean.slice(0, 357).trim()}...`;
}

function detectObjectCategory(normalizedText: string) {
  if (includesAny(normalizedText, ["saas", "software", "sistema", "plataforma", "licenciamento"])) {
    return "SaaS / Gestão Pública / Software";
  }

  if (includesAny(normalizedText, ["obra", "engenharia", "reforma", "construcao"])) {
    return "Obras e Engenharia";
  }

  if (includesAny(normalizedText, ["medicamento", "hospital", "saude", "odontologico"])) {
    return "Saúde";
  }

  if (includesAny(normalizedText, ["merenda", "alimentacao", "generos alimenticios"])) {
    return "Alimentação";
  }

  if (includesAny(normalizedText, ["limpeza", "vigilancia", "terceirizacao", "mao de obra"])) {
    return "Serviços terceirizados";
  }

  if (includesAny(normalizedText, ["equipamento", "maquina", "mobiliario", "veiculo"])) {
    return "Bens e equipamentos";
  }

  return "Contratação pública";
}

function detectContractType(normalizedText: string) {
  if (includesAny(normalizedText, ["licenciamento", "saas", "software", "suporte", "manutencao"])) {
    return "Serviço continuado com licenciamento de uso";
  }

  if (includesAny(normalizedText, ["registro de precos", "srp"])) {
    return "Registro de preços";
  }

  if (includesAny(normalizedText, ["fornecimento", "aquisicao"])) {
    return "Fornecimento de bens";
  }

  if (includesAny(normalizedText, ["obra", "engenharia", "reforma"])) {
    return "Obra ou serviço de engenharia";
  }

  if (includesAny(normalizedText, ["prestacao de servicos", "servicos continuados"])) {
    return "Prestação de serviços";
  }

  return "Contratação pública conforme edital";
}

function includesAny(value: string, tokens: string[]) {
  return tokens.some((token) => value.includes(token));
}

function dedupeAdvisoryEntries(entries: AdvisoryEntry[]) {
  const seen = new Set<string>();

  return entries.filter((entry) => {
    const key = `${entry.title}:${entry.detail}`.toLowerCase();

    if (seen.has(key)) {
      return false;
    }

    seen.add(key);
    return true;
  });
}

function formatOpportunitySource(source: OpportunitySource) {
  const labels: Record<OpportunitySource, string> = {
    PNCP: "PNCP",
    DOU: "DOU",
    DOE_SP: "DOE SP",
    DOE_MG: "DOE MG",
    QUERIDO_DIARIO: "Querido Diário",
    LICITANET: "Licitanet",
    PORTAL: "Portal",
    SC: "SC", AL: "AL", DF: "DF", MA: "MA", PI: "PI", SE: "SE", TO: "TO",
    MT: "MT", RO: "RO", MG: "MG", BA: "BA", PA: "PA", PE: "PE", PB: "PB",
    AM: "AM", RS: "RS", AC: "AC", AP: "AP", CE: "CE", ES: "ES", GO: "GO",
    MS: "MS", PR: "PR", RJ: "RJ", RN: "RN", RR: "RR", SP: "SP",
    LICITARDIGITAL: "Licita Digital"
  };

  return labels[source] ?? "Fonte";
}

function formatOpportunityConfidence(confidence: OpportunityConfidence) {
  const labels: Record<OpportunityConfidence, string> = {
    HIGH: "Alta confiança",
    MEDIUM: "Média confiança",
    LOW: "Baixa confiança"
  };

  return labels[confidence] ?? "Confiança";
}

function formatPortalEnrichmentStatus(status: PortalEnrichmentStatus | null | undefined) {
  const labels: Record<PortalEnrichmentStatus, string> = {
    NONE: "Dados apenas do PNCP",
    PENDING: "Enriquecendo dados do portal",
    ENRICHED: "Dados enriquecidos pelo portal",
    CANDIDATE: "Possível correspondência no portal",
    FAILED: "Enriquecimento do portal falhou",
    DISABLED: "Portal exige acesso manual/captcha"
  };

  return labels[status ?? "NONE"];
}

function resolvePortalStatusTone(status: PortalEnrichmentStatus | null | undefined): "neutral" | "success" | "warning" | "danger" {
  if (status === "ENRICHED") return "success";
  if (status === "PENDING" || status === "CANDIDATE" || status === "DISABLED") return "warning";
  if (status === "FAILED") return "danger";
  return "neutral";
}

function formatCurrency(value: number | null) {
  if (typeof value !== "number" || Number.isNaN(value)) {
    return "Sem valor";
  }

  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(value);
}

function formatDecimal(value: number | null) {
  if (typeof value !== "number" || Number.isNaN(value)) {
    return "-";
  }

  return new Intl.NumberFormat("pt-BR", {
    minimumFractionDigits: value % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2
  }).format(value);
}

function formatInteger(value: number | null) {
  if (typeof value !== "number" || Number.isNaN(value)) {
    return "0";
  }

  return new Intl.NumberFormat("pt-BR", {
    maximumFractionDigits: 0
  }).format(value);
}

function formatReference(
  reference: RadarOpportunityItem["reference"]
) {
  if (!reference) {
    return "Sem resultado publicado";
  }

  const average = formatCurrency(reference.averageUnitValue);
  const interval =
    reference.minimumUnitValue != null && reference.maximumUnitValue != null
      ? ` (faixa ${formatCurrency(reference.minimumUnitValue)} a ${formatCurrency(reference.maximumUnitValue)})`
      : "";

  if (reference.averageUnitValue != null) {
    return `${average}${interval} - ${reference.resultCount} resultado(s)`;
  }

  return `${reference.resultCount} resultado(s) sem valor unitario divulgado`;
}

function formatItemQuality(quality: OpportunityItemDataQuality | null | undefined) {
  if (quality === "HIGH") return "Alta";
  if (quality === "MEDIUM") return "Média";
  if (quality === "LOW") return "Baixa";
  return "Não informado";
}

function formatProcessingStage(
  stage: OpportunityProcessingStage | null | undefined,
  portalStatus?: PortalEnrichmentStatus | null,
  analysisStatus?: AnalysisPipelineStatus | null
) {
  if (analysisStatus === "ANALYZED" || stage === "ANALYZED") return "Análise disponível";
  if (stage === "ENRICHING" || portalStatus === "PENDING") return "Carregando dados do portal...";
  if (stage === "ENRICHED" || portalStatus === "ENRICHED" || portalStatus === "CANDIDATE") return "Dados enriquecidos";
  return "Dados básicos";
}

function resolveProcessingStageTone(
  stage: OpportunityProcessingStage | null | undefined,
  portalStatus?: PortalEnrichmentStatus | null,
  analysisStatus?: AnalysisPipelineStatus | null
): "neutral" | "success" | "warning" | "danger" {
  if (analysisStatus === "ANALYZED" || stage === "ANALYZED" || stage === "ENRICHED" || portalStatus === "ENRICHED") {
    return "success";
  }
  if (stage === "ENRICHING" || portalStatus === "PENDING" || portalStatus === "CANDIDATE") {
    return "warning";
  }
  if (portalStatus === "FAILED") {
    return "danger";
  }
  return "neutral";
}

function formatItemAlerts(item: RadarOpportunityItem) {
  const flags =
    item.requirementFlags && typeof item.requirementFlags === "object" && !Array.isArray(item.requirementFlags)
      ? (item.requirementFlags as Record<string, unknown>)
      : {};
  const alerts = [
    flags.requiresBrand || flags.requiresModel ? "Exige marca/modelo" : null,
    flags.requiresTechnicalCatalog ? "Exige catálogo" : null,
    flags.requiresSample ? "Exige amostra" : null,
    flags.requiresInstallation ? "Exige instalação" : null,
    flags.requiresWarranty ? "Exige garantia" : null,
    flags.requiresTechnicalAssistance ? "Exige assistência técnica" : null
  ];
  return alerts.filter((alert): alert is string => Boolean(alert));
}

function formatCompactDate(value: string | null) {
  if (!value) {
    return "Sem data";
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "Sem data";
  }

  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric"
  }).format(date);
}

function formatCompactDateTime(value: string | null) {
  if (!value) {
    return "Sem data";
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "Sem data";
  }

  const parts = new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  }).formatToParts(date);
  const readPart = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${readPart("day")}/${readPart("month")}/${readPart("year")} às ${readPart("hour")}:${readPart("minute")}`;
}

function formatLocation(city: string | null, uf: string | null) {
  if (city && uf) {
    return `${city}/${uf}`;
  }

  if (city) {
    return city;
  }

  if (uf) {
    return uf;
  }

  return "Sem local";
}

function getOpportunityObjectDisplay(item: RadarOpportunity) {
  if (item.objectClean || item.objectSummary || item.objectRaw || item.sourceRawText) {
    const normalized = normalizeOpportunityObject(
      item.objectRaw ?? item.sourceRawText ?? item.objectClean ?? item.objectSummary,
      {
        modality: item.modality,
        publicBiddingLabel: item.publicBiddingLabel
      }
    );
    const normalizedSummary = normalizeOpportunityObject(item.objectSummary, {
      modality: item.modality,
      publicBiddingLabel: item.publicBiddingLabel
    }).summary;

    return {
      raw: item.objectRaw ?? normalized.raw,
      clean: item.objectClean ?? normalized.clean,
      summary: normalizedSummary || normalized.summary,
      category: item.objectCategory ?? normalized.category,
      subtype: item.objectSubtype ?? normalized.subtype,
      removedPrefix: item.objectRemovedPrefix ?? normalized.removedPrefix
    };
  }

  const normalized = normalizeOpportunityObject(item.caseName, {
    modality: item.modality,
    publicBiddingLabel: item.publicBiddingLabel
  });

  return {
    raw: normalized.raw,
    clean: normalized.clean,
    summary: normalized.summary,
    category: normalized.category,
    subtype: normalized.subtype,
    removedPrefix: normalized.removedPrefix
  };
}

function formatRadarObjectTitle(item: RadarOpportunity) {
  const object = getOpportunityObjectDisplay(item);
  return object.summary || object.clean || formatRadarEditalTitle(item);
}

function formatRadarEditalTitle(item: {
  procurementNumber: string | null;
  numeroControlePncp: string;
  publicBiddingLabel?: string | null;
}) {
  return item.publicBiddingLabel ?? "Número público não identificado";
}

function resolveDetailImportStepIndex(stage: DetailImportStage) {
  if (stage === "error") {
    return detailImportSteps.length - 1;
  }

  if (stage === "success") {
    return detailImportSteps.length;
  }

  const index = detailImportSteps.findIndex((step) => step.stage === stage);
  return index < 0 ? 0 : index;
}

function resolveDetailImportProgress(stage: DetailImportStage) {
  if (stage === "error" || stage === "success") {
    return 100;
  }

  const index = resolveDetailImportStepIndex(stage);
  const progressByIndex = [72];
  return progressByIndex[index] ?? 18;
}

function formatStartAnalysisError(payload: { error?: string; details?: unknown } | null) {
  const message = payload?.error?.trim() || "Falha ao enviar edital para análise.";
  const detail =
    typeof payload?.details === "string" && payload.details.trim()
      ? payload.details.trim()
      : null;

  if (!detail || detail === message) {
    return message;
  }

  return `${message} ${detail}`;
}

function pause(ms: number) {
  return new Promise<void>((resolve) => {
    window.setTimeout(resolve, ms);
  });
}
