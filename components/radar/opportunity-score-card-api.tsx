"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { Loader2, TrendingUp } from "lucide-react";

interface ScoringResult {
  score: number;
  risco: "baixo" | "medio" | "alto";
  topFatores: Array<{
    nome: string;
    peso: number;
    direcao: "positivo" | "negativo";
  }>;
  features: {
    taxaSucessoEmpresa: number;
    diasParaEncerrar: number;
    fitTecnologico: number;
    complexidadeEdital: number;
    riscoPolitico: number;
  };
}

interface OpportunityScoreCardApiProps {
  oportunidadeId: string;
  className?: string;
}

export function OpportunityScoreCardApi({
  oportunidadeId,
  className,
}: OpportunityScoreCardApiProps) {
  const [scoreData, setScoreData] = useState<ScoringResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!oportunidadeId) return;

    let cancelled = false;
    const controller = new AbortController();

    async function fetchScore() {
      setLoading(true);
      setError(null);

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
          setScoreData(json.score);
        }
      } catch (err) {
        if (!cancelled && !(err instanceof Error && err.name === "AbortError")) {
          // Score indisponível é estado esperado, não erro — não loga.
          setError(null);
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
  const taxaSucesso = scoreData?.features?.taxaSucessoEmpresa;

  const gaugeAngle = (score / 10) * 180;
  const gaugeColor =
    score >= 7 ? "#22c55e" : score >= 5 ? "#eab308" : "#ef4444";

  const riscoLabel = risco;
  const riscoColor =
    risco === "baixo"
      ? "border-emerald-400/30 bg-emerald-400/10 text-emerald-200"
      : risco === "medio"
        ? "border-amber-400/30 bg-amber-400/10 text-amber-200"
        : "border-rose-400/30 bg-rose-400/10 text-rose-200";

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

  return (
    <section
      className={cn(
        "rounded-xl border border-white/10 bg-card/[0.04] p-4 shadow-sm",
        className
      )}
    >
      <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
        Score do Órgão
      </p>

      {loading ? (
        <div className="flex items-center justify-center py-3">
          <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
        </div>
      ) : !scoreData ? (
        <div className="flex items-center gap-2 py-1">
          <TrendingUp className="h-4 w-4 shrink-0 text-muted-foreground" />
          <p className="text-xs text-muted-foreground">
            Sem histórico de participação neste órgão
          </p>
        </div>
      ) : (
        <div className="flex items-start gap-4">
          {/* Gauge */}
          <div className="relative shrink-0">
            <svg width="160" height="90" viewBox="0 0 160 90">
              {/* Background arc */}
              <path
                d={describeArc(0, 180)}
                fill="none"
                stroke="rgba(255,255,255,0.08)"
                strokeWidth="12"
                strokeLinecap="round"
              />
              {/* Colored arc */}
              <path
                d={arcPath}
                fill="none"
                stroke={gaugeColor}
                strokeWidth="12"
                strokeLinecap="round"
                opacity="0.9"
              />
              {/* Score text */}
              <text
                x="80"
                y="75"
                textAnchor="middle"
                fill="#F8FAFC"
                fontSize="24"
                fontWeight="700"
              >
                {score.toFixed(1)}
              </text>
              <text
                x="80"
                y="88"
                textAnchor="middle"
                fill="rgba(248,250,252,0.4)"
                fontSize="9"
              >
                /10
              </text>
            </svg>
          </div>

          {/* Info */}
          <div className="flex flex-col gap-2 min-w-0">
            {/* Risco badge */}
            <span
              className={cn(
                "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium w-fit",
                riscoColor
              )}
            >
              <TrendingUp className="h-3 w-3" />
              Risco {riscoLabel}
            </span>

            {/* Taxa de sucesso do órgão */}
            {taxaSucesso != null ? (
              <div>
                <p className="text-[10px] text-muted-foreground">
                  Taxa de sucesso no órgão
                </p>
                <p
                  className={cn(
                    "text-sm font-semibold",
                    taxaSucesso >= 0.5
                      ? "text-emerald-400"
                      : "text-rose-400"
                  )}
                >
                  {(taxaSucesso * 100).toFixed(0)}%
                </p>
              </div>
            ) : null}

            {/* Top fator */}
            {scoreData?.topFatores?.[0] ? (
              <div className="min-w-0">
                <p className="text-[10px] text-muted-foreground truncate">
                  Principal:{" "}
                  {scoreData.topFatores[0].direcao === "positivo" ? "✅" : "❌"}{" "}
                  {scoreData.topFatores[0].nome.replace(
                    /^\d+%\s*/,
                    ""
                  )}
                </p>
              </div>
            ) : null}
          </div>
        </div>
      )}
    </section>
  );
}
