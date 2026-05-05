"use client";

import type { ReactNode } from "react";
import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  CalendarClock,
  CalendarPlus,
  DollarSign,
  ExternalLink,
  FileText,
  Gavel,
  Loader2,
  MapPin,
  ShieldCheck,
  Sparkles
} from "lucide-react";

import { AnalysisProgressModal } from "@/components/shared/analysis-progress-modal";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { readRadarDetailSnapshot, writeRadarDetailSnapshot } from "@/lib/radar-detail-cache";
import { normalizeSafeExternalUrl } from "@/lib/security/url";
import { stripHtmlToText } from "@/lib/text";

type RadarOpportunity = {
  numeroControlePncp: string;
  source: OpportunitySource;
  confidence: OpportunityConfidence;
  procurementNumber: string | null;
  caseName: string;
  agency: string;
  uf: string | null;
  city: string | null;
  modality: string | null;
  objectSummary: string;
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

type OpportunitySource = "PNCP" | "DOU" | "DOE_SP" | "DOE_MG" | "LICITANET" | "PORTAL";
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
};

type RadarOpportunityDocument = {
  title: string;
  type: string | null;
  url: string;
};

type DetailImportStage =
  | "importing"
  | "success"
  | "error";

type AnalysisPipelineStatus = "NOT_ANALYZED" | "PROCESSING" | "ANALYZED";

const detailImportSteps: Array<{
  stage: Exclude<DetailImportStage, "error" | "success">;
  label: string;
}> = [
  { stage: "importing", label: "Enviando edital para a fila de análise" }
];

export function RadarOpportunityDetailPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [isLoading, setIsLoading] = useState(false);
  const [isImporting, startImportTransition] = useTransition();
  const [isEnrichingPortal, startPortalEnrichmentTransition] = useTransition();
  const [item, setItem] = useState<RadarOpportunity | null>(null);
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
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [isAddingToAgenda, setIsAddingToAgenda] = useState(false);

  const controlNumber = useMemo(
    () => (searchParams.get("controle") ?? "").trim(),
    [searchParams]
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

  useEffect(() => {
    let active = true;

    async function loadDetail() {
      if (!controlNumber) {
        if (active) {
          setItem(null);
          setError("Número de controle PNCP não informado para abrir o detalhe.");
        }
        return;
      }

      setIsLoading(true);
      setError(null);
      setImportError(null);

      try {
        const params = new URLSearchParams({
          numeroControlePncp: controlNumber
        });
        const result = await fetch(`/api/radar/opportunity?${params.toString()}`, {
          method: "GET",
          credentials: "include"
        });
        const payload = (await result.json().catch(() => null)) as
          | (RadarOpportunity & { error?: string })
          | null;

        if (!result.ok) {
          if (active) {
            if (result.status === 401) {
              router.push("/login");
              return;
            }

            setItem(null);
            setError(
              payload?.error
                ? `${payload.error} (HTTP ${result.status})`
                : `Falha ao carregar os detalhes desta licitação. (HTTP ${result.status})`
            );
          }
          return;
        }

        if (active) {
          const detail = payload as RadarOpportunity;
          writeRadarDetailSnapshot({
            numeroControlePncp: detail.numeroControlePncp,
            source: detail.source,
            confidence: detail.confidence,
            procurementNumber: detail.procurementNumber,
            caseName: detail.caseName,
            agency: detail.agency,
            uf: detail.uf,
            city: detail.city,
            modality: detail.modality,
            objectSummary: detail.objectSummary,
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
          setItem(detail);
          setAnalysisState({
            status: detail.analysisStatus ?? "NOT_ANALYZED",
            analysisId: detail.analysisId ?? null
          });
        }
      } catch {
        if (active) {
          setItem(null);
          setError("Falha de comunicação ao carregar o detalhe da licitação.");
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

  function handleImport(options?: { reanalyze?: boolean }) {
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
            editalId: item.numeroControlePncp,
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

        const payload = (await result.json()) as {
          editalId: string;
          analysisId: string | null;
          status: AnalysisPipelineStatus;
          message?: string;
        };
        setAnalysisState({
          status: payload.status,
          analysisId: payload.analysisId
        });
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
        router.refresh();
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

  function handleBack() {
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

  async function handleAddToAgenda() {
    if (!item || isAddingToAgenda) {
      return;
    }

    setIsAddingToAgenda(true);
    try {
      const response = await fetch("/api/agenda", {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          opportunityId: item.numeroControlePncp,
          createdFrom: "radar-detail"
        })
      });
      const payload = (await response.json().catch(() => null)) as { error?: string } | null;
      showToast(response.ok ? "Oportunidade adicionada na agenda." : payload?.error ?? "Falha ao adicionar na agenda.");
    } finally {
      setIsAddingToAgenda(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button type="button" variant="outline" className="gap-2" onClick={handleBack}>
          <ArrowLeft className="h-4 w-4" />
          Voltar para lista
        </Button>
        {controlNumber ? (
          <p className="text-sm font-medium text-[#94A3B8]">Controle: {controlNumber}</p>
        ) : null}
      </div>

      <Card className="overflow-hidden rounded-3xl border border-[#24324F] bg-[#0F172A] shadow-[0_30px_100px_-65px_rgba(15,23,42,0.95)]">
        <CardHeader className="border-b border-[#24324F] pb-5">
          <p className="panel-label">Detalhe do edital</p>
          <CardTitle className="mt-2 text-3xl text-[#F8FAFC]">
            {item ? formatRadarEditalTitle(item) : "Detalhe da licitação"}
          </CardTitle>
          {item ? (
            <p className="mt-2 text-base text-[#94A3B8]">{item.modality ?? "Modalidade não informada"}</p>
          ) : null}
          {item ? (
            <div className="mt-4 flex flex-wrap gap-2">
              <SourceMetaBadge>{formatOpportunitySource(item.source ?? "PNCP")}</SourceMetaBadge>
              <SourceMetaBadge tone={(item.confidence ?? "HIGH") === "HIGH" ? "success" : item.confidence === "MEDIUM" ? "warning" : "danger"}>
                {formatOpportunityConfidence(item.confidence ?? "HIGH")}
              </SourceMetaBadge>
              <SourceMetaBadge tone={item.editalAvailable !== false ? "success" : "warning"}>
                {item.editalAvailable !== false ? "Edital disponível" : "Edital não encontrado"}
              </SourceMetaBadge>
              {item.duplicateCandidate ? (
                <SourceMetaBadge tone="warning">Possível duplicidade</SourceMetaBadge>
              ) : null}
              <SourceMetaBadge tone={resolvePortalStatusTone(item.portalStatus)}>
                {formatPortalEnrichmentStatus(item.portalStatus)}
              </SourceMetaBadge>
              <SourceMetaBadge tone={resolveProcessingStageTone(item.processingStage, item.portalStatus, analysisState.status)}>
                {formatProcessingStage(item.processingStage, item.portalStatus, analysisState.status)}
              </SourceMetaBadge>
            </div>
          ) : null}
        </CardHeader>

        <CardContent className="space-y-5 p-5">
          {isLoading ? (
            <div className="flex items-center gap-2 rounded-2xl border border-blue-400/25 bg-blue-400/10 px-4 py-3 text-sm text-blue-100">
              <Loader2 className="h-4 w-4 animate-spin" />
              {item ? "Atualizando dados completos do edital..." : "Carregando os dados do edital..."}
            </div>
          ) : null}

          {error ? (
            <div className="rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {error}
            </div>
          ) : null}

          {importError ? (
            <div className="rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {importError}
            </div>
          ) : null}

          {item ? (
            <>
              <section className="grid gap-4 lg:grid-cols-[1fr_360px]">
                <InfoPanel
                  icon={FileText}
                  title="Objeto"
                  description={item.objectSummary || "Objeto não informado no retorno público."}
                />
                <div className="grid gap-3">
                  <MiniMeta icon={Gavel} label="Órgão" value={item.agency} />
                  <MiniMeta icon={MapPin} label="Local" value={formatLocation(item.city, item.uf)} />
                  <MiniMeta icon={DollarSign} label="Valor estimado" value={formatCurrency(item.estimatedValue)} highlight />
                </div>
              </section>

              <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <MiniMeta icon={CalendarClock} label="Abertura" value={formatCompactDate(item.openingAt)} />
                <MiniMeta icon={CalendarClock} label="Encerramento" value={formatCompactDate(item.closingAt)} />
                <MiniMeta icon={CalendarClock} label="Publicação" value={formatCompactDate(item.publishedAt)} />
                <MiniMeta icon={ShieldCheck} label="Situação" value={item.status ?? "Não informado"} />
              </section>

              <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <MiniMeta icon={FileText} label="Itens" value={formatInteger(item.summary.itemsCount)} />
                <MiniMeta
                  icon={DollarSign}
                  label="Total dos itens"
                  value={formatCurrency(item.summary.totalEstimatedItemsValue)}
                  highlight
                />
                <MiniMeta
                  icon={ShieldCheck}
                  label="Com resultado"
                  value={formatInteger(item.summary.itemsWithPublishedResult)}
                />
                <MiniMeta
                  icon={DollarSign}
                  label="Média unitária"
                  value={formatCurrency(item.summary.averageReferenceUnitValue)}
                />
              </section>

              {item.portalItemSummary.itemsCount > 0 ? (
                <section className="grid gap-3 sm:grid-cols-3">
                  <MiniMeta
                    icon={FileText}
                    label="Itens do portal"
                    value={`${formatInteger(item.portalItemSummary.itemsCount)} itens identificados`}
                  />
                  <MiniMeta
                    icon={DollarSign}
                    label="Valor estimado dos itens"
                    value={formatCurrency(item.portalItemSummary.totalEstimatedItemsValue)}
                    highlight
                  />
                  <MiniMeta
                    icon={ShieldCheck}
                    label="Dados dos itens"
                    value={formatItemQuality(item.portalItemSummary.itemDataQuality)}
                  />
                </section>
              ) : null}

              {item.warnings.length > 0 ? (
                <div className="space-y-2 rounded-2xl border border-amber-400/30 bg-amber-400/10 px-4 py-3">
                  <div className="flex items-center gap-2 text-sm font-semibold text-amber-100">
                    <AlertTriangle className="h-4 w-4" />
                    Riscos
                  </div>
                  {item.warnings.map((warning) => (
                    <p key={warning} className="text-sm text-amber-100/85">
                      {warning}
                    </p>
                  ))}
                </div>
              ) : null}

              <div className="rounded-2xl border border-[#24324F] bg-[#111C31] px-4 py-3">
                <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#94A3B8]">
                  Controle PNCP
                </p>
                <p className="mt-1 break-all text-base text-[#E2E8F0]">{item.numeroControlePncp}</p>
              </div>

              <section className="space-y-3 rounded-2xl border border-[#24324F] bg-[#111C31] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-base font-semibold text-[#F8FAFC]">Valores</h3>
                  <p className="text-sm text-[#94A3B8]">{item.items.length} item(ns)</p>
                </div>
                {item.items.length > 0 ? (
                  <div className="overflow-x-auto rounded-2xl border border-[#24324F]">
                    <table className="min-w-[980px] text-left text-sm">
                      <thead className="bg-[#0B1220] text-xs uppercase tracking-[0.08em] text-[#94A3B8]">
                        <tr>
                          <th className="px-2 py-2">Item</th>
                          <th className="px-2 py-2">Descrição</th>
                          <th className="px-2 py-2">Qtd</th>
                          <th className="px-2 py-2">Unidade</th>
                          <th className="px-2 py-2">Valor unit.</th>
                          <th className="px-2 py-2">Valor total</th>
                          <th className="px-2 py-2">Referência</th>
                        </tr>
                      </thead>
                      <tbody>
                        {item.items.map((entry, index) => (
                          <tr key={`${entry.itemNumber ?? "na"}-${index}`} className="border-t border-[#24324F] align-top">
                            <td className="px-2 py-2 font-medium text-[#E2E8F0]">
                              {entry.itemNumber != null ? String(entry.itemNumber) : "-"}
                            </td>
                            <td className="px-2 py-2 text-[#CBD5E1]">
                              <p className="line-clamp-2 max-w-[440px]">
                                {stripHtmlToText(entry.description) || "-"}
                              </p>
                              {entry.additionalInfo ? (
                                <p className="mt-1 line-clamp-2 text-xs text-[#94A3B8]">
                                  {stripHtmlToText(entry.additionalInfo)}
                                </p>
                              ) : null}
                            </td>
                            <td className="px-2 py-2 text-[#CBD5E1]">
                              {formatDecimal(entry.quantity)}
                            </td>
                            <td className="px-2 py-2 text-[#CBD5E1]">{entry.unit ?? "-"}</td>
                            <td className="px-2 py-2 text-[#CBD5E1]">
                              {formatCurrency(entry.estimatedUnitValue)}
                            </td>
                            <td className="px-2 py-2 text-[#CBD5E1]">
                              {formatCurrency(entry.estimatedTotalValue)}
                            </td>
                            <td className="px-2 py-2 text-[#CBD5E1]">
                              {formatReference(entry.reference)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="rounded-xl border border-[#24324F] bg-[#0B1220] px-3 py-2 text-sm text-[#94A3B8]">
                    Nenhum item estruturado foi retornado pelo PNCP para este processo.
                  </div>
                )}
              </section>

              {item.portalItems.length > 0 ? (
                <details className="rounded-2xl border border-[#24324F] bg-[#111C31] p-4">
                  <summary className="cursor-pointer text-base font-semibold text-[#F8FAFC]">
                    Itens encontrados no portal
                  </summary>
                  <div className="mt-3 overflow-x-auto rounded-2xl border border-[#24324F]">
                    <table className="min-w-[1080px] text-left text-sm">
                      <thead className="bg-[#0B1220] text-xs uppercase tracking-[0.08em] text-[#94A3B8]">
                        <tr>
                          <th className="px-2 py-2">Item</th>
                          <th className="px-2 py-2">Descrição</th>
                          <th className="px-2 py-2">Quantidade</th>
                          <th className="px-2 py-2">Unidade</th>
                          <th className="px-2 py-2">Valor unitário estimado</th>
                          <th className="px-2 py-2">Valor total estimado</th>
                          <th className="px-2 py-2">Alertas</th>
                        </tr>
                      </thead>
                      <tbody>
                        {item.portalItems.slice(0, 50).map((entry, index) => (
                          <tr key={`${entry.itemNumber ?? "portal"}-${index}`} className="border-t border-[#24324F] align-top">
                            <td className="px-2 py-2 font-medium text-[#E2E8F0]">
                              {entry.itemNumber != null ? String(entry.itemNumber) : "-"}
                            </td>
                            <td className="px-2 py-2 text-[#CBD5E1]">
                              <p className="line-clamp-3 max-w-[460px]">
                                {stripHtmlToText(entry.description) || "-"}
                              </p>
                            </td>
                            <td className="px-2 py-2 text-[#CBD5E1]">{formatDecimal(entry.quantity)}</td>
                            <td className="px-2 py-2 text-[#CBD5E1]">{entry.unit ?? "-"}</td>
                            <td className="px-2 py-2 text-[#CBD5E1]">{formatCurrency(entry.estimatedUnitValue)}</td>
                            <td className="px-2 py-2 text-[#CBD5E1]">{formatCurrency(entry.estimatedTotalValue)}</td>
                            <td className="px-2 py-2 text-[#CBD5E1]">
                              <div className="flex max-w-[240px] flex-wrap gap-1">
                                {formatItemAlerts(entry).map((alert) => (
                                  <span key={alert} className="rounded-full border border-amber-300/25 bg-amber-300/10 px-2 py-0.5 text-xs text-amber-100">
                                    {alert}
                                  </span>
                                ))}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {item.portalItems.length > 50 ? (
                    <p className="mt-2 text-xs text-[#94A3B8]">Mostrando os primeiros 50 itens do portal.</p>
                  ) : null}
                </details>
              ) : null}

              <section className="space-y-3 rounded-2xl border border-[#24324F] bg-[#111C31] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-base font-semibold text-[#F8FAFC]">Habilitação e arquivos</h3>
                  <p className="text-sm text-[#94A3B8]">{item.documents.length} arquivo(s)</p>
                </div>
                {item.documents.length > 0 ? (
                  <div className="grid gap-2 sm:grid-cols-2">
                    {item.documents.map((document) => (
                      <div
                        key={document.url}
                        className="rounded-xl border border-[#24324F] bg-[#0B1220] px-3 py-2 text-sm text-[#CBD5E1]"
                      >
                        <p className="font-medium line-clamp-1">{document.title}</p>
                        <p className="mt-0.5 text-xs text-[#94A3B8]">
                          {document.type ?? "Documento"}
                        </p>
                        <div className="mt-2 flex flex-wrap gap-2">
                          <a
                            href={document.url}
                            target="_blank"
                            rel="noreferrer"
                            className="rounded-md border border-[#24324F] bg-[#111C31] px-2 py-1 text-xs font-medium text-[#E2E8F0] hover:bg-[#17233A]"
                          >
                            Abrir
                          </a>
                          <a
                            href={document.url}
                            target="_blank"
                            rel="noreferrer"
                            download
                            className="rounded-md border border-[#24324F] bg-[#111C31] px-2 py-1 text-xs font-medium text-[#E2E8F0] hover:bg-[#17233A]"
                          >
                            Baixar
                          </a>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="rounded-xl border border-[#24324F] bg-[#0B1220] px-3 py-2 text-sm text-[#94A3B8]">
                    Nenhum link publico de arquivo foi retornado pelo PNCP para este edital.
                  </div>
                )}
              </section>

              <div className="flex flex-wrap gap-2">
                {safePncpUrl ? (
                  <Button asChild variant="outline" size="sm">
                    <a href={safePncpUrl} target="_blank" rel="noreferrer" className="gap-1.5">
                      Portal oficial
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </Button>
                ) : null}

                {safeProcessUrl ? (
                  <Button asChild variant="outline" size="sm">
                    <a href={safeProcessUrl} target="_blank" rel="noreferrer" className="gap-1.5">
                      Processo
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </Button>
                ) : null}

                {safePortalUrl ? (
                  <Button asChild variant="outline" size="sm">
                    <a href={safePortalUrl} target="_blank" rel="noreferrer" className="gap-1.5">
                      Abrir no portal
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </Button>
                ) : null}

                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="gap-1.5"
                  disabled={isEnrichingPortal || !item}
                  onClick={handlePortalEnrichment}
                >
                  {isEnrichingPortal ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                  Tentar enriquecer agora
                </Button>

                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="gap-1.5"
                  disabled={isAddingToAgenda || !item}
                  onClick={() => void handleAddToAgenda()}
                >
                  {isAddingToAgenda ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <CalendarPlus className="h-3.5 w-3.5" />
                  )}
                  Adicionar à agenda
                </Button>

                <Button
                  type="button"
                  size="sm"
                  variant={analysisState.status === "ANALYZED" ? "outline" : "default"}
                  className="ml-auto gap-1.5"
                  disabled={isImporting || analysisState.status === "PROCESSING"}
                  onClick={() =>
                    handleImport({
                      reanalyze: analysisState.status === "ANALYZED"
                    })
                  }
                >
                  {isImporting || analysisState.status === "PROCESSING" ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5" />
                  )}
                  {isImporting || analysisState.status === "PROCESSING"
                    ? "Em análise..."
                    : analysisState.status === "ANALYZED"
                      ? "Reanalisar"
                      : "Analisar edital"}
                </Button>
                {analysisState.status === "ANALYZED" && analysisState.analysisId ? (
                  <Button asChild type="button" size="sm" className="gap-1.5">
                    <a href={`/opportunities/${analysisState.analysisId}/report`}>Relatório completo</a>
                  </Button>
                ) : null}
              </div>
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
          steps={detailImportSteps.map((step) => step.label)}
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
        <div className="fixed bottom-5 right-5 z-[91] max-w-sm rounded-lg border border-emerald-200 bg-white px-4 py-3 text-sm font-medium text-slate-900 shadow-xl">
          {toastMessage}
        </div>
      ) : null}
    </div>
  );
}

function InfoPanel({
  icon: Icon,
  title,
  description
}: {
  icon: typeof FileText;
  title: string;
  description: string;
}) {
  return (
    <section className="rounded-2xl border border-[#24324F] bg-[#111C31] p-5">
      <div className="flex items-center gap-2 text-[#93C5FD]">
        <Icon className="h-4 w-4" />
        <h3 className="text-base font-semibold text-[#F8FAFC]">{title}</h3>
      </div>
      <p className="mt-3 whitespace-pre-wrap text-sm leading-7 text-[#CBD5E1]">
        {description}
      </p>
    </section>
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
    <div className="rounded-2xl border border-[#24324F] bg-[#111C31] px-3 py-3">
      <div className="flex items-center gap-2">
        <Icon className={highlight ? "h-4 w-4 text-emerald-300" : "h-4 w-4 text-[#94A3B8]"} />
        <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#94A3B8]">
        {label}
        </p>
      </div>
      <p className={highlight ? "mt-2 line-clamp-1 break-all text-base font-semibold text-emerald-300" : "mt-2 line-clamp-1 break-all text-base text-[#E2E8F0]"}>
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
      ? "border-emerald-300/30 bg-emerald-300/10 text-emerald-100"
      : tone === "warning"
        ? "border-amber-300/30 bg-amber-300/10 text-amber-100"
        : tone === "danger"
          ? "border-rose-300/30 bg-rose-300/10 text-rose-100"
          : "border-[#24324F] bg-[#111C31] text-[#CBD5E1]";

  return (
    <span className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-medium ${toneClass}`}>
      {children}
    </span>
  );
}

function formatOpportunitySource(source: OpportunitySource) {
  const labels: Record<OpportunitySource, string> = {
    PNCP: "PNCP",
    DOU: "DOU",
    DOE_SP: "DOE SP",
    DOE_MG: "DOE MG",
    LICITANET: "Licitanet",
    PORTAL: "Portal"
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

function formatRadarEditalTitle(item: {
  procurementNumber: string | null;
  numeroControlePncp: string;
}) {
  const normalizedNumber = normalizeProcurementNumber(item.procurementNumber);
  const yearFromControl = extractYearFromControl(item.numeroControlePncp);

  if (normalizedNumber?.includes("/")) {
    return `Edital nº ${normalizedNumber}`;
  }

  if (normalizedNumber && yearFromControl) {
    return `Edital nº ${normalizedNumber}/${yearFromControl}`;
  }

  if (normalizedNumber) {
    return `Edital nº ${normalizedNumber}`;
  }

  const sequencialFromControl = extractSequencialFromControl(item.numeroControlePncp);
  if (sequencialFromControl && yearFromControl) {
    return `Edital nº ${sequencialFromControl}/${yearFromControl}`;
  }

  return `Controle ${item.numeroControlePncp}`;
}

function normalizeProcurementNumber(value: string | null) {
  if (!value) {
    return null;
  }

  const trimmed = value.trim();
  const withYear = trimmed.match(/(\d{1,8})\s*\/\s*(\d{4})/);

  if (withYear?.[1] && withYear[2]) {
    return `${Number(withYear[1])}/${withYear[2]}`;
  }

  const digits = trimmed.match(/\d+/g)?.join("");
  if (!digits) {
    return null;
  }

  return String(Number(digits));
}

function extractYearFromControl(controlNumber: string) {
  const match = controlNumber.match(/\/(\d{4})$/);
  return match?.[1] ?? null;
}

function extractSequencialFromControl(controlNumber: string) {
  const match = controlNumber.match(/-\d+-(\d+)\/\d{4}$/);

  if (!match?.[1]) {
    return null;
  }

  return String(Number(match[1]));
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
