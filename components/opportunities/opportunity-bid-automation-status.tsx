"use client";

import { useMemo, useState } from "react";
import { RefreshCcw, Zap } from "lucide-react";

import { Button } from "@/components/ui/button";
import { formatDateTime } from "@/lib/format";

type BidAutomationSummary = {
  enabledProfiles: number;
  autoDryRunProfiles: number;
  autoLiveProfiles: number;
  simulatedTodayProfiles: number;
  lastSimulatedAt: string | null;
  items: Array<{
    analysisId: string;
    caseName: string;
    agency: string;
    mode: "DISABLED" | "ASSISTED" | "AUTO_DRY_RUN" | "AUTO_LIVE";
    isEnabled: boolean;
    lastSimulatedAt: string | null;
    bestRound: number | null;
    bestEstimatedWinRate: number | null;
  }>;
};

type BidAutomationDispatchResult = {
  dayKey: string;
  lockAcquired: boolean;
  lockSkipped: boolean;
  dryRun: boolean;
  processedProfiles: number;
  simulatedProfiles: number;
  skippedAlreadySimulated: number;
  skippedPlanRestricted: number;
  skippedLiveDisabled: number;
  skippedLiveGuardrails: number;
  skippedInvalidContext: number;
  autoDisabledProfiles: number;
  notificationUsers: number;
  failedProfiles: number;
};

function modeLabel(mode: BidAutomationSummary["items"][number]["mode"]) {
  if (mode === "AUTO_LIVE") {
    return "Live";
  }
  if (mode === "AUTO_DRY_RUN") {
    return "Auto (simulação)";
  }
  if (mode === "ASSISTED") {
    return "Assistido";
  }
  return "Desativado";
}

export function OpportunityBidAutomationStatus({
  initialSummary
}: {
  initialSummary: BidAutomationSummary;
}) {
  const [summary, setSummary] = useState<BidAutomationSummary>(initialSummary);
  const [runResult, setRunResult] = useState<BidAutomationDispatchResult | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [feedbackTone, setFeedbackTone] = useState<"success" | "error">("success");
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isRunning, setIsRunning] = useState(false);

  const hasProfiles = summary.items.length > 0;
  const staleProfiles = useMemo(
    () => summary.items.filter((item) => item.isEnabled && !item.lastSimulatedAt).length,
    [summary.items]
  );

  async function refreshSummary() {
    setIsRefreshing(true);
    setFeedback(null);

    try {
      const response = await fetch("/api/opportunities/bidding/automation/self", {
        method: "GET",
        cache: "no-store"
      });
      const payload = (await response.json().catch(() => null)) as
        | { summary?: BidAutomationSummary; error?: string }
        | null;

      if (!response.ok || !payload?.summary) {
        setFeedbackTone("error");
        setFeedback(payload?.error ?? "Falha ao atualizar status da automação.");
        return;
      }

      setSummary(payload.summary);
      setFeedbackTone("success");
      setFeedback("Status atualizado.");
    } catch {
      setFeedbackTone("error");
      setFeedback("Falha de comunicação ao atualizar status.");
    } finally {
      setIsRefreshing(false);
    }
  }

  async function runNow() {
    setIsRunning(true);
    setFeedback(null);
    setRunResult(null);

    try {
      const response = await fetch("/api/opportunities/bidding/automation/self", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          force: true,
          dryRun: false,
          maxProfiles: 30
        })
      });
      const payload = (await response.json().catch(() => null)) as
        | {
            result?: BidAutomationDispatchResult;
            summary?: BidAutomationSummary;
            error?: string;
          }
        | null;

      if (!response.ok || !payload?.summary || !payload?.result) {
        setFeedbackTone("error");
        setFeedback(payload?.error ?? "Falha ao executar rodada de automação.");
        return;
      }

      setSummary(payload.summary);
      setRunResult(payload.result);
      setFeedbackTone("success");
      setFeedback("Rodada executada com sucesso.");
    } catch {
      setFeedbackTone("error");
      setFeedback("Falha de comunicação ao executar rodada.");
    } finally {
      setIsRunning(false);
    }
  }

  return (
    <div className="space-y-4">
      <section className="rounded-xl border border-border bg-white p-4 dark:border-[#1E2A44] dark:bg-[#0F172A]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground dark:text-[#94A3B8]">
              Automacao de lances
            </p>
            <p className="mt-1 text-sm text-muted-foreground dark:text-[#94A3B8]">
              Execute uma rodada agora e acompanhe o status dos perfis automaticos.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={refreshSummary} disabled={isRefreshing}>
              <RefreshCcw className="mr-2 h-4 w-4" />
              {isRefreshing ? "Atualizando..." : "Atualizar"}
            </Button>
            <Button onClick={runNow} disabled={isRunning || !hasProfiles}>
              <Zap className="mr-2 h-4 w-4" />
              {isRunning ? "Executando..." : "Executar agora"}
            </Button>
          </div>
        </div>

        <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          <MiniStat label="Perfis ativos" value={String(summary.enabledProfiles)} />
          <MiniStat label="Auto simulação" value={String(summary.autoDryRunProfiles)} />
          <MiniStat label="Auto live" value={String(summary.autoLiveProfiles)} />
          <MiniStat label="Simulados hoje" value={String(summary.simulatedTodayProfiles)} />
        </div>

        <p className="mt-3 text-xs text-[#667085] dark:text-[#94A3B8]">
          Ultima simulacao global:{" "}
          {summary.lastSimulatedAt ? formatDateTime(summary.lastSimulatedAt) : "nenhuma ainda"}
          {staleProfiles > 0 ? ` · ${staleProfiles} perfil(is) sem simulação` : ""}
        </p>

        {feedback ? (
          <div
            className={
              feedbackTone === "success"
                ? "mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-200"
                : "mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-200"
            }
          >
            {feedback}
          </div>
        ) : null}

        {runResult ? (
          <div className="mt-3 rounded-lg border border-[#D0D5DD] bg-background px-3 py-2 text-xs text-muted-foreground dark:border-[#2B3A55] dark:bg-[#111C31] dark:text-[#94A3B8]">
            Processados: {runResult.processedProfiles} · Simulados: {runResult.simulatedProfiles} ·
            Ja simulados hoje: {runResult.skippedAlreadySimulated} · Bloqueio guardrail live:{" "}
            {runResult.skippedLiveGuardrails} · Falhas: {runResult.failedProfiles}
          </div>
        ) : null}
      </section>

      {summary.items.length > 0 ? (
        <section className="rounded-xl border border-border bg-white p-4 dark:border-[#1E2A44] dark:bg-[#0F172A]">
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground dark:text-[#94A3B8]">
            Perfis monitorados
          </p>
          <div className="mt-3 space-y-2">
            {summary.items.map((item) => (
              <div
                key={item.analysisId}
                className="rounded-lg border border-border bg-background px-3 py-2 dark:border-[#2B3A55] dark:bg-[#111C31]"
              >
                <p className="text-sm font-semibold text-foreground dark:text-[#E2E8F0]">{item.caseName}</p>
                <p className="mt-1 text-xs text-[#667085] dark:text-[#94A3B8]">{item.agency}</p>
                <p className="mt-1 text-xs text-muted-foreground dark:text-[#94A3B8]">
                  Modo: {modeLabel(item.mode)} ·{" "}
                  {item.isEnabled ? "Ativo" : "Inativo"} · Ultima rodada:{" "}
                  {item.lastSimulatedAt ? formatDateTime(item.lastSimulatedAt) : "nunca"}
                </p>
                {typeof item.bestEstimatedWinRate === "number" && item.bestRound != null ? (
                  <p className="mt-1 text-xs text-emerald-700 dark:text-emerald-300">
                    Melhor simulacao: {item.bestEstimatedWinRate}% no round {item.bestRound}
                  </p>
                ) : null}
              </div>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}

function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-border bg-background px-3 py-2 dark:border-[#2B3A55] dark:bg-[#111C31]">
      <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground dark:text-[#94A3B8]">
        {label}
      </p>
      <p className="mt-1 text-lg font-semibold text-foreground dark:text-[#E2E8F0]">{value}</p>
    </div>
  );
}
