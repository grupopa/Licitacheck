"use client";

import Link from "next/link";
import type { Route } from "next";
import { CheckCircle2, AlertTriangle, XCircle, Lightbulb } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

export type ScoreExplanationProps = {
  decision: "participar" | "participar_com_atencao" | "nao_participar";
  score: number; // 0-10
  confidence: number; // 0-100
  reasons: string[];
  opportunityId?: string;
  href?: string;
  className?: string;
};

const decisionConfig = {
  participar: {
    label: "Recomendamos participar",
    shortLabel: "PARTICIPAR",
    Icon: CheckCircle2,
    borderClass: "border-emerald-500/30",
    bgClass: "bg-emerald-500/5",
    textClass: "text-emerald-300",
    dotClass: "bg-emerald-400",
    scoreBarClass: "bg-emerald-500",
  },
  participar_com_atencao: {
    label: "Participe com atenção",
    shortLabel: "COM ATENÇÃO",
    Icon: AlertTriangle,
    borderClass: "border-amber-500/30",
    bgClass: "bg-amber-500/5",
    textClass: "text-amber-300",
    dotClass: "bg-amber-400",
    scoreBarClass: "bg-amber-500",
  },
  nao_participar: {
    label: "Não recomendamos",
    shortLabel: "NÃO PARTICIPAR",
    Icon: XCircle,
    borderClass: "border-rose-500/30",
    bgClass: "bg-rose-500/5",
    textClass: "text-rose-300",
    dotClass: "bg-rose-400",
    scoreBarClass: "bg-rose-500",
  },
};

export function ScoreExplanationCard({
  decision,
  score,
  confidence,
  reasons,
  opportunityId,
  href,
  className,
}: ScoreExplanationProps) {
  const cfg = decisionConfig[decision];
  const Icon = cfg.Icon;
  const pct = Math.max(0, Math.min(100, score * 10));

  return (
    <div
      className={cn(
        "overflow-hidden rounded-2xl border bg-gradient-to-br from-[#0B1728] to-[#0F1E32]",
        cfg.borderClass,
        className
      )}
    >
      {/* ── Header ── */}
      <div className={cn("flex items-center gap-3 border-b border-white/10 px-5 py-4", cfg.bgClass)}>
        <div
          className={cn(
            "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border",
            cfg.borderClass,
            cfg.bgClass
          )}
        >
          <Icon className={cn("h-5 w-5", cfg.textClass)} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold uppercase tracking-[0.15em] text-muted-foreground">
            Recomendação LicitaCheck
          </p>
          <p className={cn("mt-0.5 text-base font-bold", cfg.textClass)}>
            {cfg.label}
          </p>
        </div>

        {/* Score badge */}
        <div className="flex flex-col items-end gap-1">
          <div className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-white/20" />
            <span className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
              Score
            </span>
          </div>
          <div className="flex items-baseline gap-1">
            <span className={cn("text-2xl font-black tabular-nums", cfg.textClass)}>
              {score.toFixed(1)}
            </span>
            <span className="text-sm font-medium text-muted-foreground">/10</span>
          </div>
        </div>
      </div>

      {/* ── Score bar ── */}
      <div className="h-1.5 w-full bg-white/5">
        <div
          className={cn("h-full transition-all duration-700", cfg.scoreBarClass)}
          style={{ width: `${pct}%` }}
        />
      </div>

      {/* ── Reasons ── */}
      <div className="px-5 py-4">
        <div className="mb-3 flex items-center gap-2">
          <Lightbulb className="h-3.5 w-3.5 text-blue-400" />
          <p className="text-[10px] font-bold uppercase tracking-widest text-blue-400">
            Por que recomendamos
          </p>
        </div>

        {reasons.length > 0 ? (
          <ul className="space-y-2">
            {reasons.slice(0, 3).map((reason, i) => (
              <li key={i} className="flex items-start gap-2.5">
                <span
                  className={cn(
                    "mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border text-[10px] font-bold",
                    cfg.borderClass,
                    cfg.bgClass,
                    cfg.textClass
                  )}
                >
                  ✓
                </span>
                <span className="text-sm leading-relaxed text-muted-foreground">
                  {reason}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">
            Complete a análise para ver os motivos da recomendação.
          </p>
        )}

        {/* Confidence */}
        <div className="mt-3 flex items-center justify-between rounded-lg border border-white/5 bg-white/[0.02] px-3 py-2">
          <span className="text-xs text-muted-foreground">Confiança da análise</span>
          <span className="text-xs font-semibold text-muted-foreground">
            {confidence >= 0 ? `${confidence}%` : "—"}
          </span>
        </div>
      </div>

      {/* ── Actions ── */}
      {href && (
        <div className="border-t border-white/10 px-5 py-3">
          <Button asChild size="sm" className="w-full gap-2">
            <Link href={href as Route}>
              Ver análise completa
            </Link>
          </Button>
        </div>
      )}
    </div>
  );
}
