"use client";

import Image from "next/image";
import Link from "next/link";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Bell, Loader2, Plus, RefreshCw, TestTube2, Volume2, VolumeX, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { formatDateTime } from "@/lib/format";

const REFRESH_INTERVAL_MS = 20_000;
const COMPRAS_GOV_PORTAL_ID = "comprasgov";
const COMPRAS_GOV_ONLY_MODE = true;
const CLIENT_DESKTOP_BRIDGE_MODE = true;
const FOCUSED_PORTAL_IDS = [COMPRAS_GOV_PORTAL_ID, "bll", "bnc"] as const;
const COMPRAS_GOV_LOGIN_URL =
  "https://cnetmobile.estaleiro.serpro.gov.br/comprasnet-web/seguro/fornecedor/compras";
const COMPRAS_GOV_EXTENSION_INSTALL_URL =
  process.env.NEXT_PUBLIC_COMPRASGOV_EXTENSION_INSTALL_URL?.trim() ||
  "/extensao-comprasgov";
const COMPRAS_GOV_BRIDGE_CAPTURE_REQUEST = "LICITACHECK_COMPRASGOV_CAPTURE_REQUEST";
const COMPRAS_GOV_BRIDGE_CAPTURE_RESPONSE = "LICITACHECK_COMPRASGOV_CAPTURE_RESPONSE";
const COMPRAS_GOV_BRIDGE_CAPTURE_TIMEOUT_MS = 15_000;
const COMPRAS_GOV_BRIDGE_PING_REQUEST = "LICITACHECK_COMPRASGOV_PING_REQUEST";
const COMPRAS_GOV_BRIDGE_PING_RESPONSE = "LICITACHECK_COMPRASGOV_PING_RESPONSE";
const COMPRAS_GOV_BRIDGE_PING_TIMEOUT_MS = 2_500;
const COMPRAS_GOV_BRIDGE_CLEAR_CAPTURE_REQUEST = "LICITACHECK_COMPRASGOV_CLEAR_CAPTURE_REQUEST";
const COMPRAS_GOV_BRIDGE_CLEAR_CAPTURE_RESPONSE = "LICITACHECK_COMPRASGOV_CLEAR_CAPTURE_RESPONSE";
const COMPRAS_GOV_BRIDGE_CLEAR_CAPTURE_TIMEOUT_MS = 1_200;
const LOGIN_POPUP_FEATURES = (width: number, height: number, left: number, top: number) =>
  `popup=yes,width=${width},height=${height},left=${left},top=${top},resizable=yes,scrollbars=yes`;

function isFocusedPortalId(portalId: string | undefined) {
  const normalized = (portalId ?? "").trim().toLowerCase();
  return FOCUSED_PORTAL_IDS.includes(normalized as (typeof FOCUSED_PORTAL_IDS)[number]);
}

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs = 15_000) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(new Error("Tempo de resposta esgotado. Tente novamente.")), timeoutMs);
  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal
    });
  } finally {
    clearTimeout(timeout);
  }
}

type MonitoringSeverity = "critical" | "high" | "medium" | "low";
type MonitoringProvider = "API" | "EMAIL" | "SESSION";
type MonitoringConnectionStatus =
  | "ACTIVE"
  | "PAUSED"
  | "ERROR"
  | "EXPIRED"
  | "DISCONNECTED"
  | "ATTENTION_REQUIRED";

type MonitoringWorkspaceView = "summary" | "events" | "configuration";

type PortalMeta = {
  id: string;
  name: string;
  slug: string;
  logoUrl: string;
  brandColor: string;
};

type PortalCardItem = {
  portal: PortalMeta;
  connection: {
    id: string;
    provider: MonitoringProvider;
    status: MonitoringConnectionStatus;
    lastSyncAt: string | null;
    lastError: string | null;
  } | null;
  monitoredItems: number;
};

type MonitoringItem = {
  id: string;
  portalMeta: PortalMeta;
  sourceUrl: string;
  title: string | null;
  status: "ACTIVE" | "PAUSED" | "ERROR" | "EXPIRED" | "ARCHIVED";
  priority: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
  alertChannels: Array<"INAPP" | "EMAIL" | "WHATSAPP">;
  matchKeywords: string[];
  failureCount: number;
  nextPollAt: string | null;
};

type MonitoringEvent = {
  id: string;
  portal: string;
  portalMeta?: PortalMeta;
  eventType: "chat" | "status" | "notification" | "email";
  title?: string;
  description?: string;
  message: string;
  severity: MonitoringSeverity;
  processId?: string;
  readAt?: string | null;
  isRead?: boolean;
  timestamp: string;
  rawData?: unknown;
};

type ComprasGovActiveProcess = {
  processId: string;
  sourceUrl: string;
  pregao: string;
  orgao: string;
  objeto: string;
  situacao: string;
  possuiAvisoDeEvento: boolean;
  possuiInformativo: boolean;
  possuiDiligenciaEmAndamento: boolean;
};

type DetectResponse = {
  portal: PortalMeta;
  confidence: "high" | "medium" | "low";
  reason: string;
};

type ComprasGovCloudSessionStatus =
  | "PENDING_LOGIN"
  | "CAPTURED"
  | "FAILED"
  | "EXPIRED"
  | "CANCELED";

type ComprasGovCloudSession = {
  id: string;
  status: ComprasGovCloudSessionStatus;
  loginUrl: string;
  createdAt: string;
  expiresAt: string;
  completedAt?: string;
  error?: string;
  capture?: {
    capturedAt?: string;
    hasCaptchaToken?: boolean;
    hasCookie?: boolean;
  };
};

type ComprasGovBridgeCapture = {
  captchaToken?: string;
  cookie?: string;
  baseUrl?: string;
  referer?: string;
  xVersionNumber?: string;
  xDevicePlatform?: string;
  sourceUrl?: string;
};

function buildBridgeRequestId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `bridge-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function requestComprasGovBridgeCapture() {
  return new Promise<ComprasGovBridgeCapture>((resolve, reject) => {
    if (typeof window === "undefined") {
      reject(new Error("Captura local indisponível neste ambiente."));
      return;
    }

    const requestId = buildBridgeRequestId();
    let timeoutHandle: ReturnType<typeof setTimeout> | null = null;

    function cleanup() {
      window.removeEventListener("message", onMessage);
      if (timeoutHandle) {
        clearTimeout(timeoutHandle);
        timeoutHandle = null;
      }
    }

    function onMessage(event: MessageEvent) {
      if (event.source !== window) {
        return;
      }

      const data =
        event.data && typeof event.data === "object"
          ? (event.data as Record<string, unknown>)
          : null;
      if (!data) {
        return;
      }

      if (
        data.type !== COMPRAS_GOV_BRIDGE_CAPTURE_RESPONSE ||
        data.requestId !== requestId
      ) {
        return;
      }

      cleanup();

      if (!data.ok) {
        reject(
          new Error(
            typeof data.error === "string" && data.error.trim()
              ? data.error.trim()
              : "Não foi possível capturar a sessão do Compras.gov."
          )
        );
        return;
      }

      const capture =
        data.capture && typeof data.capture === "object"
          ? (data.capture as Record<string, unknown>)
          : null;
      if (!capture) {
        reject(new Error("A extensão não retornou dados de sessão."));
        return;
      }

      const captchaToken =
        typeof capture.captchaToken === "string" ? capture.captchaToken.trim() : "";
      const cookie = typeof capture.cookie === "string" ? capture.cookie.trim() : "";
      if (!captchaToken && !cookie) {
        reject(
          new Error(
            "A extensão não encontrou sessão válida. Faça login no Compras.gov e aguarde abrir a tela principal antes de capturar."
          )
        );
        return;
      }

      resolve({
        captchaToken: captchaToken || undefined,
        cookie: cookie || undefined,
        baseUrl: typeof capture.baseUrl === "string" ? capture.baseUrl.trim() || undefined : undefined,
        referer: typeof capture.referer === "string" ? capture.referer.trim() || undefined : undefined,
        xVersionNumber:
          typeof capture.xVersionNumber === "string"
            ? capture.xVersionNumber.trim() || undefined
            : undefined,
        xDevicePlatform:
          typeof capture.xDevicePlatform === "string"
            ? capture.xDevicePlatform.trim() || undefined
            : undefined,
        sourceUrl:
          typeof capture.sourceUrl === "string" ? capture.sourceUrl.trim() || undefined : undefined
      });
    }

    window.addEventListener("message", onMessage);

    timeoutHandle = setTimeout(() => {
      cleanup();
      reject(
        new Error(
          "A extensão local não respondeu. Verifique se a extensão Licitacheck Session Bridge está instalada e ativa."
        )
      );
    }, COMPRAS_GOV_BRIDGE_CAPTURE_TIMEOUT_MS);

    window.postMessage(
      {
        type: COMPRAS_GOV_BRIDGE_CAPTURE_REQUEST,
        requestId
      },
      "*"
    );
  });
}

function pingComprasGovBridge() {
  return new Promise<boolean>((resolve) => {
    if (typeof window === "undefined") {
      resolve(false);
      return;
    }

    const requestId = buildBridgeRequestId();
    let resolved = false;
    let timeoutHandle: ReturnType<typeof setTimeout> | null = null;

    function finish(value: boolean) {
      if (resolved) {
        return;
      }
      resolved = true;
      window.removeEventListener("message", onMessage);
      if (timeoutHandle) {
        clearTimeout(timeoutHandle);
        timeoutHandle = null;
      }
      resolve(value);
    }

    function onMessage(event: MessageEvent) {
      if (event.source !== window) {
        return;
      }

      const data =
        event.data && typeof event.data === "object"
          ? (event.data as Record<string, unknown>)
          : null;
      if (!data) {
        return;
      }

      if (data.type !== COMPRAS_GOV_BRIDGE_PING_RESPONSE || data.requestId !== requestId) {
        return;
      }

      finish(Boolean(data.ok));
    }

    window.addEventListener("message", onMessage);
    timeoutHandle = setTimeout(() => finish(false), COMPRAS_GOV_BRIDGE_PING_TIMEOUT_MS);

    window.postMessage(
      {
        type: COMPRAS_GOV_BRIDGE_PING_REQUEST,
        requestId
      },
      "*"
    );
  });
}

function clearComprasGovBridgeCapture() {
  return new Promise<boolean>((resolve) => {
    if (typeof window === "undefined") {
      resolve(false);
      return;
    }

    const requestId = buildBridgeRequestId();
    let resolved = false;
    let timeoutHandle: ReturnType<typeof setTimeout> | null = null;

    function finish(value: boolean) {
      if (resolved) {
        return;
      }
      resolved = true;
      window.removeEventListener("message", onMessage);
      if (timeoutHandle) {
        clearTimeout(timeoutHandle);
        timeoutHandle = null;
      }
      resolve(value);
    }

    function onMessage(event: MessageEvent) {
      if (event.source !== window) {
        return;
      }

      const data =
        event.data && typeof event.data === "object"
          ? (event.data as Record<string, unknown>)
          : null;
      if (!data) {
        return;
      }

      if (
        data.type !== COMPRAS_GOV_BRIDGE_CLEAR_CAPTURE_RESPONSE ||
        data.requestId !== requestId
      ) {
        return;
      }

      finish(Boolean(data.ok));
    }

    window.addEventListener("message", onMessage);
    timeoutHandle = setTimeout(() => finish(false), COMPRAS_GOV_BRIDGE_CLEAR_CAPTURE_TIMEOUT_MS);

    window.postMessage(
      {
        type: COMPRAS_GOV_BRIDGE_CLEAR_CAPTURE_REQUEST,
        requestId
      },
      "*"
    );
  });
}

type ConnectionFormState = {
  provider: MonitoringProvider;
  portalId: string;
  sessionItemUrl: string;
  sessionProcessId: string;
  apiPollUrl: string;
  apiBearerToken: string;
  comprasGovProcessId: string;
  comprasGovCaptchaToken: string;
  comprasGovCookie: string;
  comprasGovBaseUrl: string;
  comprasGovReferer: string;
  comprasGovPageCount: string;
  comprasGovPageSize: string;
  emailHost: string;
  emailPort: string;
  emailSecure: boolean;
  emailUser: string;
  emailPassword: string;
  portalEmail: string;
  portalPassword: string;
};

const defaultConnectionForm: ConnectionFormState = {
  provider: "SESSION",
  portalId: "comprasgov",
  sessionItemUrl: "",
  sessionProcessId: "",
  apiPollUrl: "",
  apiBearerToken: "",
  comprasGovProcessId: "",
  comprasGovCaptchaToken: "",
  comprasGovCookie: "",
  comprasGovBaseUrl: "",
  comprasGovReferer: "",
  comprasGovPageCount: "",
  comprasGovPageSize: "",
  emailHost: "",
  emailPort: "993",
  emailSecure: true,
  emailUser: "",
  emailPassword: "",
  portalEmail: "",
  portalPassword: ""
};

const severityOptions: Array<{ value: "all" | MonitoringSeverity; label: string }> = [
  { value: "all", label: "Todas" },
  { value: "critical", label: "Crítico" },
  { value: "high", label: "Alto" },
  { value: "medium", label: "Médio" },
  { value: "low", label: "Baixo" }
];

const priorityOptions: Array<{
  value: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
  label: string;
}> = [
  { value: "LOW", label: "Baixa" },
  { value: "MEDIUM", label: "Média" },
  { value: "HIGH", label: "Alta" },
  { value: "CRITICAL", label: "Crítica" }
];

export function MonitoringV2Dashboard() {
  const [events, setEvents] = useState<MonitoringEvent[]>([]);
  const [totalEvents, setTotalEvents] = useState(0);
  const [comprasGovProcesses, setComprasGovProcesses] = useState<ComprasGovActiveProcess[]>([]);
  const [selectedProcessId, setSelectedProcessId] = useState("");
  const [processSnapshotError, setProcessSnapshotError] = useState<string | null>(null);
  const [items, setItems] = useState<MonitoringItem[]>([]);
  const [portalCards, setPortalCards] = useState<PortalCardItem[]>([]);
  const [severity, setSeverity] = useState<"all" | MonitoringSeverity>("all");
  const [portalFilter, setPortalFilter] = useState("");
  const [activeView, setActiveView] = useState<MonitoringWorkspaceView>("summary");
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [isRunning, setIsRunning] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [quickUrl, setQuickUrl] = useState("");
  const [quickDetecting, setQuickDetecting] = useState(false);
  const [quickDetection, setQuickDetection] = useState<DetectResponse | null>(null);
  const [quickError, setQuickError] = useState<string | null>(null);
  const [quickPriority, setQuickPriority] = useState<"LOW" | "MEDIUM" | "HIGH" | "CRITICAL">("HIGH");
  const [quickMatchKeywords, setQuickMatchKeywords] = useState("");
  const [quickAlertChannels, setQuickAlertChannels] = useState<Array<"INAPP" | "EMAIL" | "WHATSAPP">>([
    "INAPP",
    "WHATSAPP",
    "EMAIL"
  ]);
  const [isCreatingItem, setIsCreatingItem] = useState(false);

  const [showConnectionModal, setShowConnectionModal] = useState(false);
  const [connectionModalTitle, setConnectionModalTitle] = useState("Conectar portal");
  const [connectionForm, setConnectionForm] = useState<ConnectionFormState>(defaultConnectionForm);
  const [showAdvancedConnectionFields, setShowAdvancedConnectionFields] = useState(false);
  const [isLoginPopupOpen, setIsLoginPopupOpen] = useState(false);
  const [isStartingCloudLogin, setIsStartingCloudLogin] = useState(false);
  const [isCapturingAutomaticSession, setIsCapturingAutomaticSession] = useState(false);
  const [isCheckingBridge, setIsCheckingBridge] = useState(false);
  const [isBridgeInstalled, setIsBridgeInstalled] = useState<boolean | null>(null);
  const [isSavingConnection, setIsSavingConnection] = useState(false);
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [connectionNotice, setConnectionNotice] = useState<string | null>(null);
  const [expandedEventId, setExpandedEventId] = useState<string | null>(null);
  const [markingEventId, setMarkingEventId] = useState<string | null>(null);
  const [isMarkingAllRead, setIsMarkingAllRead] = useState(false);

  const lastAlertSignatureRef = useRef<string | null>(null);
  const loginPopupRef = useRef<Window | null>(null);
  const loginPopupWatcherRef = useRef<number | null>(null);
  const cloudSessionIdRef = useRef<string | null>(null);
  const cloudSessionPollRef = useRef<number | null>(null);
  const cloudSessionEndpointRef = useRef<string | null>(null);
  const cloudSessionPortalRef = useRef<string | null>(null);

  function stopLoginPopupWatcher() {
    if (loginPopupWatcherRef.current) {
      window.clearInterval(loginPopupWatcherRef.current);
      loginPopupWatcherRef.current = null;
    }
  }

  function stopCloudSessionPolling() {
    if (cloudSessionPollRef.current) {
      window.clearInterval(cloudSessionPollRef.current);
      cloudSessionPollRef.current = null;
    }
  }

  function closeLoginPopup() {
    stopLoginPopupWatcher();
    if (loginPopupRef.current && !loginPopupRef.current.closed) {
      try {
        loginPopupRef.current.close();
      } catch {
        // ignore browser restrictions
      }
    }
    loginPopupRef.current = null;
    setIsLoginPopupOpen(false);
  }

  async function cancelCloudSession(sessionId: string) {
    const endpoint = cloudSessionEndpointRef.current ?? "/api/monitoring-v2/comprasgov/cloud-session";
    const portal = cloudSessionPortalRef.current;
    const query = new URLSearchParams({
      id: sessionId
    });
    if (endpoint.includes("/portals/cloud-session") && portal) {
      query.set("portal", portal);
    }

    await fetch(`${endpoint}?${query.toString()}`, {
      method: "DELETE",
      cache: "no-store"
    }).catch(() => null);
  }

  async function pollCloudSessionStatus(sessionId: string) {
    const endpoint = cloudSessionEndpointRef.current ?? "/api/monitoring-v2/comprasgov/cloud-session";
    const portal = cloudSessionPortalRef.current;
    const query = new URLSearchParams({
      id: sessionId
    });
    if (endpoint.includes("/portals/cloud-session") && portal) {
      query.set("portal", portal);
    }
    const response = await fetch(`${endpoint}?${query.toString()}`, {
      method: "GET",
      cache: "no-store"
    });

    const payload = (await response.json().catch(() => null)) as
      | { error?: string; session?: ComprasGovCloudSession }
      | null;

    if (!response.ok || !payload?.session) {
      setConnectionError(
        toFriendlyCloudLoginError(payload?.error, "Falha ao validar sessão em nuvem do portal.")
      );
      stopCloudSessionPolling();
      return;
    }

    const session = payload.session;
    if (session.status === "CAPTURED") {
      stopCloudSessionPolling();
      cloudSessionIdRef.current = null;
      cloudSessionEndpointRef.current = null;
      cloudSessionPortalRef.current = null;
      closeLoginPopup();
      setShowConnectionModal(false);
      setConnectionError(null);
      setConnectionForm(defaultConnectionForm);
      setConnectionNotice(
        "Conexão validada. O monitoramento do Compras.gov foi ativado automaticamente em segundo plano."
      );
      void loadAll();
      return;
    }

    if (session.status === "FAILED" || session.status === "EXPIRED" || session.status === "CANCELED") {
      stopCloudSessionPolling();
      cloudSessionIdRef.current = null;
      cloudSessionEndpointRef.current = null;
      cloudSessionPortalRef.current = null;
      closeLoginPopup();
      setConnectionError(
        toFriendlyCloudLoginError(session.error, "Falha ao validar login do portal em nuvem.")
      );
      return;
    }
  }

  const loadAll = useCallback(async () => {
    setIsLoading(true);
    try {
      const targetPortal = portalFilter.trim().toLowerCase();
      const severityQuery =
        COMPRAS_GOV_ONLY_MODE || severity === "all" ? "" : `&severity=${severity}`;
      const portalQuery = targetPortal ? `&portal=${targetPortal}` : "";

      const [eventsRes, itemsRes, portalsRes, processesRes] = await Promise.all([
        fetchWithTimeout(`/api/monitoring-v2/events?page=1&pageSize=500${severityQuery}${portalQuery}`, {
          method: "GET",
          cache: "no-store"
        }),
        fetchWithTimeout(`/api/monitoring-v2/items?status=ALL${portalQuery}`, {
          method: "GET",
          cache: "no-store"
        }),
        fetchWithTimeout("/api/monitoring-v2/portals", {
          method: "GET",
          cache: "no-store"
        }),
        COMPRAS_GOV_ONLY_MODE
          ? fetchWithTimeout("/api/monitoring-v2/comprasgov/processes", {
              method: "GET",
              cache: "no-store"
            })
          : Promise.resolve(null)
      ]);

      if (eventsRes.ok) {
        const payload = (await eventsRes.json()) as { total?: number; items?: MonitoringEvent[] };
        const filteredEvents = (payload.items ?? []).filter(
          (event) => !COMPRAS_GOV_ONLY_MODE || isFocusedPortalId(event.portal)
        );
        setEvents(filteredEvents);
        setTotalEvents(filteredEvents.length);
      }
      if (itemsRes.ok) {
        const payload = (await itemsRes.json()) as { items?: MonitoringItem[] };
        const filteredItems = (payload.items ?? []).filter(
          (item) => !COMPRAS_GOV_ONLY_MODE || isFocusedPortalId(item.portalMeta?.id)
        );
        setItems(filteredItems);
      }
      if (portalsRes.ok) {
        const payload = (await portalsRes.json()) as { items?: PortalCardItem[] };
        const filteredPortalCards = (payload.items ?? []).filter(
          (entry) => !COMPRAS_GOV_ONLY_MODE || isFocusedPortalId(entry.portal.id)
        );
        setPortalCards(filteredPortalCards);
      }
      if (COMPRAS_GOV_ONLY_MODE && processesRes) {
        if (processesRes.ok) {
          const payload = (await processesRes.json()) as {
            items?: ComprasGovActiveProcess[];
            sessionExpired?: boolean;
            sessionHint?: string | null;
          };
          setComprasGovProcesses(payload.items ?? []);
          setProcessSnapshotError(
            payload.sessionExpired
              ? payload.sessionHint ??
                  "Sessão do Compras.gov expirada. Faça reconexão para atualizar os processos ativos."
              : null
          );
        } else {
          const payload = (await processesRes.json().catch(() => null)) as
            | { error?: string }
            | null;
          setComprasGovProcesses([]);
          setProcessSnapshotError(
            payload?.error ?? "Falha ao carregar processos ativos do Compras.gov."
          );
        }
      }
      setError(null);
    } catch {
      setError("Falha ao carregar monitoramento.");
    } finally {
      setIsLoading(false);
    }
  }, [portalFilter, severity]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    const timer = setInterval(() => {
      void loadAll();
    }, REFRESH_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [loadAll]);

  useEffect(() => {
    if (!soundEnabled || events.length === 0) return;
    const candidate = events[0];
    if (!candidate) return;
    const signature = `${candidate.id}:${candidate.timestamp}`;
    if (lastAlertSignatureRef.current === signature) return;
    lastAlertSignatureRef.current = signature;
    playAlertTone();
  }, [events, soundEnabled]);

  useEffect(() => {
    const url = quickUrl.trim();
    if (url.length < 12) {
      setQuickDetection(null);
      setQuickError(null);
      return;
    }

    const timeout = setTimeout(async () => {
      setQuickDetecting(true);
      try {
        const response = await fetch("/api/monitoring-v2/detect", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ url })
        });
        if (!response.ok) {
          const payload = (await response.json().catch(() => null)) as { error?: string } | null;
          setQuickError(payload?.error ?? "Não foi possível detectar o portal.");
          return;
        }
        const payload = (await response.json()) as { detection: DetectResponse };
        setQuickDetection(payload.detection);
        setQuickError(null);
      } catch {
        setQuickError("Falha ao detectar portal.");
      } finally {
        setQuickDetecting(false);
      }
    }, 450);

    return () => clearTimeout(timeout);
  }, [quickUrl]);

  const hasConnectedDetectedPortal = useMemo(() => {
    if (!quickDetection) return false;
    return portalCards.some(
      (entry) =>
        entry.portal.id === quickDetection.portal.id &&
        entry.connection &&
        ["ACTIVE", "PAUSED"].includes(entry.connection.status)
    );
  }, [portalCards, quickDetection]);

  const criticalCount = useMemo(() => events.filter((event) => event.severity === "critical").length, [events]);
  const highCount = useMemo(() => events.filter((event) => event.severity === "high").length, [events]);
  const activeConnections = useMemo(
    () =>
      portalCards.filter(
        (entry) =>
          (!COMPRAS_GOV_ONLY_MODE || isFocusedPortalId(entry.portal.id)) &&
          entry.connection?.status === "ACTIVE"
      ).length,
    [portalCards]
  );
  const hasActiveConnectionWithoutItems = useMemo(
    () =>
      portalCards.some(
        (entry) =>
          (!COMPRAS_GOV_ONLY_MODE || isFocusedPortalId(entry.portal.id)) &&
          entry.connection?.status === "ACTIVE" &&
          entry.monitoredItems === 0
      ),
    [portalCards]
  );
  const isComprasGovPortalSelected = useMemo(
    () => connectionForm.portalId.trim().toLowerCase() === "comprasgov",
    [connectionForm.portalId]
  );
  const connectionModalSubtitle = useMemo(() => {
    const portalId = connectionForm.portalId.trim().toLowerCase();
    const isBatchListPortal = portalId === "bll" || portalId === "bnc";
    if (isComprasGovPortalSelected && connectionForm.provider !== "EMAIL") {
      return COMPRAS_GOV_ONLY_MODE
        ? "Conecte o Compras.gov pelo navegador local e capture a sessão automaticamente (sem CDP)."
        : "Passo 1 de 2: salve a conexão. Depois cadastre o link da licitação em Cadastro rápido por link.";
    }
    if (isBatchListPortal && connectionForm.provider !== "EMAIL") {
      return "Conecte o portal. O sistema passa a monitorar automaticamente as mensagens dos processos ativos.";
    }
    return "Fluxo guiado sem JSON para o cliente final.";
  }, [connectionForm.portalId, connectionForm.provider, isComprasGovPortalSelected]);
  const isConnectionFormInvalid = useMemo(() => {
    if (connectionForm.provider === "API") {
      if (isComprasGovPortalSelected) {
        return false;
      }

      return connectionForm.apiPollUrl.trim().length === 0;
    }

    if (connectionForm.provider === "EMAIL") {
      return (
        connectionForm.emailHost.trim().length === 0 ||
        connectionForm.emailUser.trim().length === 0 ||
        connectionForm.emailPassword.trim().length === 0
      );
    }

    return false;
  }, [connectionForm, isComprasGovPortalSelected]);
  const focusedPortalCards = useMemo(() => {
    if (COMPRAS_GOV_ONLY_MODE) {
      return portalCards.filter((entry) => isFocusedPortalId(entry.portal.id));
    }
    return portalCards;
  }, [portalCards]);
  const selectablePortalCards = useMemo(() => {
    if (COMPRAS_GOV_ONLY_MODE) {
      return portalCards.filter((entry) => isFocusedPortalId(entry.portal.id));
    }
    return portalCards;
  }, [portalCards]);
  const isBatchListPortalSelected = useMemo(
    () => {
      const portalId = connectionForm.portalId.trim().toLowerCase();
      return portalId === "bll" || portalId === "bnc";
    },
    [connectionForm.portalId]
  );
  const isFocusedPortalSelected = isComprasGovPortalSelected || isBatchListPortalSelected;
  const bridgeEvents = useMemo(
    () => [...events].sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()),
    [events]
  );
  const comprasGovEvents = useMemo(
    () =>
      events
        .filter((event) => event.portal === COMPRAS_GOV_PORTAL_ID)
        .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()),
    [events]
  );
  const unreadBridgeEvents = useMemo(
    () => bridgeEvents.filter((event) => !event.readAt).length,
    [bridgeEvents]
  );
  const unreadComprasGovEvents = useMemo(
    () => comprasGovEvents.filter((event) => !event.readAt).length,
    [comprasGovEvents]
  );
  const emailEnabledItems = useMemo(
    () => items.filter((item) => item.alertChannels.includes("EMAIL")).length,
    [items]
  );
  const whatsappEnabledItems = useMemo(
    () => items.filter((item) => item.alertChannels.includes("WHATSAPP")).length,
    [items]
  );
  const recentBridgeEvents = useMemo(() => bridgeEvents.slice(0, 6), [bridgeEvents]);
  const recentComprasGovEvents = useMemo(() => comprasGovEvents.slice(0, 6), [comprasGovEvents]);
  const processStatsById = useMemo(() => {
    const map = new Map<string, { total: number; unread: number; lastAt: string }>();
    for (const event of bridgeEvents) {
      const key = normalizeProcessIdentifier(event.processId);
      if (!key) {
        continue;
      }

      const current = map.get(key) ?? {
        total: 0,
        unread: 0,
        lastAt: event.timestamp
      };
      current.total += 1;
      if (!event.readAt) {
        current.unread += 1;
      }
      if (new Date(event.timestamp).getTime() > new Date(current.lastAt).getTime()) {
        current.lastAt = event.timestamp;
      }
      map.set(key, current);
    }
    return map;
  }, [bridgeEvents]);
  const processesWithUnreadCount = useMemo(
    () => Array.from(processStatsById.values()).filter((entry) => entry.unread > 0).length,
    [processStatsById]
  );

  const selectedProcessEvents = useMemo(() => {
    const selectedKey = normalizeProcessIdentifier(selectedProcessId);
    if (!selectedKey) {
      return comprasGovEvents;
    }
    return comprasGovEvents.filter(
      (event) => normalizeProcessIdentifier(event.processId) === selectedKey
    );
  }, [comprasGovEvents, selectedProcessId]);

  useEffect(() => {
    if (!expandedEventId) {
      return;
    }

    if (!comprasGovEvents.some((event) => event.id === expandedEventId)) {
      const timer = window.setTimeout(() => setExpandedEventId(null), 0);
      return () => window.clearTimeout(timer);
    }
  }, [comprasGovEvents, expandedEventId]);

  useEffect(() => {
    if (comprasGovProcesses.length === 0) {
      const timer = window.setTimeout(() => setSelectedProcessId(""), 0);
      return () => window.clearTimeout(timer);
    }

    const selectedKey = normalizeProcessIdentifier(selectedProcessId);
    const hasSelected = comprasGovProcesses.some(
      (process) => normalizeProcessIdentifier(process.processId) === selectedKey
    );

    if (!hasSelected) {
      const nextProcessId = comprasGovProcesses[0]?.processId ?? "";
      const timer = window.setTimeout(() => setSelectedProcessId(nextProcessId), 0);
      return () => window.clearTimeout(timer);
    }
  }, [comprasGovProcesses, selectedProcessId]);

  useEffect(() => {
    return () => {
      stopCloudSessionPolling();
      stopLoginPopupWatcher();
      if (cloudSessionIdRef.current) {
        void cancelCloudSession(cloudSessionIdRef.current);
        cloudSessionIdRef.current = null;
      }
      cloudSessionEndpointRef.current = null;
      cloudSessionPortalRef.current = null;
      if (loginPopupRef.current && !loginPopupRef.current.closed) {
        loginPopupRef.current.close();
      }
    };
  }, []);

  useEffect(() => {
    if (!showConnectionModal) {
      const timer = window.setTimeout(() => setIsBridgeInstalled(null), 0);
      return () => window.clearTimeout(timer);
    }

    if (!isComprasGovPortalSelected || connectionForm.provider === "EMAIL") {
      return;
    }

    void checkComprasGovBridgeAvailability({ silent: true });
  }, [showConnectionModal, isComprasGovPortalSelected, connectionForm.provider]);

  if (CLIENT_DESKTOP_BRIDGE_MODE) {
    return (
      <div className="p-6 lg:p-8">
        <div className="mx-auto max-w-7xl space-y-6">
          <section className="rounded-2xl border border-border bg-white p-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.2em] text-muted-foreground">
                  Ponte de notificacoes
                </p>
                <h2 className="mt-1 text-2xl font-semibold text-foreground">
                  Atualizacoes recebidas do aplicativo do cliente
                </h2>
                <p className="mt-2 max-w-3xl text-sm text-muted-foreground">
                  O app local faz a leitura e esta tela centraliza o recebimento das atualizacoes
                  para distribuir alertas por e-mail e WhatsApp.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  className="gap-2"
                  onClick={() => setSoundEnabled((v) => !v)}
                >
                  {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
                  Som {soundEnabled ? "ativo" : "mudo"}
                </Button>
                <Button type="button" variant="outline" className="gap-2" onClick={() => void loadAll()}>
                  <RefreshCw className="h-4 w-4" />
                  Atualizar
                </Button>
              </div>
            </div>

            <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <MetricCard label="Atualizações" value={String(bridgeEvents.length)} />
              <MetricCard label="Não lidas" value={String(unreadBridgeEvents)} tone="text-[text-amber-600 dark:text-amber-400]" />
              <MetricCard label="E-mail ativo" value={String(emailEnabledItems)} text-blue-600 dark:text-blue-400 />
              <MetricCard label="WhatsApp ativo" value={String(whatsappEnabledItems)} tone="text-[bg-emerald-600]" />
            </div>

            {connectionNotice ? (
              <div className="mt-4 rounded-xl border border-[bg-green-200 dark:bg-green-400/10] bg-green-50 dark:bg-green-400/10 px-3 py-2 text-sm text-[text-green-700 dark:text-green-300]">
                {connectionNotice}
              </div>
            ) : null}

            {error ? (
              <div className="mt-4 rounded-xl border border-[bg-red-100 dark:bg-red-400/10] bg-red-50 dark:bg-red-400/10 px-3 py-2 text-sm text-[bg-red-600 dark:bg-red-500]">
                {error}
              </div>
            ) : null}

            <div className="mt-5 flex flex-wrap gap-2 border-t border-border pt-4">
              {[
                { key: "summary", label: "Resumo" },
                { key: "events", label: "Entregas" },
                { key: "configuration", label: "Configuração" }
              ].map((view) => {
                const active = activeView === view.key;
                return (
                  <button
                    key={view.key}
                    type="button"
                    onClick={() => setActiveView(view.key as MonitoringWorkspaceView)}
                    className={`rounded-full border px-3 py-1.5 text-sm font-medium transition-colors ${
                      active
                        ? "border-blue-600 bg-blue-50 dark:border-blue-400 dark:bg-blue-950/30 dark:text-blue-400"
                        : "border-border text-muted-foreground hover:bg-background"
                    }`}
                  >
                    {view.label}
                  </button>
                );
              })}
              <Link
                href="/monitoring/messages"
                className="rounded-full border border-border px-3 py-1.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-background"
              >
                Mensagens
              </Link>
              <Link
                href="/monitoring/download"
                className="rounded-full border border-border px-3 py-1.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-background"
              >
                Baixar Monitor
              </Link>
            </div>
          </section>

          {activeView === "summary" ? (
            <div className="grid gap-6 xl:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]">
              <section className="rounded-2xl border border-border bg-white p-5">
                <h3 className="text-lg font-semibold text-foreground">Status da ponte</h3>
                <p className="mt-1 text-sm text-muted-foreground">
                  A captura roda no aplicativo do cliente. Aqui voce acompanha somente o estado do
                  recebimento e da distribuicao.
                </p>

                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  <SummaryTile
                    label="Fontes ativas"
                    value={String(activeConnections)}
                    hint="Aplicativos ou conectores enviando atualização"
                  />
                  <SummaryTile
                    label="Processos com novidade"
                    value={String(processesWithUnreadCount)}
                    hint="Pregoes com novas mensagens recebidas"
                  />
                  <SummaryTile
                    label="Itens com e-mail"
                    value={String(emailEnabledItems)}
                    hint="Itens com entrega por e-mail"
                  />
                  <SummaryTile
                    label="Itens com WhatsApp"
                    value={String(whatsappEnabledItems)}
                    hint="Itens com entrega por WhatsApp"
                  />
                </div>

                <div className="mt-4 space-y-2">
                  {focusedPortalCards.slice(0, 4).map((card) => (
                    <div
                      key={card.portal.id}
                      className="flex items-center justify-between rounded-xl border border-border bg-background px-3 py-3"
                    >
                      <div className="flex items-center gap-3">
                        <PortalLogo portal={card.portal} />
                        <div>
                          <p className="text-sm font-semibold text-foreground">{card.portal.name}</p>
                          <p className="text-xs text-muted-foreground">
                            {card.connection?.lastSyncAt
                              ? `Ultimo sync ${formatDateTime(card.connection.lastSyncAt)}`
                              : "Aguardando primeiro envio"}
                          </p>
                        </div>
                      </div>
                      <StatusBadge status={card.connection?.status ?? "DISCONNECTED"} />
                    </div>
                  ))}
                  {focusedPortalCards.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-gray-300 bg-background px-3 py-4 text-center text-sm text-muted-foreground">
                      Nenhuma fonte ativa no momento.
                    </div>
                  ) : null}
                </div>
              </section>

              <section className="rounded-2xl border border-border bg-white p-5">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h3 className="text-lg font-semibold text-foreground">Ultimas atualizacoes</h3>
                    <p className="mt-1 text-sm text-muted-foreground">
                      Visao rapida das mensagens recebidas pela ponte.
                    </p>
                  </div>
                  <Button type="button" size="sm" variant="outline" onClick={() => setActiveView("events")}>
                    Ver tudo
                  </Button>
                </div>

                <div className="mt-4 space-y-3">
                  {recentBridgeEvents.map((event) => (
                    <article key={event.id} className="rounded-xl border border-border bg-background p-3">
                      <div className="flex items-center justify-between gap-3">
                        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                          {event.portalMeta?.name ?? event.portal}
                        </p>
                        <span className="text-xs text-muted-foreground">{formatDateTime(event.timestamp)}</span>
                      </div>
                      <p className="mt-1 text-sm font-semibold text-foreground">
                        {event.title || event.message}
                      </p>
                      <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">
                        {event.description || event.message}
                      </p>
                    </article>
                  ))}
                  {recentBridgeEvents.length === 0 && !isLoading ? (
                    <div className="rounded-xl border border-dashed border-gray-300 bg-background px-3 py-4 text-center text-sm text-muted-foreground">
                      Ainda nao existem atualizacoes recebidas.
                    </div>
                  ) : null}
                </div>
              </section>
            </div>
          ) : null}

          {activeView === "events" ? (
            <section className="rounded-2xl border border-border bg-white p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-lg font-semibold text-foreground">Entregas e atualizacoes</h3>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Historico do que foi recebido do aplicativo local.
                  </p>
                </div>
                <span className="text-xs text-muted-foreground">
                  {isLoading ? "Atualizando..." : `${bridgeEvents.length} atualizacao(oes)`}
                </span>
              </div>

              <div className="mt-4 max-h-[720px] space-y-3 overflow-y-auto pr-1">
                {bridgeEvents.map((event) => (
                  <article key={event.id} className="rounded-xl border border-border bg-background p-4">
                    <div className="flex items-center justify-between gap-3">
                      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                        {event.portalMeta?.name ?? event.portal}
                      </p>
                      <span className="text-xs text-muted-foreground">{formatDateTime(event.timestamp)}</span>
                    </div>
                    <p className="mt-1 text-sm font-semibold text-foreground">
                      {event.title || event.message}
                    </p>
                    <p className="mt-1 text-sm text-muted-foreground">{event.description || event.message}</p>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <span className="rounded-full border border-border px-2 py-0.5 text-xs text-muted-foreground">
                        {event.eventType}
                      </span>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-xs ${
                          event.readAt
                            ? "border-gray-300 bg-[bg-gray-100 dark:bg-gray-800] text-muted-foreground"
                            : "border-blue-200 bg-blue-50 dark:bg-blue-950/30 text-blue-600 dark:text-blue-400"
                        }`}
                      >
                        {event.readAt ? "Lida" : "Nova"}
                      </span>
                    </div>
                  </article>
                ))}
                {bridgeEvents.length === 0 && !isLoading ? (
                  <div className="rounded-xl border border-dashed border-gray-300 bg-background p-6 text-center text-sm text-muted-foreground">
                    Sem atualizacoes para os filtros atuais.
                  </div>
                ) : null}
              </div>
            </section>
          ) : null}

          {activeView === "configuration" ? (
            <div className="grid gap-6 xl:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]">
              <section className="rounded-2xl border border-border bg-white p-5">
                <h3 className="text-lg font-semibold text-foreground">Canais de entrega</h3>
                <p className="mt-1 text-sm text-muted-foreground">
                  Esta camada so distribui notificacoes. O aplicativo local continua responsavel pela leitura.
                </p>

                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  <SummaryTile
                    label="Itens por e-mail"
                    value={String(emailEnabledItems)}
                    hint="Recebem alerta por e-mail"
                  />
                  <SummaryTile
                    label="Itens por WhatsApp"
                    value={String(whatsappEnabledItems)}
                    hint="Recebem alerta por WhatsApp"
                  />
                </div>

                <div className="mt-4 rounded-xl border border-border bg-background px-4 py-4 text-sm text-muted-foreground">
                  Quando o app do cliente enviar uma nova atualizacao, esta ponte consolida o evento
                  e encaminha para os canais configurados no item monitorado.
                </div>
              </section>

              <section className="rounded-2xl border border-border bg-white p-5">
                <h3 className="text-lg font-semibold text-foreground">Itens monitorados</h3>
                <p className="mt-1 text-sm text-muted-foreground">
                  Itens e processos que ja possuem entrega configurada nesta ponte.
                </p>

                <div className="mt-4 space-y-3">
                  {items.map((item) => (
                    <article key={item.id} className="rounded-xl border border-border bg-background p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                            {item.portalMeta.name}
                          </p>
                          <p className="mt-1 text-sm font-semibold text-foreground">
                            {item.title || "Item monitorado"}
                          </p>
                          <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{item.sourceUrl}</p>
                        </div>
                        <StatusBadge
                          status={
                            item.status === "ACTIVE"
                              ? "ACTIVE"
                              : item.status === "PAUSED"
                                ? "PAUSED"
                                : item.status === "EXPIRED"
                                  ? "EXPIRED"
                                  : item.status === "ERROR"
                                    ? "ERROR"
                                    : "DISCONNECTED"
                          }
                        />
                      </div>

                      <div className="mt-3 flex flex-wrap gap-1">
                        {item.alertChannels.map((channel) => (
                          <span
                            key={`${item.id}-${channel}`}
                            className="rounded-full border border-border bg-white px-2 py-0.5 text-[10px] font-medium text-muted-foreground"
                          >
                            {channel}
                          </span>
                        ))}
                        {item.matchKeywords.length > 0 ? (
                          <span className="rounded-full border border-[bg-blue-100 dark:bg-blue-400/10] bg-blue-50 dark:bg-blue-950/30 px-2 py-0.5 text-[10px] font-medium text-blue-600 dark:text-blue-400">
                            {item.matchKeywords.length} termo(s)
                          </span>
                        ) : null}
                      </div>
                    </article>
                  ))}
                  {items.length === 0 && !isLoading ? (
                    <div className="rounded-xl border border-dashed border-gray-300 bg-background px-3 py-4 text-center text-sm text-muted-foreground">
                      Nenhum item com entrega configurada ainda.
                    </div>
                  ) : null}
                </div>
              </section>
            </div>
          ) : null}
        </div>
      </div>
    );
  }
  function openConnectionModal(title: string, portalId: string) {
    const normalizedPortalId = portalId.trim().toLowerCase();
    setConnectionModalTitle(title);
    setConnectionError(null);
    setConnectionForm((current) => ({
      ...defaultConnectionForm,
      provider:
        COMPRAS_GOV_ONLY_MODE && isFocusedPortalId(normalizedPortalId)
          ? "SESSION"
          : normalizedPortalId === "comprasgov"
            ? "SESSION"
            : current.provider,
      portalId
    }));
    setShowAdvancedConnectionFields(false);
    setShowConnectionModal(true);
  }

  function openComprasGovExtensionInstallGuide() {
    if (typeof window === "undefined") {
      return;
    }
    window.open(COMPRAS_GOV_EXTENSION_INSTALL_URL, "_blank", "noopener,noreferrer");
  }

  async function checkComprasGovBridgeAvailability(input?: { silent?: boolean }) {
    const silent = Boolean(input?.silent);
    setIsCheckingBridge(true);
    try {
      const available = await pingComprasGovBridge();
      setIsBridgeInstalled(available);
      if (!available && !silent) {
        setConnectionError(
          "Extensão não detectada. Instale/ative a Licitacheck Session Bridge para continuar."
        );
      } else if (available && !silent) {
        setConnectionError(null);
        setConnectionNotice("Extensão detectada com sucesso. Pode seguir para o login Gov.br.");
      }
      return available;
    } finally {
      setIsCheckingBridge(false);
    }
  }

  async function captureComprasGovAutomaticSession() {
    setIsCapturingAutomaticSession(true);
    setConnectionError(null);
    let hasLocalCapture = false;

    try {
      const bridgeAvailable =
        isBridgeInstalled === true
          ? true
          : await checkComprasGovBridgeAvailability({ silent: true });
      if (!bridgeAvailable) {
        setConnectionError(
          "Extensão não detectada. Instale/ative a Licitacheck Session Bridge e tente novamente."
        );
        return;
      }

      const capture = await requestComprasGovBridgeCapture();
      hasLocalCapture = true;
      const response = await fetchWithTimeout(
        "/api/monitoring-v2/comprasgov/session-capture",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify(capture)
        },
        25_000
      );

      const payload = (await response.json().catch(() => null)) as
        | {
            error?: string;
          }
        | null;

      if (!response.ok) {
        setConnectionError(
          toFriendlyCloudLoginError(
            payload?.error,
            "Falha ao capturar sessão automática do Compras.gov."
          )
        );
        return;
      }

      stopCloudSessionPolling();
      cloudSessionIdRef.current = null;
      cloudSessionEndpointRef.current = null;
      cloudSessionPortalRef.current = null;
      closeLoginPopup();
      setShowConnectionModal(false);
      setConnectionError(null);
      setConnectionForm(defaultConnectionForm);
      setConnectionNotice(
        "Conexão validada. O monitoramento do Compras.gov foi ativado automaticamente em segundo plano."
      );
      await loadAll();
    } catch (error) {
      const rawMessage = error instanceof Error ? error.message : "";
      const normalizedMessage = rawMessage.trim().toLowerCase();
      const isValidationTimeout =
        hasLocalCapture &&
        (normalizedMessage.includes("tempo de resposta esgotado") ||
          normalizedMessage.includes("signal is aborted") ||
          normalizedMessage.includes("aborted without reason"));

      if (isValidationTimeout) {
        stopCloudSessionPolling();
        cloudSessionIdRef.current = null;
        cloudSessionEndpointRef.current = null;
        cloudSessionPortalRef.current = null;
        closeLoginPopup();
        setShowConnectionModal(false);
        setConnectionError(null);
        setConnectionForm(defaultConnectionForm);
        setConnectionNotice(
          "Sessão capturada. A validação final segue em segundo plano; atualize em alguns segundos."
        );
        void loadAll();
        return;
      }

      setConnectionError(
        toFriendlyCloudLoginError(
          rawMessage,
          "Falha ao capturar sessão automática do Compras.gov."
        )
      );
    } finally {
      setIsCapturingAutomaticSession(false);
    }
  }

  async function openPortalLoginPopup(portalId: string) {
    if (typeof window === "undefined") {
      return;
    }

    const normalizedPortalId = portalId.trim().toLowerCase();
    const isComprasGovPortal = normalizedPortalId === COMPRAS_GOV_PORTAL_ID;
    const isBatchListPortal = normalizedPortalId === "bll" || normalizedPortalId === "bnc";
    const portalLabel =
      normalizedPortalId === COMPRAS_GOV_PORTAL_ID
        ? "Compras.gov"
        : normalizedPortalId === "bll"
          ? "BLL Compras"
          : normalizedPortalId === "bnc"
            ? "BNC Compras"
            : "portal";

    setIsStartingCloudLogin(true);
    setConnectionError(null);

    const width = 980;
    const height = 760;
    const left = Math.max(0, window.screenX + Math.round((window.outerWidth - width) / 2));
    const top = Math.max(0, window.screenY + Math.round((window.outerHeight - height) / 2));
    try {
      if (cloudSessionIdRef.current) {
        await cancelCloudSession(cloudSessionIdRef.current);
        cloudSessionIdRef.current = null;
      }
      cloudSessionEndpointRef.current = null;
      cloudSessionPortalRef.current = null;
      stopCloudSessionPolling();

      if (isComprasGovPortal) {
        const bridgeAvailable =
          isBridgeInstalled === true
            ? true
            : await checkComprasGovBridgeAvailability({ silent: true });
        if (!bridgeAvailable) {
          setConnectionError(
            "Instale primeiro a extensão Licitacheck Session Bridge para seguir com o login."
          );
          return;
        }

        await clearComprasGovBridgeCapture().catch(() => false);

        const popup = window.open(
          COMPRAS_GOV_LOGIN_URL,
          "comprasgov-login",
          LOGIN_POPUP_FEATURES(width, height, left, top)
        );

        if (!popup) {
          setConnectionError("Seu navegador bloqueou o pop-up. Libere pop-ups e tente novamente.");
          return;
        }

        setConnectionNotice(
          "Janela de login aberta no seu navegador. Faça login no Gov.br e depois clique em Capturar sessão automática."
        );
        setIsLoginPopupOpen(true);
        loginPopupRef.current = popup;
        popup.focus();

        stopLoginPopupWatcher();
        loginPopupWatcherRef.current = window.setInterval(() => {
          if (!loginPopupRef.current || loginPopupRef.current.closed) {
            stopLoginPopupWatcher();
            loginPopupRef.current = null;
            setIsLoginPopupOpen(false);
            setConnectionNotice(
              "Se o login já foi concluído, clique em Capturar sessão automática para finalizar a conexão."
            );
          }
        }, 800);

        return;
      }

      const endpoint = isBatchListPortal
        ? "/api/monitoring-v2/portals/cloud-session"
        : "/api/monitoring-v2/comprasgov/cloud-session";

      const sessionResponse = await fetchWithTimeout(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: isBatchListPortal
          ? JSON.stringify({
              portal: normalizedPortalId,
              email: connectionForm.portalEmail.trim() || undefined,
              password: connectionForm.portalPassword.trim() || undefined
            })
          : JSON.stringify({
              cpf: connectionForm.portalEmail.trim() || undefined,
              password: connectionForm.portalPassword.trim() || undefined
            })
      }, 60_000);

      const sessionPayload = (await sessionResponse.json().catch(() => null)) as
        | {
            error?: string;
            session?: ComprasGovCloudSession;
          }
        | null;

      if (!sessionResponse.ok || !sessionPayload?.session?.loginUrl) {
        setConnectionError(
          toFriendlyCloudLoginError(
            sessionPayload?.error,
            `Não foi possível iniciar o login em nuvem de ${portalLabel}.`
          )
        );
        return;
      }

      const sessionId = sessionPayload.session.id;
      cloudSessionIdRef.current = sessionId;
      cloudSessionEndpointRef.current = endpoint;
      cloudSessionPortalRef.current = isBatchListPortal ? normalizedPortalId : null;

      const popup = window.open(
        sessionPayload.session.loginUrl || COMPRAS_GOV_LOGIN_URL,
        "comprasgov-login",
        LOGIN_POPUP_FEATURES(width, height, left, top)
      );

      if (!popup) {
        await cancelCloudSession(sessionId);
        cloudSessionIdRef.current = null;
        cloudSessionEndpointRef.current = null;
        cloudSessionPortalRef.current = null;
        setConnectionError("Seu navegador bloqueou o pop-up. Libere pop-ups e tente novamente.");
        return;
      }

      setConnectionNotice(
        isBatchListPortal
          ? "Janela de login aberta. Faça login no portal e entre na tela de mensagens/processo para validar a conexão."
          : "Janela de login aberta. Faça login no portal. A conexão será validada automaticamente."
      );
      setIsLoginPopupOpen(true);
      loginPopupRef.current = popup;
      popup.focus();

      stopCloudSessionPolling();
      cloudSessionPollRef.current = window.setInterval(() => {
        if (!cloudSessionIdRef.current) {
          stopCloudSessionPolling();
          return;
        }

        void pollCloudSessionStatus(cloudSessionIdRef.current);
      }, 2_500);

      stopLoginPopupWatcher();
      loginPopupWatcherRef.current = window.setInterval(() => {
        if (!loginPopupRef.current || loginPopupRef.current.closed) {
          stopLoginPopupWatcher();
          loginPopupRef.current = null;
          setIsLoginPopupOpen(false);
          if (cloudSessionIdRef.current) {
            void cancelCloudSession(cloudSessionIdRef.current);
            cloudSessionIdRef.current = null;
            cloudSessionEndpointRef.current = null;
            cloudSessionPortalRef.current = null;
            setConnectionError("Login em nuvem encerrado antes da validação. Abra o login novamente.");
          }
          stopCloudSessionPolling();
        }
      }, 800);
    } catch (error) {
      const fallbackMessage = isComprasGovPortal
        ? "Falha ao abrir login do Gov.br."
        : `Falha ao abrir login em nuvem de ${portalLabel}.`;
      setConnectionError(
        toFriendlyCloudLoginError(
          error instanceof Error ? error.message : "",
          fallbackMessage
        )
      );
    } finally {
      setIsStartingCloudLogin(false);
    }
  }

  async function runMonitoringNow() {
    setIsRunning(true);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20_000);
    try {
      const response = await fetch("/api/monitoring-v2/run", {
        method: "POST",
        signal: controller.signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          portal: COMPRAS_GOV_ONLY_MODE ? COMPRAS_GOV_PORTAL_ID : portalFilter.trim() || undefined,
          maxEvents: 200
        })
      });

      const payload = (await response.json().catch(() => null)) as
        | {
            error?: string;
            result?: {
              itemPollingResult?: {
                scannedItems?: number;
                generatedEvents?: number;
              };
            };
          }
        | null;

      if (!response.ok) {
        setConnectionError(payload?.error ?? "Falha ao executar monitoramento.");
        return;
      }

      const scannedItems = payload?.result?.itemPollingResult?.scannedItems;
      const generatedEvents = payload?.result?.itemPollingResult?.generatedEvents;
      if (
        typeof scannedItems === "number" &&
        typeof generatedEvents === "number" &&
        COMPRAS_GOV_ONLY_MODE
      ) {
        setConnectionNotice(
          `Varredura concluída: ${scannedItems} pregão(ões) verificado(s), ${generatedEvents} evento(s) novo(s).`
        );
      }
      setConnectionError(null);
      await loadAll();
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") {
        setConnectionError(null);
        setConnectionNotice(
          "Execução iniciada em segundo plano. A atualização pode levar alguns segundos para aparecer."
        );
        return;
      }
      setConnectionError(
        error instanceof Error ? error.message : "Falha ao executar monitoramento."
      );
    } finally {
      clearTimeout(timeout);
      setIsRunning(false);
    }
  }

  async function runItemNow(itemId: string) {
    await fetch("/api/monitoring-v2/items/run", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ itemId, maxEvents: 80 })
    });
    await loadAll();
  }

  async function markEventAsRead(eventId: string) {
    setMarkingEventId(eventId);
    try {
      const response = await fetch("/api/monitoring-v2/events", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          eventId
        })
      });

      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as { error?: string } | null;
        setConnectionError(payload?.error ?? "Falha ao marcar mensagem como lida.");
        return;
      }

      setConnectionError(null);
      await loadAll();
    } finally {
      setMarkingEventId(null);
    }
  }

  async function markAllComprasGovEventsAsRead() {
    setIsMarkingAllRead(true);
    try {
      const response = await fetch("/api/monitoring-v2/events", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          markAll: true,
          portal: COMPRAS_GOV_PORTAL_ID
        })
      });

      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as { error?: string } | null;
        setConnectionError(payload?.error ?? "Falha ao marcar todas as mensagens como lidas.");
        return;
      }

      setConnectionError(null);
      await loadAll();
    } finally {
      setIsMarkingAllRead(false);
    }
  }

  async function createMonitoringItem() {
    if (!quickDetection) return;
    setIsCreatingItem(true);
    try {
      const matchKeywords = parseKeywordTokens(quickMatchKeywords);
      const response = await fetch("/api/monitoring-v2/items", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sourceUrl: quickUrl.trim(),
          portalId: quickDetection.portal.id,
          priority: quickPriority,
          alertChannels: quickAlertChannels,
          matchKeywords
        })
      });
      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as { error?: string } | null;
        setQuickError(payload?.error ?? "Falha ao cadastrar monitoramento.");
        return;
      }
      setQuickUrl("");
      setQuickDetection(null);
      setQuickError(null);
      setQuickMatchKeywords("");
      setConnectionNotice(
        COMPRAS_GOV_ONLY_MODE
          ? "Monitoramento iniciado. A atualização automática do Compras.gov está em execução."
          : "Monitoramento iniciado. Use Executar agora ou Testar para validar o primeiro ciclo."
      );
      await loadAll();
    } finally {
      setIsCreatingItem(false);
    }
  }

  function toggleQuickAlertChannel(channel: "INAPP" | "EMAIL" | "WHATSAPP") {
    setQuickAlertChannels((current) => {
      if (current.includes(channel)) {
        if (channel === "INAPP" || current.length === 1) {
          return current;
        }
        return current.filter((item) => item !== channel);
      }
      return [...current, channel];
    });
  }

  async function saveConnection() {
    setIsSavingConnection(true);
    setConnectionError(null);
    try {
      let config: Record<string, unknown> | undefined;
      try {
        config = buildConnectionConfig(connectionForm);
      } catch (error) {
        setConnectionError(error instanceof Error ? error.message : "Revise os dados da conexão.");
        return;
      }

      const response = await fetchWithTimeout("/api/monitoring-v2/connections", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider: connectionForm.provider,
          portal: connectionForm.portalId,
          status: "ACTIVE",
          config
        })
      }, 20_000);
      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as { error?: string } | null;
        setConnectionError(payload?.error ?? "Falha ao salvar conexão.");
        return;
      }
      const shouldAutoRunNow =
        COMPRAS_GOV_ONLY_MODE && connectionForm.portalId.trim().toLowerCase() === COMPRAS_GOV_PORTAL_ID;
      let shouldRunAfterSave = shouldAutoRunNow;
      let postSaveNotice = COMPRAS_GOV_ONLY_MODE
        ? "Conexão salva. A varredura automática do Compras.gov foi iniciada."
        : "Conexão salva. Próximo passo: cole o link da licitação em Cadastro rápido por link e clique em Iniciar monitoramento.";

      if (shouldAutoRunNow) {
        try {
          const validationResponse = await fetchWithTimeout("/api/monitoring-v2/comprasgov/processes", {
            method: "GET",
            cache: "no-store"
          }, 15_000);

          if (validationResponse.ok) {
            const validationPayload = (await validationResponse.json()) as {
              sessionExpired?: boolean;
              sessionHint?: string | null;
              items?: Array<unknown>;
            };

            if (validationPayload.sessionExpired) {
              shouldRunAfterSave = false;
              postSaveNotice =
                validationPayload.sessionHint ??
                "Sessão do Compras.gov não validada. Abra o login novamente e clique em Salvar conexão.";
            } else {
              const processCount = Array.isArray(validationPayload.items)
                ? validationPayload.items.length
                : 0;
              postSaveNotice =
                processCount > 0
                  ? `Conexão validada. ${processCount} processo(s) ativo(s) em seleção encontrado(s).`
                  : "Conexão validada. O monitoramento automático do Compras.gov está ativo.";
            }
          }
        } catch {
          // fallback to default notice
        }
      }

      closeLoginPopup();
      setConnectionNotice(postSaveNotice);
      setShowConnectionModal(false);
      setConnectionError(null);
      setConnectionForm(defaultConnectionForm);
      void loadAll();
      if (shouldRunAfterSave) {
        void runMonitoringNow();
      }
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") {
        setConnectionError("O salvamento demorou além do esperado. Tente novamente.");
      } else {
        setConnectionError(
          error instanceof Error ? error.message : "Falha ao salvar conexão."
        );
      }
    } finally {
      setIsSavingConnection(false);
    }
  }

  async function removeConnection(connectionId: string) {
    const confirmed = window.confirm("Remover esta conexão? Você pode cadastrar novamente depois.");
    if (!confirmed) {
      return;
    }
    setError(null);

    try {
      const response = await fetch("/api/monitoring-v2/connections", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: connectionId })
      });

      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as
          | { error?: string }
          | null;
        setError(payload?.error ?? "Falha ao remover conexão.");
        return;
      }

      setConnectionNotice("Conexão removida com sucesso.");
      await loadAll();
    } catch {
      setError("Falha de comunicação ao remover conexão.");
    }
  }

  async function removeItem(itemId: string) {
    const confirmed = window.confirm("Remover este item monitorado? Esta ação não pode ser desfeita.");
    if (!confirmed) {
      return;
    }
    setError(null);

    try {
      const response = await fetch("/api/monitoring-v2/items", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: itemId })
      });

      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as
          | { error?: string }
          | null;
        setError(payload?.error ?? "Falha ao remover item monitorado.");
        return;
      }

      setConnectionNotice("Item monitorado removido com sucesso.");
      await loadAll();
    } catch {
      setError("Falha de comunicação ao remover item monitorado.");
    }
  }

  return (
    <div className="p-6 lg:p-8">
      <div className="mx-auto max-w-7xl space-y-6">
        <section className="rounded-2xl border border-border bg-white p-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-muted-foreground">Monitoramento unificado v2</p>
              <h2 className="mt-1 text-2xl font-semibold text-foreground">Fluxo híbrido de eventos</h2>
              <p className="mt-2 text-sm text-muted-foreground">API oficial, sessão validada e IMAP no mesmo feed operacional.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" className="gap-2" onClick={() => setSoundEnabled((v) => !v)}>
                {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
                Som {soundEnabled ? "ativo" : "mudo"}
              </Button>
              <Button type="button" variant="outline" className="gap-2" onClick={() => void loadAll()}>
                <RefreshCw className="h-4 w-4" />
                Atualizar
              </Button>
              {!COMPRAS_GOV_ONLY_MODE ? (
                <Button type="button" className="gap-2 bg-primary hover:bg-primary/95" onClick={() => void runMonitoringNow()} disabled={isRunning}>
                  {isRunning ? <Loader2 className="h-4 w-4 animate-spin" /> : <Bell className="h-4 w-4" />}
                  Executar agora
                </Button>
              ) : null}
            </div>
          </div>

          <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <MetricCard label="Eventos" value={String(totalEvents)} />
            <MetricCard label="Críticos" value={String(criticalCount)} tone="text-[bg-red-600 dark:bg-red-500]" />
            <MetricCard label="Altos" value={String(highCount)} tone="text-[text-amber-600 dark:text-amber-400]" />
            <MetricCard label="Conexões ativas" value={String(activeConnections)} tone="text-[bg-emerald-600]" />
          </div>

          {connectionNotice ? (
            <div className="mt-4 rounded-xl border border-[bg-green-200 dark:bg-green-400/10] bg-green-50 dark:bg-green-400/10 px-3 py-2 text-sm text-[text-green-700 dark:text-green-300]">
              {connectionNotice}
            </div>
          ) : null}

          {!connectionNotice && hasActiveConnectionWithoutItems ? (
            <div className="mt-4 rounded-xl border border-[bg-amber-200 dark:bg-amber-400/10] bg-[bg-amber-50 dark:bg-amber-400/10] px-3 py-2 text-sm text-amber-700 dark:text-amber-300">
              {COMPRAS_GOV_ONLY_MODE
                ? "Conexão ativa. O monitoramento automático roda em segundo plano."
                : "Conexão ativa sem item monitorado. Para validar, use Cadastro rápido por link e clique em Iniciar monitoramento."}
            </div>
          ) : null}

          <div className="mt-5 flex flex-wrap gap-2 border-t border-border pt-4">
            {[
              { key: "summary", label: "Resumo" },
              { key: "events", label: "Eventos" },
              { key: "configuration", label: "Configuração" }
            ].map((view) => {
              const active = activeView === view.key;
              return (
                <button
                  key={view.key}
                  type="button"
                  onClick={() => setActiveView(view.key as MonitoringWorkspaceView)}
                  className={`rounded-full border px-3 py-1.5 text-sm font-medium transition-colors ${
                    active
                      ? "border-blue-600 bg-blue-50 dark:border-blue-400 dark:bg-blue-950/30 dark:text-blue-400"
                      : "border-border text-muted-foreground hover:bg-background"
                  }`}
                >
                  {view.label}
                </button>
              );
            })}
            <Link
              href="/monitoring/messages"
              className="rounded-full border border-border px-3 py-1.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-background"
            >
              Mensagens
            </Link>
            <Link
              href="/monitoring/download"
              className="rounded-full border border-border px-3 py-1.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-background"
            >
              Baixar Monitor
            </Link>
          </div>
        </section>

        {activeView === "summary" ? (
          <section className="grid gap-6 xl:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]">
            <div className="rounded-2xl border border-border bg-white p-5">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h3 className="text-lg font-semibold text-foreground">Resumo operacional</h3>
                  <p className="mt-1 text-sm text-muted-foreground">
                    O que esta ativo, o que exige atencao e onde vale agir primeiro.
                  </p>
                </div>
                <span className="text-xs text-muted-foreground">
                  {isLoading ? "Atualizando..." : `${focusedPortalCards.length} portal(is) no radar`}
                </span>
              </div>

              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <SummaryTile
                  label="Portais ativos"
                  value={String(activeConnections)}
                  hint="Conexões prontas para operar"
                />
                <SummaryTile
                  label="Processos em seleção"
                  value={String(comprasGovProcesses.length)}
                  hint="Pregoes ativos detectados"
                />
                <SummaryTile
                  label="Não lidas"
                  value={String(unreadComprasGovEvents)}
                  hint="Mensagens do pregoeiro pendentes"
                />
                <SummaryTile
                  label="Processos com novidade"
                  value={String(processesWithUnreadCount)}
                  hint="Entradas novas no historico"
                />
              </div>

              <div className="mt-4 space-y-2">
                {focusedPortalCards.slice(0, 3).map((card) => (
                  <div
                    key={card.portal.id}
                    className="flex items-center justify-between rounded-xl border border-border bg-background px-3 py-3"
                  >
                    <div className="flex items-center gap-3">
                      <PortalLogo portal={card.portal} />
                      <div>
                        <p className="text-sm font-semibold text-foreground">{card.portal.name}</p>
                        <p className="text-xs text-muted-foreground">
                          {card.connection?.lastSyncAt
                            ? `Ultimo sync ${formatDateTime(card.connection.lastSyncAt)}`
                            : "Sem sincronização recente"}
                        </p>
                      </div>
                    </div>
                    <StatusBadge status={card.connection?.status ?? "DISCONNECTED"} />
                  </div>
                ))}
                {focusedPortalCards.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-gray-300 bg-background px-3 py-4 text-center text-xs text-muted-foreground">
                    Nenhum portal focal disponivel no momento.
                  </div>
                ) : null}
              </div>
            </div>

            <div className="rounded-2xl border border-border bg-white p-5">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h3 className="text-lg font-semibold text-foreground">Ultimas mensagens</h3>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Visao rapida do que entrou no monitor sem abrir a tabela completa.
                  </p>
                </div>
                <Button type="button" size="sm" variant="outline" onClick={() => setActiveView("events")}>
                  Ver eventos
                </Button>
              </div>

              <div className="mt-4 space-y-3">
                {recentComprasGovEvents.map((event) => (
                  <article key={event.id} className="rounded-xl border border-border bg-background p-3">
                    <div className="flex items-center justify-between gap-3">
                      <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                        {event.portalMeta?.name ?? event.portal}
                      </p>
                      <span className="text-xs text-muted-foreground">{formatDateTime(event.timestamp)}</span>
                    </div>
                    <p className="mt-1 text-sm font-semibold text-foreground">
                      {event.title || event.message}
                    </p>
                    <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">
                      {event.description || event.message}
                    </p>
                  </article>
                ))}
                {recentComprasGovEvents.length === 0 && !isLoading ? (
                  <div className="rounded-xl border border-dashed border-gray-300 bg-background px-3 py-4 text-center text-sm text-muted-foreground">
                    Ainda nao existem eventos capturados.
                  </div>
                ) : null}
              </div>
            </div>
          </section>
        ) : null}

        {activeView === "events" && COMPRAS_GOV_ONLY_MODE ? (
          <section className="rounded-2xl border border-border bg-white p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-lg font-semibold text-foreground">Mensagens do pregoeiro</h3>
              <div className="flex items-center gap-2">
                <span className="text-xs text-muted-foreground">
                  {isLoading
                    ? "Atualizando..."
                    : `${comprasGovEvents.length} mensagem(ns) • ${unreadComprasGovEvents} não lida(s)`}
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-8"
                  disabled={isMarkingAllRead || unreadComprasGovEvents === 0}
                  onClick={() => void markAllComprasGovEventsAsRead()}
                >
                  {isMarkingAllRead ? (
                    <span className="inline-flex items-center gap-2">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Marcando...
                    </span>
                  ) : (
                    "Marcar todas como lidas"
                  )}
                </Button>
              </div>
            </div>
            <p className="mt-1 text-sm text-muted-foreground">
              Clique em uma linha para ver a mensagem completa.
            </p>
            <p className="mt-1 text-xs text-emerald-600 dark:text-emerald-400">
              Palavras-chave automáticas: CNPJ e nome da empresa do cadastro.
            </p>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
              Esta tela mostra o histórico capturado até agora para validar que o monitoramento está funcionando.
            </p>

            {error ? (
              <div className="mt-3 rounded-lg border border-[bg-red-100 dark:bg-red-400/10] bg-red-50 dark:bg-red-400/10 px-3 py-2 text-sm text-[bg-red-600 dark:bg-red-500]">
                {error}
              </div>
            ) : null}

            <div className="mt-4 grid gap-4 xl:grid-cols-[320px_minmax(0,1fr)]">
              <aside className="rounded-xl border border-border bg-background">
                <div className="border-b border-border px-3 py-2">
                  <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                    Processos ativos em seleção
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {isLoading ? "Atualizando..." : `${comprasGovProcesses.length} processo(s) ativo(s)`}
                  </p>
                </div>
                <div className="max-h-[560px] overflow-y-auto">
                  {comprasGovProcesses.map((process) => {
                    const key = normalizeProcessIdentifier(process.processId);
                    const selected = normalizeProcessIdentifier(selectedProcessId) === key;
                    const stats = processStatsById.get(key);

                    return (
                      <button
                        key={process.processId}
                        type="button"
                        onClick={() => setSelectedProcessId(process.processId)}
                        className={`w-full border-b border-border px-3 py-3 text-left ${
                          selected ? "bg-blue-50 dark:bg-blue-950/30" : "hover:bg-white"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-sm font-semibold text-foreground">{process.pregao}</p>
                          <span className="rounded-full border border-gray-300 bg-white px-2 py-0.5 text-[10px] text-muted-foreground">
                            {stats?.total ?? 0} msg
                          </span>
                        </div>
                        <p className="mt-1 line-clamp-2 text-xs text-slate-600 dark:text-slate-400">{process.orgao}</p>
                        <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{process.objeto}</p>
                        <div className="mt-2 flex flex-wrap items-center gap-1.5">
                          <span className="rounded-full border border-gray-300 bg-white px-2 py-0.5 text-[10px] text-muted-foreground">
                            {process.situacao}
                          </span>
                          {stats?.unread ? (
                            <span className="rounded-full border border-blue-200 bg-blue-50 dark:bg-blue-950/30 px-2 py-0.5 text-[10px] text-blue-600 dark:text-blue-400">
                              {stats.unread} nova(s)
                            </span>
                          ) : null}
                        </div>
                      </button>
                    );
                  })}
                  {comprasGovProcesses.length === 0 && !isLoading ? (
                    <div className="px-3 py-4 text-center text-xs text-muted-foreground">
                      Nenhum processo ativo encontrado na sua participação atual.
                    </div>
                  ) : null}
                </div>
              </aside>

              <div className="space-y-3">
                {processSnapshotError ? (
                  <div className="rounded-lg border border-[bg-red-100 dark:bg-red-400/10] bg-red-50 dark:bg-red-400/10 px-3 py-2 text-sm text-[bg-red-600 dark:bg-red-500]">
                    {processSnapshotError}
                  </div>
                ) : null}

                <div className="overflow-x-auto rounded-xl border border-border">
                  <table className="min-w-full border-collapse text-sm">
                    <thead className="bg-background text-left text-xs uppercase tracking-[0.16em] text-muted-foreground">
                      <tr>
                        <th className="px-3 py-2">Pregão</th>
                        <th className="px-3 py-2">Órgão</th>
                        <th className="px-3 py-2">Objeto</th>
                        <th className="px-3 py-2">Data da mensagem</th>
                        <th className="px-3 py-2">Mensagem</th>
                        <th className="px-3 py-2">Ação</th>
                      </tr>
                    </thead>
                    <tbody>
                      {selectedProcessEvents.map((event) => {
                        const details = extractComprasGovEventDetails(event);
                        const expanded = expandedEventId === event.id;
                        const isRead = Boolean(event.readAt);
                        const isMarkingThisEvent = markingEventId === event.id;

                        return (
                          <Fragment key={event.id}>
                            <tr
                              className="cursor-pointer border-t border-border hover:bg-background"
                              onClick={() =>
                                setExpandedEventId((current) =>
                                  current === event.id ? null : event.id
                                )
                              }
                            >
                              <td className="px-3 py-2 font-medium text-foreground">{details.pregao}</td>
                              <td className="px-3 py-2 text-slate-600 dark:text-slate-400">{details.orgao}</td>
                              <td className="px-3 py-2 text-slate-600 dark:text-slate-400">{details.objeto}</td>
                              <td className="px-3 py-2 whitespace-nowrap text-muted-foreground">
                                {formatDateTime(event.timestamp)}
                              </td>
                              <td className="px-3 py-2 text-slate-600 dark:text-slate-400">
                                <span className="line-clamp-2">{event.message}</span>
                              </td>
                              <td className="px-3 py-2 whitespace-nowrap text-right">
                                <div className="inline-flex items-center gap-2">
                                  <span
                                    className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                                      isRead
                                        ? "border-gray-300 bg-[bg-gray-100 dark:bg-gray-800] text-muted-foreground"
                                        : "border-blue-200 bg-blue-50 dark:bg-blue-950/30 text-blue-600 dark:text-blue-400"
                                    }`}
                                  >
                                    {isRead ? "Lida" : "Nova"}
                                  </span>
                                  {!isRead ? (
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="outline"
                                      className="h-7 px-2 text-xs"
                                      disabled={isMarkingThisEvent}
                                      onClick={(clickEvent) => {
                                        clickEvent.stopPropagation();
                                        void markEventAsRead(event.id);
                                      }}
                                    >
                                      {isMarkingThisEvent ? (
                                        <span className="inline-flex items-center gap-1">
                                          <Loader2 className="h-3 w-3 animate-spin" />
                                          ...
                                        </span>
                                      ) : (
                                        "Marcar como lida"
                                      )}
                                    </Button>
                                  ) : null}
                                </div>
                              </td>
                            </tr>
                            {expanded ? (
                              <tr className="border-t border-border bg-background">
                                <td colSpan={6} className="px-3 py-3 text-sm text-foreground">
                                  {event.message}
                                </td>
                              </tr>
                            ) : null}
                          </Fragment>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {selectedProcessEvents.length === 0 && !isLoading ? (
                  <div className="rounded-xl border border-dashed border-gray-300 bg-background px-3 py-4 text-center text-xs text-muted-foreground">
                    {selectedProcessId
                      ? "Esse processo ainda não tem mensagens capturadas no histórico."
                      : "Selecione um processo ativo para ver as mensagens do pregão."}
                  </div>
                ) : null}
              </div>
            </div>
          </section>
        ) : null}

        {activeView === "configuration" ? (
          <section className="rounded-2xl border border-border bg-white p-5">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-lg font-semibold text-foreground">Portais conectados</h3>
              <span className="text-xs text-muted-foreground">
                {isLoading
                  ? "Atualizando..."
                  : COMPRAS_GOV_ONLY_MODE
                    ? "Foco: Compras.gov, BLL e BNC"
                    : `${focusedPortalCards.length} portais`}
              </span>
            </div>
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {focusedPortalCards.map((card) => (
                <article key={card.portal.id} className="rounded-xl border border-border bg-white p-4">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <PortalLogo portal={card.portal} />
                      <div>
                        <p className="font-medium text-foreground">{card.portal.name}</p>
                        <p className="text-xs text-muted-foreground">{card.monitoredItems} item(ns)</p>
                      </div>
                    </div>
                    <StatusBadge status={card.connection?.status ?? "DISCONNECTED"} />
                  </div>
                  <p className="mt-2 text-xs text-muted-foreground">
                    {card.connection?.lastSyncAt
                      ? `Ultimo sync: ${formatDateTime(card.connection.lastSyncAt)}`
                      : "Sem sincronização recente"}
                  </p>
                  {card.connection?.status === "ACTIVE" && card.monitoredItems === 0 ? (
                    <p className="mt-1 text-xs text-amber-600 dark:text-amber-400">
                      Conectado. O monitoramento automatico deste portal esta ativo.
                    </p>
                  ) : null}
                  <div className="mt-3 flex flex-wrap gap-2">
                    {!card.connection ? (
                      <Button size="sm" onClick={() => openConnectionModal(`Conectar ${card.portal.name}`, card.portal.id)}>
                        Conectar
                      </Button>
                    ) : (
                      <>
                        <Button size="sm" variant="outline" onClick={() => openConnectionModal(`Reconectar ${card.portal.name}`, card.portal.id)}>
                          Reconectar
                        </Button>
                        {!COMPRAS_GOV_ONLY_MODE ? (
                          <Button size="sm" variant="outline" className="gap-1" onClick={() => void runMonitoringNow()}>
                            <TestTube2 className="h-3.5 w-3.5" />
                            Testar
                          </Button>
                        ) : null}
                        <Button size="sm" variant="ghost" className="text-red-700 dark:text-red-400" onClick={() => void removeConnection(card.connection!.id)}>
                          Remover
                        </Button>
                      </>
                    )}
                  </div>
                </article>
              ))}
              {focusedPortalCards.length === 0 ? (
                <div className="rounded-xl border border-dashed border-gray-300 bg-background px-3 py-4 text-center text-xs text-muted-foreground">
                  Nenhum portal focal disponivel no momento.
                </div>
              ) : null}
            </div>
          </section>
        ) : null}

        {activeView === "configuration" ? (
        <div className={`${COMPRAS_GOV_ONLY_MODE ? "hidden" : "grid gap-6 xl:grid-cols-[minmax(0,1.4fr)_minmax(340px,0.9fr)]"}`}>
          <section className="space-y-6">
            <section className="rounded-2xl border border-border bg-white p-5">
              <h3 className="text-lg font-semibold text-foreground">Cadastro rápido por link</h3>
              <p className="mt-1 text-sm text-muted-foreground">
                Cole o link do item/processo. O sistema detecta o portal automaticamente e inicia o monitoramento.
              </p>

              <div className="mt-4 space-y-3">
                <input
                  value={quickUrl}
                  onChange={(event) => setQuickUrl(event.target.value)}
                  className="w-full rounded-xl border border-border px-3 py-3 text-sm outline-none ring-[bg-blue-200 dark:bg-blue-400/10] focus:ring-2"
                  placeholder="https://portal.../item"
                />

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="text-xs font-medium uppercase tracking-[0.18em] text-muted-foreground">Prioridade</label>
                    <select
                      value={quickPriority}
                      onChange={(event) =>
                        setQuickPriority(event.target.value as "LOW" | "MEDIUM" | "HIGH" | "CRITICAL")
                      }
                      className="mt-1 w-full rounded-lg border border-border px-3 py-2 text-sm outline-none ring-[bg-blue-200 dark:bg-blue-400/10] focus:ring-2"
                    >
                      {priorityOptions.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="rounded-xl border border-border bg-background px-3 py-2 text-sm">
                    {quickDetecting ? (
                      <p className="inline-flex items-center gap-2 text-blue-600 dark:text-blue-400">
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Detectando portal...
                      </p>
                    ) : quickDetection ? (
                      <p className="font-medium text-foreground">
                        Portal: {quickDetection.portal.name}
                        <span className="ml-2 text-xs text-muted-foreground">
                          ({quickDetection.confidence}) - {quickDetection.reason}
                        </span>
                      </p>
                    ) : (
                      <p className="text-muted-foreground">Cole um link para detectar o portal.</p>
                    )}
                  </div>
                </div>

                <div className="space-y-2 rounded-xl border border-border bg-background px-3 py-3">
                  <p className="text-xs font-medium uppercase tracking-[0.18em] text-muted-foreground">Alertas</p>
                  <div className="flex flex-wrap gap-3 text-sm text-slate-600 dark:text-slate-400">
                    <label className="inline-flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={quickAlertChannels.includes("INAPP")}
                        onChange={() => toggleQuickAlertChannel("INAPP")}
                      />
                      In-app
                    </label>
                    <label className="inline-flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={quickAlertChannels.includes("WHATSAPP")}
                        onChange={() => toggleQuickAlertChannel("WHATSAPP")}
                      />
                      WhatsApp
                    </label>
                    <label className="inline-flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={quickAlertChannels.includes("EMAIL")}
                        onChange={() => toggleQuickAlertChannel("EMAIL")}
                      />
                      E-mail
                    </label>
                  </div>
                </div>

                <div>
                  <label className="text-xs font-medium uppercase tracking-[0.18em] text-muted-foreground">
                    Palavras-chave adicionais
                  </label>
                  <textarea
                    value={quickMatchKeywords}
                    onChange={(event) => setQuickMatchKeywords(event.target.value)}
                    className="mt-1 min-h-[72px] w-full rounded-xl border border-border px-3 py-2 text-sm outline-none ring-[bg-blue-200 dark:bg-blue-400/10] focus:ring-2"
                    placeholder="Ex.: 12.345.678/0001-90, Nome Fantasia, Razão Social"
                  />
                  <p className="mt-1 text-xs text-muted-foreground">
                    Use vírgula, ponto e vírgula ou quebra de linha para separar termos.
                  </p>
                </div>

                {quickError ? (
                  <div className="rounded-lg border border-[border-red-200 dark:border-red-400/25] bg-red-50 dark:bg-red-400/10 px-3 py-2 text-sm text-red-700 dark:text-red-400">
                    {quickError}
                  </div>
                ) : null}

                {!hasConnectedDetectedPortal && quickDetection ? (
                  <Button
                    type="button"
                    variant="outline"
                    className="w-full"
                    onClick={() => {
                      openConnectionModal(`Conectar ${quickDetection.portal.name}`, quickDetection.portal.id);
                    }}
                  >
                    Conectar portal primeiro
                  </Button>
                ) : null}

                <Button
                  type="button"
                  className="w-full bg-primary hover:bg-primary/95"
                  disabled={isCreatingItem || !quickDetection || !hasConnectedDetectedPortal}
                  onClick={() => void createMonitoringItem()}
                >
                  {isCreatingItem ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                  Iniciar monitoramento
                </Button>
              </div>
            </section>

            <section className="rounded-2xl border border-border bg-white p-5">
              <div className="mb-3 flex flex-wrap gap-2">
                {severityOptions.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => setSeverity(option.value)}
                    className={`rounded-full border px-3 py-1 text-sm transition-colors ${
                      severity === option.value
                        ? "border-blue-600 bg-blue-50 dark:border-blue-400 dark:bg-blue-950/30 dark:text-blue-400"
                        : "border-border text-muted-foreground hover:bg-[bg-gray-50 dark:bg-gray-800]"
                    }`}
                  >
                    {option.label}
                  </button>
                ))}
                <input
                  value={portalFilter}
                  onChange={(event) => setPortalFilter(event.target.value)}
                  placeholder="Portal (ex: bll, comprasgov)"
                  className="ml-auto min-w-[220px] rounded-full border border-border px-3 py-1.5 text-sm text-foreground outline-none ring-[bg-blue-200 dark:bg-blue-400/10] focus:ring-2"
                />
              </div>

              {error ? (
                <div className="mb-4 rounded-lg border border-[bg-red-100 dark:bg-red-400/10] bg-red-50 dark:bg-red-400/10 px-3 py-2 text-sm text-[bg-red-600 dark:bg-red-500]">
                  {error}
                </div>
              ) : null}

              <div className="max-h-[640px] space-y-3 overflow-y-auto pr-1">
                {events.map((event) => (
                  <article key={event.id} className="rounded-xl border border-border bg-white p-4">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-medium uppercase tracking-[0.18em] text-muted-foreground">
                        {event.portalMeta?.name ?? event.portal}
                      </p>
                      <span className="text-xs text-muted-foreground">{formatDateTime(event.timestamp)}</span>
                    </div>
                    <p className="mt-1 text-sm font-medium text-foreground">{event.title || event.message}</p>
                    <p className="mt-1 text-sm text-muted-foreground">{event.description || event.message}</p>
                    <span className="mt-2 inline-flex rounded-full border border-border px-2 py-0.5 text-xs text-muted-foreground">
                      {event.eventType}
                    </span>
                  </article>
                ))}
                {events.length === 0 && !isLoading ? (
                  <div className="rounded-xl border border-dashed border-gray-300 bg-background p-6 text-center text-sm text-muted-foreground">
                    Sem eventos para os filtros atuais.
                  </div>
                ) : null}
              </div>
            </section>
          </section>

          <section className="rounded-2xl border border-border bg-white p-5">
            <h3 className="text-lg font-semibold text-foreground">Itens monitorados</h3>
            <div className="mt-3 space-y-2">
              {items.map((item) => (
                <article key={item.id} className="rounded-xl border border-border bg-white p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">{item.portalMeta.name}</p>
                      <p className="text-sm font-medium text-foreground">{item.title || "Item monitorado"}</p>
                    </div>
                    <StatusBadge status={item.status === "ACTIVE" ? "ACTIVE" : item.status === "PAUSED" ? "PAUSED" : item.status === "EXPIRED" ? "EXPIRED" : item.status === "ERROR" ? "ERROR" : "DISCONNECTED"} />
                  </div>
                  <p className="mt-2 line-clamp-2 text-xs text-muted-foreground">{item.sourceUrl}</p>
                  <div className="mt-2 text-xs text-muted-foreground">
                    Falhas: {item.failureCount} {item.nextPollAt ? `| Próx.: ${formatDateTime(item.nextPollAt)}` : ""}
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1">
                    {item.alertChannels.map((channel) => (
                      <span
                        key={`${item.id}-${channel}`}
                        className="rounded-full border border-border bg-background px-2 py-0.5 text-[10px] font-medium text-muted-foreground"
                      >
                        {channel}
                      </span>
                    ))}
                    {item.matchKeywords.length > 0 ? (
                      <span className="rounded-full border border-[bg-blue-100 dark:bg-blue-400/10] bg-blue-50 dark:bg-blue-950/30 px-2 py-0.5 text-[10px] font-medium text-blue-600 dark:text-blue-400">
                        {item.matchKeywords.length} termo(s)
                      </span>
                    ) : null}
                  </div>
                  <div className="mt-3 flex gap-2">
                    <Button size="sm" variant="outline" onClick={() => void runItemNow(item.id)}>
                      Rodar agora
                    </Button>
                    <Button size="sm" variant="ghost" className="text-red-700 dark:text-red-400" onClick={() => void removeItem(item.id)}>
                      Remover
                    </Button>
                  </div>
                </article>
              ))}
              {items.length === 0 && !isLoading ? (
                <div className="rounded-xl border border-dashed border-gray-300 bg-background px-3 py-4 text-center text-xs text-muted-foreground">
                  Nenhum item monitorado ainda.
                </div>
              ) : null}
            </div>
          </section>
        </div>
        ) : null}
      </div>

      {showConnectionModal ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-xl rounded-2xl border border-border bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-2xl font-semibold text-foreground">{connectionModalTitle}</h3>
                <p className="mt-1 text-sm text-muted-foreground">{connectionModalSubtitle}</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowConnectionModal(false);
                  setConnectionError(null);
                  if (cloudSessionIdRef.current) {
                    void cancelCloudSession(cloudSessionIdRef.current);
                    cloudSessionIdRef.current = null;
                    stopCloudSessionPolling();
                  }
                  cloudSessionEndpointRef.current = null;
                  cloudSessionPortalRef.current = null;
                  closeLoginPopup();
                }}
                className="rounded-full border border-border p-2 text-muted-foreground hover:bg-[bg-gray-50 dark:bg-gray-800]"
                aria-label="Fechar"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 space-y-3">
              {COMPRAS_GOV_ONLY_MODE && isFocusedPortalSelected ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground">
                    Portal: {selectablePortalCards.find((card) => card.portal.id === connectionForm.portalId)?.portal.name ?? connectionForm.portalId}
                  </div>
                  <div className="rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground">
                    Conexão: Login do portal
                  </div>
                </div>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  <select
                    value={connectionForm.portalId}
                    onChange={(event) => {
                      setConnectionError(null);
                      setConnectionForm((v) => ({ ...v, portalId: event.target.value }));
                      setShowAdvancedConnectionFields(false);
                    }}
                    className="w-full rounded-lg border border-border px-3 py-2 text-sm"
                  >
                    {selectablePortalCards.map((card) => (
                      <option key={card.portal.id} value={card.portal.id}>
                        {card.portal.name}
                      </option>
                    ))}
                  </select>
                  <select
                    value={connectionForm.provider}
                    onChange={(event) => {
                      setConnectionError(null);
                      setConnectionForm((v) => ({ ...v, provider: event.target.value as MonitoringProvider }));
                      setShowAdvancedConnectionFields(false);
                    }}
                    className="w-full rounded-lg border border-border px-3 py-2 text-sm"
                  >
                    <option value="SESSION">Login do portal</option>
                    <option value="API">Integração automática</option>
                    <option value="EMAIL">E-mail IMAP</option>
                  </select>
                </div>
              )}
              {isBatchListPortalSelected && connectionForm.provider !== "EMAIL" ? (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 dark:bg-emerald-950/30 p-3">
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-emerald-600 dark:text-emerald-400">
                    Conexão portal
                  </p>
                  <p className="mt-1 text-sm text-emerald-700 dark:text-emerald-300">
                    Informe suas credenciais do portal. O sistema fará o login automaticamente.
                  </p>
                  <div className="mt-3 flex flex-col gap-2">
                    <input
                      type="email"
                      placeholder="E-mail do portal"
                      className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[bg-emerald-600]"
                      value={connectionForm.portalEmail}
                      onChange={e => setConnectionForm(f => ({ ...f, portalEmail: e.target.value }))}
                      autoComplete="off"
                    />
                    <input
                      type="password"
                      placeholder="Senha do portal"
                      className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[bg-emerald-600]"
                      value={connectionForm.portalPassword}
                      onChange={e => setConnectionForm(f => ({ ...f, portalPassword: e.target.value }))}
                      autoComplete="new-password"
                    />
                    <p className="text-xs text-emerald-600 dark:text-emerald-400">
                      A senha é usada apenas para a sessão de login e não fica armazenada.
                    </p>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => void openPortalLoginPopup(connectionForm.portalId)}
                      className="inline-flex items-center rounded-md bg-green-700 dark:bg-green-600 px-3 py-2 text-xs font-semibold text-foreground hover:bg-[bg-emerald-800] disabled:cursor-not-allowed disabled:opacity-60"
                      disabled={isLoginPopupOpen || isStartingCloudLogin}
                    >
                      {isStartingCloudLogin
                        ? "Preparando sessão..."
                        : isLoginPopupOpen
                          ? "Sessão aberta..."
                          : "Conectar portal"}
                    </button>
                  </div>
                  <p className="mt-2 text-xs text-emerald-600 dark:text-emerald-400">
                    O login será feito automaticamente. Aguarde a validação.
                  </p>
                </div>
              ) : null}
              {isComprasGovPortalSelected && connectionForm.provider !== "EMAIL" ? (
                <div className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50 dark:bg-emerald-950/30 p-3">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-[0.18em] text-emerald-600 dark:text-emerald-400">Conexão Gov.br (1 vez)</p>
                    <p className="mt-1 text-sm text-emerald-700 dark:text-emerald-300">
                      Fluxo simplificado para cliente final: validar extensão, fazer login e capturar sessão.
                    </p>
                    <p className="mt-1 text-xs text-emerald-600 dark:text-emerald-400">
                      Em muitos clientes a extensão já vem instalada. Aqui você só confirma se está ativa.
                    </p>
                  </div>

                  <div className="rounded-lg border border-[bg-green-100 dark:bg-green-400/10] bg-white p-3">
                    <p className="text-xs font-semibold uppercase tracking-[0.16em] text-emerald-600 dark:text-emerald-400">
                      Passo 1 · Instalar extensão
                    </p>
                    <p className="mt-1 text-sm text-emerald-700 dark:text-emerald-300">
                      Garanta que a extensão Licitacheck Session Bridge esteja ativa antes do login.
                    </p>
                    <p className="mt-1 text-xs text-emerald-600 dark:text-emerald-400">
                      A extensão é segura: não lê sua senha do Gov.br e não captura dados financeiros. Ela apenas confirma o login para ativar o monitoramento.
                    </p>
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={openComprasGovExtensionInstallGuide}
                        className="inline-flex items-center rounded-md bg-[bg-emerald-800] px-3 py-2 text-xs font-semibold text-foreground hover:bg-[bg-emerald-900 dark:bg-emerald-950] disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        Instalar extensão
                      </button>
                      <button
                        type="button"
                        onClick={() => void checkComprasGovBridgeAvailability()}
                        className="inline-flex items-center rounded-md border border-[bg-emerald-600] bg-white px-3 py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-green-50 dark:bg-green-400/10 disabled:cursor-not-allowed disabled:opacity-60"
                        disabled={isCheckingBridge}
                      >
                        {isCheckingBridge ? "Verificando..." : "Verificar extensão"}
                      </button>
                      <span
                        className={`inline-flex rounded-full border px-2 py-1 text-[11px] font-semibold ${
                          isBridgeInstalled
                            ? "border-[bg-green-200 dark:bg-green-400/20] bg-green-50 dark:bg-green-400/10 text-[text-green-700 dark:text-green-300]"
                            : isBridgeInstalled === false
                              ? "border-[border-red-200 dark:border-red-400/25] bg-red-50 dark:bg-red-400/10 text-red-700 dark:text-red-400"
                              : "border-gray-300 bg-[bg-gray-50] text-muted-foreground"
                        }`}
                      >
                        {isBridgeInstalled
                          ? "Extensão ativa"
                          : isBridgeInstalled === false
                            ? "Extensão não detectada"
                            : "Extensão não verificada"}
                      </span>
                    </div>
                  </div>

                  <div className="rounded-lg border border-[bg-green-100 dark:bg-green-400/10] bg-white p-3">
                    <p className="text-xs font-semibold uppercase tracking-[0.16em] text-emerald-600 dark:text-emerald-400">
                      Passo 2 · Login Gov.br
                    </p>
                    <p className="mt-1 text-sm text-emerald-700 dark:text-emerald-300">
                      Abra o login em pop-up no navegador local e conclua o acesso normalmente.
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => void openPortalLoginPopup(connectionForm.portalId)}
                        className="inline-flex items-center rounded-md bg-green-700 dark:bg-green-600 px-3 py-2 text-xs font-semibold text-foreground hover:bg-[bg-emerald-800] disabled:cursor-not-allowed disabled:opacity-60"
                        disabled={isLoginPopupOpen || isStartingCloudLogin || isBridgeInstalled === false}
                      >
                        {isStartingCloudLogin
                          ? "Preparando sessão..."
                          : isLoginPopupOpen
                            ? "Sessão aberta..."
                            : "Abrir login Gov.br"}
                      </button>
                    </div>
                  </div>

                  <div className="rounded-lg border border-[bg-green-100 dark:bg-green-400/10] bg-white p-3">
                    <p className="text-xs font-semibold uppercase tracking-[0.16em] text-emerald-600 dark:text-emerald-400">
                      Passo 3 · Capturar sessão automática
                    </p>
                    <p className="mt-1 text-sm text-emerald-700 dark:text-emerald-300">
                      Depois do login, clique para validar a sessão e ativar o monitoramento em segundo plano.
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => void captureComprasGovAutomaticSession()}
                        className="inline-flex items-center rounded-md border border-[bg-emerald-600] bg-white px-3 py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-green-50 dark:bg-green-400/10 disabled:cursor-not-allowed disabled:opacity-60"
                        disabled={isCapturingAutomaticSession || isStartingCloudLogin || isBridgeInstalled !== true}
                      >
                        {isCapturingAutomaticSession ? "Capturando sessão..." : "Capturar sessão automática"}
                      </button>
                    </div>
                  </div>

                  <p className="text-xs text-emerald-600 dark:text-emerald-400">
                    Palavras-chave padrão já ativas: CNPJ e nome da empresa.
                  </p>
                </div>
              ) : null}
              {connectionForm.provider === "SESSION" &&
              (!COMPRAS_GOV_ONLY_MODE || !isFocusedPortalSelected || showAdvancedConnectionFields) ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  <input
                    type="url"
                    value={connectionForm.sessionItemUrl}
                    onChange={(event) => {
                      setConnectionError(null);
                      setConnectionForm((v) => ({ ...v, sessionItemUrl: event.target.value }));
                    }}
                    className="w-full rounded-lg border border-border px-3 py-2 text-sm"
                    placeholder={isComprasGovPortalSelected ? "Link do pregão (opcional)" : "URL do item (opcional)"}
                  />
                  <input
                    value={connectionForm.sessionProcessId}
                    onChange={(event) => {
                      setConnectionError(null);
                      setConnectionForm((v) => ({ ...v, sessionProcessId: event.target.value }));
                    }}
                    className="w-full rounded-lg border border-border px-3 py-2 text-sm"
                    placeholder={isComprasGovPortalSelected ? "Número da compra (opcional)" : "ID do processo (opcional)"}
                  />
                </div>
              ) : null}

              {connectionForm.provider === "API" &&
              (!isComprasGovPortalSelected || showAdvancedConnectionFields) ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  <input
                    type="url"
                    value={connectionForm.apiPollUrl}
                    onChange={(event) => {
                      setConnectionError(null);
                      setConnectionForm((v) => ({ ...v, apiPollUrl: event.target.value }));
                    }}
                    className="w-full rounded-lg border border-border px-3 py-2 text-sm sm:col-span-2"
                    placeholder={
                      isComprasGovPortalSelected
                        ? "URL/template de polling (opcional no Comprasnet)"
                        : "URL da API (obrigatória)"
                    }
                  />
                  <input
                    value={connectionForm.apiBearerToken}
                    onChange={(event) => {
                      setConnectionError(null);
                      setConnectionForm((v) => ({ ...v, apiBearerToken: event.target.value }));
                    }}
                    className="w-full rounded-lg border border-border px-3 py-2 text-sm sm:col-span-2"
                    placeholder="Bearer token (opcional)"
                  />
                </div>
              ) : null}

              {isComprasGovPortalSelected &&
              connectionForm.provider !== "EMAIL" &&
              showAdvancedConnectionFields ? (
                <div className="rounded-xl border border-[bg-blue-200] bg-[bg-blue-50] p-3">
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-blue-600 dark:text-blue-400">
                    Ajustes técnicos (opcional)
                  </p>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    <input
                      value={connectionForm.comprasGovProcessId}
                      onChange={(event) => {
                        setConnectionError(null);
                        setConnectionForm((v) => ({ ...v, comprasGovProcessId: event.target.value }));
                      }}
                      className="w-full rounded-lg border border-border px-3 py-2 text-sm"
                      placeholder="ID da compra/processo"
                    />
                    <input
                      value={connectionForm.comprasGovCaptchaToken}
                      onChange={(event) => {
                        setConnectionError(null);
                        setConnectionForm((v) => ({ ...v, comprasGovCaptchaToken: event.target.value }));
                      }}
                      className="w-full rounded-lg border border-border px-3 py-2 text-sm"
                      placeholder="Token captcha"
                    />
                    <input
                      value={connectionForm.comprasGovPageCount}
                      onChange={(event) => {
                        setConnectionError(null);
                        setConnectionForm((v) => ({ ...v, comprasGovPageCount: event.target.value }));
                      }}
                      className="w-full rounded-lg border border-border px-3 py-2 text-sm"
                      placeholder="Páginas por varredura (1-20)"
                    />
                    <input
                      value={connectionForm.comprasGovPageSize}
                      onChange={(event) => {
                        setConnectionError(null);
                        setConnectionForm((v) => ({ ...v, comprasGovPageSize: event.target.value }));
                      }}
                      className="w-full rounded-lg border border-border px-3 py-2 text-sm"
                      placeholder="Itens por página (1-100)"
                    />
                    <input
                      type="url"
                      value={connectionForm.comprasGovBaseUrl}
                      onChange={(event) => {
                        setConnectionError(null);
                        setConnectionForm((v) => ({ ...v, comprasGovBaseUrl: event.target.value }));
                      }}
                      className="w-full rounded-lg border border-border px-3 py-2 text-sm sm:col-span-2"
                      placeholder="Base URL (ex.: https://cnetmobile.estaleiro.serpro.gov.br)"
                    />
                    <input
                      value={connectionForm.comprasGovReferer}
                      onChange={(event) => {
                        setConnectionError(null);
                        setConnectionForm((v) => ({ ...v, comprasGovReferer: event.target.value }));
                      }}
                      className="w-full rounded-lg border border-border px-3 py-2 text-sm sm:col-span-2"
                      placeholder="Referer (opcional)"
                    />
                    <textarea
                      value={connectionForm.comprasGovCookie}
                      onChange={(event) => {
                        setConnectionError(null);
                        setConnectionForm((v) => ({ ...v, comprasGovCookie: event.target.value }));
                      }}
                      className="min-h-[82px] w-full rounded-lg border border-border px-3 py-2 text-sm sm:col-span-2"
                      placeholder="Cookie de sessão (opcional)"
                    />
                  </div>
                </div>
              ) : null}

              {connectionForm.provider === "EMAIL" ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  <input
                    value={connectionForm.emailHost}
                    onChange={(event) => {
                      setConnectionError(null);
                      setConnectionForm((v) => ({ ...v, emailHost: event.target.value }));
                    }}
                    className="w-full rounded-lg border border-border px-3 py-2 text-sm"
                    placeholder="Host IMAP (obrigatório)"
                  />
                  <input
                    value={connectionForm.emailPort}
                    onChange={(event) => {
                      setConnectionError(null);
                      setConnectionForm((v) => ({ ...v, emailPort: event.target.value }));
                    }}
                    className="w-full rounded-lg border border-border px-3 py-2 text-sm"
                    placeholder="Porta (ex.: 993)"
                  />
                  <input
                    value={connectionForm.emailUser}
                    onChange={(event) => {
                      setConnectionError(null);
                      setConnectionForm((v) => ({ ...v, emailUser: event.target.value }));
                    }}
                    className="w-full rounded-lg border border-border px-3 py-2 text-sm sm:col-span-2"
                    placeholder="Usuário IMAP (obrigatório)"
                  />
                  <input
                    type="password"
                    value={connectionForm.emailPassword}
                    onChange={(event) => {
                      setConnectionError(null);
                      setConnectionForm((v) => ({ ...v, emailPassword: event.target.value }));
                    }}
                    className="w-full rounded-lg border border-border px-3 py-2 text-sm sm:col-span-2"
                    placeholder="Senha IMAP (obrigatória)"
                  />
                  <label className="inline-flex items-center gap-2 text-sm text-muted-foreground sm:col-span-2">
                    <input
                      type="checkbox"
                      checked={connectionForm.emailSecure}
                      onChange={(event) => {
                        setConnectionError(null);
                        setConnectionForm((v) => ({ ...v, emailSecure: event.target.checked }));
                      }}
                    />
                    Usar conexão segura (SSL/TLS)
                  </label>
                </div>
              ) : null}

              {connectionError ? (
                <div className="rounded-lg border border-[border-red-200 dark:border-red-400/25] bg-red-50 dark:bg-red-400/10 px-3 py-2 text-sm text-red-700 dark:text-red-400">
                  {connectionError}
                </div>
              ) : null}

              {!isFocusedPortalSelected || connectionForm.provider === "EMAIL" ? (
                <Button
                  type="button"
                  className="w-full bg-primary hover:bg-primary/95"
                  disabled={isSavingConnection || isConnectionFormInvalid}
                  onClick={() => void saveConnection()}
                >
                  {isSavingConnection ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                  Salvar conexão
                </Button>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function extractComprasGovEventDetails(event: MonitoringEvent) {
  const rawData =
    event.rawData && typeof event.rawData === "object" && !Array.isArray(event.rawData)
      ? (event.rawData as Record<string, unknown>)
      : {};
  const compra =
    rawData.compra && typeof rawData.compra === "object" && !Array.isArray(rawData.compra)
      ? (rawData.compra as Record<string, unknown>)
      : {};

  const processInfo = parseComprasGovProcessId(event.processId);
  const compraNumero = readUnknownAsText(compra.numero) || processInfo.numero;
  const compraAno = readUnknownAsText(compra.ano) || processInfo.ano;
  const pregao =
    compraNumero && compraAno
      ? `${compraNumero}/${compraAno}`
      : event.processId?.trim() || "-";

  const orgao =
    readUnknownAsText(compra.nomeOrgao) ||
    readUnknownAsText(compra.nomeUasg) ||
    event.portalMeta?.name ||
    "Não informado";

  const objeto =
    readUnknownAsText(compra.objetoCompra) ||
    readUnknownAsText(compra.objeto) ||
    event.title?.trim() ||
    event.description?.trim() ||
    "Sem objeto identificado";

  return {
    pregao,
    orgao,
    objeto
  };
}

function parseComprasGovProcessId(processId: string | undefined) {
  const digits = (processId ?? "").replace(/\D+/g, "");
  if (digits.length !== 17) {
    return {
      numero: "",
      ano: ""
    };
  }

  return {
    numero: String(Number.parseInt(digits.slice(8, 13), 10)),
    ano: digits.slice(13, 17)
  };
}

function normalizeProcessIdentifier(value: string | undefined) {
  const digits = (value ?? "").replace(/\D+/g, "");
  if (digits.length > 0) {
    return digits;
  }
  return (value ?? "").trim().toLowerCase();
}

function readUnknownAsText(value: unknown) {
  if (typeof value === "string") {
    return value.trim();
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    return String(value);
  }
  return "";
}

function toFriendlyCloudLoginError(rawMessage: string | undefined, fallbackMessage: string) {
  const normalized = (rawMessage ?? "").trim().toLowerCase();
  if (!normalized) {
    return fallbackMessage;
  }

  if (
    normalized.includes("extensão") ||
    normalized.includes("extensao") ||
    normalized.includes("session bridge") ||
    normalized.includes("captura local")
  ) {
    return "Extensão local não disponível. Instale/ative a extensão Licitacheck Session Bridge e tente novamente.";
  }

  if (
    normalized.includes("token do navegador em nuvem") ||
    normalized.includes("(401)") ||
    normalized.includes("sem permissão")
  ) {
    return "Conexão segura em preparação. Tente novamente em instantes.";
  }

  if (normalized.includes("limite de sessões") || normalized.includes("(429)")) {
    return "Muitas tentativas no momento. Aguarde alguns segundos e tente novamente.";
  }

  if (normalized.includes("signal is aborted") || normalized.includes("aborted without reason") || normalized.includes("tempo de resposta esgotado")) {
    return "Tempo de resposta esgotado. Tente novamente.";
  }

  return rawMessage!.trim();
}

function buildConnectionConfig(form: ConnectionFormState) {
  const portalId = (form.portalId || "").trim().toLowerCase();
  const isComprasGovPortal = portalId === "comprasgov";

  if (form.provider === "SESSION") {
    const config: Record<string, unknown> = {};
    if ((form.sessionItemUrl || "").trim()) config.itemUrl = (form.sessionItemUrl || "").trim();
    if ((form.sessionProcessId || "").trim()) config.processId = (form.sessionProcessId || "").trim();
    if (isComprasGovPortal) {
      applyComprasGovApiConfig(config, form);
    }
    return Object.keys(config).length > 0 ? config : undefined;
  }
  if (form.provider === "API") {
    if (!(form.apiPollUrl || "").trim() && !isComprasGovPortal) throw new Error("Informe a URL da API.");
    const config: Record<string, unknown> = {};
    if ((form.apiPollUrl || "").trim()) config.pollUrl = (form.apiPollUrl || "").trim();
    if ((form.apiBearerToken || "").trim()) config.bearerToken = (form.apiBearerToken || "").trim();
    if (isComprasGovPortal) {
      applyComprasGovApiConfig(config, form);
    }
    return Object.keys(config).length > 0 ? config : undefined;
  }
  if (!(form.emailHost || "").trim() || !(form.emailUser || "").trim() || !form.emailPassword) {
    throw new Error("Preencha host, usuário e senha IMAP.");
  }
  return {
    host: form.emailHost.trim(),
    port: Number(form.emailPort || "993"),
    secure: form.emailSecure,
    user: form.emailUser.trim(),
    password: form.emailPassword
  };
}

function applyComprasGovApiConfig(config: Record<string, unknown>, form: ConnectionFormState) {
  if ((form.comprasGovProcessId || "").trim()) {
    config.processId = (form.comprasGovProcessId || "").trim();
  }
  if ((form.comprasGovCaptchaToken || "").trim()) {
    config.captchaToken = (form.comprasGovCaptchaToken || "").trim();
  }
  if ((form.comprasGovCookie || "").trim()) {
    config.cookie = (form.comprasGovCookie || "").trim();
  }
  if ((form.comprasGovBaseUrl || "").trim()) {
    config.comprasGovBaseUrl = (form.comprasGovBaseUrl || "").trim();
  }
  if ((form.comprasGovReferer || "").trim()) {
    config.referer = (form.comprasGovReferer || "").trim();
  }
  if ((form.comprasGovPageCount || "").trim()) {
    config.pageCount = parsePositiveIntegerInRange((form.comprasGovPageCount || ""), "páginas por varredura", 1, 20);
  }
  if ((form.comprasGovPageSize || "").trim()) {
    config.pageSize = parsePositiveIntegerInRange((form.comprasGovPageSize || ""), "itens por página", 1, 100);
  }
}

function parsePositiveIntegerInRange(value: string, fieldName: string, min: number, max: number) {
  const parsed = Number.parseInt((value || "").trim(), 10);
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) {
    throw new Error(`Valor inválido para ${fieldName}. Use um inteiro entre ${min} e ${max}.`);
  }
  return parsed;
}

function MetricCard({ label, value, tone = "text-foreground" }: { label: string; value: string; tone?: string }) {
  return (
    <div className="rounded-xl border border-border bg-background px-4 py-3">
      <p className="text-xs uppercase tracking-[0.18em] text-muted-foreground">{label}</p>
      <p className={`mt-1 text-2xl font-semibold ${tone}`}>{value}</p>
    </div>
  );
}

function SummaryTile({
  label,
  value,
  hint
}: {
  label: string;
  value: string;
  hint: string;
}) {
  return (
    <div className="rounded-xl border border-border bg-background px-4 py-3">
      <p className="text-xs uppercase tracking-[0.18em] text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-semibold text-foreground">{value}</p>
      <p className="mt-1 text-sm text-muted-foreground">{hint}</p>
    </div>
  );
}

function StatusBadge({ status }: { status: MonitoringConnectionStatus | "DISCONNECTED" }) {
  const map: Record<string, string> = {
    ACTIVE: "border-emerald-200 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-600 dark:text-emerald-400",
    PAUSED: "border-blue-200 bg-blue-50 dark:bg-blue-950/30 text-blue-600 dark:text-blue-400",
    ERROR: "border-[border-red-200 dark:border-red-400/25] bg-red-50 dark:bg-red-400/10 text-red-700 dark:text-red-400",
    EXPIRED: "border-[bg-amber-200 dark:bg-amber-400/10] bg-[bg-amber-50 dark:bg-amber-400/10] text-amber-600 dark:text-amber-400",
    ATTENTION_REQUIRED: "border-[bg-amber-200 dark:bg-amber-400/10] bg-[bg-amber-50 dark:bg-amber-400/10] text-amber-600 dark:text-amber-400",
    DISCONNECTED: "border-border bg-background text-muted-foreground"
  };
  return <span className={`rounded-full border px-2 py-0.5 text-xs ${map[status]}`}>{status.toLowerCase()}</span>;
}

function PortalLogo({ portal }: { portal: PortalMeta }) {
  return (
    <span className="relative h-11 w-32 overflow-hidden rounded-md border border-border bg-white">
      <Image
        src={portal.logoUrl}
        alt={portal.name}
        fill
        unoptimized
        sizes="128px"
        className="object-contain p-1.5"
      />
    </span>
  );
}

function parseKeywordTokens(value: string) {
  return Array.from(
    new Set(
      value
        .split(/[,;\n]+/g)
        .map((item) => item.trim())
        .filter((item) => item.length >= 2)
        .slice(0, 30)
    )
  );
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
    oscillator.onended = () => void audioContext.close();
  } catch {
    // no-op
  }
}
