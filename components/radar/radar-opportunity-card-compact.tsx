"use client";

import { memo } from "react";
import type { CSSProperties, ReactNode } from "react";
import type { Route } from "next";
import Link from "next/link";
import { useCallback, useMemo } from "react";
import { formatDistanceToNow, differenceInHours, isAfter } from "date-fns";
import { ptBR } from "date-fns/locale";
import {
  ArrowRight,
  Building2,
  CalendarClock,
  Copy,
  DollarSign,
  ExternalLink,
  FileText,
  Loader2,
  MapPin,
  MessageCircle,
  MoreHorizontal,
  Search,
  Sparkles,
  Star,
  Tag,
  X,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { normalizeSafeExternalUrl } from "@/lib/security/url";
import type { OpportunityScoreUserProfile } from "@/server/core/scoring";

import type { AnalysisPipelineState, RadarOpportunity } from "./radar-types";
import {
  buildRadarOpportunityCardPresentation,
  formatCurrency,
} from "./radar-utils";

const cardStyle = {
  contentVisibility: "auto",
  containIntrinsicSize: "200px",
} as CSSProperties;

function getDeadlineColor(
  closingAt: string | null,
  openingAt: string | null
): string {
  const date = closingAt ?? openingAt;
  if (!date) return "text-muted-foreground";
  const target = new Date(date);
  if (isNaN(target.getTime())) return "text-muted-foreground";
  const diffMs = target.getTime() - Date.now();
  if (diffMs <= 0) return "text-red-600";
  if (diffMs < 24 * 60 * 60 * 1000) return "text-red-600 font-semibold";
  if (diffMs < 72 * 60 * 60 * 1000) return "text-amber-600 font-semibold";
  return "text-muted-foreground";
}

function getDeadlineLabel(
  closingAt: string | null,
  openingAt: string | null
): string | null {
  const date = closingAt ?? openingAt;
  if (!date) return null;
  const target = new Date(date);
  if (isNaN(target.getTime())) return null;
  const diffMs = target.getTime() - Date.now();
  if (diffMs <= 0)
    return closingAt ? "Encerrada" : openingAt ? "Iniciada" : null;
  const label = closingAt ? "Encerra" : "Abertura";
  const hours = differenceInHours(target, new Date());
  if (hours < 24) {
    const h = Math.floor(diffMs / (1000 * 60 * 60));
    const m = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));
    return `${label} em ${h}h ${m}m`;
  }
  return `${label} ${formatDistanceToNow(target, {
    locale: ptBR,
    addSuffix: true,
  })}`;
}

function getMatchReasonLabel(item: RadarOpportunity): string | null {
  if (item.catalogMatchSource === "CATMAT") return "Encontrado por CATMAT";
  if (item.catalogMatchSource === "CATSER") return "Encontrado por CATSER";
  if (
    item.decisionAction !== "SEM_PERFIL" &&
    typeof item.profileFitScore === "number" &&
    item.profileFitScore >= 0.5
  ) {
    return "Compativel com seu perfil";
  }
  if (typeof item.distanceFromReferenceKm === "number") {
    return `A ${item.distanceFromReferenceKm} km da sua base`;
  }
  return null;
}

function getAdherenceLabel(item: RadarOpportunity): {
  label: string;
  color: string;
} | null {
  if (item.decisionAction === "SEM_PERFIL") {
    return { label: "Sem perfil cadastrado", color: "text-muted-foreground" };
  }
  if (item.decisionAction === "PRIORIZAR")
    return { label: "Alta aderencia", color: "text-emerald-600" };
  if (item.decisionAction === "ANALISAR")
    return { label: "Media aderencia", color: "text-amber-600" };
  if (item.decisionAction === "MONITORAR")
    return { label: "Baixa aderencia", color: "text-muted-foreground" };
  return null;
}

function formatValue(value: number | null): string {
  if (value === null) return "Valor não informado";
  return formatCurrency(value);
}

export type OpportunityCardCompactProps = {
  item: RadarOpportunity;
  pipelineState: AnalysisPipelineState;
  isFavorite: boolean;
  isRejected?: boolean;
  isStartingAnalysis: boolean;
  searchQuery?: string;
  onToggleFavorite: () => void;
  onStartAnalysis: () => void;
  /** Called when the user wants to open the opportunity detail in a modal. */
  onOpenDetail?: () => void;
};

function highlightText(text: string, query: string): ReactNode {
  if (!query.trim() || !text) return text;
  const words = query
    .trim()
    .split(/\s+/)
    .filter((w) => w.length >= 2)
    .map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  if (words.length === 0) return text;
  const pattern = new RegExp(`(${words.join("|")})`, "gi");
  const parts = text.split(pattern);
  return (
    <>
      {parts.map((part, i) =>
        words.some((w) => new RegExp(`^${w}$`, "i").test(part)) ? (
          <mark
            key={i}
            className="rounded px-0.5 font-semibold bg-blue-100 text-blue-900"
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

export const OpportunityCardCompact = memo(function OpportunityCardCompact({
  item,
  pipelineState,
  isFavorite,
  isRejected = false,
  isStartingAnalysis,
  searchQuery = "",
  onToggleFavorite,
  onStartAnalysis,
  onOpenDetail,
}: OpportunityCardCompactProps) {
  const safePncpUrl = normalizeSafeExternalUrl(item.pncpUrl);
  const detailHref = `/radar/detalhe?controle=${encodeURIComponent(item.numeroControlePncp)}` as Route;
  const card = buildRadarOpportunityCardPresentation(item, null);

  const deadlineColor = useMemo(
    () => getDeadlineColor(item.closingAt, item.openingAt),
    [item.closingAt, item.openingAt]
  );
  const deadlineLabel = useMemo(
    () => getDeadlineLabel(item.closingAt, item.openingAt),
    [item.closingAt, item.openingAt]
  );
  const matchReason = useMemo(() => getMatchReasonLabel(item), [item]);
  const adherence = useMemo(() => getAdherenceLabel(item), [item]);

  const handleOpenDetail = useCallback(
    (e: React.MouseEvent) => {
      if (onOpenDetail) {
        e.preventDefault();
        onOpenDetail();
      }
    },
    [item, onOpenDetail]
  );

  const primaryHref =
    pipelineState.status === "ANALYZED" && pipelineState.analysisId
      ? (`/opportunities/${pipelineState.analysisId}` as Route)
      : null;

  return (
    <article
      className={cn(
        "group relative flex flex-col overflow-hidden rounded-2xl border bg-background p-4 transition hover:border-blue-200 hover:bg-muted",
        isRejected
          ? "border-rose-500/20 opacity-60 hover:border-rose-500/40 hover:opacity-80"
          : "border-border"
      )}
      style={cardStyle}
      aria-label={`Oportunidade: ${card.displayTitle || card.shortObject || item.caseName} — ${item.agency}`}
    >
      {/* Top row: match reason + adherence */}
      <div className="mb-2 flex flex-wrap items-start gap-2">
        {matchReason && (
          <span className="inline-flex max-w-full min-w-0 items-center gap-1 rounded-full border border-blue-500/25 bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
            <Search className="h-3 w-3 shrink-0" />
            <span className="truncate">{matchReason}</span>
          </span>
        )}
        {adherence && (
          <span
            className={cn(
              "text-xs font-semibold sm:ml-auto",
              adherence.color
            )}
          >
            {adherence.label}
          </span>
        )}
      </div>

      {/* Object title */}
      <button
        type="button"
        onClick={handleOpenDetail}
        className="mb-2.5 block w-full text-left text-sm font-semibold leading-snug text-foreground line-clamp-6 transition hover:text-primary"
      >
        {highlightText(card.displayTitle || card.shortObject || item.caseName, searchQuery)}
      </button>

      {/* Agency + Location */}
      <div className="mb-3 flex flex-col gap-2 text-xs text-muted-foreground sm:flex-row sm:items-center sm:gap-3">
        <span className="inline-flex min-w-0 items-center gap-1">
          <Building2 className="h-3 w-3 shrink-0" />
          <span className="truncate">{item.agency}</span>
        </span>
        {(item.city || item.uf) && (
          <span className="inline-flex min-w-0 items-center gap-1">
            <MapPin className="h-3 w-3 shrink-0" />
            <span className="truncate">{[item.city, item.uf].filter(Boolean).join(", ")}</span>
          </span>
        )}
      </div>
      {(item.modality || item.normalizedItemCount > 0) && (
        <div className="mb-2 flex flex-wrap items-center gap-1.5">
          {item.modality && (
            <span className="rounded-full border border-border bg-muted px-2 py-0.5 text-xs font-semibold text-muted-foreground">
              {item.modality}
            </span>
          )}
          {item.normalizedItemCount > 0 && (
            <span className="rounded-full border border-border bg-muted px-2 py-0.5 text-xs font-semibold text-muted-foreground">
              {item.normalizedItemCount} {item.normalizedItemCount === 1 ? "item" : "itens"}
            </span>
          )}
        </div>
      )}

      {/* Value + Deadline row */}
      <div className="mt-auto flex flex-col gap-2 border-t border-border/30 pt-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
          <DollarSign className="h-3.5 w-3.5 text-muted-foreground" />
          <span className="truncate">{formatValue(item.estimatedValue)}</span>
        </div>
        {deadlineLabel && (
          <div className={cn("flex min-w-0 items-center gap-1 text-xs", deadlineColor)}>
            <CalendarClock className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{deadlineLabel}</span>
          </div>
        )}
      </div>

      {/* Actions row */}
      <div className="mt-3 grid grid-cols-[minmax(0,1fr)_32px_32px_32px] items-center gap-1.5">
        <Button
          size="sm"
          onClick={onStartAnalysis}
          disabled={isStartingAnalysis}
          className="h-8 min-w-0 rounded-xl bg-blue-600 px-3 text-xs font-medium text-white hover:bg-blue-500"
        >
          {isStartingAnalysis ? (
            <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
          ) : (
            <FileText className="mr-1.5 h-3.5 w-3.5" />
          )}
          Analisar
        </Button>
        <button
          type="button"
          onClick={() => {
            const text = encodeURIComponent(
              `${card.displayTitle || item.caseName}\n${item.agency}\nValor: ${formatValue(item.estimatedValue)}\n\nDetalhes: ${window.location.origin}/radar/detalhe?controle=${encodeURIComponent(item.numeroControlePncp)}`
            );
            window.open(`https://wa.me/?text=${text}`, "_blank");
          }}
          className="inline-flex h-8 items-center justify-center rounded-xl border border-border px-2 text-muted-foreground transition hover:border-emerald-200 hover:bg-emerald-50 hover:text-emerald-600"
          aria-label="Compartilhar via WhatsApp"
          title="WhatsApp"
        >
          <MessageCircle className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => {
            const url = `${window.location.origin}/radar/detalhe?controle=${encodeURIComponent(item.numeroControlePncp)}`;
            navigator.clipboard.writeText(url).catch(() => {});
          }}
          className="inline-flex h-8 items-center justify-center rounded-xl border border-border px-2 text-muted-foreground transition hover:border-border hover:bg-muted"
          aria-label="Copiar link"
          title="Copiar link"
        >
          <Copy className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={onToggleFavorite}
          className={cn(
            "inline-flex h-8 items-center justify-center rounded-xl border px-2 transition",
            isFavorite
              ? "border-amber-200 bg-amber-50 text-amber-600"
              : "border-border text-muted-foreground hover:border-border hover:text-amber-600"
          )}
          aria-label={isFavorite ? "Remover dos favoritos" : "Adicionar aos favoritos"}
        >
          <Star
            className={cn(
              "h-3.5 w-3.5",
              isFavorite && "fill-current"
            )}
          />
        </button>
      </div>
    </article>
  );
});
