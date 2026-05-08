"use client";

import type { CSSProperties } from "react";
import type { Route } from "next";
import Link from "next/link";
import {
  AlertTriangle,
  FileText,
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
import type { OpportunityScoreUserProfile } from "@/src/lib/opportunities/scoring";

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
          {isFavorite ? "Remover interesse" : "Marcar como interessante"}
        </button>
        <button
          type="button"
          className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-slate-700 transition hover:bg-secondary/50 dark:text-slate-200"
          onClick={(e) => { e.preventDefault(); onToggleRejected(); e.currentTarget.closest("details")?.removeAttribute("open"); }}
        >
          <X className="h-3.5 w-3.5" />
          {isRejected ? "Remover marcação" : "Fora do meu perfil"}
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
  userProfile?: OpportunityScoreUserProfile | null;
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
  userProfile,
  onToggleFavorite,
  onToggleRejected,
  onStartAnalysis,
}: OpportunityCardProps) {
  const safePncpUrl = normalizeSafeExternalUrl(item.pncpUrl);
  const safeProcessUrl = normalizeSafeExternalUrl(item.processUrl);
  const detailHref = `/radar/detalhe?controle=${encodeURIComponent(item.numeroControlePncp)}` as Route;
  const card = buildRadarOpportunityCardPresentation(item, userProfile);
  const primaryHref =
    pipelineState.status === "ANALYZED" && pipelineState.analysisId
      ? (`/opportunities/${pipelineState.analysisId}/report` as Route)
      : null;
  const decisionTone =
    card.decisionLabel === "Alta prioridade"
      ? "border-emerald-300/30 bg-emerald-400/10 text-emerald-50"
      : card.decisionLabel === "Fora do perfil"
        ? "border-slate-400/20 bg-slate-500/10 text-slate-100"
        : card.decisionLabel === "Monitorar"
          ? "border-sky-300/25 bg-sky-400/10 text-sky-50"
          : "border-amber-300/35 bg-amber-400/12 text-amber-100";
  const confidenceTone =
    card.scoreConfidence === "high"
      ? "text-emerald-200"
      : card.scoreConfidence === "low"
        ? "text-amber-200"
        : "text-sky-200";
  const primaryCardAction = card.primaryActionLabel === "Monitorar" ? onToggleFavorite : onStartAnalysis;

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
      className="group flex min-h-[470px] flex-col rounded-3xl border border-white/10 bg-[#0B1728] p-5 shadow-[0_20px_50px_-34px_rgba(0,0,0,0.9)] transition hover:-translate-y-1 hover:border-[#3B82F6]/35 hover:bg-[#0E1C31]"
      style={opportunityCardRenderStyle}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0" title={`${card.sourceTooltip} • ${card.lastSyncLabel}`}>
          <div className="flex flex-wrap gap-1.5">
            {card.metadataBadges.map((badge) => (
              <span key={badge} className="rounded-full border border-white/10 bg-white/[0.06] px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.12em] text-slate-300">
                {badge}
              </span>
            ))}
          </div>
          {card.lastSyncLabel !== "Atualização não informada" ? (
            <p className="mt-1 text-[11px] font-medium text-slate-500">{card.lastSyncLabel}</p>
          ) : null}
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            aria-label={isFavorite ? "Remover interesse" : "Marcar como interessante"}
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

      <p className="mt-4 line-clamp-1 text-sm font-semibold text-slate-300" title={card.agencyLabel}>
        {card.agencyLabel}
      </p>
      <Link
        href={detailHref}
        className="mt-1 block min-h-[60px] text-white transition hover:text-[#BFDBFE]"
        onClick={handleOpenDetail}
        title={item.objectSummary || item.caseName || card.displayTitle}
      >
        <span className="block line-clamp-2 text-lg font-semibold leading-6">
          {card.displayTitle}
        </span>
        {card.displaySubtitle ? (
          <span className="mt-1 block line-clamp-1 text-xs font-medium leading-4 text-slate-400">
            {card.displaySubtitle}
          </span>
        ) : null}
      </Link>

      <div className="mt-4 grid grid-cols-2 gap-3 rounded-2xl border border-white/10 bg-white/[0.04] p-3">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500">Valor estimado</p>
          <p className="mt-1 text-xl font-bold text-[#93C5FD]">{formatCurrency(card.estimatedValue)}</p>
          <p className="mt-1 line-clamp-1 text-xs text-slate-400">{card.locationLabel}</p>
        </div>
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500">{card.deadlineTypeLabel}</p>
          <p className="mt-1 text-sm font-semibold text-white">{card.deadlineExactLabel}</p>
          <p className="mt-1 text-xs font-medium text-amber-200">{card.deadlineLabel}</p>
        </div>
      </div>

      <div className={cn("mt-4 rounded-2xl border px-3 py-3", decisionTone)} title={card.decisionTooltip}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[12px] font-black tracking-[0.08em]">{card.decisionLabel}</p>
            <p className="mt-1 line-clamp-2 text-sm font-medium">{card.decisionReason}</p>
          </div>
          <div className="shrink-0 text-right" title={card.scoreBreakdownTooltip}>
            <p className="text-[10px] font-semibold uppercase tracking-[0.12em] opacity-75">LicitaScore</p>
            <p className="text-2xl font-black leading-none">{card.licitaScore}</p>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
          <span className={cn("font-semibold", confidenceTone)} title={card.confidenceReason}>
            {card.confidenceLabel}
          </span>
          <span className="text-white/30">•</span>
          <span title={card.editalAnalysisNotice}>{card.editalStatusLabel}</span>
        </div>
      </div>

      <div className="mt-3 rounded-2xl border border-white/10 bg-white/[0.035] p-3">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.12em] text-slate-400">
          <AlertTriangle className="h-3.5 w-3.5" />
          Pontos de atenção
        </div>
        {card.riskFlags.length > 0 ? (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {card.riskFlags.map((flag) => (
              <span
                key={`${flag.type}-${flag.label}`}
                title={`${flag.sourceLabel ?? "Fonte não localizada"}${flag.sourceReference ? ` — ${flag.sourceReference}` : ""}`}
                className={cn(
                  "rounded-full border px-2.5 py-1 text-xs font-medium",
                  flag.severity === "high"
                    ? "border-rose-300/25 bg-rose-400/10 text-rose-100"
                    : flag.severity === "medium"
                      ? "border-amber-300/25 bg-amber-400/10 text-amber-100"
                      : "border-slate-300/15 bg-white/[0.05] text-slate-200"
                )}
              >
                {flag.label}
              </span>
            ))}
          </div>
        ) : (
          <p className="mt-2 text-sm text-slate-300">Sem restrição crítica detectada nos metadados.</p>
        )}
        <p className="mt-2 flex items-center gap-1.5 text-xs text-slate-400" title={card.editalAnalysisNotice}>
          <FileText className="h-3.5 w-3.5" />
          {card.editalAnalysisNotice}
        </p>
      </div>

      <div className="mt-3 grid grid-cols-3 gap-2" title={card.scoreBreakdownTooltip}>
        {card.scoreBreakdownItems.slice(0, 3).map((item) => (
          <div key={item.label} className="rounded-xl border border-white/10 bg-white/[0.03] px-2 py-2">
            <p className="line-clamp-1 text-[10px] font-semibold uppercase tracking-[0.1em] text-slate-500">{item.label}</p>
            <p className="mt-1 text-sm font-bold text-slate-100">
              {item.status === "pending" ? "Pendente" : item.value}
            </p>
          </div>
        ))}
      </div>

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
          <Button type="button" className="h-10 w-full gap-2 rounded-2xl bg-[#2563EB] text-white hover:bg-[#1D4ED8]" onClick={primaryCardAction}>
            {card.primaryActionLabel === "Monitorar" ? <Star className="h-3.5 w-3.5" /> : <Sparkles className="h-3.5 w-3.5" />}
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
