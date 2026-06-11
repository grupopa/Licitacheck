"use client";

import type { CSSProperties } from "react";
import type { Route } from "next";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { format, formatDistanceToNow, differenceInHours } from "date-fns";
import { ptBR } from "date-fns/locale";
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Copy,
  ExternalLink,
  FileText,
  Layers,
  Loader2,
  MapPin,
  MessageCircle,
  MoreHorizontal,
  Sparkles,
  Star,
  TrendingUp,
  X,
  Zap,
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

export type OpportunityCardSelection = {
  selected: boolean;
  onToggleSelect: () => void;
};

const opportunityCardRenderStyle = {
  contentVisibility: "auto",
  containIntrinsicSize: "280px",
} as CSSProperties;

// ── Utilities ──

function HighlightText({ text, query }: { text: string; query: string }) {
  if (!query.trim() || !text) return <>{text}</>;
  const words = query.trim().split(/\s+/).filter((w) => w.length >= 2).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  if (words.length === 0) return <>{text}</>;
  const pattern = new RegExp(`(${words.join("|")})`, "gi");
  const parts = text.split(pattern);
  return (
    <>
      {parts.map((part, i) =>
        words.some((w) => new RegExp(`^${w}$`, "i").test(part)) ? (
          <mark
            key={i}
            className="rounded px-0.5 not-italic font-semibold bg-blue-100 text-blue-900 dark:bg-blue-500/25 dark:text-blue-200"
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
  const [label, setLabel] = useState<string | null>(() => buildCountdownLabel(dateValue));

  useEffect(() => {
    if (!dateValue) return;
    const interval = setInterval(() => {
      setLabel(buildCountdownLabel(dateValue));
    }, 60_000);
    return () => clearInterval(interval);
  }, [dateValue]);

  return label;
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
  if (item.catalogMatchSource === "CATMAT") {
    return "Encontrado por CATMAT";
  }

  if (item.catalogMatchSource === "CATSER") {
    return "Encontrado por CATSER";
  }

  if (item.catalogMatchSource === "KEYWORD") {
    return "Encontrado por palavra-chave";
  }

  return null;
}

function formatDate(dateStr: string | null): string | null {
  if (!dateStr) return null;
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return null;
  return format(d, "dd/MM/yyyy", { locale: ptBR });
}

function getModalityShort(modality: string | null): string | null {
  if (!modality) return null;
  const m = modality.toLowerCase();
  if (m.includes("pregao")) return "Pregão";
  if (m.includes("dispensa")) return "Dispensa";
  if (m.includes("concorr")) return "Concorrência";
  if (m.includes("inexig")) return "Inexigibilidade";
  if (m.includes("credenci")) return "Credenciamento";
  if (m.includes("leilao") || m.includes("leilão")) return "Leilão";
  return modality.length > 15 ? modality.slice(0, 12) + "..." : modality;
}

// ── OpportunityCardMenu ──

function MenuLink({ href, onClick, children }: { href: Route; onClick?: () => void; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      onClick={onClick}
      className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-muted-foreground transition hover:bg-secondary/50 dark:text-muted-foreground"
    >
      {children}
    </Link>
  );
}

function MenuExternalLink({ href, children }: { href: string | null; children: React.ReactNode }) {
  if (!href) {
    return (
      <span className="flex cursor-not-allowed items-center gap-2 rounded-lg px-3 py-2 text-sm text-muted-foreground opacity-50">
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
      className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-muted-foreground transition hover:bg-secondary/50 dark:text-muted-foreground"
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
        className="inline-flex h-8 w-8 cursor-pointer list-none items-center justify-center rounded-full border border-border/70 bg-white text-muted-foreground transition hover:bg-secondary/40 dark:bg-[#111C31] dark:text-muted-foreground"
        aria-label="Mais ações"
      >
        <MoreHorizontal className="h-4 w-4" />
      </summary>
      <div className="absolute right-0 z-20 mt-2 w-44 overflow-hidden rounded-xl border border-border/70 bg-white p-1.5 shadow-lg dark:bg-[#111C31]">
        <MenuLink href={detailHref} onClick={onOpenDetail}>Detalhes</MenuLink>
        <MenuExternalLink href={pncpUrl}>Portal PNCP</MenuExternalLink>
        <MenuExternalLink href={processUrl}>Processo</MenuExternalLink>
        <button
          type="button"
          className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-muted-foreground transition hover:bg-secondary/50 disabled:cursor-not-allowed disabled:opacity-50 dark:text-muted-foreground"
          onClick={(e) => { e.preventDefault(); onToggleFavorite(); e.currentTarget.closest("details")?.removeAttribute("open"); }}
          disabled={isRejected}
        >
          <Star className={cn("h-3.5 w-3.5", isFavorite && "fill-amber-500 text-amber-600")} />
          {isFavorite ? "Remover interesse" : "Marcar como interessante"}
        </button>
        <button
          type="button"
          className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-muted-foreground transition hover:bg-secondary/50 dark:text-muted-foreground"
          onClick={(e) => { e.preventDefault(); onToggleRejected(); e.currentTarget.closest("details")?.removeAttribute("open"); }}
        >
          <X className="h-3.5 w-3.5" />
          {isRejected ? "Remover marcação" : "Fora do meu perfil"}
        </button>
        <div className="my-1 h-px bg-border/50" />
        <button
          type="button"
          className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-muted-foreground transition hover:bg-secondary/50 dark:text-muted-foreground"
          onClick={(e) => { e.preventDefault(); onShareWhatsApp(); e.currentTarget.closest("details")?.removeAttribute("open"); }}
        >
          <MessageCircle className="h-3.5 w-3.5" />
          Compartilhar WhatsApp
        </button>
        <button
          type="button"
          className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-muted-foreground transition hover:bg-secondary/50 dark:text-muted-foreground"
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
  onAddToPipeline?: () => void;
  onShareWhatsApp?: () => void;
  onCopyLink?: () => void;
};

export function OpportunityCard({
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
  onAddToPipeline,
  onShareWhatsApp = () => {},
  onCopyLink = () => {},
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
      ? "border-emerald-300/30 bg-emerald-400/10 text-emerald-50"
      : card.decisionLabel === "Fora do perfil"
        ? "border-slate-400/20 bg-slate-500/10 text-muted-foreground"
        : card.decisionLabel === "Monitorar"
          ? "border-sky-300/25 bg-sky-400/10 text-sky-50"
          : "border-amber-300/35 bg-amber-400/12 text-amber-100";
  const scoreCircleColor =
    card.decisionLabel === "Alta prioridade"
      ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/30"
      : card.decisionLabel === "Fora do perfil"
        ? "bg-slate-500/20 text-muted-foreground border-slate-500/30"
        : card.decisionLabel === "Monitorar"
          ? "bg-sky-500/20 text-sky-300 border-sky-500/30"
          : "bg-amber-500/20 text-amber-300 border-amber-500/30";
  const confidenceTone =
    card.scoreConfidence === "high"
      ? "text-emerald-200"
      : card.scoreConfidence === "low"
        ? "text-amber-200"
        : "text-sky-200";
  const primaryCardAction = card.primaryActionLabel === "Monitorar" ? onToggleFavorite : onStartAnalysis;
  const deadlineUrgency = useMemo(() => getDeadlineUrgency(item.closingAt), [item.closingAt]);
  const isNewItem = isPublishedRecently(item.publishedAt, 24 * 60 * 60 * 1000);
  const isUpdatedItem = isUpdatedRecently(item.lastProcessedAt, item.publishedAt);
  const countdownLabel = useDeadlineCountdown(item.closingAt, item.openingAt);
  const catalogMatchBadge = getCatalogMatchBadge(item);
  const deadlineColorClass =
    deadlineUrgency === "critical"
      ? "text-rose-300 font-bold"
      : deadlineUrgency === "urgent"
        ? "text-amber-300 font-semibold"
        : "text-amber-200";

  const handleOpenDetail = useCallback(() => {
    writeRadarDetailSnapshot(item);
  }, [item]);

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
        className="group rounded-2xl border border-white/10 bg-[#0B1728] p-3.5 transition hover:border-[#3B82F6]/35 hover:bg-[#0E1C31]"
        style={opportunityCardRenderStyle}
      >
        {/* Row 1: score chip + badges + actions */}
        <div className="flex items-center gap-1.5">
          <span className={cn("shrink-0 rounded-lg border px-1.5 py-0.5 text-xs font-black leading-none", scoreCircleColor)}>
            {card.licitaScore}
          </span>
          <div className="flex min-w-0 flex-1 items-center gap-1 overflow-hidden">
            {card.metadataBadges.slice(0, 1).map((badge) => (
              <span key={badge} className="shrink-0 rounded-full border border-white/10 bg-white/[0.06] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-muted-foreground">
                {badge}
              </span>
            ))}
            {catalogMatchBadge ? (
              <span
                className="shrink-0 rounded-full border border-blue-300 bg-blue-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-blue-900 dark:border-blue-400/30 dark:bg-blue-400/10 dark:text-blue-200"
                title={item.catalogMatchReason ?? undefined}
              >
                {catalogMatchBadge}
              </span>
            ) : null}
            {isNewItem && (
              <span className="shrink-0 rounded-full border border-emerald-400/30 bg-emerald-400/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-emerald-300">
                Novo
              </span>
            )}
            {isUpdatedItem && (
              <span className="shrink-0 rounded-full border border-amber-400/30 bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-300">
                Atualizado
              </span>
            )}
            {deadlineUrgency === "critical" && (
              <span className="shrink-0 flex items-center gap-0.5 rounded-full border border-rose-400/30 bg-rose-400/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-rose-300">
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
                "flex h-7 w-7 items-center justify-center rounded-lg border border-white/10 transition",
                isFavorite ? "bg-amber-300/15 text-amber-300" : "text-muted-foreground hover:bg-white/10 hover:text-foreground"
              )}
              onClick={onToggleFavorite}
            >
              <Star className={cn("h-3 w-3", isFavorite && "fill-amber-300")} />
            </button>
            <Button asChild variant="outline" className="h-7 rounded-lg border-white/15 bg-white/[0.03] px-2.5 text-xs text-muted-foreground hover:bg-white/10">
              <Link href={detailHref} onClick={handleOpenDetail}>Ver</Link>
            </Button>
            <div className="hidden sm:block">
              <OpportunityCardMenu
                detailHref={detailHref}
                pncpUrl={safePncpUrl}
                processUrl={safeProcessUrl}
                isFavorite={isFavorite}
                isRejected={isRejected}
                onOpenDetail={handleOpenDetail}
                onToggleFavorite={onToggleFavorite}
                onToggleRejected={onToggleRejected}
                onShareWhatsApp={handleShareWhatsApp}
                onCopyLink={handleCopyLink}
              />
            </div>
          </div>
        </div>

        {/* Row 2: title */}
        <Link
          href={detailHref}
          className="mt-2 block"
          onClick={handleOpenDetail}
          title={item.objectSummary || item.caseName || card.displayTitle}
        >
          <span className="block text-sm font-semibold leading-snug text-foreground line-clamp-4 transition group-hover:text-[#BFDBFE]">
            <HighlightText text={card.displayTitle} query={searchQuery} />
          </span>
        </Link>

        {/* Row 3: agency + value + deadline */}
        <div className="mt-1.5 flex items-center gap-2">
          <p className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
            {card.agencyLabel}
            {card.locationLabel ? <span className="text-muted-foreground"> · {card.locationLabel}</span> : null}
          </p>
          <div className="shrink-0 flex items-center gap-1.5">
            <span className="text-xs font-bold text-blue-400 dark:text-blue-300">{formatCurrency(card.estimatedValue)}</span>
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
        "group flex flex-col rounded-3xl border border-white/10 bg-[#0B1728] p-5 shadow-[0_20px_50px_-34px_rgba(0,0,0,0.9)] transition hover:-translate-y-1 hover:border-[#3B82F6]/35 hover:bg-[#0E1C31]",
        selection?.selected && "ring-2 ring-blue-500/50 border-blue-500/30"
      )}
      style={opportunityCardRenderStyle}
      aria-label={`Oportunidade: ${card.displayTitle} — ${card.agencyLabel}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0" title={`${card.sourceTooltip} • ${card.lastSyncLabel}`}>
          <div className="flex flex-wrap gap-1.5">
            {selection && (
              <button
                type="button"
                onClick={selection.onToggleSelect}
                className={cn(
                  "flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border transition",
                  selection.selected
                    ? "border-blue-500 bg-blue-500/20 text-blue-300"
                    : "border-white/20 bg-white/5 text-muted-foreground hover:bg-white/10"
                )}
                aria-label={selection.selected ? "Desmarcar para comparar" : "Marcar para comparar"}
              >
                {selection.selected ? "✓" : ""}
              </button>
            )}
            {card.metadataBadges.map((badge, badgeIndex) => (
              <span
                key={badge}
                className="rounded-full border border-white/10 bg-white/[0.06] px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.12em] text-muted-foreground"
                title={
                  badgeIndex === 0 ? `Fonte: ${card.sourceTooltip}` :
                  badgeIndex === 1 ? `Tipo: ${card.opportunityTypeLabel}` :
                  `Controle: ${card.controlLabel}`
                }
              >
                {badge}
              </span>
            ))}
            {catalogMatchBadge ? (
              <span
                className="rounded-full border border-blue-300 bg-blue-100 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.12em] text-blue-900 dark:border-blue-400/30 dark:bg-blue-400/10 dark:text-blue-200"
                title={item.catalogMatchReason ?? undefined}
              >
                {catalogMatchBadge}
              </span>
            ) : null}
            {isNewItem && (
              <span className="rounded-full border border-emerald-400/30 bg-emerald-400/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.12em] text-emerald-300">
                Novo
              </span>
            )}
            {isUpdatedItem && (
              <span className="rounded-full border border-amber-400/30 bg-amber-500/15 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.12em] text-amber-300">
                Atualizado
              </span>
            )}
            {deadlineUrgency === "critical" && (
              <span className="flex items-center gap-1 rounded-full border border-rose-400/30 bg-rose-400/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.12em] text-rose-300">
                <Zap className="h-2.5 w-2.5" />Urgente
              </span>
            )}
          </div>
          {card.lastSyncLabel !== "Atualização não informada" ? (
            <p className="mt-1 text-[11px] font-medium text-muted-foreground">{card.lastSyncLabel}</p>
          ) : null}
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            aria-label={isFavorite ? "Remover interesse" : "Marcar como interessante"}
            disabled={isRejected}
            className={cn(
              "flex h-8 w-8 items-center justify-center rounded-xl border border-white/10 transition",
              isFavorite ? "bg-amber-300/15 text-amber-300" : "text-muted-foreground hover:bg-white/10 hover:text-foreground"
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
            onShareWhatsApp={handleShareWhatsApp}
            onCopyLink={handleCopyLink}
          />
        </div>
      </div>

      <p className="mt-4 line-clamp-1 text-sm font-semibold text-muted-foreground" title={card.agencyLabel}>
        {card.agencyLabel}
      </p>
      <Link
        href={detailHref}
        className="mt-1 block min-h-[76px] text-foreground transition hover:text-[#BFDBFE]"
        onClick={handleOpenDetail}
        title={item.objectSummary || item.caseName || card.displayTitle}
      >
        <span className="block line-clamp-5 text-[15px] font-semibold leading-5">
          <HighlightText text={card.displayTitle} query={searchQuery} />
        </span>
        {card.displaySubtitle ? (
          <span className="mt-1 block line-clamp-1 text-xs font-medium leading-4 text-muted-foreground">
            {card.displaySubtitle}
          </span>
        ) : null}
      </Link>

      <div className="mt-4 grid grid-cols-1 gap-3 rounded-2xl border border-white/10 bg-white/[0.04] p-3 min-[390px]:grid-cols-[minmax(0,1.08fr)_minmax(0,0.92fr)]">
        <div className="min-w-0">
          <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Valor estimado</p>
          <p className="mt-1 truncate text-[17px] font-bold leading-none tracking-tight text-blue-400 dark:text-blue-300 tabular-nums min-[390px]:text-[18px]">
            {formatCurrency(card.estimatedValue)}
          </p>
          <p className="mt-1 line-clamp-1 text-xs text-muted-foreground">{card.locationLabel}</p>
          {item.modality && (
            <p className="mt-1 line-clamp-1 text-[11px] text-muted-foreground">
              <span className="font-medium">{getModalityShort(item.modality)}</span>
              {item.normalizedItemCount > 0 && <span> · {item.normalizedItemCount} {item.normalizedItemCount === 1 ? "item" : "itens"}</span>}
            </p>
          )}
          {item.publishedAt && (
            <p className="mt-0.5 text-[10px] text-muted-foreground/60">
              Publicado em {formatDate(item.publishedAt)}
            </p>
          )}
        </div>
        <div className="min-w-0">
          <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">{card.deadlineTypeLabel}</p>
          <p className="mt-1 text-[13px] font-semibold leading-tight text-foreground">{card.deadlineExactLabel}</p>
          <p className={cn("mt-1 flex min-w-0 items-center gap-1 text-xs font-medium leading-tight", deadlineColorClass)}>
            {deadlineUrgency === "critical" && (
              <span className="inline-block h-1.5 w-1.5 shrink-0 rounded-full bg-rose-400 animate-pulse" />
            )}
            <span className="min-w-0 truncate">{countdownLabel ?? card.deadlineLabel}</span>
          </p>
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
            <div className="mt-1.5 w-16">
              <div className="h-1 overflow-hidden rounded-full bg-white/10">
                <div
                  className={cn(
                    "h-full rounded-full transition-all duration-500",
                    card.licitaScore >= 70 ? "bg-emerald-400" : card.licitaScore >= 40 ? "bg-amber-400" : "bg-slate-400"
                  )}
                  style={{ width: `${Math.min(100, card.licitaScore)}%` }}
                />
              </div>
            </div>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
          <span className={cn("font-semibold", confidenceTone)} title={card.confidenceReason}>
            {card.confidenceLabel}
          </span>
          <span className="text-foreground/30">•</span>
          <span title={card.editalAnalysisNotice}>{card.editalStatusLabel}</span>
        </div>
      </div>

      <div className="mt-3 rounded-2xl border border-white/10 bg-white/[0.035] p-3">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
          <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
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
                      : "border-slate-300/15 bg-white/[0.05] text-muted-foreground"
                )}
              >
                {flag.label}
              </span>
            ))}
          </div>
        ) : (
          <p className="mt-2 text-sm text-muted-foreground">Sem restrição crítica detectada nos metadados.</p>
        )}
        <p className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground" title={card.editalAnalysisNotice}>
          <FileText className="h-3.5 w-3.5" aria-hidden="true" />
          {card.editalAnalysisNotice}
        </p>
      </div>

      <div className="mt-3 grid grid-cols-3 gap-2" title={card.scoreBreakdownTooltip}>
        {card.scoreBreakdownItems.slice(0, 3).map((item) => (
          <div key={item.label} className="rounded-xl border border-white/10 bg-white/[0.03] px-2 py-2">
            <p className="line-clamp-1 text-[10px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">{item.label}</p>
            <p className="mt-1 text-sm font-bold text-muted-foreground">
              {item.status === "pending" ? "Pendente" : item.value}
            </p>
          </div>
        ))}
      </div>

      <div className="mt-auto grid gap-2 pt-5">
        {isStartingAnalysis || pipelineState.status === "PROCESSING" ? (
          <Button type="button" disabled className="h-10 w-full gap-2 rounded-2xl bg-[#2563EB] text-foreground opacity-80">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            Em análise...
          </Button>
        ) : primaryHref ? (
          <Button asChild className="h-10 w-full rounded-2xl bg-[#2563EB] text-foreground hover:bg-[#1D4ED8]">
            <Link href={primaryHref}>{card.primaryActionLabel}</Link>
          </Button>
        ) : (
          <Button type="button" className="h-10 w-full gap-2 rounded-2xl bg-[#2563EB] text-foreground hover:bg-[#1D4ED8]" onClick={primaryCardAction}>
            {card.primaryActionLabel === "Monitorar" ? <Star className="h-3.5 w-3.5" /> : <Sparkles className="h-3.5 w-3.5" />}
            {card.primaryActionLabel}
          </Button>
        )}
        <div className="grid grid-cols-2 gap-2">
          <Button asChild variant="outline" className="h-10 rounded-2xl border-white/15 bg-white/[0.03] text-muted-foreground hover:bg-white/10">
            <Link href={detailHref} onClick={handleOpenDetail}>
              Ver detalhes
            </Link>
          </Button>
          {onAddToPipeline && (
            <Button
              type="button"
              variant="outline"
              className="h-10 rounded-2xl border-white/15 bg-white/[0.03] text-muted-foreground hover:bg-white/10"
              onClick={onAddToPipeline}
            >
              Adicionar ao Pipeline
            </Button>
          )}
        </div>
      </div>
    </article>
  );
}
