"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatCurrencyBRL } from "@/lib/format";

type AdminPlanRow = {
  id: string;
  key: "FREE_TRIAL" | "STARTER" | "PRO" | "ENTERPRISE";
  name: string;
  description: string | null;
  priceMonthlyCents: number;
  analysesPerMonth: number;
  aiEnabled: boolean;
  exportEnabled: boolean;
  prioritySupport: boolean;
  teamSeats: number;
  displayOrder: number;
  isActive: boolean;
};

export function AdminPlansManager({ initialPlans }: { initialPlans: AdminPlanRow[] }) {
  const [rows, setRows] = useState(initialPlans);
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [messageTone, setMessageTone] = useState<"success" | "error">("success");

  function setFeedback(tone: "success" | "error", text: string) {
    setMessageTone(tone);
    setMessage(text);
  }

  async function saveRow(row: AdminPlanRow) {
    setLoadingId(row.id);
    setMessage(null);
    try {
      const response = await fetch(`/api/admin/plans/${row.id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          name: row.name,
          description: row.description ?? "",
          priceMonthlyCents: row.priceMonthlyCents,
          analysesPerMonth: row.analysesPerMonth,
          aiEnabled: row.aiEnabled,
          exportEnabled: row.exportEnabled,
          prioritySupport: row.prioritySupport,
          teamSeats: row.teamSeats,
          displayOrder: row.displayOrder,
          isActive: row.isActive
        })
      });
      const payload = (await response.json().catch(() => null)) as { error?: string } | null;

      if (!response.ok) {
        setFeedback("error", payload?.error ?? "Falha ao salvar plano.");
        return;
      }

      setFeedback("success", `Plano ${row.name} atualizado.`);
    } catch {
      setFeedback("error", "Falha de comunicação ao salvar plano.");
    } finally {
      setLoadingId(null);
    }
  }

  return (
    <div className="space-y-5">
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {rows.map((row) => (
          <article key={row.id} className="rounded-[20px] border border-[#D7DEEA] bg-white p-4">
            <p className="panel-label">{row.key}</p>
            <Input
              className="mt-2 h-10 rounded-xl"
              value={row.name}
              onChange={(event) =>
                setRows((current) =>
                  current.map((item) => (item.id === row.id ? { ...item, name: event.target.value } : item))
                )
              }
            />
            <textarea
              className="mt-2 min-h-[74px] w-full rounded-xl border border-input/90 bg-white/90 px-3 py-2 text-sm"
              value={row.description ?? ""}
              onChange={(event) =>
                setRows((current) =>
                  current.map((item) =>
                    item.id === row.id ? { ...item, description: event.target.value } : item
                  )
                )
              }
            />

            <div className="mt-3 grid grid-cols-2 gap-2">
              <Field label="Preço (R$)">
                <Input
                  className="h-9 rounded-xl"
                  type="number"
                  min={0}
                  value={Math.round(row.priceMonthlyCents / 100)}
                  onChange={(event) =>
                    setRows((current) =>
                      current.map((item) =>
                        item.id === row.id
                          ? { ...item, priceMonthlyCents: Number(event.target.value || 0) * 100 }
                          : item
                      )
                    )
                  }
                />
              </Field>
              <Field label="Análises/mês">
                <Input
                  className="h-9 rounded-xl"
                  type="number"
                  min={1}
                  value={row.analysesPerMonth}
                  onChange={(event) =>
                    setRows((current) =>
                      current.map((item) =>
                        item.id === row.id
                          ? { ...item, analysesPerMonth: Number(event.target.value || 1) }
                          : item
                      )
                    )
                  }
                />
              </Field>
              <Field label="Assentos">
                <Input
                  className="h-9 rounded-xl"
                  type="number"
                  min={1}
                  value={row.teamSeats}
                  onChange={(event) =>
                    setRows((current) =>
                      current.map((item) =>
                        item.id === row.id ? { ...item, teamSeats: Number(event.target.value || 1) } : item
                      )
                    )
                  }
                />
              </Field>
              <Field label="Ordem">
                <Input
                  className="h-9 rounded-xl"
                  type="number"
                  min={0}
                  value={row.displayOrder}
                  onChange={(event) =>
                    setRows((current) =>
                      current.map((item) =>
                        item.id === row.id
                          ? { ...item, displayOrder: Number(event.target.value || 0) }
                          : item
                      )
                    )
                  }
                />
              </Field>
            </div>

            <div className="mt-3 grid gap-1 text-sm text-slate-700">
              <Toggle
                label="Plano ativo"
                checked={row.isActive}
                onChange={(checked) =>
                  setRows((current) =>
                    current.map((item) => (item.id === row.id ? { ...item, isActive: checked } : item))
                  )
                }
              />
              <Toggle
                label="IA habilitada"
                checked={row.aiEnabled}
                onChange={(checked) =>
                  setRows((current) =>
                    current.map((item) => (item.id === row.id ? { ...item, aiEnabled: checked } : item))
                  )
                }
              />
              <Toggle
                label="Exportação habilitada"
                checked={row.exportEnabled}
                onChange={(checked) =>
                  setRows((current) =>
                    current.map((item) =>
                      item.id === row.id ? { ...item, exportEnabled: checked } : item
                    )
                  )
                }
              />
              <Toggle
                label="Suporte prioritário"
                checked={row.prioritySupport}
                onChange={(checked) =>
                  setRows((current) =>
                    current.map((item) =>
                      item.id === row.id ? { ...item, prioritySupport: checked } : item
                    )
                  )
                }
              />
            </div>

            <p className="mt-3 text-xs text-muted-foreground">
              Valor atual: {formatCurrencyBRL(row.priceMonthlyCents)}
            </p>
            <Button
              className="mt-3"
              size="sm"
              disabled={loadingId === row.id}
              onClick={() => saveRow(row)}
            >
              {loadingId === row.id ? "Salvando..." : "Salvar plano"}
            </Button>
          </article>
        ))}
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

function Toggle({
  label,
  checked,
  onChange
}: {
  label: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <label className="inline-flex items-center gap-2">
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} />
      <span>{label}</span>
    </label>
  );
}
