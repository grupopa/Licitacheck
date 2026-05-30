"use client";

import { useState } from "react";
import { AlertTriangle, CheckCircle, Download, Loader2, Plus, Search, ShieldAlert, Trash2, XCircle } from "lucide-react";

type CnpjEntry = {
  cnpj: string;
  razaoSocial: string;
};

type BatchResultItem = {
  cnpj: string;
  cnpjFormatted: string;
  razaoSocial: string | null;
  tcu: { source: string; status: string; summary: string; findings: string[] } | null;
  ceis: { status: string; sanctions: Array<{ orgaoSancionador: string; tipoSancao: string; dataInicio: string; dataFim: string | null }> } | null;
  cnep: { status: string; punishments: Array<{ orgaoSancionador: string; tipoPunição: string; dataInicio: string; dataFim: string | null }> } | null;
  overallStatus: "CLEAR" | "ALERT" | "NOT_FOUND" | "ERROR";
  checkedAt: string;
};

type BatchResult = {
  items: BatchResultItem[];
  summary: { total: number; clear: number; alert: number; notFound: number; error: number };
  generatedAt: string;
};

const STATUS_CONFIG = {
  CLEAR: { icon: CheckCircle, label: "Regular", color: "text-emerald-600", bg: "bg-emerald-50 dark:bg-emerald-950/30" },
  ALERT: { icon: ShieldAlert, label: "Restrição", color: "text-red-600", bg: "bg-red-50 dark:bg-red-950/30" },
  NOT_FOUND: { icon: XCircle, label: "Não encontrado", color: "text-gray-500", bg: "bg-gray-50 dark:bg-gray-800" },
  ERROR: { icon: AlertTriangle, label: "Erro", color: "text-amber-600", bg: "bg-amber-50 dark:bg-amber-950/30" }
} as const;

function formatCnpjInput(value: string): string {
  const digits = value.replace(/\D/g, "").slice(0, 14);
  if (digits.length <= 2) return digits;
  if (digits.length <= 5) return `${digits.slice(0, 2)}.${digits.slice(2)}`;
  if (digits.length <= 8) return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5)}`;
  if (digits.length <= 12) return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5, 8)}/${digits.slice(8)}`;
  return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5, 8)}/${digits.slice(8, 12)}-${digits.slice(12)}`;
}

export function TcuBatchPanel() {
  const [entries, setEntries] = useState<CnpjEntry[]>([{ cnpj: "", razaoSocial: "" }]);
  const [result, setResult] = useState<BatchResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function addEntry() {
    if (entries.length >= 50) return;
    setEntries([...entries, { cnpj: "", razaoSocial: "" }]);
  }

  function removeEntry(index: number) {
    if (entries.length <= 1) return;
    setEntries(entries.filter((_, i) => i !== index));
  }

  function updateEntry(index: number, field: keyof CnpjEntry, value: string) {
    const updated = [...entries];
    updated[index] = { ...updated[index], [field]: field === "cnpj" ? formatCnpjInput(value) : value };
    setEntries(updated);
  }

  async function runBatch() {
    const validEntries = entries.filter((e) => e.cnpj.replace(/\D/g, "").length >= 11);
    if (validEntries.length === 0) {
      setError("Informe ao menos 1 CNPJ válido.");
      return;
    }

    setLoading(true);
    setError(null);
    setResult(null);

    try {
      const response = await fetch("/api/tools/tcu-batch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cnpjs: validEntries.map((e) => ({
            cnpj: e.cnpj,
            razaoSocial: e.razaoSocial || null
          }))
        })
      });

      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.message || `Erro ${response.status}`);
      }

      const data = await response.json();
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao consultar certidões");
    } finally {
      setLoading(false);
    }
  }

  function exportCsv() {
    if (!result) return;

    const headers = ["CNPJ", "Razão Social", "Status Geral", "TCU", "CEIS", "CNEP", "Consultado em"];
    const rows = result.items.map((item) => [
      item.cnpjFormatted,
      item.razaoSocial || "",
      item.overallStatus,
      item.tcu?.status || "N/A",
      item.ceis?.status || "N/A",
      item.cnep?.status || "N/A",
      new Date(item.checkedAt).toLocaleString("pt-BR")
    ]);

    const csv = [headers.join(";"), ...rows.map((r) => r.join(";"))].join("\n");
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `certidoes-tcu-batch-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      {/* Formulário de entrada */}
      <div className="rounded-lg border border-gray-200 dark:border-gray-700 p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-medium text-gray-900 dark:text-gray-100">
            CNPJs para consulta ({entries.length}/50)
          </h3>
          <button
            onClick={addEntry}
            disabled={entries.length >= 50}
            className="flex items-center gap-1 px-2 py-1 text-xs font-medium rounded-md bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700 disabled:opacity-50 transition-colors"
          >
            <Plus className="h-3 w-3" /> Adicionar
          </button>
        </div>

        <div className="space-y-2 max-h-[400px] overflow-y-auto">
          {entries.map((entry, index) => (
            <div key={index} className="flex items-center gap-2">
              <input
                type="text"
                placeholder="00.000.000/0000-00"
                value={entry.cnpj}
                onChange={(e) => updateEntry(index, "cnpj", e.target.value)}
                className="flex-1 min-w-[180px] px-3 py-1.5 text-sm rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100 placeholder:text-gray-400"
              />
              <input
                type="text"
                placeholder="Razão Social (opcional)"
                value={entry.razaoSocial}
                onChange={(e) => updateEntry(index, "razaoSocial", e.target.value)}
                className="flex-[2] px-3 py-1.5 text-sm rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100 placeholder:text-gray-400"
              />
              <button
                onClick={() => removeEntry(index)}
                disabled={entries.length <= 1}
                className="p-1.5 text-gray-400 hover:text-red-500 disabled:opacity-30 transition-colors"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>

        <div className="flex items-center justify-between pt-2">
          {error && <p className="text-xs text-red-500">{error}</p>}
          <button
            onClick={runBatch}
            disabled={loading}
            className="ml-auto flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-md bg-indigo-600 text-foreground hover:bg-indigo-700 disabled:opacity-50 transition-colors"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
            {loading ? "Consultando..." : "Consultar em Massa"}
          </button>
        </div>
      </div>

      {/* Resultados */}
      {result && (
        <div className="space-y-4">
          {/* Resumo */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-lg border border-gray-200 dark:border-gray-700 p-3 text-center">
              <p className="text-2xl font-bold text-gray-900 dark:text-gray-100">{result.summary.total}</p>
              <p className="text-xs text-gray-500">Total</p>
            </div>
            <div className="rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 p-3 text-center">
              <p className="text-2xl font-bold text-emerald-700 dark:text-emerald-300">{result.summary.clear}</p>
              <p className="text-xs text-emerald-600">Regulares</p>
            </div>
            <div className="rounded-lg border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/30 p-3 text-center">
              <p className="text-2xl font-bold text-red-700 dark:text-red-300">{result.summary.alert}</p>
              <p className="text-xs text-red-600">Com Restrição</p>
            </div>
            <div className="rounded-lg border border-gray-200 dark:border-gray-700 p-3 text-center">
              <p className="text-2xl font-bold text-gray-500">{result.summary.notFound + result.summary.error}</p>
              <p className="text-xs text-gray-500">Não encontrados</p>
            </div>
          </div>

          {/* Botão exportar */}
          <div className="flex justify-end">
            <button
              onClick={exportCsv}
              className="flex items-center gap-2 px-3 py-1.5 text-xs font-medium rounded-md border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
            >
              <Download className="h-3.5 w-3.5" /> Exportar CSV
            </button>
          </div>

          {/* Lista de resultados */}
          <div className="space-y-2">
            {result.items.map((item, index) => {
              const config = STATUS_CONFIG[item.overallStatus];
              const Icon = config.icon;

              return (
                <div key={index} className={`rounded-lg border border-gray-200 dark:border-gray-700 p-3 ${config.bg}`}>
                  <div className="flex items-start justify-between">
                    <div className="flex items-center gap-2">
                      <Icon className={`h-5 w-5 ${config.color}`} />
                      <div>
                        <p className="text-sm font-medium text-gray-900 dark:text-gray-100">
                          {item.cnpjFormatted}
                          {item.razaoSocial && <span className="ml-2 text-gray-500 font-normal">— {item.razaoSocial}</span>}
                        </p>
                        <p className={`text-xs font-medium ${config.color}`}>{config.label}</p>
                      </div>
                    </div>
                    <span className="text-xs text-gray-400">{new Date(item.checkedAt).toLocaleTimeString("pt-BR")}</span>
                  </div>

                  {/* Detalhes TCU */}
                  {item.tcu && (
                    <p className="mt-2 text-xs text-gray-600 dark:text-gray-400">{item.tcu.summary}</p>
                  )}

                  {/* Sanções CEIS */}
                  {item.ceis?.status === "SANCTIONED" && item.ceis.sanctions.length > 0 && (
                    <div className="mt-2 space-y-1">
                      <p className="text-xs font-medium text-red-600">CEIS — Sanções encontradas:</p>
                      {item.ceis.sanctions.slice(0, 3).map((s, i) => (
                        <p key={i} className="text-xs text-gray-600 dark:text-gray-400 pl-3">
                          • {s.tipoSancao} — {s.orgaoSancionador} ({s.dataInicio}{s.dataFim ? ` a ${s.dataFim}` : ""})
                        </p>
                      ))}
                    </div>
                  )}

                  {/* Punições CNEP */}
                  {item.cnep?.status === "PUNISHED" && item.cnep.punishments.length > 0 && (
                    <div className="mt-2 space-y-1">
                      <p className="text-xs font-medium text-red-600">CNEP — Punições encontradas:</p>
                      {item.cnep.punishments.slice(0, 3).map((p, i) => (
                        <p key={i} className="text-xs text-gray-600 dark:text-gray-400 pl-3">
                          • {p.tipoPunição} — {p.orgaoSancionador} ({p.dataInicio}{p.dataFim ? ` a ${p.dataFim}` : ""})
                        </p>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
