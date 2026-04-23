"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";

type IntegrationSnapshot = {
  stripeEnabled: boolean;
  stripeKeyConfigured: boolean;
  groqConfigured: boolean;
  geminiConfigured: boolean;
  openaiConfigured: boolean;
  ollamaConfigured: boolean;
  monitoringEnabled: boolean;
  radarIndexTotalRows: number;
  radarIndexCaptured24h: number;
  radarIndexNormalizationCoverage: number;
  radarIndexNormalizationCoveragePercent: number;
  radarIndexSourceBreakdown: Array<{
    sourceKind: string;
    count: number;
  }>;
  webhooks: number;
  failedWebhooks: number;
};

export function AdminIntegrationsOperationsManager({
  initialSnapshot
}: {
  initialSnapshot: IntegrationSnapshot;
}) {
  const [snapshot, setSnapshot] = useState(initialSnapshot);
  const [runningAction, setRunningAction] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [messageTone, setMessageTone] = useState<"success" | "error">("success");

  function feedback(tone: "success" | "error", text: string) {
    setMessageTone(tone);
    setMessage(text);
  }

  async function refreshSnapshot() {
    setRunningAction("refresh");
    setMessage(null);
    try {
      const response = await fetch("/admin/integracoes", {
        method: "GET",
        cache: "no-store"
      });
      if (!response.ok) {
        feedback("error", "Não foi possível recarregar o snapshot agora.");
        return;
      }

      feedback("success", "Página recarregada com status atualizado.");
      window.location.reload();
    } catch {
      feedback("error", "Falha de comunicação ao recarregar integrações.");
    } finally {
      setRunningAction(null);
    }
  }

  async function runRadarSync() {
    setRunningAction("radar-sync");
    setMessage(null);
    try {
      const response = await fetch("/api/admin/radar/sync", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          force: true,
          reason: "admin-integrations-console"
        })
      });
      const payload = (await response.json().catch(() => null)) as
        | {
            error?: string;
            status?: {
              lastSyncAt?: string | null;
            };
          }
        | null;
      if (!response.ok) {
        feedback("error", payload?.error ?? "Falha ao executar sincronização do Radar.");
        return;
      }

      feedback("success", "Sincronização do Radar executada.");
    } catch {
      feedback("error", "Falha de comunicação ao sincronizar Radar.");
    } finally {
      setRunningAction(null);
    }
  }

  async function runDigest(dryRun: boolean) {
    setRunningAction(dryRun ? "digest-dry" : "digest-live");
    setMessage(null);
    try {
      const response = await fetch("/api/admin/radar/digest", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          job: "RADAR_DIGEST",
          dryRun,
          force: true
        })
      });
      const payload = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) {
        feedback("error", payload?.error ?? "Falha ao executar digest do Radar.");
        return;
      }

      feedback(
        "success",
        dryRun
          ? "Digest em modo teste executado."
          : "Digest real executado. Confira os logs de envio."
      );
    } catch {
      feedback("error", "Falha de comunicação ao executar digest.");
    } finally {
      setRunningAction(null);
    }
  }

  async function runDocumentValidityAlerts() {
    setRunningAction("doc-validity");
    setMessage(null);
    try {
      const response = await fetch("/api/admin/radar/digest", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          job: "DOCUMENT_VALIDITY_ALERTS",
          dryRun: false,
          force: true
        })
      });
      const payload = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) {
        feedback("error", payload?.error ?? "Falha ao executar alertas de validade documental.");
        return;
      }

      feedback("success", "Rotina de validade documental executada.");
    } catch {
      feedback("error", "Falha de comunicação ao executar rotina documental.");
    } finally {
      setRunningAction(null);
    }
  }

  return (
    <div className="admin-page">
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <MetricCard label="Stripe checkout" value={snapshot.stripeEnabled ? "Ativo" : "Inativo"} />
        <MetricCard label="Chaves Stripe" value={snapshot.stripeKeyConfigured ? "OK" : "Pendente"} />
        <MetricCard label="Monitoramento V2" value={snapshot.monitoringEnabled ? "Ativo" : "Inativo"} />
        <MetricCard label="Falhas webhook" value={`${snapshot.failedWebhooks}/${snapshot.webhooks}`} />
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <MetricCard label="Groq" value={snapshot.groqConfigured ? "Configurado" : "Sem chave"} />
        <MetricCard label="Gemini" value={snapshot.geminiConfigured ? "Configurado" : "Sem chave"} />
        <MetricCard
          label="OpenRouter/OpenAI"
          value={snapshot.openaiConfigured ? "Configurado" : "Sem chave"}
        />
        <MetricCard label="Ollama" value={snapshot.ollamaConfigured ? "Configurado" : "Sem URL"} />
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <MetricCard label="Indice ComprasGov" value={String(snapshot.radarIndexTotalRows)} />
        <MetricCard
          label="Captura 24h"
          value={String(snapshot.radarIndexCaptured24h)}
        />
        <MetricCard
          label="Cobertura normalizacao"
          value={`${snapshot.radarIndexNormalizationCoveragePercent.toFixed(1)}%`}
        />
        <MetricCard
          label="Rows normalizadas"
          value={String(snapshot.radarIndexNormalizationCoverage)}
        />
      </div>

      <div className="admin-panel">
        <p className="panel-label">Origem da ingestao ComprasGov</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {snapshot.radarIndexSourceBreakdown.length === 0 ? (
            <p className="text-sm text-muted-foreground">Sem dados de origem no indice.</p>
          ) : (
            snapshot.radarIndexSourceBreakdown.map((item) => (
              <span
                key={item.sourceKind}
                className="inline-flex rounded-full border border-[#D7DEEA] bg-[#F8FAFC] px-3 py-1 text-xs font-semibold text-[#334155]"
              >
                {item.sourceKind}: {item.count}
              </span>
            ))
          )}
        </div>
      </div>

      <div className="admin-panel">
        <p className="panel-label">Ações operacionais</p>
        <p className="mt-2 text-sm text-muted-foreground">
          Os botões abaixo disparam os fluxos reais de e-mail do sistema, respeitando os perfis elegíveis e as configurações ativas do ambiente.
        </p>
        <p className="mt-1 text-xs text-muted-foreground">
          Use "Simular" quando quiser validar elegibilidade sem envio. Use "Disparar agora" quando quiser mandar os e-mails de verdade para os destinatários configurados.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button disabled={runningAction === "radar-sync"} onClick={runRadarSync}>
            {runningAction === "radar-sync" ? "Executando..." : "Sincronizar Radar agora"}
          </Button>
          <Button
            variant="outline"
            disabled={runningAction === "digest-dry"}
            onClick={() => runDigest(true)}
          >
            {runningAction === "digest-dry"
              ? "Executando..."
              : "Simular digest semanal sem enviar e-mails"}
          </Button>
          <Button
            variant="default"
            disabled={runningAction === "digest-live"}
            onClick={() => runDigest(false)}
          >
            {runningAction === "digest-live"
              ? "Executando..."
              : "Disparar agora o digest semanal com envio real"}
          </Button>
          <Button
            variant="outline"
            disabled={runningAction === "doc-validity"}
            onClick={runDocumentValidityAlerts}
          >
            {runningAction === "doc-validity"
              ? "Executando..."
              : "Disparar agora alertas documentais com envio real"}
          </Button>
          <Button variant="ghost" disabled={runningAction === "refresh"} onClick={refreshSnapshot}>
            Atualizar status
          </Button>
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

function MetricCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="surface px-4 py-4">
      <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#94A3B8]">{label}</p>
      <p className="mt-2 text-2xl font-semibold tracking-tight text-slate-900">{value}</p>
    </div>
  );
}
