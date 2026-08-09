"use client";

import { memo } from "react";
import type { CSSProperties } from "react";
import type { Route } from "next";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { formatDistanceToNow, differenceInHours } from "date-fns";
import { ptBR } from "date-fns/locale";
import { useDeadlineTick } from "@/components/shared/use-deadline-tick";
import {
  Copy,
  ExternalLink,
  Loader2,
  MessageCircle,
  MoreHorizontal,
  Sparkles,
  Star,
  X,
  Zap,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { extractHighlightTokens } from "@/lib/text";
import { normalizeSafeExternalUrl } from "@/lib/security/url";
import type { OpportunityScoreUserProfile } from "@/server/core/scoring";
import { useOrganScoreMini } from "./organ-score-mini";

import type { AnalysisPipelineState, RadarOpportunity } from "./radar-types";
import {
  buildRadarOpportunityCardPresentation,
  formatCurrency,
} from "./radar-utils";

export type OpportunityCardSelection = {
  selected: boolean;
  onToggleSelect: () => void;
};

const opportunityCardRenderStyle = {
  contentVisibility: "auto",
  containIntrinsicSize: "auto 380px",
} as CSSProperties;

// ── Utilities ──

function escapeRegex(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function HighlightText({ text, query }: { text: string; query: string }) {
  if (!query.trim() || !text) return <>{text}</>;

  // Use tokens consistent with search behavior (stop words removed, min length 2)
  const tokens = extractHighlightTokens(query);
  if (tokens.length === 0) return <>{text}</>;

  const pattern = new RegExp(`(${tokens.map(escapeRegex).join("|")})`, "gi");
  const parts = text.split(pattern);

  return (
    <>
      {parts.map((part, i) =>
        tokens.some((w) => new RegExp(`^${escapeRegex(w)}$`, "i").test(part)) ? (
          <mark
            key={i}
            className="rounded px-0.5 not-italic font-semibold bg-blue-100 text-blue-900"
          >
            {part}
          </mark>
        ) : (
          part
        )
      )}
    </>
  );
}

function getDeadlineUrgency(closingAt: string | null): "critical" | "urgent" | "normal" | "none" {
  if (!closingAt) return "none";
  const diff = new Date(closingAt).getTime() - Date.now();
  if (diff <= 0) return "none";
  if (diff < 24 * 60 * 60 * 1000) return "critical";
  if (diff < 72 * 60 * 60 * 1000) return "urgent";
  return "normal";
}

function isPublishedRecently(publishedAt: string | null, withinMs: number): boolean {
  if (!publishedAt) return false;
  return Date.now() - new Date(publishedAt).getTime() < withinMs;
}

function isUpdatedRecently(lastProcessedAt: string | null, publishedAt: string | null): boolean {
  if (!lastProcessedAt) return false;
  // Only show "Atualizado" if NOT already "Novo"
  if (isPublishedRecently(publishedAt, 24 * 60 * 60 * 1000)) return false;
  return Date.now() - new Date(lastProcessedAt).getTime() < 48 * 60 * 60 * 1000;
}

function useDeadlineCountdown(closingAt: string | null, openingAt: string | null): string | null {
  const dateValue = closingAt ?? openingAt ?? null;
  // Use shared global tick instead of per-card interval
  useDeadlineTick();
  return buildCountdownLabel(dateValue);
}

function buildCountdownLabel(dateValue: string | null): string | null {
  if (!dateValue) return null;
  const target = new Date(dateValue);
  if (Number.isNaN(target.getTime())) return null;
  const diffMs = target.getTime() - Date.now();
  if (diffMs <= 0) return null;
  const hours = differenceInHours(target, new Date());
  if (hours < 24) {
    const h = Math.floor(diffMs / (1000 * 60 * 60));
    const m = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));
    return `Encerra em ${h}h ${m}m`;
  }
  return `Encerra ${formatDistanceToNow(target, { locale: ptBR, addSuffix: true })}`;
}

function getCatalogMatchBadge(item: RadarOpportunity) {
  // Only show badge for catalog matches (CATMAT/CATSER), not keyword matches
  if (item.catalogMatchSource === "CATMAT") {
    return "Encontrado por CATMAT";
  }

  if (item.catalogMatchSource === "CATSER") {
    return "Encontrado por CATSER";
  }

  return null;
}

// ── OpportunityCardMenu ──

function MenuLink({ href, onClick, children }: { href: Route; onClick?: () => void; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      onClick={onClick}
      className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-neutral-600 transition hover:bg-muted hover:text-foreground"
    >
      {children}
    </Link>
  );
}

function MenuExternalLink({ href, children }: { href: string | null; children: React.ReactNode }) {
  if (!href) {
    return (
      <span className="flex cursor-not-allowed items-center gap-2 rounded-lg px-3 py-2 text-sm text-neutral-400">
        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
        {children}
      </span>
    );
  }
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-neutral-600 transition hover:bg-muted hover:text-foreground"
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
  onShareWhatsApp,
  onCopyLink,
}: {
  detailHref: Route;
  pncpUrl: string | null;
  processUrl: string | null;
  isFavorite: boolean;
  isRejected: boolean;
  onOpenDetail: () => void;
  onToggleFavorite: () => void;
  onToggleRejected: () => void;
  onShareWhatsApp: () => void;
  onCopyLink: () => void;
}) {
  return (
    <details className="group relative shrink-0">
      <summary
        className="inline-flex h-8 w-8 cursor-pointer list-none items-center justify-center rounded-full border border-border bg-background text-neutral-400 transition hover:bg-muted hover:text-foreground"
        aria-label="Mais ações"
      >
        <MoreHorizontal className="h-4 w-4" />
      </summary>
      <div className="absolute right-0 z-20 mt-2 w-44 overflow-hidden rounded-xl border border-border bg-background p-1.5 shadow-xl">
        <MenuLink href={detailHref} onClick={onOpenDetail}>Detalhes</MenuLink>
        <MenuExternalLink href={pncpUrl}>Portal oficial</MenuExternalLink>
        <MenuExternalLink href={processUrl}>Processo</MenuExternalLink>
        <button
          type="button"
          className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-muted-foreground transition hover:bg-neutral-100/50 disabled:cursor-not-allowed disabled:opacity-50"
          onClick={(e) => { e.preventDefault(); onToggleFavorite(); e.currentTarget.closest("details")?.removeAttribute("open"); }}
          disabled={isRejected}
        >
          <Star className={cn("h-3.5 w-3.5", isFavorite && "fill-amber-500 text-amber-600")} />
          {isFavorite ? "Remover interesse" : "Marcar como interessante"}
        </button>
        <button
          type="button"
          className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-muted-foreground transition hover:bg-neutral-100/50"
          onClick={(e) => { e.preventDefault(); onToggleRejected(); e.currentTarget.closest("details")?.removeAttribute("open"); }}
        >
          <X className="h-3.5 w-3.5" />
          {isRejected ? "Remover marcação" : "Fora do meu perfil"}
        </button>
        <div className="my-1 h-px bg-border/50" />
        <button
          type="button"
          className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-muted-foreground transition hover:bg-neutral-100/50"
          onClick={(e) => { e.preventDefault(); onShareWhatsApp(); e.currentTarget.closest("details")?.removeAttribute("open"); }}
        >
          <MessageCircle className="h-3.5 w-3.5" />
          Compartilhar WhatsApp
        </button>
        <button
          type="button"
          className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-muted-foreground transition hover:bg-neutral-100/50"
          onClick={(e) => { e.preventDefault(); onCopyLink(); e.currentTarget.closest("details")?.removeAttribute("open"); }}
        >
          <Copy className="h-3.5 w-3.5" />
          Copiar link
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
  viewMode?: "grid" | "list";
  searchQuery?: string;
  selection?: OpportunityCardSelection;
  onToggleFavorite: () => void;
  onToggleRejected: () => void;
  onStartAnalysis: () => void;
  onShareWhatsApp?: () => void;
  onCopyLink?: () => void;
  /** Called when the user wants to open the opportunity detail. When provided,
   *  clicking the card title/buttons will open the detail in a modal instead
   *  of navigating to the standalone page. */
  onOpenDetail?: () => void;
};

export const OpportunityCard = memo(function OpportunityCard({
  item,
  pipelineState,
  isFavorite,
  isRejected,
  isStartingAnalysis,
  userProfile,
  viewMode = "grid",
  searchQuery = "",
  selection,
  onToggleFavorite,
  onToggleRejected,
  onStartAnalysis,
  onShareWhatsApp = () => {},
  onCopyLink = () => {},
  onOpenDetail,
}: OpportunityCardProps) {
  const safePncpUrl = normalizeSafeExternalUrl(item.pncpUrl);
  const safeProcessUrl = normalizeSafeExternalUrl(item.processUrl);
  const detailHref = `/radar/detalhe?controle=${encodeURIComponent(item.numeroControlePncp)}` as Route;
  const card = buildRadarOpportunityCardPresentation(item, userProfile);
  const primaryHref =
    pipelineState.status === "ANALYZED" && pipelineState.analysisId
      ? (`/opportunities/${pipelineState.analysisId}` as Route)
      : null;
  const decisionTone =
    card.decisionLabel === "Alta prioridade"
      ? "border-emerald-400/50 bg-emerald-500/15 text-emerald-800"
      : card.decisionLabel === "Fora do perfil"
        ? "border-slate-400/30 bg-muted0/15 text-foreground"
        : card.decisionLabel === "Monitorar"
          ? "border-sky-300/40 bg-sky-500/15 text-sky-700"
          : card.decisionLabel === "Sem perfil cadastrado"
            ? "border-neutral-300/40 bg-muted0/10 text-muted-foreground"
            : "border-amber-400/50 bg-amber-500/15 text-amber-800";
  const scoreCircleColor =
    card.decisionLabel === "Alta prioridade"
      ? "bg-emerald-500/20 text-emerald-800 border-emerald-500/40"
      : card.decisionLabel === "Fora do perfil"
        ? "bg-muted0/20 text-foreground border-slate-500/40"
        : card.decisionLabel === "Monitorar"
          ? "bg-sky-500/20 text-sky-700 border-sky-500/40"
          : card.decisionLabel === "Sem perfil cadastrado"
            ? "bg-muted0/10 text-muted-foreground border-neutral-500/30"
            : "bg-amber-500/20 text-amber-800 border-amber-500/40";
  const confidenceTone =
    card.scoreConfidence === "high"
      ? "text-emerald-700"
      : card.scoreConfidence === "low"
        ? "text-amber-800"
        : "text-sky-700";
  const primaryCardAction = card.primaryActionLabel === "Monitorar" ? onToggleFavorite : onStartAnalysis;
  const deadlineUrgency = useMemo(() => getDeadlineUrgency(item.closingAt), [item.closingAt]);
  const isNewItem = isPublishedRecently(item.publishedAt, 24 * 60 * 60 * 1000);
  const isUpdatedItem = isUpdatedRecently(item.lastProcessedAt, item.publishedAt);
  const countdownLabel = useDeadlineCountdown(item.closingAt, item.openingAt);
  const catalogMatchBadge = getCatalogMatchBadge(item);
  const phraseMatchBadge = item.matchedAsPhrase ? "Frase exata" : null;
  const deadlineColorClass =
    deadlineUrgency === "critical"
      ? "text-rose-700 font-bold"
      : deadlineUrgency === "urgent"
        ? "text-amber-800 font-semibold"
        : "text-amber-700";

  // Organ score data for unified score display
  const organScore = useOrganScoreMini(item.uf ?? "XX", item.cnpj, item.city);
  const organScoreColor =
    organScore.data?.tone === "green"
      ? "text-emerald-600"
      : organScore.data?.tone === "yellow"
        ? "text-amber-600"
        : organScore.data?.tone === "red"
          ? "text-rose-600"
          : "text-muted-foreground";

  const handleOpenDetail = useCallback(
    (e: React.MouseEvent) => {
      if (onOpenDetail) {
        e.preventDefault();
        onOpenDetail();
      }
    },
    [onOpenDetail]
  );

  const openDetail = useCallback(() => {
    onOpenDetail?.();
  }, [onOpenDetail]);

  const handleShareWhatsApp = useCallback(() => {
    const text = encodeURIComponent(
      `${card.displayTitle}\n${card.agencyLabel}\nValor: ${formatCurrency(card.estimatedValue)}\n${card.locationLabel}\n\nDetalhes: ${window.location.origin}/radar/detalhe?controle=${encodeURIComponent(item.numeroControlePncp)}`
    );
    window.open(`https://wa.me/?text=${text}`, "_blank");
  }, [card, item.numeroControlePncp]);

  const handleCopyLink = useCallback(() => {
    const url = `${window.location.origin}/radar/detalhe?controle=${encodeURIComponent(item.numeroControlePncp)}`;
    navigator.clipboard.writeText(url).catch(() => {});
  }, [item.numeroControlePncp]);

  if (viewMode === "list") {
    return (
      <article
        className="group flex h-full flex-col rounded-2xl border border-border bg-background p-3.5 transition-all duration-200 hover:shadow-md hover:border-neutral-300"
        style={opportunityCardRenderStyle}
      >
        {/* Row 1: score chip + badges + actions */}
        <div className="flex items-center gap-1.5">
          <span className={cn("shrink-0 rounded-lg border px-1.5 py-0.5 text-xs font-black leading-none", scoreCircleColor)}>
            {card.licitaScore}
          </span>
          <div className="flex min-w-0 flex-1 items-center gap-1 overflow-hidden">
            {card.metadataBadges.slice(0, 1).map((badge) => (
              <span key={badge} className="shrink-0 rounded-full border border-border bg-background/[0.06] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-muted-foreground">
                {badge}
              </span>
            ))}
            {catalogMatchBadge ? (
              <span
                className="shrink-0 rounded-full border border-blue-400 bg-blue-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-blue-900"
                title={item.catalogMatchReason ?? undefined}
              >
                {catalogMatchBadge}
              </span>
            ) : null}
            {phraseMatchBadge ? (
              <span
                className="shrink-0 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-emerald-800"
                title="Match exato da frase pesquisada (bigrama adjacente)"
              >
                {phraseMatchBadge}
              </span>
            ) : null}
            {isNewItem && (
              <span className="shrink-0 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-emerald-700">
                Novo
              </span>
            )}
            {isUpdatedItem && (
              <span className="shrink-0 rounded-full border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-800">
                Atualizado
              </span>
            )}
            {deadlineUrgency === "critical" && (
              <span className="shrink-0 flex items-center gap-0.5 rounded-full border border-rose-500/40 bg-rose-500/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-rose-700">
                <Zap className="h-2.5 w-2.5" />Urgente
              </span>
            )}
          </div>
          <div className="shrink-0 flex items-center gap-1">
            <button
              type="button"
              aria-label={isFavorite ? "Remover interesse" : "Marcar como interessante"}
              disabled={isRejected}
              className={cn(
                "flex h-7 w-7 items-center justify-center rounded-lg border border-border transition",
                isFavorite ? "bg-amber-500/20 text-amber-800" : "text-muted-foreground hover:bg-muted/10 hover:text-foreground"
              )}
              onClick={onToggleFavorite}
            >
              <Star className={cn("h-3 w-3", isFavorite && "fill-amber-500 text-amber-700")} />
            </button>
            <Button variant="outline" className="h-7 rounded-lg border-border bg-muted/[0.03] px-2.5 text-xs text-muted-foreground hover:bg-muted/10" onClick={handleOpenDetail}>
              Ver
            </Button>
            <div className="hidden sm:block">
              <OpportunityCardMenu
                detailHref={detailHref}
                pncpUrl={safePncpUrl}
                processUrl={safeProcessUrl}
                isFavorite={isFavorite}
                isRejected={isRejected}
                onOpenDetail={openDetail}
                onToggleFavorite={onToggleFavorite}
                onToggleRejected={onToggleRejected}
                onShareWhatsApp={handleShareWhatsApp}
                onCopyLink={handleCopyLink}
              />
            </div>
          </div>
        </div>

        <button
          type="button"
          className="mt-2 block w-full rounded-lg px-1 py-0.5 text-left"
          onClick={handleOpenDetail}
          title={item.objectSummary || item.caseName || card.displayTitle}
        >
          <span className="block text-sm font-semibold leading-snug text-foreground line-clamp-6 transition group-hover:text-[#BFDBFE]">
            <HighlightText text={card.displayTitle} query={searchQuery} />
          </span>
        </button>

        {/* Row 3: agency + value + deadline */}
        <div className="mt-1.5 flex items-center gap-2">
          <p className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
            {card.agencyLabel}
            {card.locationLabel ? <span className="text-muted-foreground"> · {card.locationLabel}</span> : null}
          </p>
          <div className="shrink-0 flex items-center gap-1.5">
            <span className="text-xs font-bold text-blue-400">{formatCurrency(card.estimatedValue)}</span>
            {(countdownLabel ?? card.deadlineLabel) ? (
              <>
                <span className="text-[10px] text-muted-foreground">·</span>
                <span className={cn("text-[10px] font-medium", deadlineColorClass)}>
                  {deadlineUrgency === "critical" && (
                    <span className="mr-0.5 inline-block h-1.5 w-1.5 rounded-full bg-rose-400 align-middle animate-pulse" />
                  )}
                  {countdownLabel ?? card.deadlineLabel}
                </span>
              </>
            ) : null}
          </div>
        </div>
      </article>
    );
  }

  return (
    <article
      className={cn(
        "group flex h-full flex-col rounded-2xl border border-border bg-background p-5 shadow-sm transition-all duration-300   hover:border-neutral-300",
        selection?.selected && "ring-2 ring-blue-500/40 border-blue-400"
      )}
      style={opportunityCardRenderStyle}
      aria-label={`Oportunidade: ${card.displayTitle} — ${card.agencyLabel}`}
    >
      {/* Header: badges + score chip + actions */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          {card.metadataBadges.slice(0, 1).map((badge, badgeIndex) => (
            <span
              key={badge}
              className="rounded-full border border-border bg-muted px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.12em] text-muted-foreground"
              title={
                badgeIndex === 0 ? `Fonte: ${card.sourceTooltip}` : `Controle: ${card.controlLabel}`
              }
            >
              {badge}
            </span>
          ))}
          {catalogMatchBadge && (
            <span className="rounded-full border border-blue-500 bg-blue-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.12em] text-blue-900">
              {catalogMatchBadge}
            </span>
          )}
          {isNewItem && (
            <span className="rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.12em] text-emerald-800">
              Novo
            </span>
          )}
          {deadlineUrgency === "critical" && (
            <span className="flex items-center gap-0.5 rounded-full border border-rose-500/40 bg-rose-500/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.12em] text-rose-800">
              <Zap className="h-2.5 w-2.5" />Urgente
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5">
          <span className={cn("shrink-0 rounded-lg border px-2 py-1 text-sm font-black leading-none shadow-sm", scoreCircleColor)}>
            {card.licitaScore}
          </span>
          <button
            type="button"
            aria-label={isFavorite ? "Remover interesse" : "Marcar como interessante"}
            disabled={isRejected}
            className={cn(
              "flex h-8 w-8 items-center justify-center rounded-xl border border-border p-1.5 transition-all duration-200",
              isFavorite ? "bg-amber-50 text-amber-600 border-amber-200" : "text-neutral-400 hover:bg-muted hover:text-foreground"
            )}
            onClick={onToggleFavorite}
          >
            <Star className={cn("h-4 w-4", isFavorite && "fill-amber-400 text-amber-600")} />
          </button>
          <OpportunityCardMenu
            detailHref={detailHref}
            pncpUrl={safePncpUrl}
            processUrl={safeProcessUrl}
            isFavorite={isFavorite}
            isRejected={isRejected}
            onOpenDetail={openDetail}
            onToggleFavorite={onToggleFavorite}
            onToggleRejected={onToggleRejected}
            onShareWhatsApp={handleShareWhatsApp}
            onCopyLink={handleCopyLink}
          />
        </div>
      </div>

      {/* Agency label - smaller, above object */}
      <p className="mt-2 line-clamp-1 text-xs text-muted-foreground" title={card.agencyLabel}>
        {card.agencyLabel}
        {card.locationLabel ? <span className="ml-1 opacity-70">· {card.locationLabel}</span> : null}
      </p>

      {/* Object title - MAIN ELEMENT */}
      <button
        type="button"
        className="mt-2 flex-1 rounded-xl px-1 py-1 text-left text-foreground transition-colors hover:text-blue-600"
        onClick={handleOpenDetail}
        title={item.objectSummary || item.caseName || card.displayTitle}
      >
        <span className="block text-base font-semibold leading-snug text-foreground line-clamp-6">
          <HighlightText text={card.displayTitle} query={searchQuery} />
        </span>
        {card.displaySubtitle ? (
          <span className="mt-1 block line-clamp-1 text-xs font-medium leading-4 text-muted-foreground">
            {card.displaySubtitle}
          </span>
        ) : null}
      </button>

      {/* Value + Deadline block - clear separation */}
      <div className="mt-3 grid grid-cols-2 gap-3 rounded-xl border border-border bg-muted p-3">
        <div className="min-w-0">
          <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-neutral-400">Valor estimado</p>
          <p className="mt-0.5 text-lg font-bold leading-tight text-blue-600 tabular-nums whitespace-nowrap">
            {formatCurrency(card.estimatedValue)}
          </p>
        </div>
        <div className="min-w-0 text-right">
          <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-neutral-400">{card.deadlineTypeLabel}</p>
          <p className="mt-0.5 text-sm font-semibold leading-tight text-foreground">{card.deadlineExactLabel}</p>
          <p className={cn("mt-0.5 text-xs font-medium", deadlineColorClass)}>
            {deadlineUrgency === "critical" && (
              <span className="mr-0.5 inline-block h-1.5 w-1.5 rounded-full bg-rose-400 animate-pulse" />
            )}
            {countdownLabel ?? card.deadlineLabel}
          </p>
        </div>
      </div>

      {/* Decision block - unified scores: opportunity + organ */}
      <div className={cn("mt-3 rounded-xl border px-3 py-2.5", decisionTone)}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold tracking-[0.08em] uppercase">{card.decisionLabel}</p>
            <p className="mt-0.5 line-clamp-2 text-xs font-medium leading-snug text-foreground/80">{card.decisionReason}</p>
          </div>
          <div className="shrink-0 flex items-stretch gap-2">
            {/* Organ score (fiscal/operacional) */}
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger asChild>
                  <div className="flex flex-col items-center justify-center rounded-lg bg-muted/60 px-2 py-1 min-w-[44px]">
                    {organScore.loading ? (
                      <div className="h-5 w-7 animate-pulse rounded bg-neutral-100" />
                    ) : organScore.data ? (
                      <>
                        <p className={cn("text-base font-black leading-none tabular-nums", organScoreColor)}>
                          {organScore.data.overall}
                        </p>
                        <p className="mt-0.5 text-[9px] font-semibold uppercase tracking-wider text-muted-foreground">Órgão</p>
                      </>
                    ) : (
                      <p className="text-[10px] text-muted-foreground">—</p>
                    )}
                  </div>
                </TooltipTrigger>
                {organScore.data && (
                  <TooltipContent side="left" className="max-w-[220px]">
                    <p className="font-semibold">Score do Órgão</p>
                    <p className="text-xs text-muted-foreground">{organScore.data.rationale}</p>
                  </TooltipContent>
                )}
              </Tooltip>
            </TooltipProvider>

            {/* Opportunity score */}
            <div className="flex flex-col items-center justify-center rounded-lg bg-muted/60 px-2 py-1 min-w-[44px]">
              <p className="text-base font-black leading-none tabular-nums">{card.licitaScore}</p>
              <p className="mt-0.5 text-[9px] font-semibold uppercase tracking-wider text-muted-foreground">Edital</p>
            </div>
          </div>
        </div>
      </div>

      {/* Risk flags - compact row */}
      {card.riskFlags.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {card.riskFlags.slice(0, 2).map((flag) => (
            <span
              key={`${flag.type}-${flag.label}`}
              title={`${flag.sourceLabel ?? "Fonte não localizada"}${flag.sourceReference ? ` — ${flag.sourceReference}` : ""}`}
              className={cn(
                "rounded-full border px-2 py-0.5 text-[10px] font-medium",
                flag.severity === "high"
                  ? "border-rose-300 bg-rose-100 text-rose-700"
                  : flag.severity === "medium"
                    ? "border-amber-300 bg-amber-100 text-amber-800"
                    : "border-border bg-neutral-100 text-muted-foreground"
              )}
            >
              {flag.label}
            </span>
          ))}
        </div>
      )}

      {/* Action buttons - footer */}
      <div className="mt-auto flex items-center gap-2 pt-4">
        {isStartingAnalysis || pipelineState.status === "PROCESSING" ? (
          <Button type="button" disabled className="h-10 flex-1 gap-2 rounded-full bg-blue-600 text-white opacity-80">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            Analisando...
          </Button>
        ) : primaryHref ? (
          <Button asChild className="h-10 flex-1 rounded-full bg-blue-600 text-white hover:bg-blue-700 shadow-sm">
            <Link href={primaryHref}>{card.primaryActionLabel}</Link>
          </Button>
        ) : (
          <Button type="button" className="h-10 flex-1 gap-2 rounded-full bg-blue-600 text-white hover:bg-blue-700 shadow-sm" onClick={primaryCardAction}>
            {card.primaryActionLabel === "Monitorar" ? <Star className="h-3.5 w-3.5" /> : <Sparkles className="h-3.5 w-3.5" />}
            {card.primaryActionLabel}
          </Button>
        )}
        <Button variant="outline" className="h-10 rounded-full px-4 border-border text-neutral-600 hover:bg-muted hover:text-foreground" onClick={handleOpenDetail}>
          Detalhes
        </Button>
      </div>
    </article>
  );
});
