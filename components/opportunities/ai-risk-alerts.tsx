"use client";

import { useCallback, useEffect, useRef, useState } from "react";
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

// Cache global para alertas de risco
const riskAlertsCache = new Map<string, { data: RiskAlertsResult; timestamp: number }>();
const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutos

function getSeverityIcon(severity: RiskAlert["severity"]) {
  switch (severity) {
    case "IMPEDITIVO":
      return <ShieldAlert className="h-3 w-3 text-rose-600" />;
    case "ALTO":
      return <AlertTriangle className="h-3 w-3 text-orange-600" />;
    case "MEDIO":
      return <AlertCircle className="h-3 w-3 text-amber-700" />;
    default:
      return <ShieldCheck className="h-3 w-3 text-foreground" />;
  }
}

function getSeverityClasses(severity: RiskAlert["severity"]) {
  switch (severity) {
    case "IMPEDITIVO":
      return "border border-rose-200 bg-rose-50 text-rose-600";
    case "ALTO":
      return "border border-orange-200 bg-orange-50 text-orange-600";
    case "MEDIO":
      return "border border-amber-200 bg-amber-50 text-amber-700";
    default:
      return "border border-border bg-muted text-foreground";
  }
}

// Sanitizar texto para evitar XSS em title attribute
function sanitizeForTitle(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

export function AiRiskAlerts({ analysisId }: Props) {
  const [result, setResult] = useState<RiskAlertsResult | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const abortControllerRef = useRef<AbortController | null>(null);

  const loadAlerts = useCallback(async () => {
    // Abortar requisição anterior se existir
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }

    const controller = new AbortController();
    abortControllerRef.current = controller;

    // Verificar cache primeiro
    const cached = riskAlertsCache.get(analysisId);
    if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS && refreshKey === 0) {
      setResult(cached.data);
      return;
    }

    setIsLoading(true);
    setError(null);

    try {
      const response = await fetch(
        `/api/opportunities/${analysisId}/ai-chat?action=risk-alerts`,
        { signal: controller.signal }
      );

      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(body?.error ?? "Falha ao carregar alertas.");
      }

      const data: RiskAlertsResult = await response.json();

      // Salvar no cache
      riskAlertsCache.set(analysisId, { data, timestamp: Date.now() });

      setResult(data);
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        return; // Não atualizar estado em caso de abort
      }
      setError(err instanceof Error ? err.message : "Erro ao carregar alertas.");
    } finally {
      setIsLoading(false);
    }
  }, [analysisId, refreshKey]);

  useEffect(() => {
    void loadAlerts();
    return () => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, [loadAlerts]);

  const handleRefresh = useCallback(() => {
    // Invalidar cache para este item
    riskAlertsCache.delete(analysisId);
    setRefreshKey(prev => prev + 1);
  }, [analysisId]);

  if (isLoading && !result) {
    return (
      <div className="flex items-center gap-1.5 py-1">
        <Loader2 className="h-3 w-3 animate-spin text-foreground" />
        <span className="text-xs text-foreground">Verificando...</span>
      </div>
    );
  }

  if (error && !result) {
    return (
      <div className="flex items-center gap-1.5 py-1">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-auto p-0 text-xs text-muted-foreground hover:text-muted-foreground"
          onClick={handleRefresh}
        >
          <RefreshCw className="mr-1 h-3 w-3" />
          Tentar novamente
        </Button>
      </div>
    );
  }

  if (!result || result.alerts.length === 0) return null;

  return (
    <div className="flex flex-wrap items-center gap-1">
      {result.alerts.slice(0, 3).map((alert) => (
        <div
          key={alert.id}
          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-semibold ${getSeverityClasses(alert.severity)}`}
          title={sanitizeForTitle(alert.detail)}
        >
          {getSeverityIcon(alert.severity)}
          <span className="truncate max-w-[100px]">{alert.title}</span>
        </div>
      ))}
      {isLoading && (
        <Loader2 className="h-3 w-3 animate-spin text-muted-foreground" />
      )}
    </div>
  );
}
