"use client";

import { useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatCurrencyBRL, formatDateTime } from "@/lib/format";

type SessionStatus = "PENDING" | "APPROVED" | "REJECTED" | "CANCELED";

type BillingSessionRow = {
  id: string;
  userName: string;
  userEmail: string;
  provider: "ASAAS" | "MERCADO_PAGO" | "STRIPE";
  planKey: "FREE_TRIAL" | "STARTER" | "PRO" | "ENTERPRISE";
  amountCents: number;
  status: SessionStatus;
  externalReference: string;
  providerCheckoutId: string | null;
  billingCycle: "monthly" | "annual" | null;
  paymentMethod: "credit_card" | "pix" | "boleto" | null;
  providerCustomerId: string | null;
  providerPaymentId: string | null;
  providerSubscriptionId: string | null;
  providerInvoiceUrl: string | null;
  createdAt: string;
  paidAt: string | null;
};

function formatBillingCycle(value: BillingSessionRow["billingCycle"]) {
  if (value === "annual") {
    return "Anual";
  }

  if (value === "monthly") {
    return "Mensal";
  }

  return "Ciclo não informado";
}

function formatPaymentMethod(value: BillingSessionRow["paymentMethod"]) {
  if (value === "credit_card") {
    return "Cartão";
  }

  if (value === "pix") {
    return "PIX";
  }

  if (value === "boleto") {
    return "Boleto";
  }

  return "Método não informado";
}

export function AdminFinanceOperationsManager({
  initialRows
}: {
  initialRows: BillingSessionRow[];
}) {
  const [rows, setRows] = useState(initialRows);
  const [query, setQuery] = useState("");
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [messageTone, setMessageTone] = useState<"success" | "error">("success");
  const [draftById, setDraftById] = useState<Record<string, { status: SessionStatus; paidAt: string }>>(
    () =>
      Object.fromEntries(
        initialRows.map((row) => [
          row.id,
          {
            status: row.status,
            paidAt: row.paidAt ? row.paidAt.slice(0, 16) : ""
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
        row.userName.toLowerCase().includes(normalized) ||
        row.userEmail.toLowerCase().includes(normalized) ||
        row.planKey.toLowerCase().includes(normalized) ||
        row.externalReference.toLowerCase().includes(normalized) ||
        row.provider.toLowerCase().includes(normalized) ||
        (row.providerPaymentId?.toLowerCase().includes(normalized) ?? false) ||
        (row.providerSubscriptionId?.toLowerCase().includes(normalized) ?? false)
      );
    });
  }, [query, rows]);

  function feedback(tone: "success" | "error", text: string) {
    setMessageTone(tone);
    setMessage(text);
  }

  async function saveRow(id: string) {
    const draft = draftById[id];
    if (!draft) {
      feedback("error", "Rascunho financeiro não encontrado.");
      return;
    }

    setLoadingId(id);
    setMessage(null);
    try {
      const response = await fetch(`/api/admin/billing/sessions/${id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          status: draft.status,
          paidAt: draft.paidAt
            ? new Date(draft.paidAt).toISOString()
            : ""
        })
      });
      const payload = (await response.json().catch(() => null)) as
        | {
            error?: string;
            session?: {
              id: string;
              status: SessionStatus;
              paidAt: string | null;
              updatedAt: string;
            };
          }
        | null;
      if (!response.ok || !payload?.session) {
        feedback("error", payload?.error ?? "Falha ao atualizar transação.");
        return;
      }
      const session = payload.session;

      setRows((current) =>
        current.map((row) =>
          row.id === id
            ? {
                ...row,
                status: session.status,
                paidAt: session.paidAt
              }
            : row
        )
      );
      feedback("success", "Transação atualizada.");
    } catch {
      feedback("error", "Falha de comunicação ao atualizar transação.");
    } finally {
      setLoadingId(null);
    }
  }

  return (
    <div className="space-y-4">
      <Input
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Buscar por cliente, plano ou referência"
      />

      <p className="text-xs text-muted-foreground">
        Valores exibidos nas transações são históricos e refletem o preço vigente no momento da cobrança.
      </p>

      <div className="overflow-hidden rounded-2xl border border-border/80 bg-background shadow-sm">
        <table className="w-full border-collapse">
          <thead className="bg-muted/90">
            <tr className="text-left text-xs uppercase tracking-[0.14em] text-muted-foreground">
              <th className="px-4 py-3">Cliente</th>
              <th className="px-4 py-3">Plano/Valor</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Pagamento</th>
              <th className="px-4 py-3">Ação</th>
            </tr>
          </thead>
          <tbody>
            {filteredRows.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-6 text-center text-sm text-muted-foreground">
                  Nenhuma transação encontrada.
                </td>
              </tr>
            ) : (
              filteredRows.map((row) => {
                const draft = draftById[row.id] ?? {
                  status: row.status,
                  paidAt: row.paidAt ? row.paidAt.slice(0, 16) : ""
                };

                return (
                  <tr key={row.id} className="border-t border-border align-top">
                    <td className="px-4 py-3">
                      <p className="text-sm font-semibold text-card-foreground">{row.userName}</p>
                      <p className="text-xs text-muted-foreground">{row.userEmail}</p>
                      <p className="text-xs text-muted-foreground">{row.provider}</p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="text-sm text-card-foreground">{row.planKey}</p>
                      <p className="text-xs tabular-nums text-muted-foreground">{formatCurrencyBRL(row.amountCents)}</p>
                      <p className="text-xs text-muted-foreground">{formatBillingCycle(row.billingCycle)}</p>
                      <p className="text-xs text-muted-foreground">Criado: {formatDateTime(row.createdAt)}</p>
                    </td>
                    <td className="px-4 py-3">
                      <select
                        className="h-9 rounded-xl border border-input/90 bg-background px-2 text-sm"
                        value={draft.status}
                        onChange={(event) =>
                          setDraftById((current) => ({
                            ...current,
                            [row.id]: {
                              ...draft,
                              status: event.target.value as SessionStatus
                            }
                          }))
                        }
                      >
                        <option value="PENDING">Pendente</option>
                        <option value="APPROVED">Aprovada</option>
                        <option value="REJECTED">Rejeitada</option>
                        <option value="CANCELED">Cancelada</option>
                      </select>
                    </td>
                    <td className="px-4 py-3">
                      <input
                        type="datetime-local"
                        className="h-9 rounded-xl border border-input/90 bg-background px-2 text-sm"
                        value={draft.paidAt}
                        onChange={(event) =>
                          setDraftById((current) => ({
                            ...current,
                            [row.id]: {
                              ...draft,
                              paidAt: event.target.value
                            }
                          }))
                        }
                      />
                      <p className="mt-1 text-xs text-muted-foreground">
                        {row.paidAt ? formatDateTime(row.paidAt) : "Sem confirmação"}
                      </p>
                      <div className="mt-2 space-y-1 text-xs text-muted-foreground">
                        <p>{formatPaymentMethod(row.paymentMethod)}</p>
                        {row.providerCheckoutId ? <p>Checkout: {row.providerCheckoutId}</p> : null}
                        {row.providerPaymentId ? <p>Pagamento: {row.providerPaymentId}</p> : null}
                        {row.providerSubscriptionId ? (
                          <p>Assinatura: {row.providerSubscriptionId}</p>
                        ) : null}
                        {row.providerCustomerId ? <p>Cliente: {row.providerCustomerId}</p> : null}
                        {row.providerInvoiceUrl ? (
                          <a
                            href={row.providerInvoiceUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex font-medium text-primary hover:underline"
                          >
                            Abrir cobrança
                          </a>
                        ) : null}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <Button size="sm" disabled={loadingId === row.id} onClick={() => saveRow(row.id)}>
                        {loadingId === row.id ? "Salvando..." : "Aplicar"}
                      </Button>
                    </td>
                  </tr>
                );
              })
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
