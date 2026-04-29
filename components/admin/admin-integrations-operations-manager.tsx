"use client";

import { useMemo, useState } from "react";

import { Button } from "@/components/ui/button";

type IntegrationSnapshot = {
  billingProvider: "asaas" | "stripe";
  asaasConfigured: boolean;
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
  radarPncpRateLimited24h: number;
  radarIndexSourceBreakdown: Array<{
    sourceKind: string;
    count: number;
  }>;
  webhooks: number;
  failedWebhooks: number;
};

type RadarDigestSnapshot = {
  enabledProfiles: number;
  withRecipientOverride: number;
  sentThisWeek: number;
  eligibleRecipients: Array<{
    userId: string;
    userName: string;
    userEmail: string;
    recipientEmail: string;
    cnpj: string;
    lastDigestSentAt: string | null;
    lastDigestWeekKey: string | null;
    lastDigestItemCount: number | null;
  }>;
};

export function AdminIntegrationsOperationsManager({
  initialSnapshot,
  radarDigest
}: {
  initialSnapshot: IntegrationSnapshot;
  radarDigest: RadarDigestSnapshot;
}) {
  const [snapshot, setSnapshot] = useState(initialSnapshot);
  const [runningAction, setRunningAction] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [messageTone, setMessageTone] = useState<"success" | "error">("success");
  const [digestRecipientFilter, setDigestRecipientFilter] = useState("");
  const [selectedDigestUserId, setSelectedDigestUserId] = useState(
    radarDigest.eligibleRecipients[0]?.userId ?? ""
  );

  function feedback(tone: "success" | "error", text: string) {
    setMessageTone(tone);
    setMessage(text);
  }

  const filteredDigestRecipients = useMemo(() => {
    const normalized = digestRecipientFilter.trim().toLowerCase();
    if (!normalized) {
      return radarDigest.eligibleRecipients;
    }

    return radarDigest.eligibleRecipients.filter((recipient) =>
      [
        recipient.userName,
        recipient.userEmail,
        recipient.recipientEmail,
        recipient.cnpj
      ]
        .join(" ")
        .toLowerCase()
        .includes(normalized)
    );
  }, [digestRecipientFilter, radarDigest.eligibleRecipients]);

  const digestRecipientOptions =
    filteredDigestRecipients.length > 0 ? filteredDigestRecipients : radarDigest.eligibleRecipients;

  const selectedDigestRecipient =
    digestRecipientOptions.find((recipient) => recipient.userId === selectedDigestUserId) ??
    digestRecipientOptions[0] ??
    null;

  function describeDigestDispatch(input: {
    sent: number;
    queued: number;
    skipped: number;
    failed: number;
    diagnostics?: {
      code?: string;
      message?: string;
    } | null;
    recipientEmail: string;
  }) {
    if (input.diagnostics?.code === "RADAR_PNCP_RATE_LIMITED") {
      return {
        tone: "error" as const,
        text:
          input.diagnostics.message ??
          "O PNCP limitou a consulta neste momento. Aguarde alguns minutos antes de tentar novamente."
      };
    }

    if (input.diagnostics?.message && input.sent === 0 && input.queued === 0) {
      return {
        tone: input.failed > 0 ? ("error" as const) : ("success" as const),
        text: input.diagnostics.message
      };
    }

    if (input.diagnostics?.code === "manual-fallback-selection-used") {
      return {
        tone: "success" as const,
        text: `${input.diagnostics.message} Resultado: ${input.sent} enviados, ${input.queued} na fila, ${input.skipped} ignorados, ${input.failed} falhas.`
      };
    }

    return {
      tone: input.failed > 0 ? ("error" as const) : ("success" as const),
      text: `Disparo manual para ${input.recipientEmail}: ${input.sent} enviados, ${input.queued} na fila, ${input.skipped} ignorados, ${input.failed} falhas.`
    };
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

  async function dispatchManualRadarDigest() {
    const targetUserId = selectedDigestRecipient?.userId;

    if (!targetUserId) {
      feedback("error", "Nenhum cliente elegível disponível para disparo manual.");
      return;
    }

    setRunningAction("digest-targeted");
    setMessage(null);
    try {
      const response = await fetch("/api/admin/radar/digest", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          job: "RADAR_DIGEST",
          userId: targetUserId,
          dryRun: false,
          force: true,
          maxUsers: 1
        })
      });
      const payload = (await response.json().catch(() => null)) as
        | {
            error?: string;
            result?: {
              queued?: number;
              sent?: number;
              skipped?: number;
              failed?: number;
              diagnostics?: {
                code?: string;
                message?: string;
              };
            };
          }
        | null;

      if (!response.ok) {
        feedback("error", payload?.error ?? "Falha ao disparar digest manual para o cliente.");
        return;
      }

      const sent = payload?.result?.sent ?? 0;
      const queued = payload?.result?.queued ?? 0;
      const skipped = payload?.result?.skipped ?? 0;
      const failed = payload?.result?.failed ?? 0;
      const diagnostics = payload?.result?.diagnostics ?? null;
      const summary = describeDigestDispatch({
        sent,
        queued,
        skipped,
        failed,
        diagnostics,
        recipientEmail: selectedDigestRecipient.recipientEmail
      });

      feedback(summary.tone, summary.text);
    } catch {
      feedback("error", "Falha de comunicação ao disparar digest manual por cliente.");
    } finally {
      setRunningAction(null);
    }
  }

  return (
    <div className="admin-page">
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
        <MetricCard label="Billing provider" value={snapshot.billingProvider === "asaas" ? "Asaas" : "Stripe"} />
        <MetricCard label="Asaas" value={snapshot.asaasConfigured ? "OK" : "Pendente"} />
        <MetricCard label="Stripe" value={snapshot.stripeEnabled && snapshot.stripeKeyConfigured ? "OK" : "Opcional"} />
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
          Use &quot;Simular&quot; quando quiser validar elegibilidade sem envio. Use &quot;Disparar agora&quot; quando quiser mandar os e-mails de verdade para os destinatários configurados.
        </p>
        {snapshot.radarPncpRateLimited24h > 0 ? (
          <p className="mt-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            Atenção: o PNCP respondeu com rate limit em {snapshot.radarPncpRateLimited24h} busca(s) nas últimas 24h. Se algum digest vier vazio sem motivo aparente, aguarde alguns minutos e tente novamente.
          </p>
        ) : null}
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

      <div className="admin-panel">
        <p className="panel-label">Disparo manual por cliente</p>
        <p className="mt-2 text-sm text-muted-foreground">
          Escolha um destinatário elegível e dispare o digest real apenas para esse cliente.
        </p>
        <p className="mt-1 text-xs text-muted-foreground">
          Elegíveis agora: {radarDigest.enabledProfiles} | Overrides de e-mail: {radarDigest.withRecipientOverride} | Enviados nesta semana: {radarDigest.sentThisWeek}
        </p>
        <div className="mt-3 grid gap-3 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)_auto] xl:items-end">
          <label className="flex flex-col gap-2">
            <span className="text-sm font-medium text-foreground">Filtrar cliente</span>
            <input
              value={digestRecipientFilter}
              onChange={(event) => setDigestRecipientFilter(event.target.value)}
              placeholder="Nome, e-mail ou CNPJ"
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground"
            />
          </label>
          <label className="flex flex-col gap-2">
            <span className="text-sm font-medium text-foreground">Destinatário elegível</span>
            <select
              value={selectedDigestRecipient?.userId ?? ""}
              onChange={(event) => setSelectedDigestUserId(event.target.value)}
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground"
            >
              {digestRecipientOptions.length === 0 ? (
                <option value="">Nenhum cliente elegível</option>
              ) : (
                digestRecipientOptions.map((recipient) => (
                  <option key={recipient.userId} value={recipient.userId}>
                    {recipient.userName} | {recipient.recipientEmail} | {recipient.cnpj}
                  </option>
                ))
              )}
            </select>
          </label>
          <Button
            disabled={runningAction === "digest-targeted" || digestRecipientOptions.length === 0}
            onClick={dispatchManualRadarDigest}
          >
            {runningAction === "digest-targeted"
              ? "Disparando..."
              : "Disparar digest real deste cliente"}
          </Button>
        </div>
        <div className="mt-3 rounded-xl border border-border/80 bg-card px-3 py-3 text-sm text-muted-foreground">
          {selectedDigestRecipient ? (
            <p>
              Conta: {selectedDigestRecipient.userEmail} | Destino: {selectedDigestRecipient.recipientEmail} | CNPJ: {selectedDigestRecipient.cnpj} | Ultimo envio:{" "}
              {selectedDigestRecipient.lastDigestSentAt
                ? `${selectedDigestRecipient.lastDigestSentAt} (${selectedDigestRecipient.lastDigestItemCount ?? 0} itens, semana ${selectedDigestRecipient.lastDigestWeekKey ?? "-"})`
                : "nunca enviado"}
            </p>
          ) : (
            <p>Nenhum destinatário elegível encontrado. Se isso acontecer em produção, o sistema não vai enviar nada no disparo geral.</p>
          )}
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
