"use client";

import { useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatCompanyIdentifier, formatDateTime } from "@/lib/format";

type CompanyRow = {
  id: string;
  cnpj: string;
  companyName: string | null;
  tradeName: string | null;
  primaryCnaeCode: string | null;
  primaryCnaeDescription: string | null;
  secondaryCnaeCodes: string[];
  secondaryCnaeDescriptions: string[];
  keywordHints: string[];
  user: {
    id: string;
    name: string;
    email: string;
  };
  updatedAt: string;
};

function toMultiline(values: string[]) {
  return values.join("\n");
}

function fromMultiline(value: string) {
  return value
    .split(/\n|,/g)
    .map((item) => item.trim())
    .filter(Boolean);
}

export function AdminCompaniesManager({ initialCompanies }: { initialCompanies: CompanyRow[] }) {
  const [rows, setRows] = useState(initialCompanies);
  const [query, setQuery] = useState("");
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [messageTone, setMessageTone] = useState<"success" | "error">("success");
  const [draftById, setDraftById] = useState<
    Record<
      string,
      {
        companyName: string;
        tradeName: string;
        primaryCnaeCode: string;
        primaryCnaeDescription: string;
        secondaryCnaeCodes: string;
        secondaryCnaeDescriptions: string;
        keywordHints: string;
      }
    >
  >(() =>
    Object.fromEntries(
      initialCompanies.map((row) => [
        row.id,
        {
          companyName: row.companyName ?? "",
          tradeName: row.tradeName ?? "",
          primaryCnaeCode: row.primaryCnaeCode ?? "",
          primaryCnaeDescription: row.primaryCnaeDescription ?? "",
          secondaryCnaeCodes: toMultiline(row.secondaryCnaeCodes),
          secondaryCnaeDescriptions: toMultiline(row.secondaryCnaeDescriptions),
          keywordHints: toMultiline(row.keywordHints)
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
        row.cnpj.includes(normalized) ||
        (row.companyName ?? "").toLowerCase().includes(normalized) ||
        row.user.name.toLowerCase().includes(normalized) ||
        row.user.email.toLowerCase().includes(normalized)
      );
    });
  }, [query, rows]);

  function feedback(tone: "success" | "error", text: string) {
    setMessageTone(tone);
    setMessage(text);
  }

  async function saveCompany(id: string) {
    const draft = draftById[id];
    if (!draft) {
      feedback("error", "Rascunho não encontrado.");
      return;
    }

    setLoadingId(id);
    setMessage(null);
    try {
      const response = await fetch(`/api/admin/companies/${id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          companyName: draft.companyName,
          tradeName: draft.tradeName,
          primaryCnaeCode: draft.primaryCnaeCode,
          primaryCnaeDescription: draft.primaryCnaeDescription,
          secondaryCnaeCodes: fromMultiline(draft.secondaryCnaeCodes),
          secondaryCnaeDescriptions: fromMultiline(draft.secondaryCnaeDescriptions),
          keywordHints: fromMultiline(draft.keywordHints)
        })
      });

      const payload = (await response.json().catch(() => null)) as
        | {
            error?: string;
            profile?: {
              id: string;
              companyName: string | null;
              tradeName: string | null;
              primaryCnaeCode: string | null;
              primaryCnaeDescription: string | null;
              secondaryCnaeCodes: string[];
              secondaryCnaeDescriptions: string[];
              keywordHints: string[];
              updatedAt: string;
            };
          }
        | null;

      if (!response.ok || !payload?.profile) {
        feedback("error", payload?.error ?? "Falha ao atualizar empresa.");
        return;
      }
      const profile = payload.profile;

      setRows((current) =>
        current.map((row) =>
          row.id === id
            ? {
                ...row,
                companyName: profile.companyName,
                tradeName: profile.tradeName,
                primaryCnaeCode: profile.primaryCnaeCode,
                primaryCnaeDescription: profile.primaryCnaeDescription,
                secondaryCnaeCodes: profile.secondaryCnaeCodes,
                secondaryCnaeDescriptions: profile.secondaryCnaeDescriptions,
                keywordHints: profile.keywordHints,
                updatedAt: profile.updatedAt
              }
            : row
        )
      );

      feedback("success", "Empresa atualizada.");
    } catch {
      feedback("error", "Falha de comunicação ao atualizar empresa.");
    } finally {
      setLoadingId(null);
    }
  }

  return (
    <div className="space-y-4">
      <Input
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Buscar por CNPJ, empresa, responsável ou e-mail"
      />

      <div className="space-y-3">
        {filteredRows.length === 0 ? (
          <p className="rounded-xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] px-4 py-4 text-sm text-muted-foreground">
            Nenhuma empresa encontrada.
          </p>
        ) : (
          filteredRows.map((row) => {
            const draft = draftById[row.id];
            return (
              <article key={row.id} className="rounded-[20px] border border-[#D7DEEA] bg-white p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">
                      {row.companyName || row.tradeName || "Sem nome cadastrado"}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {formatCompanyIdentifier(row.cnpj)} · Responsável {row.user.name}
                    </p>
                  </div>
                  <p className="text-xs text-muted-foreground">{formatDateTime(row.updatedAt)}</p>
                </div>

                <div className="mt-3 grid gap-3 md:grid-cols-2">
                  <Field label="Razão social">
                    <Input
                      className="h-9 rounded-xl"
                      value={draft?.companyName ?? ""}
                      onChange={(event) =>
                        setDraftById((current) => ({
                          ...current,
                          [row.id]: { ...current[row.id], companyName: event.target.value }
                        }))
                      }
                    />
                  </Field>
                  <Field label="Nome fantasia">
                    <Input
                      className="h-9 rounded-xl"
                      value={draft?.tradeName ?? ""}
                      onChange={(event) =>
                        setDraftById((current) => ({
                          ...current,
                          [row.id]: { ...current[row.id], tradeName: event.target.value }
                        }))
                      }
                    />
                  </Field>
                  <Field label="CNAE principal (código)">
                    <Input
                      className="h-9 rounded-xl"
                      value={draft?.primaryCnaeCode ?? ""}
                      onChange={(event) =>
                        setDraftById((current) => ({
                          ...current,
                          [row.id]: { ...current[row.id], primaryCnaeCode: event.target.value }
                        }))
                      }
                    />
                  </Field>
                  <Field label="CNAE principal (descrição)">
                    <Input
                      className="h-9 rounded-xl"
                      value={draft?.primaryCnaeDescription ?? ""}
                      onChange={(event) =>
                        setDraftById((current) => ({
                          ...current,
                          [row.id]: { ...current[row.id], primaryCnaeDescription: event.target.value }
                        }))
                      }
                    />
                  </Field>
                </div>

                <div className="mt-3 grid gap-3 md:grid-cols-3">
                  <TextAreaField
                    label="CNAEs secundários (códigos)"
                    value={draft?.secondaryCnaeCodes ?? ""}
                    onChange={(value) =>
                      setDraftById((current) => ({
                        ...current,
                        [row.id]: { ...current[row.id], secondaryCnaeCodes: value }
                      }))
                    }
                  />
                  <TextAreaField
                    label="CNAEs secundários (descrições)"
                    value={draft?.secondaryCnaeDescriptions ?? ""}
                    onChange={(value) =>
                      setDraftById((current) => ({
                        ...current,
                        [row.id]: { ...current[row.id], secondaryCnaeDescriptions: value }
                      }))
                    }
                  />
                  <TextAreaField
                    label="Palavras-chave"
                    value={draft?.keywordHints ?? ""}
                    onChange={(value) =>
                      setDraftById((current) => ({
                        ...current,
                        [row.id]: { ...current[row.id], keywordHints: value }
                      }))
                    }
                  />
                </div>

                <Button
                  className="mt-3"
                  size="sm"
                  disabled={loadingId === row.id}
                  onClick={() => saveCompany(row.id)}
                >
                  {loadingId === row.id ? "Salvando..." : "Salvar empresa"}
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

function TextAreaField({
  label,
  value,
  onChange
}: {
  label: string;
  value: string;
  onChange: (nextValue: string) => void;
}) {
  return (
    <label className="space-y-1">
      <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#94A3B8]">{label}</span>
      <textarea
        className="min-h-[110px] w-full rounded-xl border border-input/90 bg-white/90 px-3 py-2 text-sm"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}
