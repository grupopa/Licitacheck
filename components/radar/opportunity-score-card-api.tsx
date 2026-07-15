"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { Loader2, TrendingUp, TrendingDown, CheckCircle2, XCircle, Info } from "lucide-react";

interface ScoringResult {
  score: number;
  risco: "baixo" | "medio" | "alto";
  topFatores: Array<{
    nome: string;
    peso: number;
    direcao: "positivo" | "negativo";
  }>;
  explicacao: string;
  features: {
    taxaSucessoEmpresa: number;
    diasParaEncerrar: number;
    fitTecnologico: number;
    complexidadeEdital: number;
    riscoPolitico: number;
    taxaSucessoSetor?: number;
    fitSetorial?: number;
    concorrentesEstimado?: number;
  };
}

interface OpportunityScoreCardApiProps {
  oportunidadeId: string;
  className?: string;
}

const FEATURE_LABELS: Record<string, string> = {
  taxaSucessoEmpresa: "Taxa de sucesso",
  fitTecnologico: "Fit tecnológico",
  fitSetorial: "Fit setorial",
  complexidadeEdital: "Complexidade",
  riscoPolitico: "Risco político",
  taxaSucessoSetor: "Sucesso do setor",
  diasParaEncerrar: "Prazo",
  concorrentesEstimado: "Concorrência",
};

const FEATURE_ICONS: Record<string, string> = {
  taxaSucessoEmpresa: "📊",
  fitTecnologico: "🔧",
  fitSetorial: "🎯",
  complexidadeEdital: "📋",
  riscoPolitico: "⚠️",
  taxaSucessoSetor: "📈",
  diasParaEncerrar: "⏰",
  concorrentesEstimado: "👥",
};

export function OpportunityScoreCardApi({
  oportunidadeId,
  className,
}: OpportunityScoreCardApiProps) {
  const [scoreData, setScoreData] = useState<ScoringResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [requiresAuth, setRequiresAuth] = useState(false);
  const [showFeatures, setShowFeatures] = useState(false);

  useEffect(() => {
    if (!oportunidadeId) return;

    let cancelled = false;
    const controller = new AbortController();

    async function fetchScore() {
      setLoading(true);
      setError(null);
      setRequiresAuth(false);

      try {
        const res = await fetch(
          `/api/scoring?opportunityId=${encodeURIComponent(oportunidadeId)}`,
          {
            signal: controller.signal,
            credentials: "include",
          }
        );

        if (!res.ok) {
          throw new Error("Falha ao buscar score");
        }

        const json = await res.json();
        if (!cancelled) {
          setRequiresAuth(Boolean(json?.requiresAuth));
          setScoreData(json.score);
        }
      } catch (err) {
        if (!cancelled && !(err instanceof Error && err.name === "AbortError")) {
          setError("Falha ao carregar score");
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    fetchScore();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [oportunidadeId]);

  const score = scoreData?.score ?? 0;
  const risco = scoreData?.risco ?? "medio";

  const gaugeAngle = (score / 10) * 180;
  const gaugeColor =
    score >= 7 ? "#22c55e" : score >= 5 ? "#eab308" : "#ef4444";

  const riscoLabel = risco === "baixo" ? "Baixo" : risco === "medio" ? "Médio" : "Alto";
  const riscoColor =
    risco === "baixo"
      ? "border-emerald-200 bg-emerald-50 text-emerald-700"
      : risco === "medio"
        ? "border-amber-200 bg-amber-50 text-amber-700"
        : "border-rose-200 bg-rose-50 text-rose-700";

  const r = 70;
  const cx = 80;
  const cy = 80;

  function polarToCartesian(angle: number) {
    const rad = ((180 - angle) * Math.PI) / 180;
    return { x: cx + r * Math.cos(rad), y: cy - r * Math.sin(rad) };
  }

  function describeArc(startAngle: number, endAngle: number) {
    const start = polarToCartesian(startAngle);
    const end = polarToCartesian(endAngle);
    const largeArc = endAngle - startAngle > 180 ? 1 : 0;
    return `M ${start.x} ${start.y} A ${r} ${r} 0 ${largeArc} 1 ${end.x} ${end.y}`;
  }

  const arcPath = describeArc(0, gaugeAngle);

  // Build feature bars from available features
  const featureEntries = scoreData?.features
    ? Object.entries(scoreData.features)
        .filter(([key]) => key !== "diasParaEncerrar" && key !== "concorrentesEstimado")
        .map(([key, value]) => ({
          key,
          label: FEATURE_LABELS[key] ?? key,
          value: Math.max(0, Math.min(1, value)),
          icon: FEATURE_ICONS[key] ?? "📊",
        }))
    : [];

  return (
    <section
      className={cn(
        "rounded-xl border border-border bg-muted/40 p-5 shadow-sm",
        className
      )}
    >
      <p className="text-sm font-semibold uppercase tracking-[0.16em] text-muted-foreground">
        Score da Oportunidade
      </p>

      {loading ? (
        <div className="flex items-center justify-center py-4">
          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
        </div>
      ) : !scoreData ? (
        <div className="flex items-center gap-2 py-2">
          <TrendingUp className="h-5 w-5 shrink-0 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">
            {requiresAuth
              ? "Faça login para ver score personalizado por empresa"
              : "Sem histórico de participação neste órgão"}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Main score row: gauge + risk + top factors */}
          <div className="flex items-start gap-5">
            {/* Gauge */}
            <div className="relative shrink-0">
              <svg width="160" height="90" viewBox="0 0 160 90">
                <path
                  d={describeArc(0, 180)}
                  fill="none"
                  stroke="rgba(0,0,0,0.08)"
                  strokeWidth="12"
                  strokeLinecap="round"
                />
                <path
                  d={arcPath}
                  fill="none"
                  stroke={gaugeColor}
                  strokeWidth="12"
                  strokeLinecap="round"
                  opacity="0.9"
                />
                <text
                  x="80"
                  y="75"
                  textAnchor="middle"
                  fill="#0F172A"
                  fontSize="24"
                  fontWeight="700"
                >
                  {score.toFixed(1)}
                </text>
                <text
                  x="80"
                  y="88"
                  textAnchor="middle"
                  fill="rgba(15,23,42,0.5)"
                  fontSize="11"
                >
                  /10
                </text>
              </svg>
            </div>

            {/* Info */}
            <div className="flex flex-col gap-2.5 min-w-0 flex-1">
              {/* Risk badge */}
              <span
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-sm font-medium w-fit",
                  riscoColor
                )}
              >
                {risco === "baixo" ? (
                  <CheckCircle2 className="h-4 w-4" />
                ) : risco === "medio" ? (
                  <Info className="h-4 w-4" />
                ) : (
                  <XCircle className="h-4 w-4" />
                )}
                Risco {riscoLabel}
              </span>

              {/* Top 3 factors */}
              {scoreData.topFatores.length > 0 && (
                <div className="space-y-1.5">
                  {scoreData.topFatores.slice(0, 3).map((fator, idx) => (
                    <div key={idx} className="flex items-center gap-2 text-sm">
                      {fator.direcao === "positivo" ? (
                        <TrendingUp className="h-4 w-4 shrink-0 text-emerald-600" />
                      ) : (
                        <TrendingDown className="h-4 w-4 shrink-0 text-rose-600" />
                      )}
                      <span className={cn(
                        "truncate",
                        fator.direcao === "positivo" ? "text-emerald-700" : "text-rose-700"
                      )}>
                        {fator.nome.replace(/^\d+%\s*/, "")}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Feature breakdown (collapsible) */}
          {featureEntries.length > 0 && (
            <div className="border-t border-border/30 pt-3">
              <button
                type="button"
                onClick={() => setShowFeatures(!showFeatures)}
                className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors"
              >
                <span>Detalhes do score</span>
                <svg
                  className={cn("h-4 w-4 transition-transform", showFeatures && "rotate-180")}
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                </svg>
              </button>

              {showFeatures && (
                <div className="mt-3 space-y-2">
                  {featureEntries.map(({ key, label, value, icon }) => {
                    const pct = Math.round(value * 100);
                    const barColor =
                      value >= 0.7 ? "bg-emerald-500" : value >= 0.4 ? "bg-amber-500" : "bg-rose-500";
                    return (
                      <div key={key} className="flex items-center gap-2.5">
                        <span className="text-sm w-5 text-center">{icon}</span>
                        <span className="text-sm text-muted-foreground w-28 shrink-0 truncate">
                          {label}
                        </span>
                        <div className="flex-1 h-2 bg-muted/50 rounded-full overflow-hidden">
                          <div
                            className={cn("h-full rounded-full transition-all", barColor)}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <span className="text-sm text-muted-foreground w-8 text-right">
                          {pct}%
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Explanation text */}
          {scoreData.explicacao && (
            <div className="border-t border-border/30 pt-3">
              <p className="text-sm text-muted-foreground leading-relaxed">
                {scoreData.explicacao}
              </p>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
