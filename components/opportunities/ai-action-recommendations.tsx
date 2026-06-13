"use client";

import { useEffect, useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  Circle,
  ExternalLink,
  FileText,
  Globe,
  Loader2,
  Mail,
  RefreshCw,
  Sparkles,
  Target
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type Props = {
  analysisId: string;
  stage: string;
  submissionMethod: "ONLINE" | "EMAIL" | "IN_PERSON" | "UNKNOWN" | null;
  submissionUrl: string | null;
  submissionEmail: string | null;
};

type ActionsResult = {
  actions: string[];
};

function getPrimaryAction(
  stage: string,
  submissionMethod: string | null,
  submissionUrl: string | null,
  submissionEmail: string | null
): { label: string; detail: string; icon: React.ReactNode; action: string; actionLabel: string } | null {
  switch (stage) {
    case "EM_ANALISE":
    case "EM_TRIAGEM":
    case "NOVA_OPORTUNIDADE":
      return {
        label: "Analisar edital completo",
        detail: "Leia o edital e verifique se todos os requisitos são atendidos",
        icon: <Target className="h-5 w-5 text-blue-400" />,
        action: "ai-lab",
        actionLabel: "Analisar com IA"
      };
    case "APROVADA":
      if (submissionMethod === "ONLINE" && submissionUrl) {
        return {
          label: "Enviar proposta online",
          detail: "Acesse o portal para submeter sua proposta",
          icon: <Globe className="h-5 w-5 text-emerald-400" />,
          action: submissionUrl,
          actionLabel: "Acessar portal"
        };
      }
      if (submissionMethod === "EMAIL" && submissionEmail) {
        return {
          label: "Enviar proposta por email",
          detail: `Envie para ${submissionEmail}`,
          icon: <Mail className="h-5 w-5 text-emerald-400" />,
          action: `mailto:${submissionEmail}`,
          actionLabel: "Abrir email"
        };
      }
      return {
        label: "Preparar e enviar proposta",
        detail: "Monte a documentação e envie no prazo",
        icon: <FileText className="h-5 w-5 text-emerald-400" />,
        action: "prepare",
        actionLabel: "Ver instruções"
      };
    case "ACOMPANHAMENTO":
      return {
        label: "Acompanhar disputa",
        detail: "Monitore o resultado e posicione-se",
        icon: <ArrowRight className="h-5 w-5 text-amber-400" />,
        action: "monitor",
        actionLabel: "Ver status"
      };
    default:
      return null;
  }
}

export function AiActionRecommendations({
  analysisId,
  stage,
  submissionMethod,
  submissionUrl,
  submissionEmail
}: Props) {
  const [result, setResult] = useState<ActionsResult | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [completedActions, setCompletedActions] = useState<Set<number>>(new Set());

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setIsLoading(true);
      setError(null);
      try {
        const response = await fetch(
          `/api/opportunities/${analysisId}/ai-chat?action=actions`
        );
        if (!response.ok) {
          const body = await response.json().catch(() => null);
          throw new Error(body?.error ?? "Falha ao carregar ações.");
        }
        const data: ActionsResult = await response.json();
        if (!cancelled) setResult(data);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "Erro ao carregar ações.");
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }
    void load();
    return () => { cancelled = true; };
  }, [analysisId, refreshKey]);

  function toggleAction(index: number) {
    setCompletedActions((prev) => {
      const next = new Set(prev);
      if (next.has(index)) {
        next.delete(index);
      } else {
        next.add(index);
      }
      return next;
    });
  }

  // Skeleton loading
  if (isLoading && !result) {
    return (
      <div className="space-y-4">
        {/* Primary action skeleton */}
        <div className="animate-pulse rounded-xl border border-white/[0.06] bg-slate-800/30 p-4">
          <div className="flex items-start gap-3">
            <div className="h-10 w-10 rounded-lg bg-slate-700/50" />
            <div className="flex-1 space-y-2">
              <div className="h-4 w-2/3 rounded bg-slate-700/50" />
              <div className="h-3 w-full rounded bg-slate-700/40" />
            </div>
          </div>
        </div>
        {/* List skeleton */}
        <div className="space-y-2">
          <div className="h-3 w-1/3 rounded bg-slate-700/40" />
          <div className="h-10 rounded-lg bg-slate-700/30" />
          <div className="h-10 rounded-lg bg-slate-700/30" />
          <div className="h-10 rounded-lg bg-slate-700/30" />
        </div>
      </div>
    );
  }

  if (error && !result) {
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

  const primaryAction = getPrimaryAction(stage, submissionMethod, submissionUrl, submissionEmail);
  const actions = result?.actions ?? [];
  const completedCount = completedActions.size;
  const totalCount = actions.length;
  const progress = totalCount > 0 ? (completedCount / totalCount) * 100 : 0;

  return (
    <div className="space-y-5">
      {/* Primary action card */}
      {primaryAction && (
        <div className="rounded-xl border border-blue-500/20 bg-gradient-to-br from-blue-500/10 to-blue-600/5 p-4">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-blue-500/15">
              {primaryAction.icon}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-blue-400/70">
                Próxima ação
              </p>
              <p className="mt-0.5 text-sm font-semibold text-white">
                {primaryAction.label}
              </p>
              <p className="mt-0.5 text-xs text-slate-400 leading-relaxed">
                {primaryAction.detail}
              </p>
            </div>
          </div>
          {primaryAction.action && primaryAction.action !== "prepare" && primaryAction.action !== "monitor" && primaryAction.action !== "ai-lab" && (
            <a
              href={primaryAction.action}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-3 flex w-full items-center justify-center gap-2 rounded-lg border border-blue-500/30 bg-blue-500/15 px-3 py-2 text-xs font-semibold text-blue-300 transition-colors hover:bg-blue-500/25"
            >
              {primaryAction.actionLabel}
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}
          {primaryAction.action === "ai-lab" && (
            <a
              href={`/ai-lab-report/${analysisId}`}
              className="mt-3 flex w-full items-center justify-center gap-2 rounded-lg border border-blue-500/30 bg-blue-500/15 px-3 py-2 text-xs font-semibold text-blue-300 transition-colors hover:bg-blue-500/25"
            >
              {primaryAction.actionLabel}
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}
        </div>
      )}

      {/* Secondary actions */}
      {actions.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Sparkles className="h-3.5 w-3.5 text-purple-400" />
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Checklist
              </span>
            </div>
            <span className="text-[10px] font-medium text-slate-500">
              {completedCount}/{totalCount}
            </span>
          </div>

          {/* Progress bar */}
          <div className="h-1 overflow-hidden rounded-full bg-slate-800">
            <div
              className="h-full rounded-full bg-gradient-to-r from-purple-500 to-blue-500 transition-all duration-300"
              style={{ width: `${progress}%` }}
            />
          </div>

          {/* Action list */}
          <div className="space-y-1.5">
            {actions.map((action, index) => {
              const isCompleted = completedActions.has(index);
              return (
                <button
                  key={index}
                  onClick={() => toggleAction(index)}
                  className={cn(
                    "flex w-full items-start gap-2.5 rounded-lg border p-3 text-left transition-all duration-150",
                    isCompleted
                      ? "border-emerald-500/20 bg-emerald-500/5"
                      : "border-white/[0.06] bg-slate-800/20 hover:border-white/[0.12] hover:bg-slate-800/40"
                  )}
                >
                  {isCompleted ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                  ) : (
                    <Circle className="mt-0.5 h-4 w-4 shrink-0 text-slate-600" />
                  )}
                  <span
                    className={cn(
                      "text-xs leading-relaxed",
                      isCompleted ? "text-slate-500 line-through" : "text-slate-200"
                    )}
                  >
                    {action}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Refresh button */}
      <Button
        variant="ghost"
        size="sm"
        onClick={() => setRefreshKey((k) => k + 1)}
        disabled={isLoading}
        className="w-full text-xs text-slate-500 hover:text-slate-300"
      >
        {isLoading ? (
          <Loader2 className="mr-1.5 h-3 w-3 animate-spin" />
        ) : (
          <RefreshCw className="mr-1.5 h-3 w-3" />
        )}
        Atualizar ações
      </Button>
    </div>
  );
}
