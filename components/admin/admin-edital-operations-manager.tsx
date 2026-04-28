"use client";

import Link from "next/link";
import type { Route } from "next";
import { useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatDateTime, formatOfficialSessionDateTime } from "@/lib/format";

type AnalysisStatus = "OPEN" | "PENDING_REVIEW" | "COMPLETED";
type OverallRisk = "LOW" | "MEDIUM" | "HIGH";
type PipelineStage =
  | "NOVA_OPORTUNIDADE"
  | "EM_TRIAGEM"
  | "EM_ANALISE"
  | "APROVADA"
  | "DESCARTADA"
  | "ACOMPANHAMENTO"
  | "GANHA";

type EditalRow = {
  id: string;
  kind: "COMPETITOR_REVIEW" | "OPPORTUNITY_SCOUT";
  caseName: string;
  agency: string;
  editalNumber: string;
  sessionDate: string;
  status: AnalysisStatus;
  overallRisk: OverallRisk;
  opportunityPipelineStage: PipelineStage | null;
  user: {
    id: string;
    name: string;
    email: string;
  };
  updatedAt: string;
};

type Draft = {
  status: AnalysisStatus;
  overallRisk: OverallRisk;
  opportunityPipelineStage: PipelineStage | "";
};

export function AdminEditalOperationsManager({ initialRows }: { initialRows: EditalRow[] }) {
  const [rows, setRows] = useState(initialRows);
  const [query, setQuery] = useState("");
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [messageTone, setMessageTone] = useState<"success" | "error">("success");
  const [draftById, setDraftById] = useState<Record<string, Draft>>(() =>
    Object.fromEntries(
      initialRows.map((row) => [
        row.id,
        {
          status: row.status,
          overallRisk: row.overallRisk,
          opportunityPipelineStage: row.opportunityPipelineStage ?? ""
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
        row.caseName.toLowerCase().includes(normalized) ||
        row.agency.toLowerCase().includes(normalized) ||
        row.editalNumber.toLowerCase().includes(normalized) ||
        row.user.name.toLowerCase().includes(normalized) ||
        row.user.email.toLowerCase().includes(normalized)
      );
    });
  }, [query, rows]);

  function feedback(tone: "success" | "error", text: string) {
    setMessageTone(tone);
    setMessage(text);
  }

  async function saveRow(rowId: string) {
    const draft = draftById[rowId];
    if (!draft) {
      feedback("error", "Rascunho do edital não encontrado.");
      return;
    }

    setLoadingId(rowId);
    setMessage(null);
    try {
      const response = await fetch(`/api/admin/analyses/${rowId}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          status: draft.status,
          overallRisk: draft.overallRisk,
          opportunityPipelineStage: draft.opportunityPipelineStage || null
        })
      });
      const payload = (await response.json().catch(() => null)) as
        | {
            error?: string;
            analysis?: {
              id: string;
              status: AnalysisStatus;
              overallRisk: OverallRisk;
              opportunityPipelineStage: PipelineStage | null;
              updatedAt: string;
            };
          }
        | null;

      if (!response.ok || !payload?.analysis) {
        feedback("error", payload?.error ?? "Falha ao atualizar edital.");
        return;
      }
      const analysis = payload.analysis;

      setRows((current) =>
        current.map((row) =>
          row.id === rowId
            ? {
                ...row,
                status: analysis.status,
                overallRisk: analysis.overallRisk,
                opportunityPipelineStage: analysis.opportunityPipelineStage,
                updatedAt: analysis.updatedAt
              }
            : row
        )
      );
      feedback("success", "Edital atualizado.");
    } catch {
      feedback("error", "Falha de comunicação ao salvar edital.");
    } finally {
      setLoadingId(null);
    }
  }

  async function rerunRow(rowId: string) {
    setLoadingId(rowId);
    setMessage(null);
    try {
      const response = await fetch(`/api/admin/analyses/${rowId}/rerun`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        }
      });
      const payload = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) {
        feedback("error", payload?.error ?? "Falha ao reprocessar edital.");
        return;
      }

      setRows((current) =>
        current.map((row) => (row.id === rowId ? { ...row, updatedAt: new Date().toISOString() } : row))
      );
      feedback("success", "Reprocessamento iniciado.");
    } catch {
      feedback("error", "Falha de comunicação ao reprocessar edital.");
    } finally {
      setLoadingId(null);
    }
  }

  async function removeRow(rowId: string) {
    setLoadingId(rowId);
    setMessage(null);
    try {
      const response = await fetch(`/api/admin/analyses/${rowId}`, {
        method: "DELETE"
      });
      const payload = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) {
        feedback("error", payload?.error ?? "Falha ao excluir edital.");
        return;
      }

      setRows((current) => current.filter((row) => row.id !== rowId));
      feedback("success", "Edital excluído.");
    } catch {
      feedback("error", "Falha de comunicação ao excluir edital.");
    } finally {
      setLoadingId(null);
    }
  }

  return (
    <div className="space-y-4">
      <Input
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Buscar por caso, edital, órgão ou cliente"
      />

      <div className="overflow-hidden rounded-2xl border border-border/80 bg-card shadow-sm">
        <table className="w-full border-collapse">
          <thead className="bg-slate-50/90">
            <tr className="text-left text-xs uppercase tracking-[0.14em] text-[#64748B]">
              <th className="px-4 py-3">Caso</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Risco</th>
              <th className="px-4 py-3">Etapa</th>
              <th className="px-4 py-3">Responsável</th>
              <th className="px-4 py-3">Ações</th>
            </tr>
          </thead>
          <tbody>
            {filteredRows.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-sm text-muted-foreground">
                  Nenhum edital encontrado.
                </td>
              </tr>
            ) : (
              filteredRows.map((row) => {
                const draft = draftById[row.id] ?? {
                  status: row.status,
                  overallRisk: row.overallRisk,
                  opportunityPipelineStage: row.opportunityPipelineStage ?? ""
                };
                const detailPath =
                  row.kind === "OPPORTUNITY_SCOUT"
                    ? (`/opportunities/${row.id}` as Route)
                    : (`/analyses/${row.id}` as Route);

                return (
                  <tr key={row.id} className="border-t border-[#EEF2F7] align-top">
                    <td className="px-4 py-3">
                      <p className="text-sm font-semibold text-slate-900">{row.caseName}</p>
                      <p className="text-xs text-muted-foreground">{row.agency}</p>
                      <p className="text-xs text-muted-foreground">
                        Edital {row.editalNumber} · Sessão {formatOfficialSessionDateTime(row.sessionDate)}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <select
                        className="h-9 rounded-xl border border-input/90 bg-white px-2 text-sm"
                        value={draft.status}
                        onChange={(event) =>
                          setDraftById((current) => ({
                            ...current,
                            [row.id]: {
                              ...draft,
                              status: event.target.value as AnalysisStatus
                            }
                          }))
                        }
                      >
                        <option value="OPEN">Aberta</option>
                        <option value="PENDING_REVIEW">Em revisão</option>
                        <option value="COMPLETED">Concluída</option>
                      </select>
                    </td>
                    <td className="px-4 py-3">
                      <select
                        className="h-9 rounded-xl border border-input/90 bg-white px-2 text-sm"
                        value={draft.overallRisk}
                        onChange={(event) =>
                          setDraftById((current) => ({
                            ...current,
                            [row.id]: {
                              ...draft,
                              overallRisk: event.target.value as OverallRisk
                            }
                          }))
                        }
                      >
                        <option value="LOW">Baixo</option>
                        <option value="MEDIUM">Médio</option>
                        <option value="HIGH">Alto</option>
                      </select>
                    </td>
                    <td className="px-4 py-3">
                      <select
                        className="h-9 rounded-xl border border-input/90 bg-white px-2 text-sm"
                        value={draft.opportunityPipelineStage}
                        onChange={(event) =>
                          setDraftById((current) => ({
                            ...current,
                            [row.id]: {
                              ...draft,
                              opportunityPipelineStage: event.target.value as PipelineStage | ""
                            }
                          }))
                        }
                      >
                        <option value="">Sem etapa</option>
                        <option value="NOVA_OPORTUNIDADE">Nova licitacao</option>
                        <option value="EM_TRIAGEM">Em triagem</option>
                        <option value="EM_ANALISE">Em análise</option>
                        <option value="APROVADA">Aprovada</option>
                        <option value="DESCARTADA">Descartada</option>
                        <option value="ACOMPANHAMENTO">Acompanhamento</option>
                        <option value="GANHA">Ganha</option>
                      </select>
                    </td>
                    <td className="px-4 py-3">
                      <p className="text-sm text-slate-900">{row.user.name}</p>
                      <p className="text-xs text-muted-foreground">{row.user.email}</p>
                      <p className="text-xs text-muted-foreground">Atualizado: {formatDateTime(row.updatedAt)}</p>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-2">
                        <Button
                          size="sm"
                          disabled={loadingId === row.id}
                          onClick={() => saveRow(row.id)}
                        >
                          {loadingId === row.id ? "Salvando..." : "Salvar"}
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={loadingId === row.id}
                          onClick={() => rerunRow(row.id)}
                        >
                          Reprocessar
                        </Button>
                        <Button asChild size="sm" variant="ghost">
                          <Link href={detailPath}>Abrir</Link>
                        </Button>
                        <Button
                          size="sm"
                          variant="destructive"
                          disabled={loadingId === row.id}
                          onClick={() => removeRow(row.id)}
                        >
                          Excluir
                        </Button>
                      </div>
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
