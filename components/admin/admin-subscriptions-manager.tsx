"use client";

import { useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import { formatCurrencyBRL, formatDateTime } from "@/lib/format";

type PlanOption = {
  key: "FREE_TRIAL" | "STARTER" | "PRO" | "ENTERPRISE";
  name: string;
  priceMonthlyCents: number;
};

type SubscriptionRow = {
  id: string;
  user: {
    id: string;
    name: string;
    email: string;
  };
  plan: {
    key: "FREE_TRIAL" | "STARTER" | "PRO" | "ENTERPRISE";
    name: string;
    priceMonthlyCents: number;
  };
  status: "TRIALING" | "ACTIVE" | "PAST_DUE" | "CANCELED";
  currentPeriodStart: string;
  currentPeriodEnd: string;
};

export function AdminSubscriptionsManager({
  initialSubscriptions,
  planOptions
}: {
  initialSubscriptions: SubscriptionRow[];
  planOptions: PlanOption[];
}) {
  const [rows, setRows] = useState(initialSubscriptions);
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [messageTone, setMessageTone] = useState<"success" | "error">("success");
  const [draftById, setDraftById] = useState<
    Record<
      string,
      {
        planKey: "FREE_TRIAL" | "STARTER" | "PRO" | "ENTERPRISE";
        status: "TRIALING" | "ACTIVE" | "PAST_DUE" | "CANCELED";
        currentPeriodEnd: string;
      }
    >
  >(() =>
    Object.fromEntries(
      initialSubscriptions.map((row) => [
        row.id,
        {
          planKey: row.plan.key,
          status: row.status,
          currentPeriodEnd: row.currentPeriodEnd.slice(0, 10)
        }
      ])
    ) as Record<
      string,
      {
        planKey: "FREE_TRIAL" | "STARTER" | "PRO" | "ENTERPRISE";
        status: "TRIALING" | "ACTIVE" | "PAST_DUE" | "CANCELED";
        currentPeriodEnd: string;
      }
    >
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
        row.plan.name.toLowerCase().includes(normalized)
      );
    });
  }, [rows, query]);
  const planByKey = useMemo(
    () => new Map(planOptions.map((plan) => [plan.key, plan])),
    [planOptions]
  );

  function setFeedback(tone: "success" | "error", text: string) {
    setMessageTone(tone);
    setMessage(text);
  }

  async function saveSubscription(subscriptionId: string) {
    const draft = draftById[subscriptionId];
    if (!draft) {
      setFeedback("error", "Dados da assinatura não encontrados.");
      return;
    }

    setLoadingId(subscriptionId);
    setMessage(null);
    try {
      const response = await fetch(`/api/admin/subscriptions/${subscriptionId}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          planKey: draft.planKey,
          status: draft.status,
          currentPeriodEnd: draft.currentPeriodEnd
        })
      });
      const payload = (await response.json().catch(() => null)) as
        | {
            error?: string;
            subscription?: {
              id: string;
              status: "TRIALING" | "ACTIVE" | "PAST_DUE" | "CANCELED";
              currentPeriodEnd: string;
              plan: {
                key: "FREE_TRIAL" | "STARTER" | "PRO" | "ENTERPRISE";
                name: string;
              };
            };
          }
        | null;

      if (!response.ok || !payload?.subscription) {
        setFeedback("error", payload?.error ?? "Falha ao salvar assinatura.");
        return;
      }
      const subscription = payload.subscription;

      setRows((current) =>
        current.map((row) =>
          row.id === subscriptionId
            ? {
                ...row,
                status: subscription.status,
                currentPeriodEnd: subscription.currentPeriodEnd,
                plan: {
                  ...row.plan,
                  key: subscription.plan.key,
                  name: subscription.plan.name,
                  priceMonthlyCents:
                    planByKey.get(subscription.plan.key)?.priceMonthlyCents ??
                    row.plan.priceMonthlyCents
                }
              }
            : row
        )
      );
      setFeedback("success", "Assinatura atualizada.");
    } catch {
      setFeedback("error", "Falha de comunicação ao salvar assinatura.");
    } finally {
      setLoadingId(null);
    }
  }

  return (
    <div className="space-y-4">
      <input
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Buscar por cliente, email ou plano"
        className="h-11 w-full rounded-xl border border-input/90 bg-background px-3 text-sm"
      />

      <div className="overflow-hidden rounded-2xl border border-border/80 bg-background shadow-sm">
        <table className="w-full border-collapse">
          <thead className="bg-muted/90">
            <tr className="text-left text-xs uppercase tracking-[0.14em] text-muted-foreground">
              <th className="px-4 py-3">Cliente</th>
              <th className="px-4 py-3">Plano</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Período</th>
              <th className="px-4 py-3">Ação</th>
            </tr>
          </thead>
          <tbody>
            {filteredRows.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-6 text-center text-sm text-muted-foreground">
                  Nenhuma assinatura encontrada.
                </td>
              </tr>
            ) : (
              filteredRows.map((row) => (
                <tr key={row.id} className="border-t border-border">
                  <td className="px-4 py-3">
                    <p className="text-sm font-semibold text-card-foreground">{row.user.name}</p>
                    <p className="text-xs text-muted-foreground">{row.user.email}</p>
                  </td>
                  <td className="px-4 py-3">
                    {(() => {
                      const draft = draftById[row.id] ?? {
                        planKey: row.plan.key,
                        status: row.status,
                        currentPeriodEnd: row.currentPeriodEnd.slice(0, 10)
                      };
                      const selectedPlan = planByKey.get(draft.planKey);
                      return (
                        <>
                          <select
                            className="h-9 rounded-xl border border-input/90 bg-background px-2 text-sm"
                            value={draft.planKey}
                            onChange={(event) =>
                              setDraftById((current) => ({
                                ...current,
                                [row.id]: {
                                  ...(current[row.id] ?? {
                                    planKey: row.plan.key,
                                    status: row.status,
                                    currentPeriodEnd: row.currentPeriodEnd.slice(0, 10)
                                  }),
                                  planKey: event.target.value as
                                    | "FREE_TRIAL"
                                    | "STARTER"
                                    | "PRO"
                                    | "ENTERPRISE"
                                }
                              }))
                            }
                          >
                            {planOptions.map((plan) => (
                              <option key={`${row.id}-plan-${plan.key}`} value={plan.key}>
                                {plan.name}
                              </option>
                            ))}
                          </select>
                          <p className="mt-1 text-xs tabular-nums text-muted-foreground">
                            {selectedPlan?.name ?? row.plan.name} ·{" "}
                            {formatCurrencyBRL(
                              selectedPlan?.priceMonthlyCents ?? row.plan.priceMonthlyCents
                            )}
                          </p>
                        </>
                      );
                    })()}
                  </td>
                  <td className="px-4 py-3">
                    <select
                      className="h-9 rounded-xl border border-input/90 bg-background px-2 text-sm"
                      value={draftById[row.id]?.status ?? row.status}
                      onChange={(event) =>
                        setDraftById((current) => ({
                          ...current,
                          [row.id]: {
                            ...(current[row.id] ?? {
                              planKey: row.plan.key,
                              status: row.status,
                              currentPeriodEnd: row.currentPeriodEnd.slice(0, 10)
                            }),
                            status: event.target.value as "TRIALING" | "ACTIVE" | "PAST_DUE" | "CANCELED"
                          }
                        }))
                      }
                    >
                      <option value="TRIALING">Trial</option>
                      <option value="ACTIVE">Ativa</option>
                      <option value="PAST_DUE">Atrasada</option>
                      <option value="CANCELED">Cancelada</option>
                    </select>
                  </td>
                  <td className="px-4 py-3">
                    <input
                      type="date"
                      className="h-9 rounded-xl border border-input/90 bg-background px-2 text-sm"
                      value={draftById[row.id]?.currentPeriodEnd ?? row.currentPeriodEnd.slice(0, 10)}
                      onChange={(event) =>
                        setDraftById((current) => ({
                          ...current,
                          [row.id]: {
                            ...(current[row.id] ?? {
                              planKey: row.plan.key,
                              status: row.status,
                              currentPeriodEnd: row.currentPeriodEnd.slice(0, 10)
                            }),
                            currentPeriodEnd: event.target.value
                          }
                        }))
                      }
                    />
                    <p className="mt-1 text-xs text-muted-foreground">
                      {formatDateTime(row.currentPeriodStart)} até {formatDateTime(row.currentPeriodEnd)}
                    </p>
                  </td>
                  <td className="px-4 py-3">
                    <Button
                      size="sm"
                      disabled={loadingId === row.id}
                      onClick={() => saveSubscription(row.id)}
                    >
                      {loadingId === row.id ? "Salvando..." : "Aplicar"}
                    </Button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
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
