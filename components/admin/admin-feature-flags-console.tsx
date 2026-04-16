"use client";

import { useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type FeatureFlagStore = {
  global: Record<string, boolean>;
  perUser: Record<string, Record<string, boolean>>;
  perCompany: Record<string, Record<string, boolean>>;
  updatedAt: string;
};

type Scope = "GLOBAL" | "USER" | "COMPANY";

export function AdminFeatureFlagsConsole({ initialStore }: { initialStore: FeatureFlagStore }) {
  const [store, setStore] = useState(initialStore);
  const [scope, setScope] = useState<Scope>("GLOBAL");
  const [scopeKey, setScopeKey] = useState("");
  const [flag, setFlag] = useState("");
  const [enabled, setEnabled] = useState(true);
  const [message, setMessage] = useState<string | null>(null);
  const [messageTone, setMessageTone] = useState<"success" | "error">("success");
  const [isSaving, setIsSaving] = useState(false);

  const globalFlags = useMemo(() => Object.entries(store.global).sort(), [store.global]);
  const userFlags = useMemo(() => Object.entries(store.perUser).sort(), [store.perUser]);
  const companyFlags = useMemo(() => Object.entries(store.perCompany).sort(), [store.perCompany]);

  function feedback(tone: "success" | "error", text: string) {
    setMessageTone(tone);
    setMessage(text);
  }

  async function mutate(payload: Record<string, unknown>) {
    setIsSaving(true);
    setMessage(null);
    try {
      const response = await fetch("/api/admin/feature-flags", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify(payload)
      });
      const body = (await response.json().catch(() => null)) as
        | { error?: string; store?: FeatureFlagStore }
        | null;

      if (!response.ok || !body?.store) {
        feedback("error", body?.error ?? "Falha ao persistir feature flag.");
        return null;
      }

      setStore(body.store);
      feedback("success", "Feature flags atualizadas.");
      return body.store;
    } catch {
      feedback("error", "Falha de comunicação.");
      return null;
    } finally {
      setIsSaving(false);
    }
  }

  async function createOrUpdateFlag() {
    const normalizedFlag = flag.trim();
    if (!normalizedFlag) {
      feedback("error", "Informe o nome da feature flag.");
      return;
    }
    if (scope !== "GLOBAL" && scopeKey.trim().length === 0) {
      feedback("error", "Informe o alvo (usuário ou CNPJ).");
      return;
    }

    const result = await mutate({
      action: "UPSERT",
      scope,
      scopeKey: scope === "GLOBAL" ? "" : scopeKey.trim(),
      flag: normalizedFlag,
      enabled
    });
    if (result) {
      setFlag("");
      if (scope === "GLOBAL") {
        setScopeKey("");
      }
    }
  }

  async function removeFlag(input: { scope: Scope; scopeKey?: string; flag: string }) {
    await mutate({
      action: "REMOVE",
      scope: input.scope,
      scopeKey: input.scopeKey ?? "",
      flag: input.flag
    });
  }

  return (
    <div className="space-y-5">
      <div className="rounded-[24px] border border-[#D7DEEA] bg-white p-5">
        <p className="panel-label">Governança de release</p>
        <h2 className="mt-2 text-xl font-semibold text-slate-950">Feature flags</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Ative/desative funcionalidades por escopo global, por usuário ou por empresa.
        </p>

        <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-5">
          <select
            value={scope}
            onChange={(event) => setScope(event.target.value as Scope)}
            className="h-12 rounded-[20px] border border-input/90 bg-white/90 px-4 text-sm"
          >
            <option value="GLOBAL">Global</option>
            <option value="USER">Por usuário</option>
            <option value="COMPANY">Por empresa (CNPJ)</option>
          </select>
          <Input
            value={scopeKey}
            onChange={(event) => setScopeKey(event.target.value)}
            placeholder={scope === "USER" ? "ID do usuário" : scope === "COMPANY" ? "CNPJ" : "Não aplicável"}
            disabled={scope === "GLOBAL"}
          />
          <Input value={flag} onChange={(event) => setFlag(event.target.value)} placeholder="Nome da flag" />
          <select
            value={enabled ? "true" : "false"}
            onChange={(event) => setEnabled(event.target.value === "true")}
            className="h-12 rounded-[20px] border border-input/90 bg-white/90 px-4 text-sm"
          >
            <option value="true">Habilitada</option>
            <option value="false">Desabilitada</option>
          </select>
          <Button onClick={createOrUpdateFlag} disabled={isSaving}>
            {isSaving ? "Salvando..." : "Salvar flag"}
          </Button>
        </div>

        {message ? (
          <div
            className={
              messageTone === "success"
                ? "mt-3 rounded-xl border border-emerald-300/70 bg-emerald-50 px-3 py-2 text-sm text-emerald-700"
                : "mt-3 rounded-xl border border-rose-300/70 bg-rose-50 px-3 py-2 text-sm text-rose-700"
            }
          >
            {message}
          </div>
        ) : null}
      </div>

      <FlagsBlock
        title="Globais"
        subtitle="Aplicam para todos os clientes"
        rows={globalFlags.map(([flagName, value]) => ({
          key: flagName,
          target: "GLOBAL",
          value
        }))}
        onRemove={(entry) => removeFlag({ scope: "GLOBAL", flag: entry.key })}
      />

      <ScopedFlagsBlock
        title="Por usuário"
        subtitle="Sobrescritas por ID de usuário"
        rows={userFlags}
        onRemove={(scopeKeyValue, flagName) =>
          removeFlag({
            scope: "USER",
            scopeKey: scopeKeyValue,
            flag: flagName
          })
        }
      />

      <ScopedFlagsBlock
        title="Por empresa"
        subtitle="Sobrescritas por CNPJ"
        rows={companyFlags}
        onRemove={(scopeKeyValue, flagName) =>
          removeFlag({
            scope: "COMPANY",
            scopeKey: scopeKeyValue,
            flag: flagName
          })
        }
      />
    </div>
  );
}

function FlagsBlock({
  title,
  subtitle,
  rows,
  onRemove
}: {
  title: string;
  subtitle: string;
  rows: Array<{ key: string; target: string; value: boolean }>;
  onRemove: (entry: { key: string }) => void;
}) {
  return (
    <div className="rounded-[24px] border border-[#D7DEEA] bg-white p-5">
      <h3 className="text-lg font-semibold text-slate-950">{title}</h3>
      <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>
      <div className="mt-3 space-y-2">
        {rows.length === 0 ? (
          <p className="rounded-xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] px-3 py-3 text-sm text-muted-foreground">
            Sem flags neste escopo.
          </p>
        ) : (
          rows.map((entry) => (
            <div key={`${entry.target}-${entry.key}`} className="flex items-center justify-between rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2">
              <div>
                <p className="text-sm font-semibold text-slate-900">{entry.key}</p>
                <p className="text-xs text-muted-foreground">{entry.value ? "Habilitada" : "Desabilitada"}</p>
              </div>
              <Button size="sm" variant="outline" onClick={() => onRemove(entry)}>
                Remover
              </Button>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

function ScopedFlagsBlock({
  title,
  subtitle,
  rows,
  onRemove
}: {
  title: string;
  subtitle: string;
  rows: Array<[string, Record<string, boolean>]>;
  onRemove: (scopeKey: string, flagName: string) => void;
}) {
  return (
    <div className="rounded-[24px] border border-[#D7DEEA] bg-white p-5">
      <h3 className="text-lg font-semibold text-slate-950">{title}</h3>
      <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>
      <div className="mt-3 space-y-3">
        {rows.length === 0 ? (
          <p className="rounded-xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] px-3 py-3 text-sm text-muted-foreground">
            Sem flags neste escopo.
          </p>
        ) : (
          rows.map(([scopeKey, map]) => (
            <div key={scopeKey} className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3">
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#64748B]">{scopeKey}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {Object.entries(map).map(([flagName, enabled]) => (
                  <div key={`${scopeKey}-${flagName}`} className="inline-flex items-center gap-2 rounded-full border border-[#CBD5E1] bg-white px-3 py-1 text-xs text-slate-700">
                    <span>{flagName}</span>
                    <span className={enabled ? "font-semibold text-emerald-700" : "font-semibold text-rose-700"}>
                      {enabled ? "ON" : "OFF"}
                    </span>
                    <button
                      type="button"
                      onClick={() => onRemove(scopeKey, flagName)}
                      className="text-[#64748B] hover:text-rose-600"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
