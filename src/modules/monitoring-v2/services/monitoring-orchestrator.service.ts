import { AsyncLocalStorage } from "node:async_hooks";
import { Prisma } from "@prisma/client";

import { serverEnv } from "@/server/config/env";
import { prisma } from "@/server/infra/database/db";
import { AppError } from "@/server/errors/app-error";
import { logger } from "@/server/infra/logging/logger";
import { getPortalById } from "@/src/config/portal-catalog";
import { classifyUnifiedEvent } from "@/src/modules/monitoring-v2/engine/classification-engine";
import { applyMatchEngine } from "@/src/modules/monitoring-v2/engine/match-engine";
import { unifyEvents } from "@/src/modules/monitoring-v2/engine/event-unifier";
import {
  computeEventContentHash,
  computeEventHash,
  normalizeMonitoringText,
  type MonitoringUserContext,
  type UnifiedEvent,
  type UnifiedSeverity
} from "@/src/modules/monitoring-v2/models/unified-event.model";
import { apiMonitoringProvider } from "@/src/modules/monitoring-v2/providers/api.provider";
import { emailMonitoringProvider } from "@/src/modules/monitoring-v2/providers/email.provider";
import { sessionMonitoringProvider } from "@/src/modules/monitoring-v2/providers/session.provider";
import { decryptMonitoringConfig, encryptMonitoringConfig } from "@/src/modules/monitoring-v2/security/connection-crypto";
import { dispatchMonitoringAlerts } from "@/src/modules/monitoring-v2/services/alert.service";
import { listComprasGovParticipatingProcessesSnapshot } from "@/src/modules/monitoring-v2/strategies/comprasgov/comprasgov.strategy";
import { resolvePortalMonitoringStrategy } from "@/src/modules/monitoring-v2/strategies/registry";

const orchestratorLogger = logger.child({
  scope: "monitoring-v2-orchestrator"
});

const userQueue = new Map<string, Promise<unknown>>();
const queueExecutionScope = new AsyncLocalStorage<Set<string>>();

function runInUserQueue<T>(userId: string, task: () => Promise<T>) {
  const activeScope = queueExecutionScope.getStore();
  if (activeScope?.has(userId)) {
    return task();
  }

  const previous = userQueue.get(userId) ?? Promise.resolve();
  const current = previous
    .catch(() => undefined)
    .then(() => {
      const parentScope = queueExecutionScope.getStore();
      const nextScope = new Set(parentScope ?? []);
      nextScope.add(userId);
      return queueExecutionScope.run(nextScope, task);
    })
    .finally(() => {
      if (userQueue.get(userId) === current) {
        userQueue.delete(userId);
      }
    });
  userQueue.set(userId, current);
  return current;
}

function splitKeywords(value: string | null | undefined) {
  if (!value) {
    return [];
  }

  return value
    .split(/[,;\n]+/g)
    .map((item) => item.trim())
    .filter(Boolean);
}

function readConnectionConfigString(
  config: Record<string, unknown>,
  keys: string[]
) {
  for (const key of keys) {
    const value = config[key];
    if (typeof value === "string" && value.trim()) {
      return value.trim();
    }
  }

  return "";
}

function resolveComprasGovPortfolioSourceUrl(config: Record<string, unknown>) {
  const configuredBaseUrl = readConnectionConfigString(config, [
    "comprasGovBaseUrl",
    "baseUrl",
    "apiBaseUrl"
  ]);

  const fallback = "https://cnetmobile.estaleiro.serpro.gov.br";
  let baseUrl = fallback;
  if (configuredBaseUrl) {
    try {
      const parsed = new URL(configuredBaseUrl);
      baseUrl = `${parsed.protocol}//${parsed.host}`;
    } catch {
      baseUrl = fallback;
    }
  }

  return `${baseUrl}/comprasnet-web/seguro/fornecedor/compras`;
}

function readItemMatchKeywords(metadata: unknown) {
  if (!metadata || typeof metadata !== "object") {
    return [] as string[];
  }

  const rawKeywords = (metadata as { matchKeywords?: unknown }).matchKeywords;
  if (!Array.isArray(rawKeywords)) {
    return [];
  }

  return rawKeywords
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim())
    .filter(Boolean)
    .slice(0, 30);
}

function mergeRawDataWithKeywords(rawData: unknown, matchKeywords: string[]) {
  if (matchKeywords.length === 0) {
    return rawData;
  }

  const base =
    rawData && typeof rawData === "object" && !Array.isArray(rawData)
      ? (rawData as Record<string, unknown>)
      : {};

  return {
    ...base,
    matchKeywords
  };
}

function normalizeMetadataObject(metadata: unknown) {
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) {
    return {} as Record<string, unknown>;
  }

  return metadata as Record<string, unknown>;
}

function normalizeCnpjDigits(value: string | null | undefined) {
  if (!value) {
    return "";
  }
  return value.replace(/\D+/g, "");
}

function buildDefaultMatchKeywords(input: {
  cnpj?: string;
  companyAliases: string[];
  keywordHints: string[];
  preferenceKeywords: string[];
}) {
  const cnpjRaw = input.cnpj?.trim() ?? "";
  const cnpjDigits = normalizeCnpjDigits(cnpjRaw);
  const cnpjFormatted =
    cnpjDigits.length === 14
      ? `${cnpjDigits.slice(0, 2)}.${cnpjDigits.slice(2, 5)}.${cnpjDigits.slice(5, 8)}/${cnpjDigits.slice(8, 12)}-${cnpjDigits.slice(12)}`
      : "";

  return Array.from(
    new Set(
      [
        cnpjRaw,
        cnpjDigits,
        cnpjFormatted,
        ...input.companyAliases,
        ...input.keywordHints,
        ...input.preferenceKeywords
      ]
        .map((value) => value.trim())
        .filter((value) => value.length >= 2)
        .slice(0, 80)
    )
  );
}

export async function loadUserContext(userId: string): Promise<MonitoringUserContext> {
  const user = await prisma.user.findUnique({
    where: {
      id: userId
    },
    select: {
      id: true,
      name: true,
      companyName: true,
      radarPreference: {
        select: {
          keywords: true
        }
      },
      businessProfile: {
        select: {
          cnpj: true,
          companyName: true,
          tradeName: true,
          keywordHints: true
        }
      }
    }
  });

  if (!user) {
    throw new AppError({
      message: "Usuario nao encontrado para monitoramento.",
      code: "MONITORING_USER_NOT_FOUND",
      statusCode: 404,
      exposeMessage: true
    });
  }

  const keywordHints = user.businessProfile?.keywordHints ?? [];
  const preferenceKeywords = splitKeywords(user.radarPreference?.keywords);
  const companyAliases = Array.from(
    new Set(
      [
        user.businessProfile?.companyName,
        user.businessProfile?.tradeName,
        user.companyName
      ]
        .filter((value): value is string => typeof value === "string")
        .map((value) => value.trim())
        .filter((value) => value.length >= 2)
        .slice(0, 20)
    )
  );
  const matchKeywords = buildDefaultMatchKeywords({
    cnpj: user.businessProfile?.cnpj,
    companyAliases,
    keywordHints,
    preferenceKeywords
  });
  const primaryCompanyName = companyAliases[0];

  return {
    userId: user.id,
    userName: user.name,
    companyName: primaryCompanyName,
    companyAliases: companyAliases.length > 0 ? companyAliases : undefined,
    cnpj: user.businessProfile?.cnpj || undefined,
    matchKeywords
  };
}

function severityToPrisma(value: UnifiedSeverity) {
  if (value === "critical") {
    return "CRITICAL";
  }
  if (value === "high") {
    return "HIGH";
  }
  if (value === "low") {
    return "LOW";
  }
  return "MEDIUM";
}

function sourceToPrisma(value: UnifiedEvent["source"]) {
  if (value === "api") {
    return "API";
  }
  if (value === "email") {
    return "EMAIL";
  }
  return "SESSION";
}

function typeToPrisma(value: UnifiedEvent["eventType"]) {
  if (value === "chat") {
    return "CHAT";
  }
  if (value === "status") {
    return "STATUS";
  }
  if (value === "email") {
    return "EMAIL";
  }
  return "NOTIFICATION";
}

function detectedByToPrisma(value: UnifiedEvent["detectedBy"]) {
  if (value === "cnpj") {
    return "CNPJ";
  }
  if (value === "name") {
    return "NAME";
  }
  if (value === "keyword") {
    return "KEYWORD";
  }
  return "UNKNOWN";
}

function mapPrismaSeverityToUnified(value: "CRITICAL" | "HIGH" | "MEDIUM" | "LOW"): UnifiedSeverity {
  if (value === "CRITICAL") {
    return "critical";
  }
  if (value === "HIGH") {
    return "high";
  }
  if (value === "LOW") {
    return "low";
  }
  return "medium";
}

function mapPrismaDetectionToUnified(
  value: "CNPJ" | "NAME" | "KEYWORD" | "UNKNOWN"
): UnifiedEvent["detectedBy"] {
  if (value === "CNPJ") {
    return "cnpj";
  }
  if (value === "NAME") {
    return "name";
  }
  if (value === "KEYWORD") {
    return "keyword";
  }
  return "unknown";
}

function mapPrismaSourceToUnified(value: "API" | "EMAIL" | "SESSION"): UnifiedEvent["source"] {
  if (value === "API") {
    return "api";
  }
  if (value === "EMAIL") {
    return "email";
  }
  return "session";
}

function mapPrismaEventTypeToUnified(
  value: "CHAT" | "STATUS" | "NOTIFICATION" | "EMAIL"
): UnifiedEvent["eventType"] {
  if (value === "CHAT") {
    return "chat";
  }
  if (value === "STATUS") {
    return "status";
  }
  if (value === "EMAIL") {
    return "email";
  }
  return "notification";
}

function wait(ms: number) {
  if (ms <= 0) {
    return Promise.resolve();
  }

  return new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });
}

function isRetryableCollectionError(error: unknown) {
  if (!error || typeof error !== "object") {
    return false;
  }

  const message =
    "message" in error && typeof error.message === "string"
      ? error.message.toLowerCase().trim()
      : "";
  const code =
    "code" in error && typeof error.code === "string" ? error.code.toLowerCase().trim() : "";
  const status =
    "statusCode" in error && typeof error.statusCode === "number"
      ? error.statusCode
      : "status" in error && typeof error.status === "number"
        ? error.status
        : null;

  if (typeof status === "number" && (status === 429 || status >= 500)) {
    return true;
  }

  if (
    code.includes("timeout") ||
    code.includes("timedout") ||
    code.includes("econnreset") ||
    code.includes("enotfound") ||
    code.includes("eai_again") ||
    code.includes("fetch_failed")
  ) {
    return true;
  }

  return (
    message.includes("timeout") ||
    message.includes("timed out") ||
    message.includes("temporar") ||
    message.includes("too many requests") ||
    message.includes("rate limit") ||
    message.includes("socket hang up") ||
    message.includes("fetch failed") ||
    message.includes("network")
  );
}

function computeCollectionRetryDelayMs(attempt: number) {
  const safeAttempt = Math.max(1, attempt);
  const base = Math.min(12_000, 1_500 * 2 ** (safeAttempt - 1));
  const jitter = Math.floor(Math.random() * 350);
  return base + jitter;
}

const alertSeverityWeight: Record<UnifiedEvent["severity"], number> = {
  critical: 40,
  high: 30,
  medium: 20,
  low: 10
};

const alertDetectionWeight: Record<UnifiedEvent["detectedBy"], number> = {
  cnpj: 30,
  name: 20,
  keyword: 10,
  unknown: 0
};

const alertSourceWeight: Record<UnifiedEvent["source"], number> = {
  session: 10,
  api: 6,
  email: 4
};

function computeAlertPriorityScore(event: UnifiedEvent) {
  const timestampMs = Date.parse(event.timestamp);
  const ageMinutes =
    Number.isFinite(timestampMs) && timestampMs > 0
      ? Math.max(0, Math.floor((Date.now() - timestampMs) / 60_000))
      : 120;
  const recencyBonus = Math.max(0, 20 - Math.min(ageMinutes, 20));

  return (
    alertSeverityWeight[event.severity] +
    alertDetectionWeight[event.detectedBy] +
    alertSourceWeight[event.source] +
    recencyBonus
  );
}

function prioritizeAlertableEvents(events: Array<UnifiedEvent & { persistedId: string }>) {
  return [...events].sort((left, right) => {
    const scoreDelta = computeAlertPriorityScore(right) - computeAlertPriorityScore(left);
    if (scoreDelta !== 0) {
      return scoreDelta;
    }

    return Date.parse(right.timestamp) - Date.parse(left.timestamp);
  });
}

export async function listMonitoringConnections(userId: string) {
  const [connections, itemCounts] = await Promise.all([
    prisma.monitoringConnection.findMany({
      where: {
        userId
      },
      orderBy: {
        updatedAt: "desc"
      },
      select: {
        id: true,
        portal: true,
        provider: true,
        status: true,
        lastSyncAt: true,
        lastError: true,
        expiresAt: true,
        configEncrypted: true
      }
    }),
    prisma.monitoringItem.groupBy({
      by: ["portalConnectionId"],
      where: {
        userId,
        status: {
          in: ["ACTIVE", "PAUSED", "ERROR", "EXPIRED"]
        }
      },
      _count: {
        _all: true
      }
    })
  ]);

  const countByConnectionId = new Map(itemCounts.map((row) => [row.portalConnectionId, row._count._all]));

  return connections.map((connection) => ({
    id: connection.id,
    portal: connection.portal,
    portalMeta: getPortalById(connection.portal),
    provider: connection.provider,
    status: connection.status,
    lastSyncAt: connection.lastSyncAt ? connection.lastSyncAt.toISOString() : null,
    expiresAt: connection.expiresAt ? connection.expiresAt.toISOString() : null,
    lastError: connection.lastError,
    monitoredItems: countByConnectionId.get(connection.id) ?? 0,
    hasConfig: Boolean(connection.configEncrypted)
  }));
}

export async function listComprasGovActiveProcesses(userId: string) {
  const connection = await prisma.monitoringConnection.findFirst({
    where: {
      userId,
      portal: "comprasgov",
      status: "ACTIVE",
      provider: {
        in: ["SESSION", "API"]
      }
    },
    orderBy: {
      updatedAt: "desc"
    },
    select: {
      id: true,
      configEncrypted: true
    }
  });

  if (!connection) {
    return {
      connectionId: null,
      sessionExpired: false,
      items: [] as Array<{
        processId: string;
        sourceUrl: string;
        pregao: string;
        orgao: string;
        objeto: string;
        situacao: string;
        possuiAvisoDeEvento: boolean;
        possuiInformativo: boolean;
        possuiDiligenciaEmAndamento: boolean;
        rawData: Record<string, unknown>;
      }>
    };
  }

  const config = decryptMonitoringConfig(connection.configEncrypted);
  const snapshot = await listComprasGovParticipatingProcessesSnapshot({
    connectionConfig: config
  });
  const diagnostics =
    snapshot.diagnostics && typeof snapshot.diagnostics === "object"
      ? (snapshot.diagnostics as Record<string, unknown>)
      : {};
  const reason =
    typeof diagnostics.reason === "string" ? diagnostics.reason : "";

  const sessionHint =
    reason === "missing_session_credentials"
      ? "Sessão do Compras.gov ainda não foi validada. Abra o login novamente e clique em Salvar conexão."
      : snapshot.sessionExpired
        ? "Sessão do Compras.gov expirada. Faça reconexão para atualizar os processos ativos."
        : null;

  return {
    connectionId: connection.id,
    sessionExpired: snapshot.sessionExpired,
    sessionHint,
    diagnostics: snapshot.diagnostics,
    items: snapshot.items
  };
}

function normalizeBaseUrlOrFallback(value: string | undefined) {
  const fallback = "https://cnetmobile.estaleiro.serpro.gov.br";
  if (!value?.trim()) {
    return fallback;
  }

  try {
    const parsed = new URL(value.trim());
    return `${parsed.protocol}//${parsed.host}`;
  } catch {
    return fallback;
  }
}

function normalizeBatchListBaseUrlOrFallback(input: {
  portal: "bll" | "bnc";
  value?: string;
}) {
  const fallback = input.portal === "bll" ? "https://bllcompras.com" : "https://bnccompras.com";
  if (!input.value?.trim()) {
    return fallback;
  }

  try {
    const parsed = new URL(input.value.trim());
    return `${parsed.protocol}//${parsed.host}`;
  } catch {
    return fallback;
  }
}

function buildBatchListSourceUrl(baseUrl: string, processId: string) {
  return `${baseUrl}/BatchList?param1=${encodeURIComponent(processId)}&param2=7`;
}

export async function saveComprasGovSessionCapture(input: {
  userId: string;
  captchaToken?: string;
  baseUrl?: string;
  referer?: string;
  xVersionNumber?: string;
  xDevicePlatform?: string;
  sourceUrl?: string;
  cookie?: string;
}) {
  const captchaToken = input.captchaToken?.trim() || "";
  const cookie = input.cookie?.trim() || "";
  if (!captchaToken && !cookie) {
    throw new AppError({
      message: "Sessao invalida para captura. Faça login no Compras.gov e tente novamente.",
      code: "MONITORING_INVALID_SESSION_CAPTURE",
      statusCode: 400,
      exposeMessage: true
    });
  }

  const existingConnection = await prisma.monitoringConnection.findFirst({
    where: {
      userId: input.userId,
      portal: "comprasgov",
      provider: {
        in: ["SESSION", "API"]
      }
    },
    orderBy: {
      updatedAt: "desc"
    },
    select: {
      provider: true,
      configEncrypted: true
    }
  });

  const existingConfig = decryptMonitoringConfig(existingConnection?.configEncrypted ?? null);
  const baseUrl = normalizeBaseUrlOrFallback(
    input.baseUrl ?? readConnectionConfigString(existingConfig, ["comprasGovBaseUrl", "baseUrl", "apiBaseUrl"])
  );
  const fallbackReferer = `${baseUrl}/comprasnet-web/seguro/fornecedor/compras`;
  const referer = input.referer?.trim() || fallbackReferer;

  const mergedConfig: Record<string, unknown> = {
    ...existingConfig,
    comprasGovBaseUrl: baseUrl,
    baseUrl,
    referer,
    xVersionNumber:
      input.xVersionNumber?.trim() ||
      readConnectionConfigString(existingConfig, ["xVersionNumber", "versionNumber"]) ||
      "6.0.1",
    xDevicePlatform:
      input.xDevicePlatform?.trim() ||
      readConnectionConfigString(existingConfig, ["xDevicePlatform", "devicePlatform"]) ||
      "web",
    sessionCapturedAt: new Date().toISOString()
  };

  if (captchaToken) {
    mergedConfig.captchaToken = captchaToken;
    mergedConfig.comprasGovCaptchaToken = captchaToken;
  }

  if (cookie) {
    mergedConfig.cookie = cookie;
    mergedConfig.cookieJar = cookie;
  }

  if (input.sourceUrl?.trim()) {
    mergedConfig.captureSourceUrl = input.sourceUrl.trim();
  }

  const connection = await upsertMonitoringConnection({
    userId: input.userId,
    portal: "comprasgov",
    provider: existingConnection?.provider ?? "SESSION",
    status: "ACTIVE",
    config: mergedConfig
  });

  return {
    connection,
    capture: {
      baseUrl,
      referer,
      capturedAt: mergedConfig.sessionCapturedAt
    }
  };
}

export async function saveBatchListPortalSessionCapture(input: {
  userId: string;
  portal: "bll" | "bnc";
  processId: string;
  baseUrl?: string;
  sourceUrl?: string;
  cookie?: string;
  captchaToken?: string;
}) {
  const portal = input.portal;
  const processId = input.processId.trim();
  if (!processId) {
    throw new AppError({
      message: "ID do processo inválido para captura de sessão.",
      code: "MONITORING_INVALID_PROCESS_ID",
      statusCode: 400,
      exposeMessage: true
    });
  }

  const existingConnection = await prisma.monitoringConnection.findFirst({
    where: {
      userId: input.userId,
      portal,
      provider: {
        in: ["SESSION", "API"]
      }
    },
    orderBy: {
      updatedAt: "desc"
    },
    select: {
      provider: true,
      configEncrypted: true
    }
  });

  const existingConfig = decryptMonitoringConfig(existingConnection?.configEncrypted ?? null);
  const baseUrl = normalizeBatchListBaseUrlOrFallback({
    portal,
    value: input.baseUrl ?? readConnectionConfigString(existingConfig, ["baseUrl", "portalBaseUrl"])
  });
  const sourceUrl =
    input.sourceUrl?.trim() || buildBatchListSourceUrl(baseUrl, processId);

  const mergedConfig: Record<string, unknown> = {
    ...existingConfig,
    processId,
    param1: processId,
    baseUrl,
    portalBaseUrl: baseUrl,
    itemUrl: sourceUrl,
    captureSourceUrl: sourceUrl,
    sessionCapturedAt: new Date().toISOString()
  };

  if (input.cookie?.trim()) {
    mergedConfig.cookie = input.cookie.trim();
    mergedConfig.cookieJar = input.cookie.trim();
  }

  if (input.captchaToken?.trim()) {
    mergedConfig.captchaToken = input.captchaToken.trim();
  }

  const connection = await upsertMonitoringConnection({
    userId: input.userId,
    portal,
    provider: existingConnection?.provider ?? "SESSION",
    status: "ACTIVE",
    config: mergedConfig
  });

  const activeStatuses: Array<"ACTIVE" | "PAUSED" | "ERROR" | "EXPIRED"> = [
    "ACTIVE",
    "PAUSED",
    "ERROR",
    "EXPIRED"
  ];
  const existingItem = await prisma.monitoringItem.findFirst({
    where: {
      userId: input.userId,
      portal,
      portalConnectionId: connection.id,
      sourceUrl,
      status: { in: activeStatuses }
    },
    select: {
      id: true
    }
  });

  if (!existingItem) {
    const userContext = await loadUserContext(input.userId);
    const portalMeta = getPortalById(portal);
    const strategy = resolvePortalMonitoringStrategy(portalMeta);
    const bootstrap = await strategy.bootstrapFromUrl({
      portal: portalMeta,
      sourceUrl,
      connectionConfig: mergedConfig,
      user: userContext
    });

    await prisma.monitoringItem.create({
      data: {
        userId: input.userId,
        portal,
        portalConnectionId: connection.id,
        sourceUrl,
        normalizedExternalId: bootstrap.normalizedExternalId,
        normalizedProcessId: bootstrap.normalizedProcessId ?? processId,
        normalizedBatchId: bootstrap.normalizedBatchId,
        title:
          bootstrap.title?.trim() || `${portalMeta.name} - monitoramento automático`,
        description:
          bootstrap.description?.trim() ||
          `Monitoramento automático de mensagens no portal ${portalMeta.name}.`,
        status: "ACTIVE",
        severity: "HIGH",
        priority: "HIGH",
        monitoringMode: strategy.mode,
        alertChannels: ["INAPP", "EMAIL", "WHATSAPP"],
        lastCursor: bootstrap.cursor,
        fingerprint: bootstrap.fingerprint,
        metadataJson: {
          ...(bootstrap.metadata ?? {}),
          autoPortfolio: true,
          autoGeneratedBy: "cloud-session",
          matchKeywords: userContext.matchKeywords.slice(0, 30)
        } as Prisma.InputJsonValue,
        nextPollAt: new Date()
      },
      select: {
        id: true
      }
    });
  }

  return {
    connection,
    capture: {
      portal,
      processId,
      baseUrl,
      sourceUrl,
      capturedAt: mergedConfig.sessionCapturedAt,
      hasCaptchaToken: Boolean(mergedConfig.captchaToken),
      hasCookie: Boolean(mergedConfig.cookie)
    }
  };
}

async function ensureComprasGovAutoPortfolioItem(input: {
  userId: string;
  connectionId: string;
  connectionPortal: string;
  connectionStatus:
    | "ACTIVE"
    | "PAUSED"
    | "ERROR"
    | "EXPIRED"
    | "DISCONNECTED"
    | "ATTENTION_REQUIRED";
  connectionProvider: "API" | "EMAIL" | "SESSION";
  connectionConfig: Record<string, unknown>;
}) {
  if (input.connectionPortal !== "comprasgov") {
    return;
  }

  if (input.connectionProvider === "EMAIL") {
    return;
  }

  if (input.connectionStatus !== "ACTIVE") {
    return;
  }

  const sourceUrl = resolveComprasGovPortfolioSourceUrl(input.connectionConfig);
  const userContext = await loadUserContext(input.userId);
  const defaultKeywords = userContext.matchKeywords.slice(0, 30);

  const existing = await prisma.monitoringItem.findFirst({
    where: {
      userId: input.userId,
      portal: "comprasgov",
      portalConnectionId: input.connectionId,
      normalizedProcessId: null,
      sourceUrl,
      status: {
        in: ["ACTIVE", "PAUSED", "ERROR", "EXPIRED"]
      }
    },
    select: {
      id: true,
      metadataJson: true
    }
  });

  if (existing) {
    const currentKeywords = readItemMatchKeywords(existing.metadataJson);
    if (currentKeywords.length === 0 && defaultKeywords.length > 0) {
      const mergedMetadata = {
        ...normalizeMetadataObject(existing.metadataJson),
        autoPortfolio: true,
        autoGeneratedBy: "connection-upsert",
        matchKeywords: defaultKeywords
      };

      await prisma.monitoringItem.update({
        where: {
          id: existing.id
        },
        data: {
          metadataJson: mergedMetadata as Prisma.InputJsonValue
        }
      });
    }
    return;
  }

  const portal = getPortalById("comprasgov");
  const strategy = resolvePortalMonitoringStrategy(portal);

  const bootstrap = await strategy.bootstrapFromUrl({
    portal,
    sourceUrl,
    connectionConfig: input.connectionConfig,
    user: userContext
  });

  await prisma.monitoringItem.create({
    data: {
      userId: input.userId,
      portal: "comprasgov",
      portalConnectionId: input.connectionId,
      sourceUrl,
      normalizedExternalId: bootstrap.normalizedExternalId,
      normalizedProcessId: bootstrap.normalizedProcessId,
      normalizedBatchId: bootstrap.normalizedBatchId,
      title:
        bootstrap.title?.trim() ||
        "Compras.gov - monitoramento automático",
      description:
        bootstrap.description?.trim() ||
        "Monitoramento automático de participações ativas no Compras.gov",
      status: "ACTIVE",
      severity: "HIGH",
      priority: "HIGH",
      monitoringMode: strategy.mode,
      alertChannels: ["INAPP", "EMAIL", "WHATSAPP"],
      lastCursor: bootstrap.cursor,
      fingerprint: bootstrap.fingerprint,
      metadataJson: {
        ...(bootstrap.metadata ?? {}),
        autoPortfolio: true,
        autoGeneratedBy: "connection-upsert",
        matchKeywords: defaultKeywords
      } as Prisma.InputJsonValue,
      nextPollAt: new Date()
    },
    select: {
      id: true
    }
  });
}

export async function upsertMonitoringConnection(input: {
  userId: string;
  portal: string;
  provider: "API" | "EMAIL" | "SESSION";
  status:
    | "ACTIVE"
    | "PAUSED"
    | "ERROR"
    | "EXPIRED"
    | "DISCONNECTED"
    | "ATTENTION_REQUIRED";
  config?: Record<string, unknown>;
}) {
  const portal = input.portal.trim().toLowerCase();
  if (!portal) {
    throw new AppError({
      message: "Portal invalido para conexao de monitoramento.",
      code: "MONITORING_INVALID_PORTAL",
      statusCode: 400,
      exposeMessage: true
    });
  }

  const existingConnection = await prisma.monitoringConnection.findUnique({
    where: {
      userId_portal_provider: {
        userId: input.userId,
        portal,
        provider: input.provider
      }
    },
    select: {
      configEncrypted: true
    }
  });

  const configWasProvided = typeof input.config !== "undefined";
  const config = configWasProvided
    ? input.config ?? {}
    : decryptMonitoringConfig(existingConnection?.configEncrypted ?? null);
  const encryptedConfig = configWasProvided
    ? Object.keys(config).length > 0
      ? encryptMonitoringConfig(config)
      : null
    : existingConnection?.configEncrypted ?? null;

  const connection = await prisma.monitoringConnection.upsert({
    where: {
      userId_portal_provider: {
        userId: input.userId,
        portal,
        provider: input.provider
      }
    },
    update: {
      status: input.status,
      configEncrypted: encryptedConfig,
      lastError: null,
      lastValidatedAt: new Date()
    },
    create: {
      userId: input.userId,
      portal,
      provider: input.provider,
      status: input.status,
      configEncrypted: encryptedConfig,
      lastValidatedAt: new Date(),
      displayName: `${portal.toUpperCase()} ${input.provider}`
    },
    select: {
      id: true,
      portal: true,
      provider: true,
      status: true,
      lastSyncAt: true,
      expiresAt: true,
      lastError: true,
      configEncrypted: true
    }
  });

  try {
    await ensureComprasGovAutoPortfolioItem({
      userId: input.userId,
      connectionId: connection.id,
      connectionPortal: connection.portal,
      connectionStatus: connection.status,
      connectionProvider: connection.provider,
      connectionConfig: config
    });
  } catch (error) {
    orchestratorLogger.warn("Failed to auto-provision Compras.gov portfolio item.", {
      userId: input.userId,
      connectionId: connection.id,
      error
    });
  }

  return {
    id: connection.id,
    portal: connection.portal,
    portalMeta: getPortalById(connection.portal),
    provider: connection.provider,
    status: connection.status,
    lastSyncAt: connection.lastSyncAt ? connection.lastSyncAt.toISOString() : null,
    expiresAt: connection.expiresAt ? connection.expiresAt.toISOString() : null,
    lastError: connection.lastError,
    hasConfig: Boolean(connection.configEncrypted)
  };
}

export async function removeMonitoringConnection(input: {
  userId: string;
  id: string;
}) {
  await prisma.monitoringConnection.deleteMany({
    where: {
      id: input.id,
      userId: input.userId
    }
  });
}

export async function listMonitoringEvents(input: {
  userId: string;
  page: number;
  pageSize: number;
  severity?: UnifiedSeverity;
  portal?: string;
}) {
  const where: Prisma.MonitoringEventWhereInput = {
    userId: input.userId
  };

  if (input.portal) {
    where.portal = input.portal.trim().toLowerCase();
  }

  if (input.severity) {
    where.severity = severityToPrisma(input.severity);
  }

  const [total, rows] = await Promise.all([
    prisma.monitoringEvent.count({ where }),
    prisma.monitoringEvent.findMany({
      where,
      orderBy: {
        eventTimestamp: "desc"
      },
      skip: (input.page - 1) * input.pageSize,
      take: input.pageSize,
      select: {
        id: true,
        monitoringItemId: true,
        source: true,
        portal: true,
        eventType: true,
        title: true,
        description: true,
        message: true,
        detectedCompany: true,
        detectedBy: true,
        severity: true,
        processId: true,
        item: true,
        sourceUrl: true,
        externalEventId: true,
        notificationSentAt: true,
        whatsappSentAt: true,
        readAt: true,
        eventTimestamp: true,
        rawData: true
      }
    })
  ]);

  return {
    page: input.page,
    pageSize: input.pageSize,
    total,
    items: rows.map((row) => ({
      id: row.id,
      monitoringItemId: row.monitoringItemId ?? undefined,
      source: mapPrismaSourceToUnified(row.source),
      portal: row.portal,
      portalMeta: getPortalById(row.portal),
      eventType: mapPrismaEventTypeToUnified(row.eventType),
      title: row.title ?? undefined,
      description: row.description ?? undefined,
      message: row.message,
      severity: mapPrismaSeverityToUnified(row.severity),
      detectedCompany: row.detectedCompany,
      detectedBy: mapPrismaDetectionToUnified(row.detectedBy),
      processId: row.processId ?? undefined,
      item: row.item ?? undefined,
      sourceUrl: row.sourceUrl ?? undefined,
      externalEventId: row.externalEventId ?? undefined,
      notificationSent: Boolean(row.notificationSentAt),
      whatsappSent: Boolean(row.whatsappSentAt),
      readAt: row.readAt ? row.readAt.toISOString() : null,
      isRead: Boolean(row.readAt),
      timestamp: row.eventTimestamp.toISOString(),
      rawData: row.rawData ?? undefined
    }))
  };
}

export async function markMonitoringEventsAsRead(input: {
  userId: string;
  eventId?: string;
  portal?: string;
}) {
  const where: Prisma.MonitoringEventWhereInput = {
    userId: input.userId,
    readAt: null
  };

  if (input.eventId) {
    where.id = input.eventId.trim();
  } else if (input.portal) {
    where.portal = input.portal.trim().toLowerCase();
  }

  const updated = await prisma.monitoringEvent.updateMany({
    where,
    data: {
      readAt: new Date()
    }
  });

  return {
    updated: updated.count
  };
}

async function existsAsDuplicate(input: {
  userId: string;
  portal: string;
  eventType: UnifiedEvent["eventType"];
  monitoringItemId?: string;
  processId?: string;
  item?: string;
  sourceUrl?: string;
  externalEventId?: string;
  messageHash: string;
  dedupHash?: string;
  timestamp: Date;
}) {
  if (input.externalEventId?.trim()) {
    const duplicateByExternalId = await prisma.monitoringEvent.findFirst({
      where: {
        userId: input.userId,
        portal: input.portal,
        eventType: typeToPrisma(input.eventType),
        externalEventId: input.externalEventId.trim()
      },
      select: {
        id: true
      }
    });

    if (duplicateByExternalId) {
      return true;
    }
  }

  const dedupWindowMs =
    input.eventType === "chat" || input.eventType === "email" ? 10 * 60 * 1000 : 2 * 60 * 1000;
  const windowStart = new Date(input.timestamp.getTime() - dedupWindowMs);
  const windowEnd = new Date(input.timestamp.getTime() + dedupWindowMs);
  const extraFilters = buildDuplicateExtraFilters({
    monitoringItemId: input.monitoringItemId,
    processId: input.processId,
    item: input.item,
    sourceUrl: input.sourceUrl
  });

  const duplicateByMessageHash = await prisma.monitoringEvent.findFirst({
    where: {
      userId: input.userId,
      portal: input.portal,
      eventType: typeToPrisma(input.eventType),
      messageHash: input.messageHash,
      AND: extraFilters,
      eventTimestamp: {
        gte: windowStart,
        lte: windowEnd
      }
    },
    select: {
      id: true
    }
  });

  if (duplicateByMessageHash) {
    return true;
  }

  if (!input.dedupHash) {
    return false;
  }

  const hasIdentityHints = Boolean(
    input.monitoringItemId || input.processId || input.item || input.sourceUrl
  );

  if (!hasIdentityHints) {
    const looseWindowMs = 45 * 1000;
    const looseWindowStart = new Date(input.timestamp.getTime() - looseWindowMs);
    const looseWindowEnd = new Date(input.timestamp.getTime() + looseWindowMs);

    const duplicateByLooseContentHash = await prisma.monitoringEvent.findFirst({
      where: {
        userId: input.userId,
        portal: input.portal,
        eventType: typeToPrisma(input.eventType),
        dedupHash: input.dedupHash,
        eventTimestamp: {
          gte: looseWindowStart,
          lte: looseWindowEnd
        }
      },
      select: {
        id: true
      }
    });

    return Boolean(duplicateByLooseContentHash);
  }

  const duplicateByContentHash = await prisma.monitoringEvent.findFirst({
    where: {
      userId: input.userId,
      portal: input.portal,
      eventType: typeToPrisma(input.eventType),
      dedupHash: input.dedupHash,
      AND: extraFilters,
      eventTimestamp: {
        gte: windowStart,
        lte: windowEnd
      }
    },
    select: {
      id: true
    }
  });

  return Boolean(duplicateByContentHash);
}

function buildDuplicateExtraFilters(input: {
  monitoringItemId?: string;
  processId?: string;
  item?: string;
  sourceUrl?: string;
}) {
  const extraFilters: Prisma.MonitoringEventWhereInput[] = [];

  if (input.monitoringItemId) {
    extraFilters.push({
      OR: [{ monitoringItemId: input.monitoringItemId }, { monitoringItemId: null }]
    });
  }

  if (input.processId) {
    extraFilters.push({
      OR: [{ processId: input.processId }, { processId: null }]
    });
  }

  if (input.item) {
    extraFilters.push({
      OR: [{ item: input.item }, { item: null }]
    });
  }

  if (input.sourceUrl) {
    extraFilters.push({
      OR: [{ sourceUrl: input.sourceUrl }, { sourceUrl: null }]
    });
  }

  return extraFilters;
}

export async function ingestMonitoringEvents(input: {
  userId: string;
  events: UnifiedEvent[];
  includeNonMatched?: boolean;
}) {
  if (!serverEnv.MONITORING_V2_ENABLED) {
    return {
      ingested: 0,
      created: 0,
      duplicates: 0,
      matched: 0
    };
  }

  return runInUserQueue(input.userId, async () => {
    const userContext = await loadUserContext(input.userId);
    const unified = unifyEvents(input.events).slice(0, serverEnv.MONITORING_ORCHESTRATOR_MAX_EVENTS);
    const matched = applyMatchEngine({
      events: unified,
      user: userContext,
      includeNonMatched: input.includeNonMatched ?? false
    });
    const classified = matched.map((event) => classifyUnifiedEvent(event));

    let duplicates = 0;
    const persisted: Array<UnifiedEvent & { persistedId: string }> = [];

    for (const event of classified) {
      const timestamp = new Date(event.timestamp);
      const normalizedMessage = normalizeMonitoringText(event.normalizedMessage || event.message);
      const messageHash = computeEventHash({
        portal: event.portal,
        eventType: event.eventType,
        normalizedMessage,
        processId: event.processId,
        item: event.item,
        sourceUrl: event.sourceUrl,
        externalEventId: event.externalEventId
      });
      const dedupHash = computeEventContentHash({
        portal: event.portal,
        eventType: event.eventType,
        normalizedMessage
      });

      const duplicate = await existsAsDuplicate({
        userId: input.userId,
        portal: event.portal,
        eventType: event.eventType,
        monitoringItemId: event.monitoringItemId,
        processId: event.processId,
        item: event.item,
        sourceUrl: event.sourceUrl,
        externalEventId: event.externalEventId,
        messageHash,
        dedupHash,
        timestamp
      });

      if (duplicate) {
        duplicates += 1;
        continue;
      }

      const created = await prisma.monitoringEvent.create({
        data: {
          userId: input.userId,
          monitoringItemId: event.monitoringItemId,
          source: sourceToPrisma(event.source),
          portal: event.portal,
          eventType: typeToPrisma(event.eventType),
          title: event.title,
          description: event.description,
          message: event.message,
          normalizedMessage,
          messageHash,
          dedupHash,
          detectedCompany: event.detectedCompany,
          detectedBy: detectedByToPrisma(event.detectedBy),
          severity: severityToPrisma(event.severity),
          processId: event.processId,
          item: event.item,
          sourceUrl: event.sourceUrl,
          externalEventId: event.externalEventId,
          eventTimestamp: timestamp,
          rawData: event.rawData as Prisma.InputJsonValue
        },
        select: {
          id: true
        }
      });

      persisted.push({
        ...event,
        normalizedMessage,
        persistedId: created.id
      });
    }

    const alertable = prioritizeAlertableEvents(
      persisted.filter((event) => event.detectedCompany)
    );

    if (alertable.length > 0) {
      await dispatchMonitoringAlerts({
        userId: input.userId,
        events: alertable
      });
    }

    return {
      ingested: unified.length,
      created: persisted.length,
      duplicates,
      matched: classified.filter((event) => event.detectedCompany).length
    };
  });
}

async function collectByProvider(input: {
  provider: "API" | "EMAIL" | "SESSION";
  user: MonitoringUserContext;
  connections: Array<{
    id: string;
    userId: string;
    portal: string;
    provider: "API" | "EMAIL" | "SESSION";
    status:
      | "ACTIVE"
      | "PAUSED"
      | "ERROR"
      | "EXPIRED"
      | "DISCONNECTED"
      | "ATTENTION_REQUIRED";
    configEncrypted: string | null;
  }>;
  maxEvents: number;
}) {
  const provider =
    input.provider === "API"
      ? apiMonitoringProvider
      : input.provider === "EMAIL"
        ? emailMonitoringProvider
        : sessionMonitoringProvider;
  const maxAttempts = 3;

  const events: UnifiedEvent[] = [];

  for (const connection of input.connections) {
    const config = decryptMonitoringConfig(connection.configEncrypted);
    const safeConnection = {
      ...connection,
      status:
        connection.status === "ACTIVE" ||
        connection.status === "PAUSED" ||
        connection.status === "ERROR"
          ? connection.status
          : "ERROR"
    };

    let collected: UnifiedEvent[] = [];
    let lastError: unknown = null;
    let attempts = 0;

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      attempts = attempt;
      try {
        collected = await provider.collect({
          user: input.user,
          connection: safeConnection,
          config,
          options: {
            maxEvents: input.maxEvents,
            timeoutMs: serverEnv.MONITORING_ALERT_TIMEOUT_MS
          }
        });
        lastError = null;
        break;
      } catch (error) {
        lastError = error;
        const retryable = isRetryableCollectionError(error);
        const shouldRetry = retryable && attempt < maxAttempts;

        orchestratorLogger.warn("Monitoring provider collection attempt failed.", {
          provider: input.provider,
          portal: connection.portal,
          attempt,
          maxAttempts,
          retryable,
          error
        });

        if (!shouldRetry) {
          break;
        }

        await wait(computeCollectionRetryDelayMs(attempt));
      }
    }

    if (lastError) {
      await prisma.monitoringConnection.update({
        where: {
          id: connection.id
        },
        data: {
          lastError:
            `[attempts:${attempts}] ` +
            (lastError instanceof Error ? lastError.message.slice(0, 360) : "Falha desconhecida")
        }
      });
      continue;
    }

    events.push(...collected);

    await prisma.monitoringConnection.update({
      where: {
        id: connection.id
      },
      data: {
        lastSyncAt: new Date(),
        lastError: null
      }
    });
  }

  return events;
}

async function cleanupOldMonitoringEvents(userId: string) {
  if (serverEnv.MONITORING_EVENT_RETENTION_DAYS <= 0) {
    return;
  }

  const threshold = new Date(
    Date.now() - serverEnv.MONITORING_EVENT_RETENTION_DAYS * 24 * 60 * 60 * 1000
  );

  await prisma.monitoringEvent.deleteMany({
    where: {
      userId,
      eventTimestamp: {
        lt: threshold
      }
    }
  });
}

function adaptivePollDelayMs(input: {
  portal: string;
  severity: "CRITICAL" | "HIGH" | "MEDIUM" | "LOW";
  failureCount: number;
  noChangeCycles: number;
}) {
  const normalizedPortal = input.portal.trim().toLowerCase();
  const isSessionSensitivePortal = normalizedPortal === "comprasgov";

  const maxSessionSensitiveDelayMs = 90 * 1000;

  if (input.failureCount >= 1) {
    const exponent = Math.min(input.failureCount - 1, 6);
    const base = Math.min(30 * 60 * 1000, 30 * 1000 * 2 ** exponent);
    return isSessionSensitivePortal ? Math.min(base, maxSessionSensitiveDelayMs) : base;
  }

  if (input.severity === "CRITICAL") {
    return 8_000;
  }

  if (input.severity === "HIGH") {
    return 20_000;
  }

  if (input.noChangeCycles >= 8) {
    const base = 2 * 60 * 1000;
    return isSessionSensitivePortal ? Math.min(base, maxSessionSensitiveDelayMs) : base;
  }

  const base = 45_000;
  return isSessionSensitivePortal ? Math.min(base, maxSessionSensitiveDelayMs) : base;
}

async function pollActiveMonitoringItems(input: {
  userId: string;
  userContext: MonitoringUserContext;
  maxEvents: number;
  portal?: string;
  itemId?: string;
}) {
  const now = new Date();
  const items = await prisma.monitoringItem.findMany({
    where: {
      userId: input.userId,
      status: "ACTIVE",
      ...(input.portal ? { portal: input.portal.trim().toLowerCase() } : {}),
      ...(input.itemId ? { id: input.itemId } : {}),
      OR: [
        {
          nextPollAt: null
        },
        {
          nextPollAt: {
            lte: now
          }
        }
      ]
    },
    orderBy: [{ priority: "desc" }, { updatedAt: "asc" }],
    take: 40,
    select: {
      id: true,
      portal: true,
      portalConnectionId: true,
      sourceUrl: true,
      normalizedExternalId: true,
      normalizedProcessId: true,
      normalizedBatchId: true,
      status: true,
      severity: true,
      monitoringMode: true,
      lastCursor: true,
      fingerprint: true,
      metadataJson: true,
      failureCount: true,
      noChangeCycles: true
    }
  });

  let scannedItems = 0;
  let generatedEvents = 0;

  for (const item of items) {
    scannedItems += 1;
    const startedAt = new Date();
    const runLog = await prisma.monitoringRunLog.create({
      data: {
        userId: input.userId,
        monitoringItemId: item.id,
        portal: item.portal,
        workerType: "MONITORING_POLL",
        status: "running",
        startedAt
      },
      select: { id: true }
    });

    try {
      const connection = await prisma.monitoringConnection.findFirst({
        where: {
          id: item.portalConnectionId,
          userId: input.userId
        },
        select: {
          id: true,
          portal: true,
          provider: true,
          status: true,
          configEncrypted: true
        }
      });

      if (!connection || connection.status !== "ACTIVE") {
        await prisma.monitoringItem.update({
          where: { id: item.id },
          data: {
            status: "EXPIRED",
            renewalRequired: true,
            failureCount: {
              increment: 1
            },
            nextPollAt: new Date(Date.now() + 10 * 60 * 1000)
          }
        });

        await prisma.monitoringRunLog.update({
          where: { id: runLog.id },
          data: {
            status: "expired_connection",
            finishedAt: new Date(),
            durationMs: Date.now() - startedAt.getTime(),
            errorCode: "CONNECTION_EXPIRED",
            errorMessage: "Conexao ativa nao encontrada para o item monitorado."
          }
        });
        continue;
      }

      const portal = getPortalById(item.portal);
      const strategy = resolvePortalMonitoringStrategy(portal);
      const pollResult = await strategy.poll({
        portal,
        item: {
          id: item.id,
          portal: item.portal,
          sourceUrl: item.sourceUrl,
          normalizedExternalId: item.normalizedExternalId,
          normalizedProcessId: item.normalizedProcessId,
          normalizedBatchId: item.normalizedBatchId,
          status: item.status,
          lastCursor: item.lastCursor,
          fingerprint: item.fingerprint,
          metadataJson: item.metadataJson
        },
        connection: {
          id: connection.id,
          portal: connection.portal,
          provider: connection.provider,
          status: connection.status,
          configEncrypted: connection.configEncrypted
        },
        connectionConfig: decryptMonitoringConfig(connection.configEncrypted),
        user: input.userContext,
        timeoutMs: serverEnv.MONITORING_ALERT_TIMEOUT_MS,
        maxEvents: input.maxEvents
      });

      const events = pollResult.events.map((event) => ({
        ...event,
        portal: portal.id,
        monitoringItemId: item.id,
        sourceUrl: event.sourceUrl ?? item.sourceUrl,
        processId: event.processId ?? item.normalizedProcessId ?? undefined,
        item: event.item ?? item.normalizedBatchId ?? undefined,
        rawData: mergeRawDataWithKeywords(event.rawData, readItemMatchKeywords(item.metadataJson))
      }));

      let createdEvents = 0;
      if (events.length > 0) {
        const ingest = await ingestMonitoringEvents({
          userId: input.userId,
          events,
          includeNonMatched: item.portal === "comprasgov"
        });
        createdEvents = ingest.created;
        generatedEvents += ingest.created;
      }

      const nextDelayMs = adaptivePollDelayMs({
        portal: item.portal,
        severity: item.severity,
        failureCount: pollResult.sessionExpired ? item.failureCount + 1 : 0,
        noChangeCycles: createdEvents === 0 ? item.noChangeCycles + 1 : 0
      });

      await prisma.monitoringItem.update({
        where: {
          id: item.id
        },
        data: {
          lastCheckedAt: new Date(),
          lastSuccessAt: new Date(),
          lastEventAt: createdEvents > 0 ? new Date() : undefined,
          failureCount: pollResult.sessionExpired
            ? {
                increment: 1
              }
            : 0,
          noChangeCycles: createdEvents > 0 ? 0 : { increment: 1 },
          renewalRequired: pollResult.sessionExpired,
          lastCursor: pollResult.nextCursor ?? item.lastCursor,
          fingerprint: pollResult.nextFingerprint ?? item.fingerprint,
          nextPollAt: new Date(Date.now() + nextDelayMs)
        }
      });

      if (pollResult.sessionExpired) {
        await prisma.monitoringConnection.update({
          where: { id: connection.id },
          data: {
            status: "EXPIRED",
            lastError: "Sessao expirada durante monitoramento do item."
          }
        });
      }

      await prisma.monitoringRunLog.update({
        where: { id: runLog.id },
        data: {
          status: pollResult.sessionExpired ? "session_expired" : "ok",
          finishedAt: new Date(),
          durationMs: Date.now() - startedAt.getTime(),
          diagnosticsJson: (pollResult.diagnostics ?? undefined) as Prisma.InputJsonValue
        }
      });
    } catch (error) {
      const nextDelayMs = adaptivePollDelayMs({
        portal: item.portal,
        severity: item.severity,
        failureCount: item.failureCount + 1,
        noChangeCycles: item.noChangeCycles
      });

      await prisma.monitoringItem.update({
        where: { id: item.id },
        data: {
          lastCheckedAt: new Date(),
          failureCount: {
            increment: 1
          },
          nextPollAt: new Date(Date.now() + nextDelayMs)
        }
      });

      await prisma.monitoringRunLog.update({
        where: { id: runLog.id },
        data: {
          status: "error",
          finishedAt: new Date(),
          durationMs: Date.now() - startedAt.getTime(),
          errorCode: "POLL_ERROR",
          errorMessage: error instanceof Error ? error.message.slice(0, 500) : "Falha desconhecida"
        }
      });

      orchestratorLogger.warn("Monitoring item polling failed.", {
        userId: input.userId,
        itemId: item.id,
        portal: item.portal,
        nextDelayMs,
        error
      });
    }
  }

  return {
    scannedItems,
    generatedEvents
  };
}

export async function runMonitoringOrchestrator(input: {
  userId: string;
  portal?: string;
  maxEvents?: number;
}) {
  if (!serverEnv.MONITORING_V2_ENABLED) {
    throw new AppError({
      message: "Monitoramento v2 desabilitado.",
      code: "MONITORING_V2_DISABLED",
      statusCode: 400,
      exposeMessage: true
    });
  }

  return runInUserQueue(input.userId, async () => {
    const maxEvents = Math.min(
      Math.max(input.maxEvents ?? 200, 1),
      serverEnv.MONITORING_ORCHESTRATOR_MAX_EVENTS
    );
    const userContext = await loadUserContext(input.userId);

    const connections = await prisma.monitoringConnection.findMany({
      where: {
        userId: input.userId,
        status: "ACTIVE",
        ...(input.portal ? { portal: input.portal.trim().toLowerCase() } : {})
      },
      select: {
        id: true,
        userId: true,
        portal: true,
        provider: true,
        status: true,
        configEncrypted: true
      }
    });

    const apiConnections = connections.filter((connection) => connection.provider === "API");
    const emailConnections = connections.filter((connection) => connection.provider === "EMAIL");
    const sessionConnections = connections.filter((connection) => connection.provider === "SESSION");

    const [apiEvents, emailEvents, sessionEvents] = await Promise.all([
      collectByProvider({
        provider: "API",
        user: userContext,
        connections: apiConnections,
        maxEvents
      }),
      collectByProvider({
        provider: "EMAIL",
        user: userContext,
        connections: emailConnections,
        maxEvents
      }),
      collectByProvider({
        provider: "SESSION",
        user: userContext,
        connections: sessionConnections,
        maxEvents
      })
    ]);

    const merged = unifyEvents([...apiEvents, ...emailEvents, ...sessionEvents]).slice(0, maxEvents);
    const ingestResult = await ingestMonitoringEvents({
      userId: input.userId,
      events: merged
    });
    const itemPollingResult = await pollActiveMonitoringItems({
      userId: input.userId,
      userContext,
      maxEvents,
      portal: input.portal
    });

    await cleanupOldMonitoringEvents(input.userId);

    orchestratorLogger.info("Monitoring orchestrator run completed.", {
      userId: input.userId,
      providerStats: {
        api: apiEvents.length,
        email: emailEvents.length,
        session: sessionEvents.length
      },
      ingestResult,
      itemPollingResult
    });

    return {
      ok: true,
      scanned: merged.length,
      providerStats: {
        api: apiEvents.length,
        email: emailEvents.length,
        session: sessionEvents.length
      },
      ingestResult,
      itemPollingResult
    };
  });
}

export async function runMonitoringItemNow(input: {
  userId: string;
  itemId: string;
  maxEvents?: number;
}) {
  if (!serverEnv.MONITORING_V2_ENABLED) {
    throw new AppError({
      message: "Monitoramento v2 desabilitado.",
      code: "MONITORING_V2_DISABLED",
      statusCode: 400,
      exposeMessage: true
    });
  }

  return runInUserQueue(input.userId, async () => {
    const userContext = await loadUserContext(input.userId);
    const maxEvents = Math.min(
      Math.max(input.maxEvents ?? 80, 1),
      serverEnv.MONITORING_ORCHESTRATOR_MAX_EVENTS
    );

    await prisma.monitoringItem.updateMany({
      where: {
        id: input.itemId,
        userId: input.userId
      },
      data: {
        status: "ACTIVE",
        nextPollAt: new Date()
      }
    });

    const itemPollingResult = await pollActiveMonitoringItems({
      userId: input.userId,
      userContext,
      maxEvents,
      itemId: input.itemId
    });

    return {
      ok: true,
      itemPollingResult
    };
  });
}
