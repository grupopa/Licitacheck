"use client";

import Link from "next/link";
import type { Route } from "next";
import { useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AdminMetricCard } from "@/components/workspace/ops-components";
import { formatDateTime } from "@/lib/format";
import type { RuntimeAiProvider } from "@/server/services/ai/ai-provider-config";

type RuntimeProvider = RuntimeAiProvider;

type AiReportRow = {
  id: string;
  analysisId: string;
  analysisKind: "COMPETITOR_REVIEW" | "OPPORTUNITY_SCOUT";
  caseName: string;
  agency: string;
  status: "DRAFT" | "READY";
  userName: string;
  userEmail: string;
  updatedAt: string;
};

type AiOrchestrationOverview = {
  reportGenerated: number;
  reportFailures: number;
  reportCacheHits: number;
  assistantMessages: number;
  chatMessages: number;
};

type QualityOverview = {
  totalWithQuality: number;
  blockedReports: number;
  criticalDivergences: number;
  missingCriticalFields: number;
  blockedRatePercent: number;
};

export function AdminAiOperationsConsole({
  initialProvider,
  providerConfigured,
  initialReports,
  orchestration,
  qualityOverview
}: {
  initialProvider: RuntimeProvider;
  providerConfigured: Record<RuntimeProvider, boolean>;
  initialReports: AiReportRow[];
  orchestration: AiOrchestrationOverview;
  qualityOverview: QualityOverview;
}) {
  const [provider, setProvider] = useState<RuntimeProvider>(initialProvider);
  const [providerStatus, setProviderStatus] = useState(providerConfigured);
  const [reports, setReports] = useState(initialReports);
  const [query, setQuery] = useState("");
  const [savingProvider, setSavingProvider] = useState(false);
  const [loadingAnalysisId, setLoadingAnalysisId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [messageTone, setMessageTone] = useState<"success" | "error">("success");

  const filteredReports = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    if (!normalized) {
      return reports;
    }

    return reports.filter((report) => {
      return (
        report.caseName.toLowerCase().includes(normalized) ||
        report.agency.toLowerCase().includes(normalized) ||
        report.userName.toLowerCase().includes(normalized) ||
        report.userEmail.toLowerCase().includes(normalized)
      );
    });
  }, [query, reports]);

  function feedback(tone: "success" | "error", text: string) {
    setMessageTone(tone);
    setMessage(text);
  }

  async function saveProvider() {
    setSavingProvider(true);
    setMessage(null);
    try {
      const response = await fetch("/api/admin/ai/runtime", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          provider
        })
      });
      const payload = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) {
        feedback("error", payload?.error ?? "Falha ao atualizar provedor de IA.");
        return;
      }

      feedback("success", "Provedor de IA atualizado.");
    } catch {
      feedback("error", "Falha de comunicação ao atualizar provedor.");
    } finally {
      setSavingProvider(false);
    }
  }

  async function refreshProviderSnapshot() {
    setMessage(null);
    try {
      const response = await fetch("/api/admin/ai/runtime", {
        cache: "no-store"
      });
      const payload = (await response.json().catch(() => null)) as
        | {
            error?: string;
            snapshot?: {
              runtimeProvider: RuntimeProvider;
              providerConfigured: Record<RuntimeProvider, boolean>;
            };
          }
        | null;
      if (!response.ok || !payload?.snapshot) {
        feedback("error", payload?.error ?? "Falha ao validar status de IA.");
        return;
      }

      setProvider(payload.snapshot.runtimeProvider);
      setProviderStatus(payload.snapshot.providerConfigured);
      feedback("success", "Status de integração de IA atualizado.");
    } catch {
      feedback("error", "Falha de comunicação ao validar integrações de IA.");
    }
  }

  async function rerunAnalysis(analysisId: string) {
    setLoadingAnalysisId(analysisId);
    setMessage(null);
    try {
      const response = await fetch(`/api/admin/analyses/${analysisId}/rerun`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        }
      });
      const payload = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) {
        feedback("error", payload?.error ?? "Falha ao reprocessar análise.");
        return;
      }

      setReports((current) =>
        current.map((row) =>
          row.analysisId === analysisId ? { ...row, updatedAt: new Date().toISOString() } : row
        )
      );
      feedback("success", "Reprocessamento iniciado com sucesso.");
    } catch {
      feedback("error", "Falha de comunicação ao reprocessar análise.");
    } finally {
      setLoadingAnalysisId(null);
    }
  }

  return (
    <div className="admin-page">
      <div className="grid gap-4 md:grid-cols-5 xl:grid-cols-10">
        <AdminMetricCard label="Análises recentes" value={String(reports.length)} />
        <AdminMetricCard label="Geração IA" value={String(orchestration.reportGenerated)} />
        <AdminMetricCard label="Falhas IA" value={String(orchestration.reportFailures)} />
        <AdminMetricCard label="Cache hit IA" value={String(orchestration.reportCacheHits)} />
        <AdminMetricCard
          label="Mensagens IA"
          value={String(orchestration.assistantMessages + orchestration.chatMessages)}
        />
        <AdminMetricCard
          label="Gate avaliado"
          value={String(qualityOverview.totalWithQuality)}
        />
        <AdminMetricCard label="Bloqueados" value={String(qualityOverview.blockedReports)} />
        <AdminMetricCard
          label="Taxa bloqueio"
          value={`${qualityOverview.blockedRatePercent.toFixed(1)}%`}
        />
        <AdminMetricCard
          label="Divergências críticas"
          value={String(qualityOverview.criticalDivergences)}
        />
        <AdminMetricCard
          label="Campos críticos pendentes"
          value={String(qualityOverview.missingCriticalFields)}
        />
      </div>

      <div className="admin-panel">
        <p className="panel-label">Roteamento de IA</p>
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <label className="space-y-1">
            <span className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
              Provedor ativo
            </span>
            <select
              className="h-10 min-w-[260px] rounded-xl border border-input/90 bg-background px-3 text-sm"
              value={provider}
              onChange={(event) => setProvider(event.target.value as RuntimeProvider)}
            >
              <option value="openai">OpenRouter/OpenAI-compatible</option>
              <option value="deepseek">DeepSeek</option>
              <option value="groq">Groq</option>
              <option value="gemini">Gemini</option>
              <option value="ollama">Ollama</option>
            </select>
          </label>
          <Button disabled={savingProvider} onClick={saveProvider}>
            {savingProvider ? "Salvando..." : "Salvar provedor"}
          </Button>
          <Button variant="outline" onClick={refreshProviderSnapshot}>
            Validar integração
          </Button>
        </div>
        <p className="mt-2 text-xs text-muted-foreground">
          OpenRouter/OpenAI e DeepSeek usam modo OpenAI-compatible. Groq, Gemini e Ollama dependem das credenciais e base
          URL do ambiente para ficarem disponíveis em produção.
        </p>

        <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <ProviderTag label="OpenRouter/OpenAI" ready={providerStatus.openai} />
          <ProviderTag label="DeepSeek" ready={providerStatus.deepseek} />
          <ProviderTag label="Groq" ready={providerStatus.groq} />
          <ProviderTag label="Gemini" ready={providerStatus.gemini} />
          <ProviderTag label="Ollama" ready={providerStatus.ollama} />
        </div>
      </div>

      <div className="space-y-3">
        <Input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Buscar por caso, órgão ou cliente"
        />

        <div className="overflow-hidden rounded-2xl border border-border/80 bg-background shadow-sm">
          <table className="w-full border-collapse">
            <thead className="bg-muted/90">
              <tr className="text-left text-xs uppercase tracking-[0.14em] text-muted-foreground">
                <th className="px-4 py-3">Caso</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Cliente</th>
                <th className="px-4 py-3">Atualizado</th>
                <th className="px-4 py-3">Ações</th>
              </tr>
            </thead>
            <tbody>
              {filteredReports.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-6 text-center text-sm text-muted-foreground">
                    Nenhuma análise encontrada.
                  </td>
                </tr>
              ) : (
                filteredReports.map((report) => {
                  const detailPath: Route =
                    report.analysisKind === "OPPORTUNITY_SCOUT"
                      ? (`/opportunities/${report.analysisId}` as Route)
                      : (`/analyses/${report.analysisId}` as Route);
                  return (
                    <tr key={report.id} className="border-t border-border">
                      <td className="px-4 py-3">
                        <p className="text-sm font-semibold text-card-foreground">{report.caseName}</p>
                        <p className="text-xs text-muted-foreground">{report.agency}</p>
                      </td>
                      <td className="px-4 py-3 text-sm text-muted-foreground">{report.status}</td>
                      <td className="px-4 py-3">
                        <p className="text-sm text-card-foreground">{report.userName}</p>
                        <p className="text-xs text-muted-foreground">{report.userEmail}</p>
                      </td>
                      <td className="px-4 py-3 text-sm text-muted-foreground">
                        {formatDateTime(report.updatedAt)}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-2">
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={loadingAnalysisId === report.analysisId}
                            onClick={() => rerunAnalysis(report.analysisId)}
                          >
                            {loadingAnalysisId === report.analysisId ? "Executando..." : "Reprocessar"}
                          </Button>
                          <Button asChild size="sm" variant="ghost">
                            <Link href={detailPath}>Abrir</Link>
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

function ProviderTag({ label, ready }: { label: string; ready: boolean }) {
  return (
    <p
      className={
        ready
          ? "rounded-xl border border-emerald-300/70 bg-emerald-50 px-3 py-2 text-sm font-medium text-emerald-700"
          : "rounded-xl border border-rose-300/70 bg-rose-50 px-3 py-2 text-sm font-medium text-rose-700"
      }
    >
      {label}: {ready ? "configurado" : "pendente"}
    </p>
  );
}
