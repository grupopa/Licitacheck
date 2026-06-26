"use client";

import { useCallback } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Download,
  FileText,
  ArrowLeft,
  Scale,
  TrendingUp,
  AlertOctagon,
} from "lucide-react";
import { cn } from "@/lib/utils";

// ── Types ──

export type ExecutiveSummaryDecision = "participar" | "monitorar" | "fora";

export type ExecutiveSummaryProps = {
  decision: ExecutiveSummaryDecision;
  decisionLabel?: string;
  positivePoints: string[];
  attentionPoints: string[];
  score: number; // 0-10
  opportunityTitle?: string;
  opportunityNumber?: string;
  agency?: string;
  estimatedValue?: string;
  onExportPdf?: () => void;
  onViewFullAnalysis?: () => void;
  onBack?: () => void;
  className?: string;
};

export type ReadinessItem = {
  label: string;
  status: "complete" | "partial" | "missing";
  description?: string;
};

export type ExecutiveSummarySectionProps = {
  positivePoints: string[];
  attentionPoints: string[];
};

// ── Decision Config ──

const decisionConfig: Record<
  ExecutiveSummaryDecision,
  {
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    headerClass: string;
    badgeClass: string;
    iconClass: string;
    summaryBgClass: string;
    summaryBorderClass: string;
    summaryTextClass: string;
    scoreBarClass: string;
    emoji: string;
  }
> = {
  participar: {
    label: "Recomendamos participar",
    icon: CheckCircle2,
    headerClass: "border-emerald-500/30 bg-emerald-500/10",
    badgeClass: "border border-emerald-400/40 bg-emerald-400/15 text-emerald-300",
    iconClass: "text-emerald-400",
    summaryBgClass: "bg-emerald-500/5 border-emerald-500/20",
    summaryBorderClass: "border-emerald-500/30",
    summaryTextClass: "text-emerald-200",
    scoreBarClass: "bg-emerald-500",
    emoji: "✓",
  },
  monitorar: {
    label: "Recomendamos monitorar",
    icon: AlertTriangle,
    headerClass: "border-amber-500/30 bg-amber-500/10",
    badgeClass: "border border-amber-400/40 bg-amber-400/15 text-amber-300",
    iconClass: "text-amber-400",
    summaryBgClass: "bg-amber-500/5 border-amber-500/20",
    summaryBorderClass: "border-amber-500/30",
    summaryTextClass: "text-amber-200",
    scoreBarClass: "bg-amber-500",
    emoji: "~",
  },
  fora: {
    label: "Não recomendado",
    icon: XCircle,
    headerClass: "border-rose-500/30 bg-rose-500/10",
    badgeClass: "border border-rose-400/40 bg-rose-400/15 text-rose-300",
    iconClass: "text-rose-400",
    summaryBgClass: "bg-rose-500/5 border-rose-500/20",
    summaryBorderClass: "border-rose-500/30",
    summaryTextClass: "text-rose-200",
    scoreBarClass: "bg-rose-500",
    emoji: "✗",
  },
};

// ── Score Display ──

function ScoreDisplay({ score }: { score: number }) {
  const pct = Math.max(0, Math.min(100, score * 10));
  const scoreBarClass =
    score >= 7
      ? "bg-emerald-500"
      : score >= 4
      ? "bg-amber-500"
      : "bg-rose-500";
  const scoreTextClass =
    score >= 7
      ? "text-emerald-300"
      : score >= 4
      ? "text-amber-300"
      : "text-rose-300";

  return (
    <div className="flex items-center gap-3">
      <div className="flex-1 overflow-hidden rounded-full bg-white/5">
        <div
          className={cn("h-2 rounded-full transition-all duration-700", scoreBarClass)}
          style={{ width: `${pct}%` }}
        />
      </div>
      <span className={cn("shrink-0 text-xl font-black tabular-nums", scoreTextClass)}>
        {score.toFixed(1)}
        <span className="text-xs font-normal opacity-60">/10</span>
      </span>
    </div>
  );
}

// ── Points List ──

function PointsList({
  points,
  type,
}: {
  points: string[];
  type: "positive" | "attention";
}) {
  if (!points.length) return null;

  const iconClass =
    type === "positive" ? "text-emerald-400" : "text-amber-400";
  const bulletClass =
    type === "positive"
      ? "bg-emerald-500/20 text-emerald-400 border-emerald-500/30"
      : "bg-amber-500/20 text-amber-400 border-amber-500/30";

  return (
    <div className="space-y-2">
      {points.map((point, i) => (
        <div key={i} className="flex items-start gap-2.5">
          <span
            className={cn(
              "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-xs font-bold",
              bulletClass
            )}
          >
            {type === "positive" ? "✓" : "!"}
          </span>
          <span className="text-sm leading-relaxed text-foreground">{point}</span>
        </div>
      ))}
    </div>
  );
}

// ── Next Steps ──

const nextStepsByDecision: Record<ExecutiveSummaryDecision, string[]> = {
  participar: [
    "Baixe e leia o edital com atenção",
    "Verifique todos os requisitos de habilitação",
    "Prepare a proposta dentro do prazo",
  ],
  monitorar: [
    "Acompanhe atualizações do edital",
    "Verifique se o valor orçado é compatível",
    "Revise requisitos antes de decidir",
  ],
  fora: [
    "Considere oportunidades mais aderentes ao seu perfil",
    "Revise as restrições que inviabilizaram a participação",
  ],
};

function NextSteps({ decision }: { decision: ExecutiveSummaryDecision }) {
  const steps = nextStepsByDecision[decision];
  return (
    <div className="space-y-2">
      {steps.map((step, i) => (
        <div key={i} className="flex items-start gap-2.5">
          <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-blue-500/20 text-[10px] font-bold text-blue-400">
            {i + 1}
          </span>
          <span className="text-sm leading-relaxed text-foreground">{step}</span>
        </div>
      ))}
    </div>
  );
}

// ── Print Styles ──

const printStyles = `
  @media print {
    .exec-summary-no-print { display: none !important; }
    .exec-summary-print-only { display: block !important; }
    .exec-summary-root {
      border: 1px solid #1e3a5f !important;
      box-shadow: none !important;
      border-radius: 0 !important;
      background: #0a1628 !important;
    }
    body { background: white !important; }
  }
`;

// ── Main Component ──

export function ExecutiveSummary({
  decision,
  decisionLabel,
  positivePoints,
  attentionPoints,
  score,
  opportunityTitle,
  opportunityNumber,
  agency,
  estimatedValue,
  onExportPdf,
  onViewFullAnalysis,
  onBack,
  className,
}: ExecutiveSummaryProps) {
  const config = decisionConfig[decision];
  const Icon = config.icon;
  const today = new Date().toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "long",
    year: "numeric",
  });

  const handleExportPdf = useCallback(() => {
    if (onExportPdf) {
      onExportPdf();
    } else {
      window.print();
    }
  }, [onExportPdf]);

  const hasContent = positivePoints.length > 0 || attentionPoints.length > 0;

  return (
    <>
      {/* Print styles injected once */}
      <style dangerouslySetInnerHTML={{ __html: printStyles }} />

      <div
        className={cn(
          "exec-summary-root relative overflow-hidden rounded-3xl border border-white/10 bg-[#0B1728] shadow-[0_20px_60px_-20px_rgba(0,0,0,0.8)]",
          className
        )}
      >
        {/* ── Header ── */}
        <div
          className={cn(
            "flex flex-col gap-4 border-b border-white/10 px-6 py-5 sm:flex-row sm:items-start sm:justify-between",
            config.headerClass
          )}
        >
          <div className="flex items-start gap-3">
            <div
              className={cn(
                "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border",
                config.badgeClass
              )}
            >
              <Icon className={cn("h-5 w-5", config.iconClass)} />
            </div>
            <div>
              <h2 className="text-base font-bold leading-tight text-foreground">
                {decisionLabel ?? config.label}
              </h2>
              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                {opportunityNumber && <span>Processo: {opportunityNumber}</span>}
                {agency && <span>Orgão: {agency}</span>}
                {estimatedValue && <span>Valor: {estimatedValue}</span>}
              </div>
            </div>
          </div>

          {/* Score */}
          <div className="w-full sm:max-w-xs">
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-[0.1em] text-muted-foreground">
                Score LicitaCheck
              </span>
              <ScoreDisplay score={score} />
            </div>
          </div>
        </div>

        {/* ── Body ── */}
        <div className="px-6 py-5">
          {hasContent ? (
            <div className="grid gap-6 sm:grid-cols-2">
              {/* Pontos Positivos */}
              {positivePoints.length > 0 && (
                <div>
                  <div className="mb-3 flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                    <h3 className="text-sm font-bold uppercase tracking-[0.1em] text-emerald-400">
                      Pontos fortes
                    </h3>
                  </div>
                  <PointsList points={positivePoints} type="positive" />
                </div>
              )}

              {/* Pontos de Atenção */}
              {attentionPoints.length > 0 && (
                <div>
                  <div className="mb-3 flex items-center gap-2">
                    <AlertTriangle className="h-4 w-4 text-amber-400" />
                    <h3 className="text-sm font-bold uppercase tracking-[0.1em] text-amber-400">
                      Pontos de atenção
                    </h3>
                  </div>
                  <PointsList points={attentionPoints} type="attention" />
                </div>
              )}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              Analise a oportunidade para ver os detalhes do relatório executivo.
            </p>
          )}

          {/* Próximos Passos */}
          <div className="mt-6">
            <div className="mb-3 flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-blue-400" />
              <h3 className="text-sm font-bold uppercase tracking-[0.1em] text-blue-400">
                Próximos passos
              </h3>
            </div>
            <NextSteps decision={decision} />
          </div>

          {/* Disclaimer */}
          <div className="mt-6 rounded-xl border border-amber-500/20 bg-amber-500/5 px-4 py-3">
            <div className="flex items-start gap-2">
              <AlertOctagon className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
              <p className="text-xs leading-relaxed text-muted-foreground">
                <strong className="text-amber-400">Isenção de responsabilidade:</strong> Este
                relatório é informativo e não substitui a leitura completa do edital. Todas as
                informações devem ser validadas no documento oficial antes de qualquer decisão.
              </p>
            </div>
          </div>
        </div>

        {/* ── Footer Actions ── */}
        <div className="exec-summary-no-print flex flex-col gap-2 border-t border-white/10 px-6 py-4 sm:flex-row">
          {onViewFullAnalysis && (
            <button
              type="button"
              onClick={onViewFullAnalysis}
              className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-sm font-semibold text-foreground transition hover:bg-white/10"
            >
              <FileText className="h-4 w-4" />
              Ver análise completa
            </button>
          )}
          <button
            type="button"
            onClick={handleExportPdf}
            className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-sm font-semibold text-foreground transition hover:bg-white/10"
          >
            <Download className="h-4 w-4" />
            Exportar PDF
          </button>
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-sm font-semibold text-foreground transition hover:bg-white/10 sm:flex-none"
            >
              <ArrowLeft className="h-4 w-4" />
              Voltar
            </button>
          )}
        </div>

        {/* ── Print-only branding ── */}
        <div
          className="exec-summary-print-only hidden border-t border-white/10 px-6 py-3"
          style={{ display: "none" }}
        >
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span className="font-bold uppercase tracking-widest text-blue-400">
              LicitaCheck — Relatório Executivo
            </span>
            <span>{today}</span>
          </div>
          {opportunityTitle && (
            <p className="mt-1 text-sm font-semibold text-foreground">{opportunityTitle}</p>
          )}
        </div>
      </div>
    </>
  );
}
