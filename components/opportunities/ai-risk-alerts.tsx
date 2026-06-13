"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  AlertCircle,
  ShieldAlert,
  ShieldCheck,
  Loader2,
  RefreshCw
} from "lucide-react";

import { Button } from "@/components/ui/button";

type Props = {
  analysisId: string;
};

type RiskAlert = {
  id: string;
  title: string;
  detail: string;
  severity: "IMPEDITIVO" | "ALTO" | "MEDIO" | "BAIXO";
  category: string;
};

type RiskAlertsResult = {
  alerts: RiskAlert[];
};

function getSeverityIcon(severity: RiskAlert["severity"]) {
  switch (severity) {
    case "IMPEDITIVO":
      return <ShieldAlert className="h-3 w-3 text-red-400" />;
    case "ALTO":
      return <AlertTriangle className="h-3 w-3 text-orange-400" />;
    case "MEDIO":
      return <AlertCircle className="h-3 w-3 text-amber-400" />;
    default:
      return <ShieldCheck className="h-3 w-3 text-slate-500" />;
  }
}

function getSeverityClasses(severity: RiskAlert["severity"]) {
  switch (severity) {
    case "IMPEDITIVO":
      return "border-red-500/30 bg-red-500/10 text-red-400";
    case "ALTO":
      return "border-orange-500/30 bg-orange-500/10 text-orange-400";
    case "MEDIO":
      return "border-amber-500/30 bg-amber-500/10 text-amber-400";
    default:
      return "border-white/[0.06] bg-slate-800/40 text-slate-500";
  }
}

export function AiRiskAlerts({ analysisId }: Props) {
  const [result, setResult] = useState<RiskAlertsResult | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setIsLoading(true);
      setError(null);
      try {
        const response = await fetch(
          `/api/opportunities/${analysisId}/ai-chat?action=risk-alerts`
        );
        if (!response.ok) {
          const body = await response.json().catch(() => null);
          throw new Error(body?.error ?? "Falha ao carregar alertas.");
        }
        const data: RiskAlertsResult = await response.json();
        if (!cancelled) setResult(data);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "Erro ao carregar alertas.");
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }
    void load();
    return () => { cancelled = true; };
  }, [analysisId, refreshKey]);

  if (isLoading && !result) {
    return (
      <div className="flex items-center gap-1.5 py-1">
        <Loader2 className="h-3 w-3 animate-spin text-slate-600" />
        <span className="text-[10px] text-slate-600">Verificando...</span>
      </div>
    );
  }

  if (error && !result) {
    return null;
  }

  if (!result || result.alerts.length === 0) return null;

  return (
    <div className="flex flex-wrap gap-1">
      {result.alerts.slice(0, 3).map((alert) => (
        <div
          key={alert.id}
          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[9px] font-semibold ${getSeverityClasses(alert.severity)}`}
          title={alert.detail}
        >
          {getSeverityIcon(alert.severity)}
          <span className="truncate max-w-[100px]">{alert.title}</span>
        </div>
      ))}
    </div>
  );
}
