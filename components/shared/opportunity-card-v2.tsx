"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { type Route } from "next";
import {
  Sparkles,
  Star,
  MoreHorizontal,
  ExternalLink,
  MessageCircle,
  Copy,
  X,
} from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { ptBR } from "date-fns/locale";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { DeadlineCounter, getDeadlineUrgency } from "./deadline-counter";
import { buildRadarOpportunityCardPresentation, formatCurrency } from "@/components/radar/radar-utils";
import { normalizeSafeExternalUrl } from "@/lib/security/url";
import type { OpportunityScoreUserProfile } from "@/src/lib/opportunities/scoring";
import type { RadarOpportunity, AnalysisPipelineState } from "@/components/radar/radar-types";

// ── Types ──

export type OpportunityCardV2Props = {
  /** Full opportunity object */
  opportunity: RadarOpportunity;
  /** Analysis pipeline state */
  pipelineState: AnalysisPipelineState;
  isFavorite: boolean;
  isRejected: boolean;
  isStartingAnalysis?: boolean;
  userProfile?: OpportunityScoreUserProfile | null;
  searchQuery?: string;
  onToggleFavorite: () => void;
  onToggleReject: () => void;
  onStartAnalysis: () => void;
  onShareWhatsApp?: () => void;
  onCopyLink?: () => void;
  className?: string;
};

// ── Skeleton ──

export function OpportunityCardV2Skeleton({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        "flex flex-col rounded-3xl border border-white/10 bg-[#0B1728] p-5",
        "animate-pulse",
        className
      )}
    >
      {/* Header skeleton */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex gap-1.5">
          <div className="h-4 w-16 rounded-full bg-white/5" />
          <div className="h-4 w-12 rounded-full bg-white/5" />
        </div>
        <div className="h-6 w-10 rounded-lg bg-white/5" />
      </div>
      {/* Agency */}
      <div className="mt-3 h-3 w-48 rounded bg-white/5" />
      {/* Title */}
      <div className="mt-2 space-y-1.5">
        <div className="h-4 w-full rounded bg-white/5" />
        <div className="h-4 w-4/5 rounded bg-white/5" />
        <div className="h-4 w-2/3 rounded bg-white/5" />
      </div>
      {/* Values row */}
      <div className="mt-4 grid grid-cols-3 gap-3">
        <div className="space-y-1 rounded-xl border border-white/10 bg-white/3 p-3">
          <div className="h-2.5 w-10 rounded bg-white/5" />
          <div className="h-5 w-16 rounded bg-white/5" />
        </div>
        <div className="space-y-1 rounded-xl border border-white/10 bg-white/3 p-3">
          <div className="h-2.5 w-14 rounded bg-white/5" />
          <div className="h-5 w-16 rounded bg-white/5" />
        </div>
        <div className="space-y-1 rounded-xl border border-white/10 bg-white/3 p-3">
          <div className="h-2.5 w-10 rounded bg-white/5" />
          <div className="h-5 w-12 rounded bg-white/5" />
        </div>
      </div>
      {/* Progress bar */}
      <div className="mt-4 h-2 w-full rounded-full bg-white/5" />
      {/* Actions */}
      <div className="mt-4 flex gap-2">
        <div className="h-9 flex-1 rounded-xl bg-white/5" />
        <div className="h-9 flex-1 rounded-xl bg-white/5" />
      </div>
    </div>
  );
}

// ── Menu ──

function CardMenu({
  pncpUrl,
  processUrl,
  isFavorite,
  isRejected,
  onToggleFavorite,
  onToggleReject,
  onShareWhatsApp,
  onCopyLink,
}: {
  pncpUrl: string | null;
  processUrl: string | null;
  isFavorite: boolean;
  isRejected: boolean;
  onToggleFavorite: () => void;
  onToggleReject: () => void;
  onShareWhatsApp: () => void;
  onCopyLink: () => void;
}) {
  return (
    <details className="group relative shrink-0">
      <summary
        className="inline-flex h-8 w-8 cursor-pointer list-none items-center justify-center rounded-full border border-white/10 bg-[#0B1728] text-muted-foreground transition hover:bg-white/5 dark:text-muted-foreground"
        aria-label="Mais ações"
      >
        <MoreHorizontal className="h-4 w-4" />
      </summary>
      <div className="absolute right-0 z-20 mt-2 w-44 overflow-hidden rounded-xl border border-white/10 bg-[#0B1728] p-1.5 shadow-xl">
        {pncpUrl && (
          <a
            href={pncpUrl}
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-muted-foreground transition hover:bg-white/5 dark:text-muted-foreground"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            Portal oficial
          </a>
        )}
        {processUrl && (
          <a
            href={processUrl}
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-muted-foreground transition hover:bg-white/5 dark:text-muted-foreground"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            Processo
          </a>
        )}
        <div className="my-1 h-px bg-white/10" />
        <button
          type="button"
          className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-muted-foreground transition hover:bg-white/5 disabled:cursor-not-allowed disabled:opacity-50 dark:text-muted-foreground"
          onClick={(e) => {
            e.preventDefault();
            onToggleFavorite();
            e.currentTarget.closest("details")?.removeAttribute("open");
          }}
          disabled={isRejected}
        >
          <Star className={cn("h-3.5 w-3.5", isFavorite && "fill-amber-400 text-amber-400")} />
          {isFavorite ? "Remover interesse" : "Marcar como interessante"}
        </button>
        <button
          type="button"
          className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-muted-foreground transition hover:bg-white/5 dark:text-muted-foreground"
          onClick={(e) => {
            e.preventDefault();
            onToggleReject();
            e.currentTarget.closest("details")?.removeAttribute("open");
          }}
        >
          <X className="h-3.5 w-3.5" />
          {isRejected ? "Remover marcação" : "Fora do meu perfil"}
        </button>
        <div className="my-1 h-px bg-white/10" />
        <button
          type="button"
          className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-muted-foreground transition hover:bg-white/5 dark:text-muted-foreground"
          onClick={(e) => {
            e.preventDefault();
            onShareWhatsApp();
            e.currentTarget.closest("details")?.removeAttribute("open");
          }}
        >
          <MessageCircle className="h-3.5 w-3.5" />
          Compartilhar WhatsApp
        </button>
        <button
          type="button"
          className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-muted-foreground transition hover:bg-white/5 dark:text-muted-foreground"
          onClick={(e) => {
            e.preventDefault();
            onCopyLink();
            e.currentTarget.closest("details")?.removeAttribute("open");
          }}
        >
          <Copy className="h-3.5 w-3.5" />
          Copiar link
        </button>
      </div>
    </details>
  );
}

// ── Progress Bar (compatibility score) ──

function CompatibilityBar({ score }: { score: number }) {
  const pct = Math.max(0, Math.min(100, score));
  const colorClass =
    pct >= 80
      ? "bg-emerald-500"
      : pct >= 50
      ? "bg-amber-500"
      : "bg-rose-500";
  const textClass =
    pct >= 80
      ? "text-emerald-400"
      : pct >= 50
      ? "text-amber-400"
      : "text-rose-400";

  return (
    <div className="mt-3 space-y-1">
      <div className="flex items-center justify-between text-[10px] text-muted-foreground">
        <span>Aderência ao seu perfil</span>
        <span className={cn("font-semibold tabular-nums", textClass)}>{pct}%</span>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/5">
        <div
          className={cn("h-full rounded-full transition-all duration-500", colorClass)}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

// ── Risk Badge ──

const riskConfig = {
  alto: {
    label: "Risco alto",
    dotClass: "bg-rose-500",
    textClass: "text-rose-400",
    borderClass: "border-rose-400/30 bg-rose-400/10",
  },
  medio: {
    label: "Risco médio",
    dotClass: "bg-amber-500",
    textClass: "text-amber-400",
    borderClass: "border-amber-400/30 bg-amber-400/10",
  },
  baixo: {
    label: "Risco baixo",
    dotClass: "bg-emerald-500",
    textClass: "text-emerald-400",
    borderClass: "border-emerald-400/30 bg-emerald-400/10",
  },
};

function RiskBadge({ level }: { level: "alto" | "medio" | "baixo" | undefined }) {
  if (!level) return null;
  const config = riskConfig[level];
  return (
    <div
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-semibold",
        config.borderClass,
        config.textClass
      )}
    >
      <span className={cn("h-1.5 w-1.5 rounded-full", config.dotClass)} />
      {config.label}
    </div>
  );
}

// ── Decision Tones ──

const decisionTones: Record<string, { border: string; bg: string }> = {
  "Alta prioridade": {
    border: "border-emerald-400/30",
    bg: "bg-emerald-400/10",
  },
  "Fora do perfil": {
    border: "border-slate-400/20",
    bg: "bg-slate-400/10",
  },
  Monitorar: {
    border: "border-sky-400/25",
    bg: "bg-sky-400/10",
  },
};

const scoreTones: Record<string, string> = {
  "Alta prioridade":
    "bg-emerald-500/20 text-emerald-300 border-emerald-500/30",
  "Fora do perfil":
    "bg-slate-500/20 text-muted-foreground border-slate-500/30",
  Monitorar: "bg-sky-500/20 text-sky-300 border-sky-500/30",
};

// ── Main Component ──

export function OpportunityCardV2({
  opportunity: item,
  pipelineState,
  isFavorite,
  isRejected,
  isStartingAnalysis = false,
  userProfile,
  searchQuery = "",
  onToggleFavorite,
  onToggleReject,
  onStartAnalysis,
  onShareWhatsApp = () => {},
  onCopyLink = () => {},
  className,
}: OpportunityCardV2Props) {
  const safePncpUrl = normalizeSafeExternalUrl(item.pncpUrl);
  const safeProcessUrl = normalizeSafeExternalUrl(item.processUrl);
  const detailHref = `/radar/detalhe?controle=${encodeURIComponent(item.numeroControlePncp)}` as Route;

  const card = buildRadarOpportunityCardPresentation(item, userProfile);
  const urgency = getDeadlineUrgency(item.closingAt ?? item.openingAt ?? null);

  const primaryHref =
    pipelineState.status === "ANALYZED" && pipelineState.analysisId
      ? (`/opportunities/${pipelineState.analysisId}` as Route)
      : null;

  const tone = decisionTones[card.decisionLabel] ?? decisionTones.Monitorar;
  const scoreColor = scoreTones[card.decisionLabel] ?? scoreTones.Monitorar;

  const handleShareWhatsApp = useCallback(() => {
    const text = encodeURIComponent(
      `${card.displayTitle}\n${card.agencyLabel}\nValor: ${formatCurrency(card.estimatedValue)}\n${card.locationLabel}\n\nDetalhes: ${window.location.origin}/radar/detalhe?controle=${encodeURIComponent(item.numeroControlePncp)}`
    );
    window.open(`https://wa.me/?text=${text}`, "_blank");
  }, [card, item.numeroControlePncp]);

  const handleCopyLink = useCallback(() => {
    const url = `${window.location.origin}/radar/detalhe?controle=${encodeURIComponent(item.numeroControlePncp)}`;
    // Verificar suporte a clipboard API
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).catch(() => {
        // Fallback para browsers antigos
        const textArea = document.createElement("textarea");
        textArea.value = url;
        textArea.style.position = "fixed";
        textArea.style.left = "-999999px";
        textArea.style.top = "-999999px";
        document.body.appendChild(textArea);
        textArea.focus();
        textArea.select();
        try {
          document.execCommand("copy");
        } catch {
          // Falhou silenciosamente
        }
        document.body.removeChild(textArea);
      });
    } else {
      // Fallback para browsers sem Clipboard API
      const textArea = document.createElement("textarea");
      textArea.value = url;
      textArea.style.position = "fixed";
      textArea.style.left = "-999999px";
      textArea.style.top = "-999999px";
      document.body.appendChild(textArea);
      textArea.focus();
      textArea.select();
      try {
        document.execCommand("copy");
      } catch {
        // Falhou silenciosamente
      }
      document.body.removeChild(textArea);
    }
  }, [item.numeroControlePncp]);

  // Published "Novo" badge
  const isNew =
    item.publishedAt &&
    Date.now() - new Date(item.publishedAt).getTime() < 24 * 60 * 60 * 1000;

  return (
    <article
      className={cn(
        "group relative flex flex-col rounded-3xl border border-white/10 bg-[#0B1728] p-5",
        "transition hover:-translate-y-1 hover:border-blue-500/35 hover:bg-[#0E1C31]",
        "hover:border-l-[3px] hover:shadow-[0_8px_25px_-8px_rgba(15,23,42,0.5)]",
        className
      )}
      aria-label={`Oportunidade: ${card.displayTitle} — ${card.agencyLabel}`}
    >
      {/* Header: source badge + score + actions */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          {card.metadataBadges.slice(0, 1).map((badge) => (
            <span
              key={badge}
              className="rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.12em] text-muted-foreground"
            >
              {badge}
            </span>
          ))}
          {isNew && (
            <span className="rounded-full border border-emerald-400/30 bg-emerald-400/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.12em] text-emerald-300">
              Novo
            </span>
          )}
          {urgency === "critical" && (
            <span className="flex items-center gap-0.5 rounded-full border border-rose-400/30 bg-rose-400/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.12em] text-rose-300">
              Urgente
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <span
            className={cn(
              "shrink-0 rounded-lg border px-1.5 py-0.5 text-sm font-black leading-none",
              scoreColor
            )}
          >
            {card.licitaScore}
          </span>
          <button
            type="button"
            aria-label={isFavorite ? "Remover interesse" : "Marcar como interessante"}
            disabled={isRejected}
            onClick={onToggleFavorite}
            className={cn(
              "flex h-8 w-8 items-center justify-center rounded-xl border border-white/10 transition",
              isFavorite
                ? "bg-amber-300/15 text-amber-300"
                : "text-muted-foreground hover:bg-white/5 hover:text-foreground"
            )}
          >
            <Star className={cn("h-4 w-4", isFavorite && "fill-amber-300")} />
          </button>
          <CardMenu
            pncpUrl={safePncpUrl}
            processUrl={safeProcessUrl}
            isFavorite={isFavorite}
            isRejected={isRejected}
            onToggleFavorite={onToggleFavorite}
            onToggleReject={onToggleReject}
            onShareWhatsApp={handleShareWhatsApp}
            onCopyLink={handleCopyLink}
          />
        </div>
      </div>

      {/* Agency */}
      <p
        className="mt-2 line-clamp-1 text-xs text-muted-foreground"
        title={card.agencyLabel}
      >
        {card.agencyLabel}
        {card.locationLabel ? (
          <span className="ml-1 opacity-70">· {card.locationLabel}</span>
        ) : null}
      </p>

      {/* Title */}
      <Link
        href={detailHref}
        className="mt-2 flex-1 text-foreground transition-colors hover:text-blue-300"
        title={card.displayTitle}
      >
        <span className="block text-base font-semibold leading-snug line-clamp-4">
          {card.displayTitle}
        </span>
        {card.displaySubtitle && (
          <span className="mt-1 block line-clamp-1 text-xs font-medium text-muted-foreground">
            {card.displaySubtitle}
          </span>
        )}
      </Link>

      {/* Values grid: Valor | Abertura | Risco */}
      <div className="mt-4 grid grid-cols-3 gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-3">
        {/* Valor */}
        <div className="min-w-0">
          <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
            Valor estimado
          </p>
          <p className="mt-0.5 text-lg font-bold leading-tight text-blue-400 tabular-nums">
            {formatCurrency(card.estimatedValue)}
          </p>
        </div>

        {/* Abertura */}
        <div className="min-w-0">
          <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
            {card.deadlineTypeLabel}
          </p>
          <p className="mt-0.5 text-sm font-semibold leading-tight text-foreground">
            {card.deadlineExactLabel}
          </p>
          <DeadlineCounter
            date={item.closingAt ?? item.openingAt ?? null}
            size="sm"
            showIcon={false}
            className="mt-0.5"
          />
        </div>

        {/* Risco */}
        <div className="min-w-0">
          <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
            Risco
          </p>
          <div className="mt-2">
            <RiskBadge level={card.riskLevel} />
          </div>
        </div>
      </div>

      {/* Compatibility bar */}
      <CompatibilityBar score={card.adherenceScore} />

      {/* Decision badge */}
      <div className={cn("mt-3 rounded-xl border px-3 py-2", tone.border, tone.bg)}>
        <p className="text-xs font-bold uppercase tracking-[0.08em] text-foreground">
          {card.decisionLabel}
        </p>
        <p className="mt-0.5 line-clamp-2 text-xs font-medium leading-snug text-muted-foreground">
          {card.decisionReason}
        </p>
      </div>

      {/* Risk flags */}
      {card.riskFlags.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {card.riskFlags.slice(0, 2).map((flag) => (
            <span
              key={`${flag.type}-${flag.label}`}
              className={cn(
                "rounded-full border px-2 py-0.5 text-[10px] font-medium",
                flag.severity === "high"
                  ? "border-rose-300/25 bg-rose-400/10 text-rose-100"
                  : flag.severity === "medium"
                  ? "border-amber-300/25 bg-amber-400/10 text-amber-100"
                  : "border-slate-300/15 bg-white/[0.03] text-muted-foreground"
              )}
            >
              {flag.label}
            </span>
          ))}
        </div>
      )}

      {/* Actions */}
      <div className="mt-auto flex items-center gap-2 pt-3">
        {isStartingAnalysis ? (
          <Button
            type="button"
            disabled
            className="h-9 flex-1 gap-2 rounded-xl bg-blue-600 text-foreground opacity-80 hover:bg-blue-500"
          >
            Analisando...
          </Button>
        ) : primaryHref ? (
          <Button
            asChild
            className="h-9 flex-1 gap-2 rounded-xl bg-blue-600 text-foreground hover:bg-blue-700"
          >
            <Link href={primaryHref}>{card.primaryActionLabel}</Link>
          </Button>
        ) : (
          <Button
            type="button"
            className="h-9 flex-1 gap-2 rounded-xl bg-blue-600 text-foreground hover:bg-blue-700"
            onClick={onStartAnalysis}
          >
            <Sparkles className="h-3.5 w-3.5" />
            {card.primaryActionLabel}
          </Button>
        )}
        <Button
          asChild
          variant="ghost"
          className="h-9 rounded-xl px-3 text-muted-foreground hover:bg-white/5 hover:text-foreground"
        >
          <Link href={detailHref}>Detalhes</Link>
        </Button>
      </div>
    </article>
  );
}
