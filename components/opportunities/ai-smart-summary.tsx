"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Loader2, RefreshCw, XCircle } from "lucide-react";

import { Button } from "@/components/ui/button";

type Props = {
  analysisId: string;
};

type SummaryResult = {
  reply: string;
  provider: string;
  model: string | null;
};

function resolveDecisionIcon(text: string) {
  const upper = text.toUpperCase();
  if (upper.includes("PARTICIPAR") && !upper.includes("NÃO") && !upper.includes("NAO") && !upper.includes("ATENÇÃO") && !upper.includes("CAUTELA")) {
    return <CheckCircle2 className="h-4 w-4 text-green-600" />;
  }
  if (upper.includes("ATENÇÃO") || upper.includes("CAUTELA")) {
    return <AlertTriangle className="h-4 w-4 text-amber-500" />;
  }
  if (upper.includes("NÃO") || upper.includes("NAO")) {
    return <XCircle className="h-4 w-4 text-red-500" />;
  }
  return <AlertTriangle className="h-4 w-4 text-muted-foreground" />;
}

export function AiSmartSummary({ analysisId }: Props) {
  const [summary, setSummary] = useState<SummaryResult | null>(null);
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
          `/api/opportunities/${analysisId}/ai-chat?action=summary`
        );
        if (!response.ok) {
          const body = await response.json().catch(() => null);
          throw new Error(body?.error ?? "Falha ao gerar resumo.");
        }
        const data: SummaryResult = await response.json();
        if (!cancelled) setSummary(data);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "Erro ao gerar resumo.");
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }
    void load();
    return () => { cancelled = true; };
  }, [analysisId, refreshKey]);

  if (isLoading && !summary) {
    return (
      <div className="flex items-center justify-center gap-2 py-6 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" />
        <span>Gerando resumo inteligente...</span>
      </div>
    );
  }

  if (error && !summary) {
    return (
      <div className="space-y-2 py-4">
        <p className="text-sm text-destructive">{error}</p>
        <Button variant="outline" size="sm" onClick={() => setRefreshKey((k) => k + 1)} disabled={isLoading}>
          <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
          Tentar novamente
        </Button>
      </div>
    );
  }

  if (!summary) return null;

  const firstLine = summary.reply.split("\n")[0] ?? "";

  return (
    <div className="space-y-3">
      <div className="flex items-start gap-2">
        {resolveDecisionIcon(firstLine)}
        <div className="whitespace-pre-wrap text-sm leading-6 text-foreground">
          {summary.reply}
        </div>
      </div>

      <div className="flex items-center gap-3">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setRefreshKey((k) => k + 1)}
          disabled={isLoading}
          className="h-7 text-xs"
        >
          {isLoading ? (
            <Loader2 className="mr-1 h-3 w-3 animate-spin" />
          ) : (
            <RefreshCw className="mr-1 h-3 w-3" />
          )}
          Atualizar
        </Button>

        {summary.provider !== "deterministic" && (
          <span className="text-xs text-muted-foreground">
            via {summary.provider}{summary.model ? ` · ${summary.model}` : ""}
          </span>
        )}
      </div>
    </div>
  );
}
