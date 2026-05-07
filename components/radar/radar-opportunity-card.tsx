"use client";

import type { CSSProperties } from "react";
import type { Route } from "next";
import Link from "next/link";
import {
  AlertTriangle,
  CalendarPlus,
  CheckCircle2,
  Clock3,
  Loader2,
  MapPin,
  MoreHorizontal,
  Sparkles,
  Star,
  X,
  type LucideIcon,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { normalizeSafeExternalUrl } from "@/lib/security/url";
import { writeRadarDetailSnapshot } from "@/lib/radar-detail-cache";

import type { AnalysisPipelineState, RadarOpportunity } from "./radar-types";
import {
  computeOpportunityRiskSignal,
  defaultOpportunityInsight,
  formatCurrency,
  formatDistanceKm,
  formatEditalAvailability,
  formatInteger,
  formatItemQuality,
  formatLocation,
  formatOpportunityConfidence,
  formatOpportunityDeadlineLabel,
  formatOpportunitySource,
  formatPortalEnrichmentStatus,
  formatProcessingStage,
  formatRadarCardObject,
  formatRadarEditalReference,
  resolveConfidenceTone,
  resolveOpportunityCardStatus,
  resolvePortalStatusTone,
  resolveProcessingStageTone,
} from "./radar-utils";

const opportunityCardRenderStyle = {
  contentVisibility: "auto",
  containIntrinsicSize: "280px",
} as CSSProperties;

// ── SignalBadge ──

export function SignalBadge({
  label,
  tone,
  icon: Icon,
}: {
  label: string;
  tone: "neutral" | "success" | "warning" | "danger";
  icon?: LucideIcon;
}) {
  const toneClass =
    tone === "success"
      ? "border-emerald-300/70 bg-emerald-50 text-emerald-700"
      : tone === "warning"
        ? "border-amber-300/70 bg-amber-50 text-amber-700"
        : tone === "danger"
          ? "border-rose-300/70 bg-rose-50 text-rose-700"
          : "border-border/70 bg-white text-slate-700 dark:bg-[#111C31] dark:text-slate-200";

  return (
    <span
      className={cn(
        "inline-flex max-w-full items-center gap-1 rounded-full border px-2.5 py-1 text-xs",
        toneClass
      )}
    >
      {Icon ? <Icon className="h-3 w-3 shrink-0" /> : null}
      <span className="truncate">{label}</span>
    </span>
  );
}

// ── AnalysisActionButton ──

export function AnalysisActionButton({
  state,
  isLoading,
  onStart,
  onReanalyze,
  className,
}: {
  state: AnalysisPipelineState;
  isLoading: boolean;
  onStart: () => void;
  onReanalyze: () => void;
  className?: string;
}) {
  if (isLoading || state.status === "PROCESSING") {
    return (
      <Button type="button" variant="outline" size="sm" disabled className={cn("h-9 w-full gap-2", className)}>
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
        Em análise...
      </Button>
    );
  }

  if (state.status === "ANALYZED") {
    return (
      <Button type="button" variant="outline" size="sm" className={cn("h-9 w-full gap-2", className)} onClick={onReanalyze}>
        <Sparkles className="h-3.5 w-3.5" />
        Reanalisar
      </Button>
    );
  }

  return (
    <Button type="button" variant="outline" size="sm" className={cn("h-9 w-full gap-2", className)} onClick={onStart}>
      <Sparkles className="h-3.5 w-3.5" />
      Analisar edital
    </Button>
  );
}

// ── OpportunityCardMenu ──

function MenuLink({ href, onClick, children }: { href: Route; onClick?: () => void; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      onClick={onClick}
      className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-slate-700 transition hover:bg-secondary/50 dark:text-slate-200"
    >
      {children}
    </Link>
  );
}

function MenuExternalLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-slate-700 transition hover:bg-secondary/50 dark:text-slate-200"
    >
      {children}
    </a>
  );
}

function OpportunityCardMenu({
  detailHref,
  pncpUrl,
  processUrl,
  isFavorite,
  isRejected,
  isAddingToAgenda,
  onOpenDetail,
  onAddToAgenda,
  onToggleFavorite,
  onToggleRejected,
}: {
  detailHref: Route;
  pncpUrl: string;
  processUrl: string | null;
  isFavorite: boolean;
  isRejected: boolean;
  isAddingToAgenda: boolean;
  onOpenDetail: () => void;
  onAddToAgenda: () => void;
  onToggleFavorite: () => void;
  onToggleRejected: () => void;
}) {
  return (
    <details className="group relative shrink-0">
      <summary
        className="inline-flex h-8 w-8 cursor-pointer list-none items-center justify-center rounded-full border border-border/70 bg-white text-slate-500 transition hover:bg-secondary/40 dark:bg-[#111C31] dark:text-slate-300"
        aria-label="Mais ações"
      >
        <MoreHorizontal className="h-4 w-4" />
      </summary>
      <div className="absolute right-0 z-20 mt-2 w-44 overflow-hidden rounded-xl border border-border/70 bg-white p-1.5 shadow-lg dark:bg-[#111C31]">
        <MenuLink href={detailHref} onClick={onOpenDetail}>Detalhes</MenuLink>
        <MenuExternalLink href={pncpUrl}>Portal</MenuExternalLink>
        {processUrl ? <MenuExternalLink href={processUrl}>Processo</MenuExternalLink> : null}
        <button
          type="button"
          className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-slate-700 transition hover:bg-secondary/50 disabled:cursor-not-allowed disabled:opacity-50 dark:text-slate-200"
          onClick={(e) => { e.preventDefault(); onAddToAgenda(); e.currentTarget.closest("details")?.removeAttribute("open"); }}
          disabled={isAddingToAgenda}
        >
          {isAddingToAgenda ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CalendarPlus className="h-3.5 w-3.5" />}
          Agenda
        </button>
        <button
          type="button"
          className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-slate-700 transition hover:bg-secondary/50 disabled:cursor-not-allowed disabled:opacity-50 dark:text-slate-200"
          onClick={(e) => { e.preventDefault(); onToggleFavorite(); e.currentTarget.closest("details")?.removeAttribute("open"); }}
          disabled={isRejected}
        >
          <Star className={cn("h-3.5 w-3.5", isFavorite && "fill-amber-500 text-amber-600")} />
          {isFavorite ? "Remover favorito" : "Favoritar"}
        </button>
        <button
          type="button"
          className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-slate-700 transition hover:bg-secondary/50 dark:text-slate-200"
          onClick={(e) => { e.preventDefault(); onToggleRejected(); e.currentTarget.closest("details")?.removeAttribute("open"); }}
        >
          <X className="h-3.5 w-3.5" />
          {isRejected ? "Remover rejeição" : "Descartar"}
        </button>
      </div>
    </details>
  );
}

// ── OpportunityCard ──

export type OpportunityCardProps = {
  item: RadarOpportunity;
  pipelineState: AnalysisPipelineState;
  isFavorite: boolean;
  isRejected: boolean;
  isAddingToAgenda: boolean;
  isStartingAnalysis: boolean;
  onToggleFavorite: () => void;
  onToggleRejected: () => void;
  onAddToAgenda: () => void;
  onStartAnalysis: () => void;
  onReanalyze: () => void;
};

export function OpportunityCard({
  item,
  pipelineState,
  isFavorite,
  isRejected,
  isAddingToAgenda,
  isStartingAnalysis,
  onToggleFavorite,
  onToggleRejected,
  onAddToAgenda,
  onStartAnalysis,
  onReanalyze,
}: OpportunityCardProps) {
  const safePncpUrl = normalizeSafeExternalUrl(item.pncpUrl);
  const safeProcessUrl = normalizeSafeExternalUrl(item.processUrl);
  const detailHref = `/radar/detalhe?controle=${encodeURIComponent(item.numeroControlePncp)}` as Route;
  const riskSignal = computeOpportunityRiskSignal(item);
  const statusSignal = resolveOpportunityCardStatus(item, riskSignal.level);
  const decisionReason =
    item.decisionReasons?.[0]?.trim() ||
    item.historySignalReasons?.[0]?.trim() ||
    item.aiRelevanceJustification?.trim() ||
    item.profileFitReasons?.[0]?.trim() ||
    defaultOpportunityInsight(item, statusSignal.label);
  const editalReference = formatRadarEditalReference(item);

  if (!safePncpUrl) return null;

  function handleOpenDetail() {
    writeRadarDetailSnapshot({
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
      pncpControlNumber: item.pncpControlNumber,
      pncpVisibleTitle: item.pncpVisibleTitle,
      caseName: item.caseName,
      agency: item.agency,
      uf: item.uf,
      city: item.city,
      modality: item.modality,
      objectSummary: item.objectSummary,
      estimatedValue: item.estimatedValue,
      publishedAt: item.publishedAt,
      openingAt: item.openingAt,
      closingAt: item.closingAt,
      status: item.status,
      pncpUrl: item.pncpUrl,
      sourceUrl: item.sourceUrl,
      sourceRawText: item.sourceRawText,
      externalProcessNumber: item.externalProcessNumber,
      externalPortalName: item.externalPortalName,
      editalAvailable: item.editalAvailable,
      possibleDuplicateOf: item.possibleDuplicateOf,
      duplicateCandidate: item.duplicateCandidate,
      duplicateReason: item.duplicateReason,
      duplicateScore: item.duplicateScore,
      portalStatus: item.portalStatus,
      portalSourceName: item.portalSourceName,
      portalSourceUrl: item.portalSourceUrl,
      portalRawMetadata: item.portalRawMetadata,
      portalEnrichedAt: item.portalEnrichedAt,
      enrichmentCandidate: item.enrichmentCandidate,
      enrichmentError: item.enrichmentError,
      normalizedItemCount: item.normalizedItemCount,
      normalizedItemsEstimatedTotalValue: item.normalizedItemsEstimatedTotalValue,
      normalizedItemsQuality: item.normalizedItemsQuality,
      processingStage: item.processingStage,
      lastProcessedAt: item.lastProcessedAt,
      processUrl: item.processUrl,
      analysisStatus: item.analysisStatus ?? "NOT_ANALYZED",
      analysisId: item.analysisId ?? null,
    });
  }

  return (
    <article
      key={item.numeroControlePncp}
      className="group rounded-3xl border border-white/10 bg-[#0B1728] p-5 shadow-[0_20px_50px_-34px_rgba(0,0,0,0.9)] transition hover:-translate-y-1 hover:border-emerald-300/30 hover:bg-[#0E1C31]"
      style={opportunityCardRenderStyle}
    >
      <div className="flex items-start justify-between gap-3">
        <p className="line-clamp-1 text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-400">
          {(item.modality ?? "Modalidade não informada").toUpperCase()} • {editalReference}
        </p>
        <div className="flex items-center gap-1">
          <button
            type="button"
            aria-label={isFavorite ? "Remover dos favoritos" : "Adicionar aos favoritos"}
            disabled={isRejected}
            className={cn(
              "flex h-8 w-8 items-center justify-center rounded-xl border border-white/10 transition",
              isFavorite ? "bg-amber-300/15 text-amber-300" : "text-slate-400 hover:bg-white/10 hover:text-white"
            )}
            onClick={onToggleFavorite}
          >
            <Star className={cn("h-4 w-4", isFavorite && "fill-amber-300")} />
          </button>
          <OpportunityCardMenu
            detailHref={detailHref}
            pncpUrl={safePncpUrl}
            processUrl={safeProcessUrl}
            isFavorite={isFavorite}
            isRejected={isRejected}
            onOpenDetail={handleOpenDetail}
            onAddToAgenda={onAddToAgenda}
            onToggleFavorite={onToggleFavorite}
            onToggleRejected={onToggleRejected}
            isAddingToAgenda={isAddingToAgenda}
          />
        </div>
      </div>

      <Link
        href={detailHref}
        className="mt-4 block line-clamp-2 text-lg font-semibold leading-6 text-white transition hover:text-emerald-200"
        onClick={handleOpenDetail}
      >
        {formatRadarCardObject(item)}
      </Link>

      <div className="mt-4">
        <p className="text-2xl font-bold text-emerald-300">{formatCurrency(item.estimatedValue)}</p>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-slate-300">
          <MapPin className="h-4 w-4 text-slate-500" />
          <span>{formatLocation(item.city, item.uf)}</span>
          {typeof item.distanceFromReferenceKm === "number" ? (
            <span className="text-slate-500">• {formatDistanceKm(item.distanceFromReferenceKm)}</span>
          ) : null}
        </div>
      </div>

      {item.normalizedItemCount > 0 ? (
        <div className="mt-3 rounded-2xl border border-white/10 bg-white/[0.03] px-3 py-2 text-xs text-slate-300">
          <p>{formatInteger(item.normalizedItemCount)} itens identificados</p>
          <p className="mt-1">Valor estimado dos itens: {formatCurrency(item.normalizedItemsEstimatedTotalValue)}</p>
          <p className="mt-1">Dados dos itens: {formatItemQuality(item.normalizedItemsQuality)}</p>
        </div>
      ) : null}

      <div className="mt-4 flex items-center justify-between gap-3">
        <SignalBadge label={statusSignal.label} tone={statusSignal.tone} />
        <span className="inline-flex items-center gap-1 text-xs text-slate-400">
          <Clock3 className="h-3.5 w-3.5" />
          {formatOpportunityDeadlineLabel(item)}
        </span>
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        <SignalBadge label={formatOpportunitySource(item.source ?? "PNCP")} tone="neutral" />
        <SignalBadge label={formatOpportunityConfidence(item.confidence ?? "HIGH")} tone={resolveConfidenceTone(item.confidence ?? "HIGH")} />
        <SignalBadge label={formatEditalAvailability(item.editalAvailable !== false)} tone={item.editalAvailable !== false ? "success" : "warning"} />
        {item.duplicateCandidate ? <SignalBadge label="Possível duplicidade" tone="warning" /> : null}
        <SignalBadge label={formatPortalEnrichmentStatus(item.portalStatus)} tone={resolvePortalStatusTone(item.portalStatus)} />
        <SignalBadge
          label={formatProcessingStage(item.processingStage, item.portalStatus, item.analysisStatus)}
          tone={resolveProcessingStageTone(item.processingStage, item.portalStatus, item.analysisStatus)}
        />
      </div>

      <p className="mt-4 line-clamp-1 text-sm text-slate-300">{decisionReason}</p>

      <div className="mt-5 grid gap-2">
        <Button asChild className="h-10 w-full rounded-2xl bg-emerald-400 text-slate-950 hover:bg-emerald-300">
          <Link
            href={
              pipelineState.status === "ANALYZED" && pipelineState.analysisId
                ? (`/opportunities/${pipelineState.analysisId}/report` as Route)
                : detailHref
            }
          >
            {pipelineState.status === "ANALYZED" && pipelineState.analysisId ? "Relatório completo" : "Ver detalhes"}
          </Link>
        </Button>
        <AnalysisActionButton
          state={pipelineState}
          isLoading={isStartingAnalysis}
          onStart={onStartAnalysis}
          onReanalyze={onReanalyze}
          className="border-white/15 text-slate-100 hover:bg-white/10"
        />
        <Button
          type="button"
          variant="outline"
          className="h-10 w-full gap-2 rounded-2xl border-white/15 text-slate-100 hover:bg-white/10"
          disabled={isAddingToAgenda}
          onClick={onAddToAgenda}
        >
          {isAddingToAgenda ? <Loader2 className="h-4 w-4 animate-spin" /> : <CalendarPlus className="h-4 w-4" />}
          Agenda
        </Button>
      </div>
    </article>
  );
}
