"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  FileSearch,
  Loader2,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  XCircle
} from "lucide-react";

import { Button } from "@/components/ui/button";

type Props = {
  analysisId: string;
};

type SummaryResult = {
  reply: string;
  provider: string;
  model: string | null;
};

type ExecutiveChip = {
  label: string;
  value: string;
  tone: "success" | "warning" | "danger" | "neutral";
  icon: React.ReactNode;
};

function extractExecutiveChips(text: string): ExecutiveChip[] {
  const upper = text.toUpperCase();
  const chips: ExecutiveChip[] = [];

  // Risk chip
  if (upper.includes("NÃO PARTICIPAR") || upper.includes("NAO PARTICIPAR") || upper.includes("RISCO ALTO")) {
    chips.push({
      label: "Risco",
      value: "Alto",
      tone: "danger",
      icon: <ShieldAlert className="h-3 w-3" />
    });
  } else if (upper.includes("ATENÇÃO") || upper.includes("CAUTELA") || upper.includes("COM ATENÇÃO")) {
    chips.push({
      label: "Risco",
      value: "Médio",
      tone: "warning",
      icon: <AlertTriangle className="h-3 w-3" />
    });
  } else if (upper.includes("PARTICIPAR")) {
    chips.push({
      label: "Risco",
      value: "Baixo",
      tone: "success",
      icon: <CheckCircle2 className="h-3 w-3" />
    });
  }

  // Deadline chip - look for time references
  if (upper.includes("URGENTE") || upper.includes("CRÍTICO") || upper.includes("CRITICO") || upper.includes("IMEDIAT")) {
    chips.push({
      label: "Prazo",
      value: "Urgente",
      tone: "danger",
      icon: <CalendarClock className="h-3 w-3" />
    });
  } else if (upper.includes("POUCO TEMPO") || upper.includes("PRÓXIMO") || upper.includes("PROXIMO") || upper.includes("ATTENÇÃO AO PRAZO")) {
    chips.push({
      label: "Prazo",
      value: "Atenção",
      tone: "warning",
      icon: <CalendarClock className="h-3 w-3" />
    });
  }

  // Action chip - extract first action-like sentence
  const actionPatterns = [
    /(?:HOJE|AGORA|IMEDIATAMENTE|INICIAR|PREPARAR|VERIFICAR|ENVIAR|ANALISAR|REVISAR)\s[^.!]{5,60}/i
  ];
  for (const pattern of actionPatterns) {
    const match = text.match(pattern);
    if (match) {
      chips.push({
        label: "Ação hoje",
        value: match[0].slice(0, 50) + (match[0].length > 50 ? "..." : ""),
        tone: "neutral",
        icon: <Sparkles className="h-3 w-3" />
      });
      break;
    }
  }

  return chips.slice(0, 3);
}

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
  const router = useRouter();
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

  const executiveChips = useMemo(
    () => (summary ? extractExecutiveChips(summary.reply) : []),
    [summary]
  );

  // Skeleton loading state
  if (isLoading && !summary) {
    return (
      <div className="space-y-3">
        {/* Chip skeletons */}
        <div className="flex flex-wrap gap-2">
          <div className="h-6 w-16 animate-pulse rounded-full bg-neutral-100" />
          <div className="h-6 w-20 animate-pulse rounded-full bg-neutral-100" />
          <div className="h-6 w-24 animate-pulse rounded-full bg-neutral-100" />
        </div>
        {/* Text skeletons */}
        <div className="space-y-2">
          <div className="h-4 w-full animate-pulse rounded bg-neutral-100/80" />
          <div className="h-4 w-4/5 animate-pulse rounded bg-neutral-100/80" />
          <div className="h-4 w-3/5 animate-pulse rounded bg-neutral-100/80" />
        </div>
      </div>
    );
  }

  if (error && !summary) {
    return (
      <div className="space-y-2">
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

  const chipToneClasses: Record<string, string> = {
    success: "border-emerald-200 bg-emerald-50 text-emerald-600",
    warning: "border-amber-200 bg-amber-50 text-amber-600",
    danger: "border-red-200 bg-red-50 text-red-600",
    neutral: "border-border/30 bg-neutral-100/60 text-muted-foreground"
  };

  return (
    <div className="space-y-4">
      {/* Executive chips */}
      {executiveChips.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {executiveChips.map((chip, i) => (
            <div
              key={i}
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${chipToneClasses[chip.tone]}`}
              title={`${chip.label}: ${chip.value}`}
            >
              {chip.icon}
              <span className="text-xs font-medium uppercase tracking-wider opacity-70">
                {chip.label}
              </span>
              <span>{chip.value}</span>
            </div>
          ))}
        </div>
      )}

      {/* Summary text with decision icon */}
      <div className="flex items-start gap-2.5">
        {resolveDecisionIcon(firstLine)}
        <div className="whitespace-pre-wrap text-sm leading-6 text-foreground">
          {summary.reply}
        </div>
      </div>

      {/* Actions */}
      <div className="flex items-center gap-3 pt-1">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setRefreshKey((k) => k + 1)}
          disabled={isLoading}
          className="h-7 text-xs text-muted-foreground hover:text-foreground"
        >
          {isLoading ? (
            <Loader2 className="mr-1 h-3 w-3 animate-spin" />
          ) : (
            <RefreshCw className="mr-1 h-3 w-3" />
          )}
          Atualizar
        </Button>

        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            router.prefetch(`/ai-lab-report/${analysisId}`);
            router.push(`/ai-lab-report/${analysisId}`);
          }}
          className="h-7 text-xs"
        >
          <FileSearch className="mr-1 h-3 w-3" />
          Analisar Edital
        </Button>

        {summary.provider !== "deterministic" && (
          <span className="ml-auto text-xs text-slate-600">
            Via AI LAB
          </span>
        )}
      </div>
    </div>
  );
}
