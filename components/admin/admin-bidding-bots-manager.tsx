"use client";

import { useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatDateTime } from "@/lib/format";

type BidMode = "DISABLED" | "ASSISTED" | "AUTO_DRY_RUN" | "AUTO_LIVE";

type BidBotRow = {
  id: string;
  mode: BidMode;
  isEnabled: boolean;
  minBidCents: number | null;
  maxBidCents: number | null;
  decrementStepCents: number | null;
  maxRounds: number;
  targetWinRate: number | null;
  updatedAt: string;
  user: {
    id: string;
    name: string;
    email: string;
  };
  analysis: {
    id: string;
    caseName: string;
    agency: string;
    editalNumber: string;
  };
};

function parseCurrencyToCents(input: string) {
  const raw = input.replace(/[^\d.,-]/g, "").replace(",", ".");
  const value = Number(raw);
  if (!Number.isFinite(value) || value < 0) {
    return null;
  }
  return Math.round(value * 100);
}

function formatCentsToCurrencyInput(value: number | null) {
  if (typeof value !== "number") {
    return "";
  }
  return (value / 100).toFixed(2);
}

export function AdminBiddingBotsManager({ initialRows }: { initialRows: BidBotRow[] }) {
  const [rows, setRows] = useState(initialRows);
  const [query, setQuery] = useState("");
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [messageTone, setMessageTone] = useState<"success" | "error">("success");
  const [draftById, setDraftById] = useState<
    Record<
      string,
      {
        mode: BidMode;
        isEnabled: boolean;
        minBid: string;
        maxBid: string;
        decrement: string;
        maxRounds: string;
        targetWinRate: string;
      }
    >
  >(() =>
    Object.fromEntries(
      initialRows.map((row) => [
        row.id,
        {
          mode: row.mode,
          isEnabled: row.isEnabled,
          minBid: formatCentsToCurrencyInput(row.minBidCents),
          maxBid: formatCentsToCurrencyInput(row.maxBidCents),
          decrement: formatCentsToCurrencyInput(row.decrementStepCents),
          maxRounds: String(row.maxRounds),
          targetWinRate: row.targetWinRate ? String(row.targetWinRate) : ""
        }
      ])
    )
  );

  const filteredRows = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    if (!normalized) {
      return rows;
    }

    return rows.filter((row) => {
      return (
        row.user.name.toLowerCase().includes(normalized) ||
        row.user.email.toLowerCase().includes(normalized) ||
        row.analysis.caseName.toLowerCase().includes(normalized) ||
        row.analysis.editalNumber.toLowerCase().includes(normalized)
      );
    });
  }, [query, rows]);

  function setFeedback(tone: "success" | "error", text: string) {
    setMessageTone(tone);
    setMessage(text);
  }

  async function saveRow(id: string) {
    const draft = draftById[id];
    if (!draft) {
      setFeedback("error", "Rascunho do robô não encontrado.");
      return;
    }

    const minBidCents = parseCurrencyToCents(draft.minBid);
    const maxBidCents = parseCurrencyToCents(draft.maxBid);
    const decrementStepCents = parseCurrencyToCents(draft.decrement);
    const maxRounds = Number(draft.maxRounds);
    const targetWinRate = draft.targetWinRate ? Number(draft.targetWinRate) : null;

    setLoadingId(id);
    setMessage(null);
    try {
      const response = await fetch(`/api/admin/bidding-bots/${id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          mode: draft.mode,
          isEnabled: draft.isEnabled,
          minBidCents,
          maxBidCents,
          decrementStepCents,
          maxRounds: Number.isFinite(maxRounds) && maxRounds > 0 ? maxRounds : 1,
          targetWinRate:
            targetWinRate && Number.isFinite(targetWinRate) ? Math.max(1, Math.min(100, targetWinRate)) : null
        })
      });

      const payload = (await response.json().catch(() => null)) as
        | {
            error?: string;
            profile?: {
              id: string;
              mode: BidMode;
              isEnabled: boolean;
              minBidCents: number | null;
              maxBidCents: number | null;
              decrementStepCents: number | null;
              maxRounds: number;
              targetWinRate: number | null;
              updatedAt: string;
            };
          }
        | null;

      if (!response.ok || !payload?.profile) {
        setFeedback("error", payload?.error ?? "Falha ao salvar robô.");
        return;
      }
      const profile = payload.profile;

      setRows((current) =>
        current.map((row) =>
          row.id === id
            ? {
                ...row,
                mode: profile.mode,
                isEnabled: profile.isEnabled,
                minBidCents: profile.minBidCents,
                maxBidCents: profile.maxBidCents,
                decrementStepCents: profile.decrementStepCents,
                maxRounds: profile.maxRounds,
                targetWinRate: profile.targetWinRate,
                updatedAt: profile.updatedAt
              }
            : row
        )
      );

      setFeedback("success", "Robô de lances atualizado.");
    } catch {
      setFeedback("error", "Falha de comunicação ao salvar robô.");
    } finally {
      setLoadingId(null);
    }
  }

  return (
    <div className="space-y-4">
      <Input
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Buscar por cliente, caso ou edital"
      />

      <div className="space-y-3">
        {filteredRows.length === 0 ? (
          <p className="rounded-xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] px-4 py-4 text-sm text-muted-foreground">
            Nenhum robô encontrado.
          </p>
        ) : (
          filteredRows.map((row) => {
            const draft = draftById[row.id];
            return (
              <article key={row.id} className="rounded-[20px] border border-[#D7DEEA] bg-white p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">{row.analysis.caseName}</p>
                    <p className="text-xs text-muted-foreground">
                      {row.analysis.agency} · Edital {row.analysis.editalNumber}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {row.user.name} · {row.user.email}
                    </p>
                  </div>
                  <p className="text-xs text-muted-foreground">{formatDateTime(row.updatedAt)}</p>
                </div>

                <div className="mt-3 grid gap-3 md:grid-cols-4">
                  <Field label="Modo">
                    <select
                      className="h-9 rounded-xl border border-input/90 bg-white px-2 text-sm"
                      value={draft?.mode ?? row.mode}
                      onChange={(event) =>
                        setDraftById((current) => ({
                          ...current,
                          [row.id]: { ...current[row.id], mode: event.target.value as BidMode }
                        }))
                      }
                    >
                      <option value="DISABLED">Desativado</option>
                      <option value="ASSISTED">Assistido</option>
                      <option value="AUTO_DRY_RUN">Auto simulação</option>
                      <option value="AUTO_LIVE">Auto live</option>
                    </select>
                  </Field>

                  <Field label="Piso (R$)">
                    <Input
                      className="h-9 rounded-xl"
                      value={draft?.minBid ?? ""}
                      onChange={(event) =>
                        setDraftById((current) => ({
                          ...current,
                          [row.id]: { ...current[row.id], minBid: event.target.value }
                        }))
                      }
                    />
                  </Field>
                  <Field label="Teto (R$)">
                    <Input
                      className="h-9 rounded-xl"
                      value={draft?.maxBid ?? ""}
                      onChange={(event) =>
                        setDraftById((current) => ({
                          ...current,
                          [row.id]: { ...current[row.id], maxBid: event.target.value }
                        }))
                      }
                    />
                  </Field>
                  <Field label="Decremento (R$)">
                    <Input
                      className="h-9 rounded-xl"
                      value={draft?.decrement ?? ""}
                      onChange={(event) =>
                        setDraftById((current) => ({
                          ...current,
                          [row.id]: { ...current[row.id], decrement: event.target.value }
                        }))
                      }
                    />
                  </Field>

                  <Field label="Max rodadas">
                    <Input
                      className="h-9 rounded-xl"
                      type="number"
                      min={1}
                      value={draft?.maxRounds ?? "1"}
                      onChange={(event) =>
                        setDraftById((current) => ({
                          ...current,
                          [row.id]: { ...current[row.id], maxRounds: event.target.value }
                        }))
                      }
                    />
                  </Field>
                  <Field label="Win rate alvo (%)">
                    <Input
                      className="h-9 rounded-xl"
                      type="number"
                      min={1}
                      max={100}
                      value={draft?.targetWinRate ?? ""}
                      onChange={(event) =>
                        setDraftById((current) => ({
                          ...current,
                          [row.id]: { ...current[row.id], targetWinRate: event.target.value }
                        }))
                      }
                    />
                  </Field>
                  <Field label="Habilitado">
                    <label className="inline-flex h-9 items-center gap-2 rounded-xl border border-input/90 bg-white px-3 text-sm">
                      <input
                        type="checkbox"
                        checked={draft?.isEnabled ?? row.isEnabled}
                        onChange={(event) =>
                          setDraftById((current) => ({
                            ...current,
                            [row.id]: { ...current[row.id], isEnabled: event.target.checked }
                          }))
                        }
                      />
                      <span>{draft?.isEnabled ?? row.isEnabled ? "Sim" : "Não"}</span>
                    </label>
                  </Field>
                </div>

                <Button className="mt-3" size="sm" disabled={loadingId === row.id} onClick={() => saveRow(row.id)}>
                  {loadingId === row.id ? "Salvando..." : "Salvar robô"}
                </Button>
              </article>
            );
          })
        )}
      </div>

      {message ? (
        <div
          className={
            messageTone === "success"
              ? "rounded-xl border border-emerald-300/70 bg-emerald-50 px-3 py-2 text-sm text-emerald-700"
              : "rounded-xl border border-rose-300/70 bg-rose-50 px-3 py-2 text-sm text-rose-700"
          }
        >
          {message}
        </div>
      ) : null}
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="space-y-1">
      <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#94A3B8]">{label}</span>
      {children}
    </label>
  );
}
