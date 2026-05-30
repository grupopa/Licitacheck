"use client";

import { useState } from "react";
import { AlertTriangle, CheckCircle, Clock, FileWarning, Scale, TrendingUp } from "lucide-react";

import type { PredictiveRiskResult, RiskLevel, RiskPrediction } from "@/server/services/risk/types";

// ─── Tipos locais ───────────────────────────────────────────────────────────

type PredictiveRiskPanelProps = {
  opportunityData: {
    closingAt: string | null;
    publishedAt: string | null;
    totalItems: number;
    attachmentCount: number;
    hasTermoReferencia: boolean;
    editalPageCount: number | null;
    requirements: Array<{ category?: string; text?: string }>;
    objectText: string;
    competitionLevel: "LOW" | "MEDIUM" | "HIGH" | null;
    estimatedValueCents: number | null;
    participantCount: number | null;
    clarificationCount: number;
    impugnationCount: number;
    modalidade: string | null;
    criterioJulgamento: string | null;
    isRegistroPreco: boolean;
    isExclusivaME: boolean;
    orgaoEsfera: "FEDERAL" | "ESTADUAL" | "MUNICIPAL" | null;
    orgaoUF: string | null;
  };
};

// ─── Helpers visuais ────────────────────────────────────────────────────────

const SEMAPHORE_CONFIG = {
  GREEN: { bg: "bg-emerald-50 dark:bg-emerald-950/30", border: "border-emerald-200 dark:border-emerald-800", text: "text-emerald-700 dark:text-emerald-300", label: "Baixo Risco", icon: CheckCircle },
  YELLOW: { bg: "bg-amber-50 dark:bg-amber-950/30", border: "border-amber-200 dark:border-amber-800", text: "text-amber-700 dark:text-amber-300", label: "Risco Moderado", icon: AlertTriangle },
  RED: { bg: "bg-red-50 dark:bg-red-950/30", border: "border-red-200 dark:border-red-800", text: "text-red-700 dark:text-red-300", label: "Risco Elevado", icon: FileWarning }
} as const;

const LEVEL_COLORS: Record<RiskLevel, string> = {
  LOW: "text-emerald-600 dark:text-emerald-400",
  MEDIUM: "text-amber-600 dark:text-amber-400",
  HIGH: "text-red-600 dark:text-red-400",
  CRITICAL: "text-red-700 dark:text-red-300 font-semibold"
};

const LEVEL_BG: Record<RiskLevel, string> = {
  LOW: "bg-emerald-100 dark:bg-emerald-900/40",
  MEDIUM: "bg-amber-100 dark:bg-amber-900/40",
  HIGH: "bg-red-100 dark:bg-red-900/40",
  CRITICAL: "bg-red-200 dark:bg-red-900/60"
};

const LEVEL_LABELS: Record<RiskLevel, string> = {
  LOW: "Baixo",
  MEDIUM: "Moderado",
  HIGH: "Alto",
  CRITICAL: "Crítico"
};

function ProgressBar({ value, max = 1 }: { value: number; max?: number }) {
  const pct = Math.round((value / max) * 100);
  const color = pct >= 75 ? "bg-red-500" : pct >= 50 ? "bg-amber-500" : pct >= 25 ? "bg-amber-400" : "bg-emerald-500";

  return (
    <div className="h-2 w-full rounded-full bg-gray-200 dark:bg-gray-700">
      <div className={`h-2 rounded-full transition-all ${color}`} style={{ width: `${pct}%` }} />
    </div>
  );
}

function RiskCard({ title, icon: Icon, prediction }: { title: string; icon: typeof Clock; prediction: RiskPrediction }) {
  return (
    <div className="rounded-lg border border-gray-200 dark:border-gray-700 p-3 space-y-2">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Icon className="h-4 w-4 text-gray-500" />
          <span className="text-sm font-medium text-gray-700 dark:text-gray-300">{title}</span>
        </div>
        <span className={`text-xs px-2 py-0.5 rounded-full ${LEVEL_BG[prediction.level]} ${LEVEL_COLORS[prediction.level]}`}>
          {LEVEL_LABELS[prediction.level]}
        </span>
      </div>

      <ProgressBar value={prediction.probability} />

      <div className="flex items-center justify-between text-xs text-gray-500">
        <span>{Math.round(prediction.probability * 100)}% probabilidade</span>
        <span>Confiança: {Math.round(prediction.confidence * 100)}%</span>
      </div>

      {prediction.topFactors.length > 0 && (
        <div className="space-y-1 pt-1">
          {prediction.topFactors.slice(0, 3).map((factor, i) => (
            <div key={i} className="flex items-start gap-1.5 text-xs">
              <span className={factor.direction === "increases_risk" ? "text-red-500" : "text-emerald-500"}>
                {factor.direction === "increases_risk" ? "▲" : "▼"}
              </span>
              <span className="text-gray-600 dark:text-gray-400">{factor.label}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Componente principal ───────────────────────────────────────────────────

export function PredictiveRiskPanel({ opportunityData }: PredictiveRiskPanelProps) {
  const [result, setResult] = useState<PredictiveRiskResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function runPrediction() {
    setLoading(true);
    setError(null);

    try {
      const response = await fetch("/api/risk/predict", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(opportunityData)
      });

      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.message || `Erro ${response.status}`);
      }

      const data = await response.json();
      setResult(data.prediction);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao gerar predição");
    } finally {
      setLoading(false);
    }
  }

  // Estado inicial — botão para gerar predição
  if (!result && !loading) {
    return (
      <div className="rounded-lg border border-gray-200 dark:border-gray-700 p-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <TrendingUp className="h-5 w-5 text-indigo-500" />
            <div>
              <h3 className="text-sm font-medium text-gray-900 dark:text-gray-100">Análise Preditiva de Risco</h3>
              <p className="text-xs text-gray-500">Previsão de atraso, impugnação e rescisão</p>
            </div>
          </div>
          <button
            onClick={runPrediction}
            className="px-3 py-1.5 text-xs font-medium rounded-md bg-indigo-600 text-foreground hover:bg-indigo-700 transition-colors"
          >
            Gerar Predição
          </button>
        </div>
        {error && <p className="mt-2 text-xs text-red-500">{error}</p>}
      </div>
    );
  }

  // Loading
  if (loading) {
    return (
      <div className="rounded-lg border border-gray-200 dark:border-gray-700 p-4">
        <div className="flex items-center gap-2">
          <div className="h-4 w-4 animate-spin rounded-full border-2 border-indigo-500 border-t-transparent" />
          <span className="text-sm text-gray-600 dark:text-gray-400">Calculando predição de risco...</span>
        </div>
      </div>
    );
  }

  // Resultado
  if (!result) return null;

  const semaphore = SEMAPHORE_CONFIG[result.semaphore];
  const SemaphoreIcon = semaphore.icon;

  return (
    <div className={`rounded-lg border ${semaphore.border} ${semaphore.bg} p-4 space-y-4`}>
      {/* Header com semáforo */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <SemaphoreIcon className={`h-5 w-5 ${semaphore.text}`} />
          <div>
            <h3 className={`text-sm font-semibold ${semaphore.text}`}>{semaphore.label}</h3>
            <p className="text-xs text-gray-500">Score geral: {result.overallScore}/100</p>
          </div>
        </div>
        <div className="flex items-center gap-1">
          {["GREEN", "YELLOW", "RED"].map((color) => (
            <div
              key={color}
              className={`h-4 w-4 rounded-full border-2 ${
                result.semaphore === color
                  ? color === "GREEN" ? "bg-emerald-500 border-emerald-600"
                    : color === "YELLOW" ? "bg-amber-500 border-amber-600"
                    : "bg-red-500 border-red-600"
                  : "bg-gray-200 dark:bg-gray-700 border-gray-300 dark:border-gray-600"
              }`}
            />
          ))}
        </div>
      </div>

      {/* Cards dos 3 modelos */}
      <div className="grid grid-cols-1 gap-3">
        <RiskCard title="Risco de Atraso" icon={Clock} prediction={result.delayRisk} />
        <RiskCard title="Risco de Impugnação" icon={Scale} prediction={result.challengeRisk} />
        <RiskCard title="Risco de Rescisão" icon={FileWarning} prediction={result.terminationRisk} />
      </div>

      {/* Recomendação */}
      <div className="rounded-md bg-white/60 dark:bg-gray-800/60 p-3">
        <p className="text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">Recomendação</p>
        <p className="text-xs text-gray-600 dark:text-gray-400">{result.recommendation}</p>
      </div>

      {/* Botão para recalcular */}
      <div className="flex justify-end">
        <button
          onClick={runPrediction}
          className="text-xs text-gray-500 hover:text-gray-700 dark:hover:text-gray-300 underline"
        >
          Recalcular
        </button>
      </div>
    </div>
  );
}
