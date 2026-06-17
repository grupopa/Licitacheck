"use client";

import { useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Sparkles,
  TrendingUp,
  ShieldAlert,
  ArrowRight,
} from "lucide-react";

interface PreliminaryAnalysisData {
  summary: string;
  decision: string;
  confidence: string;
  risks: string[];
  opportunities: string[];
  nextSteps: string[];
}

export function PreliminaryAnalysisCard({
  analysisId,
  agency,
  object,
  modality,
  estimatedValue,
  sessionDate,
}: {
  analysisId: string;
  agency: string | null;
  object: string | null;
  modality: string | null;
  estimatedValue: string | null;
  sessionDate: string | null;
}) {
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<PreliminaryAnalysisData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [autoTriggered, setAutoTriggered] = useState(false);

  const fetchPreliminary = async () => {
    if (loading || data) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/analysis/preliminary", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ analysisId }),
      });
      const json = await res.json();
      if (json.ok && json.analysis) {
        setData(json.analysis);
      } else {
        setError(json.error || "Não foi possível gerar a análise preliminar.");
      }
    } catch {
      setError("Erro de conexão. Tente novamente.");
    } finally {
      setLoading(false);
    }
  };

  // Auto-trigger on mount if we have enough data
  if (!autoTriggered && object) {
    setAutoTriggered(true);
    fetchPreliminary();
  }

  const decisionColor = (d: string) => {
    const upper = d.toUpperCase();
    if (upper.includes("PARTICIPAR") && !upper.includes("NAO")) return "emerald";
    if (upper.includes("NAO")) return "red";
    return "amber";
  };

  if (!data && !loading && !error) {
    return (
      <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-6">
        <div className="flex items-center gap-3 mb-4">
          <Sparkles className="h-5 w-5 text-indigo-400" />
          <h3 className="text-sm font-bold text-gray-200">Análise Preliminar</h3>
        </div>
        <p className="text-xs text-gray-400 mb-4">
          Gere uma análise rápida com base nos dados do PNCP, sem necessidade do edital completo.
        </p>
        <button
          type="button"
          onClick={fetchPreliminary}
          className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-indigo-700"
        >
          <Sparkles className="h-4 w-4" />
          Gerar análise rápida
        </button>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-6">
        <div className="flex items-center gap-3">
          <Loader2 className="h-5 w-5 text-indigo-400 animate-spin" />
          <h3 className="text-sm font-bold text-gray-200">Analisando dados do PNCP...</h3>
        </div>
        <p className="mt-2 text-xs text-gray-400">O DeepSeek está avaliando a oportunidade. Isso leva poucos segundos.</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-2xl border border-rose-500/20 bg-rose-500/[0.03] p-6">
        <div className="flex items-center gap-3">
          <AlertTriangle className="h-5 w-5 text-rose-400" />
          <h3 className="text-sm font-bold text-gray-200">Análise preliminar indisponível</h3>
        </div>
        <p className="mt-2 text-xs text-gray-400">{error}</p>
        <button
          type="button"
          onClick={fetchPreliminary}
          className="mt-3 inline-flex items-center gap-2 rounded-lg border border-gray-700 px-3 py-1.5 text-xs font-medium text-gray-300 transition hover:bg-gray-800"
        >
          Tentar novamente
        </button>
      </div>
    );
  }

  if (!data) return null;

  const color = decisionColor(data.decision);
  const colors = {
    emerald: { border: "border-emerald-500/30", bg: "bg-emerald-500/[0.05]", text: "text-emerald-400", badge: "bg-emerald-500/20 text-emerald-300 border-emerald-400/40" },
    red: { border: "border-red-500/30", bg: "bg-red-500/[0.05]", text: "text-red-400", badge: "bg-red-500/20 text-red-300 border-red-400/40" },
    amber: { border: "border-amber-500/30", bg: "bg-amber-500/[0.05]", text: "text-amber-400", badge: "bg-amber-500/20 text-amber-300 border-amber-400/40" },
  };
  const c = colors[color];

  return (
    <div className={`rounded-2xl border ${c.border} ${c.bg} p-6 space-y-4`}>
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <Sparkles className={`h-5 w-5 ${c.text}`} />
          <div>
            <h3 className="text-sm font-bold text-gray-200">Análise Preliminar</h3>
            <p className="text-[10px] text-gray-500 uppercase tracking-wider mt-0.5">via DeepSeek · dados do PNCP</p>
          </div>
        </div>
        <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider border ${c.badge}`}>
          {data.decision.replace(/_/g, " ")}
        </span>
      </div>

      {/* Summary */}
      <p className="text-sm text-gray-300 leading-relaxed">{data.summary}</p>

      {/* Risks & Opportunities */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {data.risks.length > 0 && (
          <div>
            <div className="flex items-center gap-1.5 mb-2">
              <ShieldAlert className="h-3.5 w-3.5 text-red-400" />
              <span className="text-[10px] font-bold uppercase tracking-wider text-red-400">Riscos</span>
            </div>
            <ul className="space-y-1">
              {data.risks.slice(0, 4).map((r, i) => (
                <li key={i} className="flex items-start gap-2 text-xs text-gray-400">
                  <span className="mt-1.5 h-1 w-1 rounded-full bg-red-400 flex-shrink-0" />
                  {r}
                </li>
              ))}
            </ul>
          </div>
        )}
        {data.opportunities.length > 0 && (
          <div>
            <div className="flex items-center gap-1.5 mb-2">
              <TrendingUp className="h-3.5 w-3.5 text-emerald-400" />
              <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-400">Oportunidades</span>
            </div>
            <ul className="space-y-1">
              {data.opportunities.slice(0, 4).map((o, i) => (
                <li key={i} className="flex items-start gap-2 text-xs text-gray-400">
                  <span className="mt-1.5 h-1 w-1 rounded-full bg-emerald-400 flex-shrink-0" />
                  {o}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* Next Steps */}
      {data.nextSteps.length > 0 && (
        <div>
          <div className="flex items-center gap-1.5 mb-2">
            <ArrowRight className="h-3.5 w-3.5 text-indigo-400" />
            <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-400">Próximos Passos</span>
          </div>
          <ul className="space-y-1">
            {data.nextSteps.slice(0, 3).map((s, i) => (
              <li key={i} className="flex items-start gap-2 text-xs text-gray-400">
                <CheckCircle2 className="h-3 w-3 text-indigo-400 mt-0.5 flex-shrink-0" />
                {s}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Disclaimer */}
      <p className="text-[10px] text-gray-600 border-t border-white/5 pt-3">
        Análise baseada apenas nos metadados do PNCP. Para análise completa com habilitação, riscos e documentos, solicite o relatório do AI Lab.
      </p>
    </div>
  );
}
