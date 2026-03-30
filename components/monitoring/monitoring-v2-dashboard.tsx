"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AlertTriangle, Bell, Bot, Link2, Loader2, Plus, RefreshCw, ShieldAlert, Volume2, VolumeX, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { formatDateTime } from "@/lib/format";

const REFRESH_INTERVAL_MS = 5000;

type MonitoringSeverity = "critical" | "high" | "medium" | "low";

type MonitoringEvent = {
  id: string;
  source: "api" | "email" | "session";
  portal: string;
  eventType: "chat" | "status" | "notification" | "email";
  message: string;
  severity: MonitoringSeverity;
  detectedCompany: boolean;
  detectedBy: "cnpj" | "name" | "keyword" | "unknown";
  processId?: string;
  item?: string;
  timestamp: string;
};

type MonitoringEventsResponse = {
  page: number;
  pageSize: number;
  total: number;
  items: MonitoringEvent[];
};

type MonitoringConnection = {
  id: string;
  portal: string;
  provider: "API" | "EMAIL" | "SESSION";
  status: "ACTIVE" | "PAUSED" | "ERROR";
  lastSyncAt: string | null;
  lastError: string | null;
  hasConfig: boolean;
};

type MonitoringProvider = MonitoringConnection["provider"];

type MonitoringConnectionFormState = {
  provider: MonitoringProvider;
  portal: string;
  sessionItemUrl: string;
  sessionProcessId: string;
  apiPollUrl: string;
  apiBearerToken: string;
  apiApiKey: string;
  emailHost: string;
  emailPort: string;
  emailSecure: boolean;
  emailUser: string;
  emailPassword: string;
  emailMailbox: string;
  emailFromAllowList: string;
};

const severityOptions: Array<{ value: "all" | MonitoringSeverity; label: string }> = [
  { value: "all", label: "Todas" },
  { value: "critical", label: "Critico" },
  { value: "high", label: "Alto" },
  { value: "medium", label: "Medio" },
  { value: "low", label: "Baixo" }
];

const quickPortalOptions = [
  { value: "compras.gov", label: "Compras.gov" },
  { value: "bll", label: "BLL" },
  { value: "bnc", label: "BNC" },
  { value: "bbmnet", label: "BBM" },
  { value: "licitar-digital", label: "Licitar Digital" },
  { value: "outro", label: "Outro portal" }
] as const;

export function MonitoringV2Dashboard() {
  const [events, setEvents] = useState<MonitoringEvent[]>([]);
  const [total, setTotal] = useState(0);
  const [severity, setSeverity] = useState<"all" | MonitoringSeverity>("all");
  const [portalFilter, setPortalFilter] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [isRunning, setIsRunning] = useState(false);
  const [connections, setConnections] = useState<MonitoringConnection[]>([]);
  const [showQuickAddModal, setShowQuickAddModal] = useState(false);
  const [showAdvancedConfig, setShowAdvancedConfig] = useState(false);
  const [quickAddPortal, setQuickAddPortal] = useState<(typeof quickPortalOptions)[number]["value"]>("compras.gov");
  const [quickAddCustomPortal, setQuickAddCustomPortal] = useState("");
  const [quickAddItemUrl, setQuickAddItemUrl] = useState("");
  const [quickAddError, setQuickAddError] = useState<string | null>(null);
  const [isSavingQuickConnection, setIsSavingQuickConnection] = useState(false);
  const [isSavingConnection, setIsSavingConnection] = useState(false);
  const [connectionForm, setConnectionForm] = useState<MonitoringConnectionFormState>({
    provider: "SESSION",
    portal: "compras.gov",
    sessionItemUrl: "",
    sessionProcessId: "",
    apiPollUrl: "",
    apiBearerToken: "",
    apiApiKey: "",
    emailHost: "",
    emailPort: "993",
    emailSecure: true,
    emailUser: "",
    emailPassword: "",
    emailMailbox: "INBOX",
    emailFromAllowList: "compras.gov;gov.br"
  });

  const lastAlertSignatureRef = useRef<string | null>(null);

  const loadConnections = useCallback(async () => {
    const response = await fetch("/api/monitoring-v2/connections", {
      method: "GET",
      cache: "no-store"
    });

    if (!response.ok) {
      return;
    }

    const payload = (await response.json()) as { items?: MonitoringConnection[] };
    setConnections(payload.items ?? []);
  }, []);

  const loadEvents = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const search = new URLSearchParams();
      search.set("page", "1");
      search.set("pageSize", "80");
      if (severity !== "all") {
        search.set("severity", severity);
      }
      if (portalFilter.trim()) {
        search.set("portal", portalFilter.trim());
      }

      const response = await fetch(`/api/monitoring-v2/events?${search.toString()}`, {
        method: "GET",
        cache: "no-store"
      });

      if (!response.ok) {
        const failedPayload = (await response.json().catch(() => null)) as { error?: string } | null;
        setError(failedPayload?.error ?? "Falha ao carregar eventos de monitoramento.");
        return;
      }

      const payload = (await response.json()) as MonitoringEventsResponse;
      setEvents(payload.items ?? []);
      setTotal(payload.total ?? 0);
    } catch {
      setError("Falha de comunicacao com o monitoramento em tempo real.");
    } finally {
      setLoading(false);
    }
  }, [portalFilter, severity]);

  useEffect(() => {
    void loadEvents();
    void loadConnections();
  }, [loadEvents, loadConnections]);

  useEffect(() => {
    const timer = setInterval(() => {
      void loadEvents();
    }, REFRESH_INTERVAL_MS);

    return () => clearInterval(timer);
  }, [loadEvents]);

  useEffect(() => {
    if (!soundEnabled || events.length === 0) {
      return;
    }

    const candidate = events.find((event) => event.severity === "critical" || event.severity === "high");
    if (!candidate) {
      return;
    }

    const signature = `${candidate.id}:${candidate.timestamp}`;
    if (lastAlertSignatureRef.current === signature) {
      return;
    }

    lastAlertSignatureRef.current = signature;
    playAlertTone();
  }, [events, soundEnabled]);

  async function runMonitoringNow() {
    setIsRunning(true);
    setError(null);

    try {
      const response = await fetch("/api/monitoring-v2/run", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          portal: portalFilter.trim() || undefined,
          maxEvents: 200
        })
      });

      if (!response.ok) {
        const failedPayload = (await response.json().catch(() => null)) as { error?: string } | null;
        setError(failedPayload?.error ?? "Falha ao executar monitoramento agora.");
        return;
      }

      await loadEvents();
      await loadConnections();
    } catch {
      setError("Falha de comunicacao ao executar monitoramento.");
    } finally {
      setIsRunning(false);
    }
  }

  async function saveConnection() {
    setIsSavingConnection(true);
    setError(null);

    try {
      const config = buildConnectionConfig(connectionForm);

      const response = await fetch("/api/monitoring-v2/connections", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          provider: connectionForm.provider,
          portal: connectionForm.portal.trim(),
          status: "ACTIVE",
          config
        })
      });

      if (!response.ok) {
        const failedPayload = (await response.json().catch(() => null)) as { error?: string } | null;
        setError(failedPayload?.error ?? "Falha ao salvar conexao.");
        return;
      }

      await loadConnections();
    } catch (error) {
      setError(error instanceof Error ? error.message : "Dados invalidos para salvar conexao.");
    } finally {
      setIsSavingConnection(false);
    }
  }

  async function saveQuickConnection() {
    setIsSavingQuickConnection(true);
    setQuickAddError(null);
    setError(null);

    try {
      const portal = (quickAddPortal === "outro" ? quickAddCustomPortal : quickAddPortal).trim().toLowerCase();
      const itemUrl = quickAddItemUrl.trim();

      if (!portal) {
        throw new Error("Informe o portal para monitorar.");
      }

      if (!itemUrl || !/^https?:\/\//i.test(itemUrl)) {
        throw new Error("Informe um link valido (http:// ou https://).");
      }

      const response = await fetch("/api/monitoring-v2/connections", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          provider: "SESSION",
          portal,
          status: "ACTIVE",
          config: {
            itemUrl
          }
        })
      });

      if (!response.ok) {
        const failedPayload = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(failedPayload?.error ?? "Falha ao salvar item monitorado.");
      }

      setShowQuickAddModal(false);
      setQuickAddItemUrl("");
      setQuickAddCustomPortal("");
      setQuickAddPortal("compras.gov");
      await loadConnections();
      await loadEvents();
    } catch (error) {
      setQuickAddError(error instanceof Error ? error.message : "Falha ao salvar item monitorado.");
    } finally {
      setIsSavingQuickConnection(false);
    }
  }

  async function deleteConnection(id: string) {
    await fetch("/api/monitoring-v2/connections", {
      method: "DELETE",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ id })
    });

    await loadConnections();
  }

  const criticalCount = useMemo(
    () => events.filter((event) => event.severity === "critical").length,
    [events]
  );

  const highCount = useMemo(
    () => events.filter((event) => event.severity === "high").length,
    [events]
  );

  return (
    <div className="p-6 lg:p-8">
      <div className="mx-auto max-w-7xl space-y-6">
        <section className="rounded-2xl border border-[#E5E7EB] bg-white p-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#9CA3AF]">
                Monitoramento hibrido
              </p>
              <h2 className="mt-1 text-2xl font-semibold text-[#0B0F1A]">Fluxo unificado de eventos</h2>
              <p className="mt-2 text-sm text-[#475467]">
                API oficial, e-mail IMAP e sessao conectada em um unico stream para alerta imediato.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                className="gap-2 border-[#E5E7EB]"
                onClick={() => {
                  setQuickAddError(null);
                  setShowQuickAddModal(true);
                }}
              >
                <Plus className="h-4 w-4" />
                Cadastrar item
              </Button>
              <Button
                type="button"
                variant="outline"
                className="gap-2 border-[#E5E7EB]"
                onClick={() => setSoundEnabled((value) => !value)}
              >
                {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
                Som {soundEnabled ? "ativo" : "mudo"}
              </Button>
              <Button type="button" variant="outline" className="gap-2" onClick={() => void loadEvents()}>
                <RefreshCw className="h-4 w-4" />
                Atualizar
              </Button>
              <Button type="button" className="gap-2 bg-[#2563EB] hover:bg-[#1D4ED8]" onClick={() => void runMonitoringNow()} disabled={isRunning}>
                {isRunning ? <Loader2 className="h-4 w-4 animate-spin" /> : <Bot className="h-4 w-4" />}
                Executar agora
              </Button>
            </div>
          </div>

          <div className="mt-5 grid gap-3 sm:grid-cols-3">
            <MetricCard label="Eventos" value={String(total)} tone="neutral" />
            <MetricCard label="Criticos" value={String(criticalCount)} tone="danger" />
            <MetricCard label="Altos" value={String(highCount)} tone="warning" />
          </div>
        </section>

        <div className="grid gap-6 xl:grid-cols-[minmax(0,1.5fr)_minmax(330px,0.9fr)]">
          <section className="rounded-2xl border border-[#E5E7EB] bg-white p-5">
            <div className="flex flex-wrap gap-2">
              {severityOptions.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => setSeverity(option.value)}
                  className={`rounded-full border px-3 py-1 text-sm transition-colors ${
                    severity === option.value
                      ? "border-[#2563EB] bg-[#EFF6FF] text-[#2563EB]"
                      : "border-[#E5E7EB] text-[#475467] hover:bg-[#F5F7FA]"
                  }`}
                >
                  {option.label}
                </button>
              ))}
              <input
                value={portalFilter}
                onChange={(event) => setPortalFilter(event.target.value)}
                placeholder="Filtrar portal (ex: compras.gov)"
                className="ml-auto min-w-[220px] rounded-full border border-[#E5E7EB] px-3 py-1.5 text-sm text-[#0B0F1A] outline-none ring-[#93C5FD] focus:ring-2"
              />
            </div>

            {error ? (
              <div className="mt-4 rounded-lg border border-[#FEE2E2] bg-[#FEF2F2] px-3 py-2 text-sm text-[#DC2626]">
                {error}
              </div>
            ) : null}

            <div className="mt-4 max-h-[640px] space-y-3 overflow-y-auto pr-1">
              {loading ? (
                <div className="rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] p-4 text-sm text-[#475467]">
                  Carregando eventos...
                </div>
              ) : null}

              {!loading && events.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#D1D5DB] bg-[#F8FAFC] p-6 text-center text-sm text-[#475467]">
                  Nenhum evento encontrado com os filtros atuais.
                </div>
              ) : null}

              {events.map((event) => (
                <article key={event.id} className="rounded-xl border border-[#E5E7EB] bg-white p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <SeverityPill severity={event.severity} />
                      <span className="rounded-full border border-[#E5E7EB] px-2 py-0.5 text-xs text-[#475467]">
                        {event.portal}
                      </span>
                      <span className="rounded-full border border-[#E5E7EB] px-2 py-0.5 text-xs text-[#475467]">
                        {event.source}
                      </span>
                    </div>
                    <span className="text-xs text-[#9CA3AF]">{formatDateTime(event.timestamp)}</span>
                  </div>

                  <p className="mt-2 text-sm leading-6 text-[#0B0F1A]">{event.message}</p>

                  <div className="mt-3 flex flex-wrap gap-2 text-xs text-[#475467]">
                    {event.processId ? <Tag icon={<Link2 className="h-3.5 w-3.5" />} text={`Processo ${event.processId}`} /> : null}
                    {event.detectedCompany ? (
                      <Tag icon={<ShieldAlert className="h-3.5 w-3.5" />} text={`Match ${event.detectedBy}`} />
                    ) : null}
                    <Tag icon={<Bell className="h-3.5 w-3.5" />} text={event.eventType} />
                  </div>
                </article>
              ))}
            </div>
          </section>

          <section className="space-y-4">
            <div className="rounded-2xl border border-[#E5E7EB] bg-white p-5">
              <h3 className="text-lg font-semibold text-[#0B0F1A]">Cadastro rapido de monitoramento</h3>
              <p className="mt-1 text-sm text-[#475467]">
                Adicione o link do item e receba alertas em tempo real. Funciona para Compras.gov, BLL, BNC e outros portais.
              </p>
              <Button
                type="button"
                className="mt-4 w-full gap-2 bg-[#2563EB] hover:bg-[#1D4ED8]"
                onClick={() => {
                  setQuickAddError(null);
                  setShowQuickAddModal(true);
                }}
              >
                <Plus className="h-4 w-4" />
                Cadastrar item para monitoramento
              </Button>
            </div>

            <div className="rounded-2xl border border-[#E5E7EB] bg-white p-5">
              <button
                type="button"
                className="flex w-full items-center justify-between text-left"
                onClick={() => setShowAdvancedConfig((current) => !current)}
              >
                <span className="text-sm font-semibold text-[#0B0F1A]">Conectar fontes (avancado)</span>
                <span className="text-xs text-[#2563EB]">{showAdvancedConfig ? "Ocultar" : "Mostrar"}</span>
              </button>

              {!showAdvancedConfig ? (
                <p className="mt-2 rounded-lg border border-dashed border-[#D1D5DB] bg-[#F8FAFC] px-3 py-2 text-xs text-[#475467]">
                  Use apenas se precisar integrar API direta ou caixa de e-mail IMAP.
                </p>
              ) : null}

              {showAdvancedConfig ? (
                <>
                  <p className="mt-2 text-sm text-[#475467]">
                    Configuracao guiada para API, e-mail IMAP e sessao conectada. Sem JSON manual.
                  </p>

                  <div className="mt-4 space-y-2">
                <label className="text-xs font-medium uppercase tracking-[0.18em] text-[#9CA3AF]">Provedor</label>
                <select
                  value={connectionForm.provider}
                  onChange={(event) =>
                    setConnectionForm((current) => ({
                      ...current,
                      provider: event.target.value as MonitoringProvider,
                      portal:
                        current.portal.trim().length > 0
                          ? current.portal
                          : defaultPortalByProvider(event.target.value as MonitoringProvider)
                    }))
                  }
                  className="w-full rounded-lg border border-[#E5E7EB] px-3 py-2 text-sm outline-none ring-[#93C5FD] focus:ring-2"
                >
                  <option value="SESSION">Sessao (browser conectado)</option>
                  <option value="EMAIL">Email (IMAP)</option>
                  <option value="API">API/Webhook</option>
                </select>
              </div>

              <div className="mt-3 space-y-2">
                <label className="text-xs font-medium uppercase tracking-[0.18em] text-[#9CA3AF]">Portal</label>
                <input
                  value={connectionForm.portal}
                  onChange={(event) =>
                    setConnectionForm((current) => ({
                      ...current,
                      portal: event.target.value
                    }))
                  }
                  className="w-full rounded-lg border border-[#E5E7EB] px-3 py-2 text-sm outline-none ring-[#93C5FD] focus:ring-2"
                  placeholder="ex: compras.gov"
                />
              </div>

              {connectionForm.provider === "SESSION" ? (
                <div className="mt-3 space-y-3">
                  <p className="rounded-lg border border-[#DBEAFE] bg-[#EFF6FF] px-3 py-2 text-xs text-[#1E40AF]">
                    Opcional: cole o link de acompanhamento do item no portal (como no Compras.gov).
                  </p>
                  <div className="space-y-2">
                    <label className="text-xs font-medium uppercase tracking-[0.18em] text-[#9CA3AF]">
                      Link do item (opcional)
                    </label>
                    <input
                      value={connectionForm.sessionItemUrl}
                      onChange={(event) =>
                        setConnectionForm((current) => ({
                          ...current,
                          sessionItemUrl: event.target.value
                        }))
                      }
                      className="w-full rounded-lg border border-[#E5E7EB] px-3 py-2 text-sm outline-none ring-[#93C5FD] focus:ring-2"
                      placeholder="https://.../acompanhamento-compra/item/..."
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs font-medium uppercase tracking-[0.18em] text-[#9CA3AF]">
                      Processo (opcional)
                    </label>
                    <input
                      value={connectionForm.sessionProcessId}
                      onChange={(event) =>
                        setConnectionForm((current) => ({
                          ...current,
                          sessionProcessId: event.target.value
                        }))
                      }
                      className="w-full rounded-lg border border-[#E5E7EB] px-3 py-2 text-sm outline-none ring-[#93C5FD] focus:ring-2"
                      placeholder="ex: 90037/2026"
                    />
                  </div>
                </div>
              ) : null}

              {connectionForm.provider === "API" ? (
                <div className="mt-3 space-y-3">
                  <div className="space-y-2">
                    <label className="text-xs font-medium uppercase tracking-[0.18em] text-[#9CA3AF]">
                      URL de consulta
                    </label>
                    <input
                      value={connectionForm.apiPollUrl}
                      onChange={(event) =>
                        setConnectionForm((current) => ({
                          ...current,
                          apiPollUrl: event.target.value
                        }))
                      }
                      className="w-full rounded-lg border border-[#E5E7EB] px-3 py-2 text-sm outline-none ring-[#93C5FD] focus:ring-2"
                      placeholder="https://api.portal.com/eventos"
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs font-medium uppercase tracking-[0.18em] text-[#9CA3AF]">
                      Token Bearer (opcional)
                    </label>
                    <input
                      value={connectionForm.apiBearerToken}
                      onChange={(event) =>
                        setConnectionForm((current) => ({
                          ...current,
                          apiBearerToken: event.target.value
                        }))
                      }
                      className="w-full rounded-lg border border-[#E5E7EB] px-3 py-2 text-sm outline-none ring-[#93C5FD] focus:ring-2"
                      placeholder="eyJ..."
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs font-medium uppercase tracking-[0.18em] text-[#9CA3AF]">
                      Chave API (opcional)
                    </label>
                    <input
                      value={connectionForm.apiApiKey}
                      onChange={(event) =>
                        setConnectionForm((current) => ({
                          ...current,
                          apiApiKey: event.target.value
                        }))
                      }
                      className="w-full rounded-lg border border-[#E5E7EB] px-3 py-2 text-sm outline-none ring-[#93C5FD] focus:ring-2"
                      placeholder="sua-chave-api"
                    />
                  </div>
                </div>
              ) : null}

              {connectionForm.provider === "EMAIL" ? (
                <div className="mt-3 space-y-3">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-2">
                      <label className="text-xs font-medium uppercase tracking-[0.18em] text-[#9CA3AF]">
                        Host IMAP
                      </label>
                      <input
                        value={connectionForm.emailHost}
                        onChange={(event) =>
                          setConnectionForm((current) => ({
                            ...current,
                            emailHost: event.target.value
                          }))
                        }
                        className="w-full rounded-lg border border-[#E5E7EB] px-3 py-2 text-sm outline-none ring-[#93C5FD] focus:ring-2"
                        placeholder="imap.gmail.com"
                      />
                    </div>
                    <div className="space-y-2">
                      <label className="text-xs font-medium uppercase tracking-[0.18em] text-[#9CA3AF]">
                        Porta
                      </label>
                      <input
                        value={connectionForm.emailPort}
                        onChange={(event) =>
                          setConnectionForm((current) => ({
                            ...current,
                            emailPort: event.target.value
                          }))
                        }
                        className="w-full rounded-lg border border-[#E5E7EB] px-3 py-2 text-sm outline-none ring-[#93C5FD] focus:ring-2"
                        placeholder="993"
                      />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs font-medium uppercase tracking-[0.18em] text-[#9CA3AF]">
                      Usuario
                    </label>
                    <input
                      value={connectionForm.emailUser}
                      onChange={(event) =>
                        setConnectionForm((current) => ({
                          ...current,
                          emailUser: event.target.value
                        }))
                      }
                      className="w-full rounded-lg border border-[#E5E7EB] px-3 py-2 text-sm outline-none ring-[#93C5FD] focus:ring-2"
                      placeholder="seu-email@empresa.com"
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs font-medium uppercase tracking-[0.18em] text-[#9CA3AF]">
                      Senha / app password
                    </label>
                    <input
                      type="password"
                      value={connectionForm.emailPassword}
                      onChange={(event) =>
                        setConnectionForm((current) => ({
                          ...current,
                          emailPassword: event.target.value
                        }))
                      }
                      className="w-full rounded-lg border border-[#E5E7EB] px-3 py-2 text-sm outline-none ring-[#93C5FD] focus:ring-2"
                      placeholder="********"
                    />
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-2">
                      <label className="text-xs font-medium uppercase tracking-[0.18em] text-[#9CA3AF]">
                        Caixa postal
                      </label>
                      <input
                        value={connectionForm.emailMailbox}
                        onChange={(event) =>
                          setConnectionForm((current) => ({
                            ...current,
                            emailMailbox: event.target.value
                          }))
                        }
                        className="w-full rounded-lg border border-[#E5E7EB] px-3 py-2 text-sm outline-none ring-[#93C5FD] focus:ring-2"
                        placeholder="INBOX"
                      />
                    </div>
                    <div className="flex items-end">
                      <label className="inline-flex items-center gap-2 rounded-lg border border-[#E5E7EB] px-3 py-2 text-sm text-[#475467]">
                        <input
                          type="checkbox"
                          checked={connectionForm.emailSecure}
                          onChange={(event) =>
                            setConnectionForm((current) => ({
                              ...current,
                              emailSecure: event.target.checked
                            }))
                          }
                        />
                        IMAP seguro (SSL/TLS)
                      </label>
                    </div>
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs font-medium uppercase tracking-[0.18em] text-[#9CA3AF]">
                      Remetentes monitorados (opcional)
                    </label>
                    <input
                      value={connectionForm.emailFromAllowList}
                      onChange={(event) =>
                        setConnectionForm((current) => ({
                          ...current,
                          emailFromAllowList: event.target.value
                        }))
                      }
                      className="w-full rounded-lg border border-[#E5E7EB] px-3 py-2 text-sm outline-none ring-[#93C5FD] focus:ring-2"
                      placeholder="compras.gov;pncp.gov.br"
                    />
                  </div>
                </div>
              ) : null}

              <Button
                type="button"
                className="mt-3 w-full bg-[#2563EB] hover:bg-[#1D4ED8]"
                disabled={isSavingConnection}
                onClick={() => void saveConnection()}
              >
                {isSavingConnection ? <Loader2 className="h-4 w-4 animate-spin" /> : <AlertTriangle className="h-4 w-4" />}
                Salvar conexao
              </Button>
                </>
              ) : null}
            </div>

            <div className="rounded-2xl border border-[#E5E7EB] bg-white p-5">
              <h3 className="text-sm font-semibold text-[#0B0F1A]">Conexoes ativas</h3>
              <div className="mt-3 space-y-2">
                {connections.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-[#D1D5DB] px-3 py-4 text-xs text-[#475467]">
                    Nenhuma conexao cadastrada ainda.
                  </p>
                ) : (
                  connections.map((connection) => (
                    <div key={connection.id} className="rounded-lg border border-[#E5E7EB] px-3 py-3">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <p className="text-sm font-medium text-[#0B0F1A]">
                            {connection.portal} - {connection.provider}
                          </p>
                          <p className="text-xs text-[#475467]">
                            {connection.status} {connection.lastSyncAt ? `| sync ${formatDateTime(connection.lastSyncAt)}` : ""}
                          </p>
                          {connection.lastError ? (
                            <p className="mt-1 text-xs text-[#DC2626]">{connection.lastError}</p>
                          ) : null}
                        </div>
                        <Button type="button" variant="outline" size="sm" onClick={() => void deleteConnection(connection.id)}>
                          Remover
                        </Button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </section>
        </div>

        {showQuickAddModal ? (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
            <div className="w-full max-w-2xl rounded-2xl border border-[#E5E7EB] bg-white p-6 shadow-2xl">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-3xl font-semibold text-[#0B0F1A]">Cadastrar item para monitoramento</h3>
                  <p className="mt-2 text-sm text-[#475467]">
                    Informe o portal e cole o link do item que deseja acompanhar em tempo real.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowQuickAddModal(false)}
                  className="rounded-full border border-[#E5E7EB] p-2 text-[#475467] hover:bg-[#F5F7FA]"
                  aria-label="Fechar"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="mt-5 grid gap-4">
                <div className="space-y-2">
                  <label className="text-xs font-medium uppercase tracking-[0.18em] text-[#9CA3AF]">Portal</label>
                  <select
                    value={quickAddPortal}
                    onChange={(event) =>
                      setQuickAddPortal(event.target.value as (typeof quickPortalOptions)[number]["value"])
                    }
                    className="w-full rounded-lg border border-[#E5E7EB] px-3 py-2 text-sm outline-none ring-[#93C5FD] focus:ring-2"
                  >
                    {quickPortalOptions.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </div>

                {quickAddPortal === "outro" ? (
                  <div className="space-y-2">
                    <label className="text-xs font-medium uppercase tracking-[0.18em] text-[#9CA3AF]">
                      Nome do portal
                    </label>
                    <input
                      value={quickAddCustomPortal}
                      onChange={(event) => setQuickAddCustomPortal(event.target.value)}
                      className="w-full rounded-lg border border-[#E5E7EB] px-3 py-2 text-sm outline-none ring-[#93C5FD] focus:ring-2"
                      placeholder="ex: portal-compras-x"
                    />
                  </div>
                ) : null}

                <div className="space-y-2">
                  <label className="text-xs font-medium uppercase tracking-[0.18em] text-[#9CA3AF]">Link do item</label>
                  <input
                    value={quickAddItemUrl}
                    onChange={(event) => setQuickAddItemUrl(event.target.value)}
                    className="w-full rounded-lg border border-[#E5E7EB] px-3 py-3 text-base outline-none ring-[#93C5FD] focus:ring-2"
                    placeholder={buildQuickPortalPlaceholder(quickAddPortal)}
                  />
                </div>

                {quickAddError ? (
                  <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-sm text-[#B91C1C]">
                    {quickAddError}
                  </div>
                ) : null}
              </div>

              <div className="mt-6 flex items-center justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setShowQuickAddModal(false)}>
                  Cancelar
                </Button>
                <Button
                  type="button"
                  className="bg-[#2563EB] hover:bg-[#1D4ED8]"
                  disabled={isSavingQuickConnection}
                  onClick={() => void saveQuickConnection()}
                >
                  {isSavingQuickConnection ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                  Salvar
                </Button>
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function defaultPortalByProvider(provider: MonitoringProvider) {
  if (provider === "EMAIL" || provider === "SESSION") {
    return "compras.gov";
  }
  return "licitar-digital";
}

function buildConnectionConfig(form: MonitoringConnectionFormState) {
  if (form.provider === "SESSION") {
    const config: Record<string, unknown> = {};
    const itemUrl = form.sessionItemUrl.trim();
    const processId = form.sessionProcessId.trim();
    if (itemUrl) {
      config.itemUrl = itemUrl;
    }
    if (processId) {
      config.processId = processId;
    }
    return Object.keys(config).length > 0 ? config : undefined;
  }

  if (form.provider === "API") {
    const pollUrl = form.apiPollUrl.trim();
    if (!pollUrl) {
      throw new Error("Informe a URL de consulta da API.");
    }
    const config: Record<string, unknown> = {
      pollUrl
    };
    if (form.apiBearerToken.trim()) {
      config.bearerToken = form.apiBearerToken.trim();
    }
    if (form.apiApiKey.trim()) {
      config.apiKey = form.apiApiKey.trim();
    }
    return config;
  }

  const emailHost = form.emailHost.trim();
  const emailUser = form.emailUser.trim();
  const emailPassword = form.emailPassword;
  if (!emailHost || !emailUser || !emailPassword) {
    throw new Error("Preencha host, usuario e senha do IMAP.");
  }

  const port = Number(form.emailPort);
  if (!Number.isFinite(port) || port <= 0) {
    throw new Error("Porta IMAP invalida.");
  }

  const config: Record<string, unknown> = {
    host: emailHost,
    port,
    secure: form.emailSecure,
    user: emailUser,
    password: emailPassword,
    mailbox: form.emailMailbox.trim() || "INBOX"
  };

  const allowList = form.emailFromAllowList
    .split(/[;,]/g)
    .map((value) => value.trim())
    .filter(Boolean);
  if (allowList.length > 0) {
    config.fromAllowList = allowList;
  }

  return config;
}

function buildQuickPortalPlaceholder(portal: (typeof quickPortalOptions)[number]["value"]) {
  if (portal === "compras.gov") {
    return "https://cnetmobile.estaleiro.serpro.gov.br/.../acompanhamento-compra/item/...";
  }
  if (portal === "bll") {
    return "https://bllcompras.com/.../processo/item...";
  }
  if (portal === "bnc") {
    return "https://bnc.org.br/.../lote/item...";
  }
  if (portal === "bbmnet") {
    return "https://www.novobbmnet.com.br/.../detalhes...";
  }
  if (portal === "licitar-digital") {
    return "https://.../licitar-digital/.../item...";
  }
  return "https://portal-do-orgao/.../item...";
}

function playAlertTone() {
  try {
    const audioContext = new AudioContext();
    const oscillator = audioContext.createOscillator();
    const gainNode = audioContext.createGain();
    oscillator.type = "sine";
    oscillator.frequency.value = 880;
    gainNode.gain.value = 0.06;
    oscillator.connect(gainNode);
    gainNode.connect(audioContext.destination);
    oscillator.start();
    oscillator.stop(audioContext.currentTime + 0.2);
    oscillator.onended = () => {
      void audioContext.close();
    };
  } catch {
    // silent fallback
  }
}

function MetricCard({
  label,
  value,
  tone
}: {
  label: string;
  value: string;
  tone: "neutral" | "warning" | "danger";
}) {
  const colorClass =
    tone === "danger"
      ? "text-[#DC2626]"
      : tone === "warning"
        ? "text-[#D97706]"
        : "text-[#0B0F1A]";

  return (
    <div className="rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-4 py-3">
      <p className="text-xs uppercase tracking-[0.18em] text-[#9CA3AF]">{label}</p>
      <p className={`mt-1 text-2xl font-semibold ${colorClass}`}>{value}</p>
    </div>
  );
}

function SeverityPill({ severity }: { severity: MonitoringSeverity }) {
  const palette =
    severity === "critical"
      ? "border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]"
      : severity === "high"
        ? "border-[#FDE68A] bg-[#FFFBEB] text-[#B45309]"
        : severity === "medium"
          ? "border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8]"
          : "border-[#D1FAE5] bg-[#ECFDF5] text-[#047857]";

  const label =
    severity === "critical"
      ? "Critico"
      : severity === "high"
        ? "Alto"
        : severity === "medium"
          ? "Medio"
          : "Baixo";

  return <span className={`rounded-full border px-2 py-0.5 text-xs font-medium ${palette}`}>{label}</span>;
}

function Tag({ icon, text }: { icon: ReactNode; text: string }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-[#E5E7EB] px-2 py-0.5">
      {icon}
      {text}
    </span>
  );
}

