"use client";

import type { CSSProperties } from "react";
import type { Route } from "next";
import Link from "next/link";
import {
  Loader2,
  MoreHorizontal,
  Sparkles,
  Star,
  X,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { normalizeSafeExternalUrl } from "@/lib/security/url";
import { writeRadarDetailSnapshot } from "@/lib/radar-detail-cache";

import type { AnalysisPipelineState, RadarOpportunity } from "./radar-types";
import {
  buildRadarOpportunityCardPresentation,
  formatCurrency,
} from "./radar-utils";

const opportunityCardRenderStyle = {
  contentVisibility: "auto",
  containIntrinsicSize: "280px",
} as CSSProperties;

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
  onOpenDetail,
  onToggleFavorite,
  onToggleRejected,
}: {
  detailHref: Route;
  pncpUrl: string | null;
  processUrl: string | null;
  isFavorite: boolean;
  isRejected: boolean;
  onOpenDetail: () => void;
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
        {pncpUrl ? <MenuExternalLink href={pncpUrl}>Portal</MenuExternalLink> : null}
        {processUrl ? <MenuExternalLink href={processUrl}>Processo</MenuExternalLink> : null}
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
  isStartingAnalysis: boolean;
  onToggleFavorite: () => void;
  onToggleRejected: () => void;
  onStartAnalysis: () => void;
  onReanalyze: () => void;
};

export function OpportunityCard({
  item,
  pipelineState,
  isFavorite,
  isRejected,
  isStartingAnalysis,
  onToggleFavorite,
  onToggleRejected,
  onStartAnalysis,
}: OpportunityCardProps) {
  const safePncpUrl = normalizeSafeExternalUrl(item.pncpUrl);
  const safeProcessUrl = normalizeSafeExternalUrl(item.processUrl);
  const detailHref = `/radar/detalhe?controle=${encodeURIComponent(item.numeroControlePncp)}` as Route;
  const card = buildRadarOpportunityCardPresentation(item);
  const primaryHref =
    pipelineState.status === "ANALYZED" && pipelineState.analysisId
      ? (`/opportunities/${pipelineState.analysisId}/report` as Route)
      : null;
  const decisionTone =
    card.decisionLabel === "PARTICIPAR"
      ? "border-blue-400/35 bg-blue-500/12 text-blue-100"
      : card.decisionLabel === "DESCARTAR"
        ? "border-rose-300/35 bg-rose-500/12 text-rose-100"
        : "border-amber-300/35 bg-amber-400/12 text-amber-100";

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
      className="group flex min-h-[430px] flex-col rounded-3xl border border-white/10 bg-[#0B1728] p-5 shadow-[0_20px_50px_-34px_rgba(0,0,0,0.9)] transition hover:-translate-y-1 hover:border-[#3B82F6]/35 hover:bg-[#0E1C31]"
      style={opportunityCardRenderStyle}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-wrap gap-1.5" title={card.sourceTooltip}>
          <span className="rounded-full border border-blue-300/20 bg-blue-400/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.14em] text-blue-100">
            {card.opportunityTypeLabel}
          </span>
          <span className="rounded-full border border-white/10 bg-white/[0.06] px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-300">
            {card.sourceLabel}
          </span>
        </div>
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
            onToggleFavorite={onToggleFavorite}
            onToggleRejected={onToggleRejected}
          />
        </div>
      </div>

      <Link
        href={detailHref}
        className="mt-4 block line-clamp-3 min-h-[72px] text-lg font-semibold leading-6 text-white transition hover:text-[#BFDBFE]"
        onClick={handleOpenDetail}
        title={item.objectSummary || item.caseName}
      >
        {card.shortObject}
      </Link>

      <div className="mt-4">
        <p className="text-2xl font-bold text-[#93C5FD]">{formatCurrency(card.estimatedValue)}</p>
        <p className="mt-1 line-clamp-1 text-sm text-slate-300">
          {card.locationLabel} <span className="text-slate-500">•</span> {card.deadlineLabel}
        </p>
      </div>

      <div className={cn("mt-4 rounded-2xl border px-3 py-3", decisionTone)} title={card.decisionTooltip}>
        <p className="text-[11px] font-black uppercase tracking-[0.18em]">{card.decisionLabel}</p>
        <p className="mt-1 line-clamp-1 text-sm font-medium">{card.decisionReason}</p>
      </div>

      <div className="mt-3 flex flex-wrap gap-1.5" title={card.hiddenCommercialTags.length > 0 ? card.hiddenCommercialTags.join(", ") : card.riskTooltip}>
        {card.commercialTags.map((tag) => (
          <span key={tag} className="rounded-full border border-white/10 bg-white/[0.06] px-2.5 py-1 text-xs font-medium text-slate-200">
            {tag}
          </span>
        ))}
        {card.hiddenCommercialTags.length > 0 ? (
          <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-xs font-medium text-slate-400">
            +{card.hiddenCommercialTags.length} detalhes
          </span>
        ) : null}
      </div>

      <p className="mt-4 line-clamp-1 text-sm text-slate-300" title={card.missingValidationTooltip}>
        {card.shortWarning}
      </p>

      <div className="mt-auto grid gap-2 pt-5">
        {isStartingAnalysis || pipelineState.status === "PROCESSING" ? (
          <Button type="button" disabled className="h-10 w-full gap-2 rounded-2xl bg-[#2563EB] text-white opacity-80">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            Em análise...
          </Button>
        ) : primaryHref ? (
          <Button asChild className="h-10 w-full rounded-2xl bg-[#2563EB] text-white hover:bg-[#1D4ED8]">
            <Link href={primaryHref}>{card.primaryActionLabel}</Link>
          </Button>
        ) : (
          <Button type="button" className="h-10 w-full gap-2 rounded-2xl bg-[#2563EB] text-white hover:bg-[#1D4ED8]" onClick={onStartAnalysis}>
            <Sparkles className="h-3.5 w-3.5" />
            {card.primaryActionLabel}
          </Button>
        )}
        <Button asChild variant="outline" className="h-10 w-full rounded-2xl border-white/15 bg-white/[0.03] text-slate-100 hover:bg-white/10">
          <Link href={detailHref} onClick={handleOpenDetail}>
            {card.secondaryActionLabel}
          </Link>
        </Button>
      </div>
    </article>
  );
}
