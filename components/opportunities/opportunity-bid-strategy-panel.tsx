"use client";

import { useEffect, useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatCurrencyBRL, formatDateTime } from "@/lib/format";

type BidMode = "DISABLED" | "ASSISTED" | "AUTO_DRY_RUN" | "AUTO_LIVE";

type BidSuggestion = {
  baseReferenceCents: number | null;
  initialBidCents: number | null;
  minBidCents: number | null;
  maxBidCents: number | null;
  decrementStepCents: number | null;
  maxRounds: number;
  targetWinRate: number;
  confidence: number;
  notes: string[];
};

type BidSimulationRound = {
  round: number;
  yourBidCents: number;
  simulatedBestCompetitorBidCents: number;
  marginToFloorCents: number;
  estimatedWinRate: number;
};

type LiveGuardrailStatus = {
  ready: boolean;
  stopLossCents: number | null;
  blockedReasonCodes: string[];
  checks: Array<{
    key: string;
    label: string;
    status: "PASS" | "FAIL";
    detail: string;
  }>;
};

type BidProfile = {
  mode: BidMode;
  isEnabled: boolean;
  initialBidCents: number | null;
  minBidCents: number | null;
  maxBidCents: number | null;
  decrementStepCents: number | null;
  maxRounds: number;
  targetWinRate: number | null;
  strategyNotes: string[];
  lastSimulatedAt: string | null;
  simulationRounds: BidSimulationRound[];
  liveGuardrails: LiveGuardrailStatus;
} | null;

type BidBundle = {
  analysisId: string;
  suggestion: BidSuggestion;
  profile: BidProfile;
  allowedModes: BidMode[];
};

function centsToReaisInput(value: number | null | undefined) {
  if (typeof value !== "number" || value <= 0) {
    return "";
  }

  return (value / 100).toFixed(2);
}

function reaisInputToCents(value: string) {
  const normalized = value.replace(",", ".").trim();

  if (!normalized) {
    return null;
  }

  const parsed = Number(normalized);

  if (!Number.isFinite(parsed) || parsed < 0) {
    return null;
  }

  return Math.round(parsed * 100);
}

function modeLabel(mode: BidMode) {
  if (mode === "DISABLED") return "Desativado";
  if (mode === "ASSISTED") return "Assistido";
  if (mode === "AUTO_DRY_RUN") return "Automático (simulação)";
  return "Automático (live)";
}

export function OpportunityBidStrategyPanel({ analysisId }: { analysisId: string }) {
  const [bundle, setBundle] = useState<BidBundle | null>(null);
  const [mode, setMode] = useState<BidMode>("ASSISTED");
  const [isEnabled, setIsEnabled] = useState(false);
  const [initialBid, setInitialBid] = useState("");
  const [minBid, setMinBid] = useState("");
  const [maxBid, setMaxBid] = useState("");
  const [decrementStep, setDecrementStep] = useState("");
  const [maxRounds, setMaxRounds] = useState("8");
  const [targetWinRate, setTargetWinRate] = useState("");
  const [strategyNotes, setStrategyNotes] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);
  const [feedbackTone, setFeedbackTone] = useState<"success" | "error">("success");
  const [isSaving, setIsSaving] = useState(false);
  const [isSimulating, setIsSimulating] = useState(false);
  const [simulationRounds, setSimulationRounds] = useState<BidSimulationRound[]>([]);
  const [lastSimulatedAt, setLastSimulatedAt] = useState<string | null>(null);

  useEffect(() => {
    let isActive = true;

    const run = async () => {
      const response = await fetch(`/api/opportunities/${analysisId}/bidding`, {
        method: "GET",
        cache: "no-store"
      });
      const payload = (await response.json().catch(() => null)) as
        | {
            result?: BidBundle;
            error?: string;
          }
        | null;

      if (!response.ok || !payload?.result) {
        if (isActive) {
          setFeedbackTone("error");
          setFeedback(payload?.error ?? "Falha ao carregar estratégia de lance.");
        }

        return;
      }

      if (!isActive) {
        return;
      }

      const result = payload.result;
      const profile = result.profile;
      const baseInitial = profile?.initialBidCents ?? result.suggestion.initialBidCents;
      const baseMin = profile?.minBidCents ?? result.suggestion.minBidCents;
      const baseMax = profile?.maxBidCents ?? result.suggestion.maxBidCents;
      const baseStep = profile?.decrementStepCents ?? result.suggestion.decrementStepCents;
      const baseRounds = profile?.maxRounds ?? result.suggestion.maxRounds;
      const baseTarget = profile?.targetWinRate ?? result.suggestion.targetWinRate;

      setBundle(result);
      setMode(profile?.mode ?? "ASSISTED");
      setIsEnabled(profile?.isEnabled ?? false);
      setInitialBid(centsToReaisInput(baseInitial));
      setMinBid(centsToReaisInput(baseMin));
      setMaxBid(centsToReaisInput(baseMax));
      setDecrementStep(centsToReaisInput(baseStep));
      setMaxRounds(String(baseRounds));
      setTargetWinRate(typeof baseTarget === "number" ? String(baseTarget) : "");
      setStrategyNotes(profile?.strategyNotes.join(" | ") ?? result.suggestion.notes.join(" | "));
      setSimulationRounds(profile?.simulationRounds ?? []);
      setLastSimulatedAt(profile?.lastSimulatedAt ?? null);
    };

    void run();

    return () => {
      isActive = false;
    };
  }, [analysisId]);

  const suggestion = bundle?.suggestion ?? null;
  const allowedModes = bundle?.allowedModes ?? ["DISABLED", "ASSISTED"];
  const liveGuardrails = bundle?.profile?.liveGuardrails ?? null;

  const saveDisabled = useMemo(() => {
    return (
      isSaving ||
      reaisInputToCents(initialBid) == null ||
      reaisInputToCents(minBid) == null ||
      reaisInputToCents(decrementStep) == null ||
      !maxRounds.trim()
    );
  }, [decrementStep, initialBid, isSaving, maxRounds, minBid]);
  const simulationDisabled = useMemo(() => {
    return (
      isSimulating ||
      reaisInputToCents(initialBid) == null ||
      reaisInputToCents(minBid) == null ||
      reaisInputToCents(decrementStep) == null ||
      !maxRounds.trim()
    );
  }, [decrementStep, initialBid, isSimulating, maxRounds, minBid]);

  async function saveStrategy() {
    setIsSaving(true);
    setFeedback(null);

    try {
      const notes = strategyNotes
        .split("|")
        .map((item) => item.trim())
        .filter((item) => item.length > 0);
      const payload = {
        mode,
        isEnabled,
        initialBidCents: reaisInputToCents(initialBid),
        minBidCents: reaisInputToCents(minBid),
        maxBidCents: reaisInputToCents(maxBid),
        decrementStepCents: reaisInputToCents(decrementStep),
        maxRounds: Number(maxRounds),
        targetWinRate: targetWinRate.trim() ? Number(targetWinRate) : null,
        strategyNotes: notes
      };

      const response = await fetch(`/api/opportunities/${analysisId}/bidding`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify(payload)
      });
      const result = (await response.json().catch(() => null)) as
        | {
            profile?: BidProfile;
            error?: string;
          }
        | null;

      if (!response.ok) {
        setFeedbackTone("error");
        setFeedback(result?.error ?? "Falha ao salvar estratégia de lance.");
        return;
      }

      setFeedbackTone("success");
      setFeedback("Estratégia de lances atualizada.");

      if (result && "profile" in result) {
        const updatedProfile = result.profile ?? null;
        setBundle((current) =>
          current
            ? {
                ...current,
                profile: updatedProfile
              }
            : current
        );
        setSimulationRounds(updatedProfile?.simulationRounds ?? []);
        setLastSimulatedAt(updatedProfile?.lastSimulatedAt ?? null);
      }
    } catch {
      setFeedbackTone("error");
      setFeedback("Falha de comunicação ao salvar estratégia.");
    } finally {
      setIsSaving(false);
    }
  }

  async function runSimulation() {
    setIsSimulating(true);
    setFeedback(null);

    try {
      const response = await fetch(`/api/opportunities/${analysisId}/bidding/simulate`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          rounds: Number(maxRounds)
        })
      });
      const result = (await response.json().catch(() => null)) as
        | {
            simulation?: {
              rounds: BidSimulationRound[];
            };
            error?: string;
          }
        | null;

      if (!response.ok || !result?.simulation) {
        setFeedbackTone("error");
        setFeedback(result?.error ?? "Falha ao simular lances.");
        return;
      }

      setSimulationRounds(result.simulation.rounds);
      setLastSimulatedAt(new Date().toISOString());
      setFeedbackTone("success");
      setFeedback("Simulação concluída com sucesso.");
    } catch {
      setFeedbackTone("error");
      setFeedback("Falha de comunicação na simulação.");
    } finally {
      setIsSimulating(false);
    }
  }

  return (
    <div className="space-y-4">
      <Card className="surface-strong">
        <CardHeader>
          <p className="panel-label">Pregão</p>
          <CardTitle className="mt-2">Estratégia de lance</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 md:grid-cols-3">
            <Field label="Modo">
              <select
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm dark:border-[#2B3A55] dark:bg-[#111C31] dark:text-[#E2E8F0]"
                value={mode}
                onChange={(event) => {
                  const nextMode = event.target.value as BidMode;
                  setMode(nextMode);

                  if (nextMode === "AUTO_DRY_RUN" || nextMode === "AUTO_LIVE") {
                    setIsEnabled(true);
                    return;
                  }

                  if (nextMode === "DISABLED") {
                    setIsEnabled(false);
                  }
                }}
              >
                {(["DISABLED", "ASSISTED", "AUTO_DRY_RUN", "AUTO_LIVE"] as const).map(
                  (candidate) => (
                    <option
                      key={candidate}
                      value={candidate}
                      disabled={!allowedModes.includes(candidate)}
                    >
                      {modeLabel(candidate)}
                    </option>
                  )
                )}
              </select>
            </Field>
            <Field label="Lance inicial (R$)">
              <Input
                inputMode="decimal"
                value={initialBid}
                onChange={(event) => setInitialBid(event.target.value)}
                placeholder="0,00"
              />
            </Field>
            <Field label="Piso mínimo (R$)">
              <Input
                inputMode="decimal"
                value={minBid}
                onChange={(event) => setMinBid(event.target.value)}
                placeholder="0,00"
              />
            </Field>
            <Field label="Teto (R$)">
              <Input
                inputMode="decimal"
                value={maxBid}
                onChange={(event) => setMaxBid(event.target.value)}
                placeholder="0,00"
              />
            </Field>
            <Field label="Passo por rodada (R$)">
              <Input
                inputMode="decimal"
                value={decrementStep}
                onChange={(event) => setDecrementStep(event.target.value)}
                placeholder="0,00"
              />
            </Field>
            <Field label="Rodadas">
              <Input
                type="number"
                min={3}
                max={30}
                value={maxRounds}
                onChange={(event) => setMaxRounds(event.target.value)}
              />
            </Field>
            <Field label="Meta de vitória (%)">
              <Input
                type="number"
                min={1}
                max={99}
                value={targetWinRate}
                onChange={(event) => setTargetWinRate(event.target.value)}
              />
            </Field>
            <Field label="Anotações estratégicas (separe por |)">
              <Input
                value={strategyNotes}
                onChange={(event) => setStrategyNotes(event.target.value)}
                placeholder="Ex: frete crítico | validar prazo"
              />
            </Field>
            <label className="mt-7 flex items-center gap-2 text-sm text-muted-foreground dark:text-[#94A3B8]">
              <input
                type="checkbox"
                className="h-4 w-4 accent-slate-900 dark:accent-[#3B82F6]"
                checked={isEnabled}
                onChange={(event) => setIsEnabled(event.target.checked)}
              />
              Estratégia ativa para execução
            </label>
          </div>

          {suggestion ? (
            <div className="rounded-xl border border-[#D7DEEA] bg-background p-3 dark:border-[#2B3A55] dark:bg-[#111C31]">
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground dark:text-[#94A3B8]">
                Sugestão do sistema
              </p>
              <div className="mt-2 grid gap-2 md:grid-cols-4">
                <MiniStat
                  label="Base"
                  value={
                    suggestion.baseReferenceCents != null
                      ? formatCurrencyBRL(suggestion.baseReferenceCents)
                      : "N/A"
                  }
                />
                <MiniStat
                  label="Inicial"
                  value={
                    suggestion.initialBidCents != null
                      ? formatCurrencyBRL(suggestion.initialBidCents)
                      : "N/A"
                  }
                />
                <MiniStat
                  label="Piso"
                  value={
                    suggestion.minBidCents != null
                      ? formatCurrencyBRL(suggestion.minBidCents)
                      : "N/A"
                  }
                />
                <MiniStat
                  label="Confiança"
                  value={`${Math.round(suggestion.confidence * 100)}%`}
                />
              </div>
              {suggestion.notes.length > 0 ? (
                <ul className="mt-2 space-y-1 text-xs text-muted-foreground dark:text-[#94A3B8]">
                  {suggestion.notes.map((note) => (
                    <li key={note}>{note}</li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}

          {mode === "AUTO_LIVE" ? (
            <div
              className={
                liveGuardrails?.ready
                  ? "rounded-xl border border-emerald-300/70 bg-emerald-50 px-3 py-2 dark:border-emerald-500/40 dark:bg-emerald-500/12"
                  : "rounded-xl border border-amber-300/70 bg-amber-50 px-3 py-2 dark:border-amber-500/40 dark:bg-amber-500/12"
              }
            >
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground dark:text-[#94A3B8]">
                Guardrails live
              </p>
              {liveGuardrails ? (
                <>
                  <p
                    className={
                      liveGuardrails.ready
                        ? "mt-1 text-sm font-medium text-emerald-700 dark:text-emerald-300"
                        : "mt-1 text-sm font-medium text-amber-700 dark:text-amber-300"
                    }
                  >
                    {liveGuardrails.ready
                      ? "Configuração pronta para execução live com stop-loss ativo."
                      : "Execução live bloqueada até corrigir os itens abaixo."}
                  </p>
                  {liveGuardrails.stopLossCents != null ? (
                    <p className="mt-1 text-xs text-muted-foreground dark:text-[#94A3B8]">
                      Stop-loss atual: {formatCurrencyBRL(liveGuardrails.stopLossCents)}
                    </p>
                  ) : null}
                  <ul className="mt-2 space-y-1 text-xs text-muted-foreground dark:text-[#CBD5E1]">
                    {liveGuardrails.checks.map((check) => (
                      <li key={check.key}>
                        [{check.status === "PASS" ? "OK" : "BLOQUEIO"}] {check.label}: {check.detail}
                      </li>
                    ))}
                  </ul>
                </>
              ) : (
                <p className="mt-1 text-sm text-muted-foreground dark:text-[#CBD5E1]">
                  Salve a estratégia para validar guardrails do modo live.
                </p>
              )}
            </div>
          ) : null}

          {!allowedModes.includes("AUTO_LIVE") ? (
            <div className="rounded-xl border border-[#D0D5DD] bg-background px-3 py-2 text-xs text-muted-foreground dark:border-[#2B3A55] dark:bg-[#111C31] dark:text-[#94A3B8]">
              Modo live indisponivel neste ambiente/plano. Use AUTO_DRY_RUN para automacao com
              simulacao.
            </div>
          ) : null}

          {feedback ? (
            <div
              className={
                feedbackTone === "success"
                  ? "rounded-xl border border-emerald-300/70 bg-emerald-50 px-3 py-2 text-sm text-emerald-700 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-200"
                  : "rounded-xl border border-rose-300/70 bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-200"
              }
            >
              {feedback}
            </div>
          ) : null}

          <div className="flex flex-wrap gap-2">
            <Button onClick={saveStrategy} disabled={saveDisabled}>
              {isSaving ? "Salvando..." : "Salvar estratégia"}
            </Button>
            <Button variant="outline" onClick={runSimulation} disabled={simulationDisabled}>
              {isSimulating ? "Simulando..." : "Simular rodada de lances"}
            </Button>
            {lastSimulatedAt ? (
              <span className="inline-flex items-center rounded-full border border-[#CBD5E1] bg-white px-3 py-1 text-xs text-muted-foreground dark:border-[#2B3A55] dark:bg-[#111C31] dark:text-[#94A3B8]">
                Última simulação: {formatDateTime(lastSimulatedAt)}
              </span>
            ) : null}
          </div>
        </CardContent>
      </Card>

      {simulationRounds.length > 0 ? (
        <Card className="surface-strong">
          <CardHeader>
            <p className="panel-label">Simulação</p>
            <CardTitle className="mt-2">Resultado por rodada</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white dark:border-[#1E2A44] dark:bg-[#111C31]">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-[0.14em] text-muted-foreground dark:bg-[#0F172A] dark:text-[#94A3B8]">
                  <tr>
                    <th className="px-3 py-2 text-left">Rodada</th>
                    <th className="px-3 py-2 text-left">Seu lance</th>
                    <th className="px-3 py-2 text-left">Melhor concorrente (sim.)</th>
                    <th className="px-3 py-2 text-left">Folga até piso</th>
                    <th className="px-3 py-2 text-left">Chance estimada</th>
                  </tr>
                </thead>
                <tbody>
                  {simulationRounds.map((round) => (
                    <tr key={round.round} className="border-t border-[#E2E8F0] dark:border-[#1E2A44]">
                      <td className="px-3 py-2 font-medium text-card-foreground dark:text-[#E2E8F0]">
                        {round.round}
                      </td>
                      <td className="px-3 py-2 text-muted-foreground dark:text-[#CBD5E1]">
                        {formatCurrencyBRL(round.yourBidCents)}
                      </td>
                      <td className="px-3 py-2 text-muted-foreground dark:text-[#CBD5E1]">
                        {formatCurrencyBRL(round.simulatedBestCompetitorBidCents)}
                      </td>
                      <td className="px-3 py-2 text-muted-foreground dark:text-[#CBD5E1]">
                        {formatCurrencyBRL(round.marginToFloorCents)}
                      </td>
                      <td className="px-3 py-2 text-muted-foreground dark:text-[#CBD5E1]">
                        {round.estimatedWinRate}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}

function Field({
  label,
  children
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-2">
      <Label>{label}</Label>
      {children}
    </div>
  );
}

function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 dark:border-[#2B3A55] dark:bg-[#0F172A]">
      <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground dark:text-[#94A3B8]">
        {label}
      </p>
      <p className="mt-1 text-sm font-semibold text-card-foreground dark:text-[#E2E8F0]">{value}</p>
    </div>
  );
}
