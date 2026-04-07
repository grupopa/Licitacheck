import { randomUUID } from "node:crypto";

import type { Browser, HTTPRequest, Page } from "puppeteer-core";

import { AppError } from "@/server/errors/app-error";
import { logger } from "@/server/logging/logger";
import { serverEnv } from "@/server/config/env";
import {
  runMonitoringOrchestrator,
  saveBatchListPortalSessionCapture
} from "@/src/modules/monitoring-v2/services/monitoring-orchestrator.service";

const batchListCloudLogger = logger.child({
  scope: "monitoring-v2-batchlist-cloud-session"
});

const STATUS_RETENTION_MS = 15 * 60 * 1000;

type BatchListPortal = "bll" | "bnc";
type CloudSessionStatus = "PENDING_LOGIN" | "CAPTURED" | "FAILED" | "EXPIRED" | "CANCELED";

type CloudSessionPublicState = {
  id: string;
  portal: BatchListPortal;
  status: CloudSessionStatus;
  loginUrl: string;
  createdAt: string;
  expiresAt: string;
  completedAt?: string;
  error?: string;
  capture?: {
    processId: string;
    baseUrl: string;
    sourceUrl: string;
    hasCookie: boolean;
    hasCaptchaToken: boolean;
    capturedAt: string;
  };
};

type CloudSessionInternalState = {
  id: string;
  userId: string;
  portal: BatchListPortal;
  status: CloudSessionStatus;
  loginUrl: string;
  createdAt: string;
  expiresAt: string;
  completedAt?: string;
  error?: string;
  capture?: {
    processId: string;
    baseUrl: string;
    sourceUrl: string;
    hasCookie: boolean;
    hasCaptchaToken: boolean;
    capturedAt: string;
  };
  baseUrl: string;
  entryLoginUrl: string;
  credentials?: { email: string; password: string };
  browser?: Browser;
  page?: Page;
  timeoutHandle?: ReturnType<typeof setTimeout>;
  cleanupAt?: number;
  finalizing?: boolean;
};

type CloudBrowserConfig = {
  baseUrl: string;
  token: string;
};

const portalDefaults: Record<
  BatchListPortal,
  {
    baseUrl: string;
    loginUrl: string;
  }
> = {
  bll: {
    baseUrl: "https://bllcompras.com",
    loginUrl: "https://bllcompras.com/Home/Login"
  },
  bnc: {
    baseUrl: "https://bnccompras.com",
    loginUrl: "https://bnccompras.com/Home/Login"
  }
};

const sessionsById = new Map<string, CloudSessionInternalState>();
const sessionIdByUserIdAndPortal = new Map<string, string>();

let gcTimer: ReturnType<typeof setInterval> | null = null;

function buildPortalSessionKey(userId: string, portal: BatchListPortal) {
  return `${userId}:${portal}`;
}

function ensureGcTimer() {
  if (gcTimer) {
    return;
  }

  gcTimer = setInterval(() => {
    const now = Date.now();
    for (const [sessionId, session] of sessionsById.entries()) {
      if (!session.cleanupAt) {
        continue;
      }
      if (session.cleanupAt <= now) {
        sessionsById.delete(sessionId);
        const key = buildPortalSessionKey(session.userId, session.portal);
        if (sessionIdByUserIdAndPortal.get(key) === sessionId) {
          sessionIdByUserIdAndPortal.delete(key);
        }
      }
    }
  }, 60_000);

  if (typeof gcTimer.unref === "function") {
    gcTimer.unref();
  }
}

function ensureCloudSessionEnabled() {
  if (!serverEnv.monitoringComprasGovCloudEnabled) {
    throw new AppError({
      message: "Login em nuvem dos portais está desabilitado no ambiente.",
      code: "PORTAL_CLOUD_DISABLED",
      statusCode: 503,
      exposeMessage: true
    });
  }
}

function parseTokenFromUnknown(rawValue: string) {
  let value = rawValue.trim();
  if (!value) {
    return "";
  }

  if (/^bearer\s+/i.test(value)) {
    value = value.replace(/^bearer\s+/i, "").trim();
  }

  const queryTokenMatch = value.match(/[?&](token|apiKey|apikey|key)=([^&]+)/i);
  if (queryTokenMatch?.[2]) {
    try {
      return decodeURIComponent(queryTokenMatch[2]).trim();
    } catch {
      return queryTokenMatch[2].trim();
    }
  }

  if (/^(https?|wss?):\/\//i.test(value)) {
    try {
      const parsed = new URL(value);
      const tokenFromUrl =
        parsed.searchParams.get("token") ||
        parsed.searchParams.get("apiKey") ||
        parsed.searchParams.get("apikey") ||
        parsed.searchParams.get("key") ||
        "";
      if (tokenFromUrl.trim()) {
        return tokenFromUrl.trim();
      }
    } catch {
      // keep raw value
    }
  }

  return value;
}

function normalizeCloudBaseUrl(rawBaseUrl: string) {
  const value = rawBaseUrl.trim();
  if (!value) {
    return null as null | { baseUrl: string; tokenFromUrl?: string };
  }

  try {
    const parsed = new URL(value);
    const tokenFromUrl =
      parsed.searchParams.get("token") ||
      parsed.searchParams.get("apiKey") ||
      parsed.searchParams.get("apikey") ||
      parsed.searchParams.get("key") ||
      "";
    parsed.search = "";
    parsed.hash = "";
    return {
      baseUrl: parsed.toString(),
      tokenFromUrl: tokenFromUrl.trim() || undefined
    };
  } catch {
    return null;
  }
}

function resolveCloudBrowserConfig() {
  const baseCandidates = [
    serverEnv.monitoringComprasGovCloudRestBaseUrl,
    process.env.BROWSERLESS_WS_ENDPOINT,
    process.env.BROWSERLESS_WS_URL,
    process.env.BROWSERLESS_URL,
    process.env.BROWSERLESS_ENDPOINT
  ]
    .filter((value): value is string => typeof value === "string" && value.trim().length > 0)
    .map((value) => value.trim());

  let normalizedBase = normalizeCloudBaseUrl(
    baseCandidates[0] ?? "https://production-sfo.browserless.io"
  );
  for (const candidate of baseCandidates) {
    const normalized = normalizeCloudBaseUrl(candidate);
    if (normalized) {
      normalizedBase = normalized;
      break;
    }
  }

  const tokenCandidates = [
    serverEnv.monitoringComprasGovCloudToken,
    process.env.BROWSERLESS_TOKEN,
    process.env.BROWSERLESS_API_KEY,
    process.env.BROWSERLESS_KEY
  ].filter((value): value is string => typeof value === "string" && value.trim().length > 0);

  const token =
    tokenCandidates
      .map((candidate) => parseTokenFromUnknown(candidate))
      .find((candidate) => candidate.trim().length > 0) ||
    (normalizedBase?.tokenFromUrl ? parseTokenFromUnknown(normalizedBase.tokenFromUrl) : "");

  return {
    baseUrl: normalizedBase?.baseUrl ?? "https://production-sfo.browserless.io",
    token
  } satisfies CloudBrowserConfig;
}

function ensureCloudTokenAvailable(config: CloudBrowserConfig) {
  if (!config.token) {
    throw new AppError({
      message: "Configuração ausente: token do navegador em nuvem não foi definido.",
      code: "PORTAL_CLOUD_TOKEN_MISSING",
      statusCode: 503,
      exposeMessage: true
    });
  }
}

async function requestBrowserlessSession(input: {
  userId: string;
  ttlMs: number;
  cloudConfig: CloudBrowserConfig;
}) {
  const baseUrl = input.cloudConfig.baseUrl.replace(/\/+$/, "");
  let parsedBase: URL;

  try {
    parsedBase = new URL(baseUrl);
  } catch {
    throw new AppError({
      message: "URL base inválida para sessão em nuvem dos portais.",
      code: "PORTAL_CLOUD_BASE_URL_INVALID",
      statusCode: 500,
      exposeMessage: true
    });
  }

  const wsProtocol =
    parsedBase.protocol === "https:" || parsedBase.protocol === "wss:" ? "wss:" : "ws:";
  const token = encodeURIComponent(input.cloudConfig.token);
  const parsedPath = parsedBase.pathname.replace(/\/+$/, "");
  const normalizedPath = parsedPath && parsedPath !== "/" ? parsedPath : "";
  const hostPrefix = `${wsProtocol}//${parsedBase.host}`;

  const candidateBases = Array.from(
    new Set(
      [
        normalizedPath,
        normalizedPath ? `${normalizedPath}/chromium` : "/chromium",
        normalizedPath ? `${normalizedPath}/chrome` : "/chrome",
        "/",
        ""
      ].map((path) => `${hostPrefix}${path}`)
    )
  );

  const connectCandidates = Array.from(
    new Set([
      ...candidateBases.map((base) => `${base}?token=${token}`),
      ...candidateBases.map((base) => `${base}/?token=${token}`)
    ])
  );

  batchListCloudLogger.info("Using Browserless websocket endpoint for batchlist portals.", {
    userId: input.userId,
    ttlMs: input.ttlMs,
    host: parsedBase.host,
    basePath: normalizedPath || "/",
    candidates: connectCandidates.length
  });

  return {
    connectCandidates
  };
}

async function finalizeSession(session: CloudSessionInternalState, reason: string) {
  if (session.finalizing) {
    return;
  }

  session.finalizing = true;

  if (session.timeoutHandle) {
    clearTimeout(session.timeoutHandle);
    session.timeoutHandle = undefined;
  }

  try {
    if (session.browser) {
      await session.browser.close().catch(() => null);
    }
  } catch {
    // ignore browser close failures
  }

  session.browser = undefined;
  session.page = undefined;
  session.finalizing = false;
  session.completedAt = new Date().toISOString();
  session.cleanupAt = Date.now() + STATUS_RETENTION_MS;

  batchListCloudLogger.info("BatchList cloud session finalized.", {
    sessionId: session.id,
    userId: session.userId,
    portal: session.portal,
    reason,
    status: session.status
  });
}

async function markSessionFailed(session: CloudSessionInternalState, input: {
  status: Extract<CloudSessionStatus, "FAILED" | "EXPIRED" | "CANCELED">;
  error?: string;
  reason: string;
}) {
  session.status = input.status;
  session.error = input.error;
  await finalizeSession(session, input.reason);
}

function extractConnectErrorDetails(error: unknown) {
  let message = "";
  let statusCode = 0;

  if (error instanceof Error && error.message.trim()) {
    message = error.message.trim();
  }

  if (error && typeof error === "object") {
    const candidate = error as Record<string | symbol, unknown>;

    const target = candidate.target as
      | {
          _req?: {
            res?: {
              statusCode?: number;
            };
          };
        }
      | undefined;
    const nestedStatus = target?._req?.res?.statusCode;
    if (typeof nestedStatus === "number" && Number.isFinite(nestedStatus)) {
      statusCode = nestedStatus;
    }
  }

  if (!message) {
    message = String(error);
  }

  const inferredFromMessage =
    /(^|\\D)(401|403|404|429|500|502|503)(\\D|$)/.exec(message)?.[2] ?? "";
  if (!statusCode && inferredFromMessage) {
    statusCode = Number.parseInt(inferredFromMessage, 10);
  }

  return {
    message,
    statusCode
  };
}

async function connectToRemoteBrowser(connectUrl: string) {
  const puppeteer = await import("puppeteer-core");
  const connectPromise = puppeteer.connect({
    browserWSEndpoint: connectUrl,
    defaultViewport: null
  });
  const timeoutPromise = new Promise<never>((_, reject) =>
    setTimeout(() => reject(new Error("Tempo de conexão ao navegador em nuvem esgotado.")), 8_000)
  );
  return Promise.race([connectPromise, timeoutPromise]);
}

async function connectToRemoteBrowserWithFallback(connectCandidates: string[]) {
  const attempts: Array<{ url: string; message: string; statusCode: number }> = [];

  for (const url of connectCandidates) {
    try {
      return await connectToRemoteBrowser(url);
    } catch (error) {
      const details = extractConnectErrorDetails(error);
      attempts.push({
        url,
        message: details.message,
        statusCode: details.statusCode
      });
    }
  }

  const has401 = attempts.some((attempt) => attempt.statusCode === 401);
  const has403 = attempts.some((attempt) => attempt.statusCode === 403);
  const has429 = attempts.some((attempt) => attempt.statusCode === 429);

  if (has401) {
    throw new AppError({
      message: "Token do navegador em nuvem inválido ou sem permissão (401).",
      code: "PORTAL_CLOUD_UNAUTHORIZED",
      statusCode: 502,
      exposeMessage: true,
      details: { attempts }
    });
  }

  if (has403) {
    throw new AppError({
      message: "Acesso negado ao navegador em nuvem (403).",
      code: "PORTAL_CLOUD_FORBIDDEN",
      statusCode: 502,
      exposeMessage: true,
      details: { attempts }
    });
  }

  if (has429) {
    throw new AppError({
      message: "Limite de sessões do navegador em nuvem atingido (429).",
      code: "PORTAL_CLOUD_RATE_LIMIT",
      statusCode: 429,
      exposeMessage: true,
      details: { attempts }
    });
  }

  throw new AppError({
    message: "Falha ao conectar no navegador em nuvem do portal.",
    code: "PORTAL_CLOUD_CONNECT_FAILED",
    statusCode: 502,
    exposeMessage: true,
    details: { attempts }
  });
}

function parseCapturePayload(input: {
  portal: BatchListPortal;
  requestUrl: string;
  headers: Record<string, string>;
  sourceUrl: string;
}) {
  let parsed: URL;
  try {
    parsed = new URL(input.requestUrl);
  } catch {
    return null;
  }

  const host = parsed.host.toLowerCase();
  const portalHost = input.portal === "bll" ? "bllcompras.com" : "bnccompras.com";
  if (!host.endsWith(portalHost)) {
    return null;
  }

  const cookie = input.headers.cookie?.trim() || "";
  if (!cookie) {
    return null;
  }

  const lowerUrl = input.requestUrl.toLowerCase();
  const isSignificantRequest =
    lowerUrl.includes("/batchlist") ||
    lowerUrl.includes("/signalr") ||
    lowerUrl.includes("/home/") ||
    lowerUrl.includes("/processos") ||
    lowerUrl.includes("/notificacoes") ||
    lowerUrl.includes("/api/");

  if (!isSignificantRequest) {
    return null;
  }

  const processId =
    parsed.searchParams.get("param1")?.trim() ||
    parsed.searchParams.get("Pid")?.trim() ||
    "0";

  const captchaToken = parsed.searchParams.get("token")?.trim() || undefined;
  const baseUrl = `${parsed.protocol}//${parsed.host}`;
  const sourceUrl =
    input.sourceUrl && input.sourceUrl.startsWith("http")
      ? input.sourceUrl
      : baseUrl;

  return {
    processId,
    captchaToken,
    cookie,
    baseUrl,
    sourceUrl
  };
}

async function tryCaptureFromRequest(input: {
  session: CloudSessionInternalState;
  request: HTTPRequest;
}) {
  if (input.session.status !== "PENDING_LOGIN") {
    return;
  }

  const requestUrl = input.request.url();
  const headers = input.request.headers();
  const captureData = parseCapturePayload({
    portal: input.session.portal,
    requestUrl,
    headers,
    sourceUrl: input.session.page?.url() || input.session.entryLoginUrl
  });
  if (!captureData) {
    return;
  }

  try {
    await saveBatchListPortalSessionCapture({
      userId: input.session.userId,
      portal: input.session.portal,
      processId: captureData.processId,
      baseUrl: captureData.baseUrl,
      sourceUrl: captureData.sourceUrl,
      cookie: captureData.cookie,
      captchaToken: captureData.captchaToken
    });

    input.session.status = "CAPTURED";

    await runMonitoringOrchestrator({
      userId: input.session.userId,
      portal: input.session.portal,
      maxEvents: 200
    }).catch(() => null);
    input.session.error = undefined;
    input.session.capture = {
      processId: captureData.processId,
      baseUrl: captureData.baseUrl,
      sourceUrl: captureData.sourceUrl,
      hasCookie: true,
      hasCaptchaToken: Boolean(captureData.captchaToken),
      capturedAt: new Date().toISOString()
    };

    await finalizeSession(input.session, "capture-success");
  } catch (error) {
    await markSessionFailed(input.session, {
      status: "FAILED",
      reason: "capture-persist-error",
      error: error instanceof Error ? error.message : "Falha ao salvar sessão do portal."
    });
  }
}

async function attachSessionAutomation(session: CloudSessionInternalState) {
  const page = session.page;
  const browser = session.browser;
  if (!page || !browser) {
    return;
  }

  const onRequest = (request: HTTPRequest) => {
    void tryCaptureFromRequest({
      session,
      request
    });
  };

  page.on("request", onRequest);

  // If credentials were provided, auto-login after the login page loads
  if (session.credentials) {
    const { email, password } = session.credentials;
    page.on("framenavigated", (frame) => {
      if (frame !== page.mainFrame()) return;
      const url = frame.url().toLowerCase();
      if (!url.includes("/home/login") && !url.includes("/account/login")) return;
      void (async () => {
        try {
          // Wait for email field
          await page.waitForSelector('input[type="email"], input[name="email"], input[id="email"]', { timeout: 8_000 });
          // Fill email
          await page.evaluate((sel: string, val: string) => {
            const el = document.querySelector<HTMLInputElement>(sel);
            if (el) { el.value = val; el.dispatchEvent(new Event("input", { bubbles: true })); el.dispatchEvent(new Event("change", { bubbles: true })); }
          }, 'input[type="email"], input[name="email"], input[id="email"]', email);
          // Wait a moment for buttons to render
          await new Promise(r => setTimeout(r, 800));
          // Read password digit buttons and click the ones matching each digit
          for (const digit of password) {
            const clicked = await page.evaluate((d: string) => {
              const buttons = Array.from(document.querySelectorAll<HTMLButtonElement>("button, input[type='button']"));
              for (const btn of buttons) {
                const text = btn.textContent?.replace(/\s+/g, "") ?? "";
                // Buttons like "7ou3", "1ou5" etc
                const digits = text.split(/ou|or|\|/).map(s => s.trim()).filter(Boolean);
                if (digits.includes(d)) { btn.click(); return true; }
              }
              return false;
            }, digit);
            if (!clicked) {
              batchListCloudLogger.warn("Auto-login: digit button not found", { digit });
              return;
            }
            await new Promise(r => setTimeout(r, 150));
          }
          // Submit form
          await page.evaluate(() => {
            const btn = document.querySelector<HTMLButtonElement>("button[type='submit'], input[type='submit']");
            if (btn) btn.click();
          });
          batchListCloudLogger.info("Auto-login submitted.", { portal: session.portal });
        } catch (err) {
          batchListCloudLogger.warn("Auto-login failed, user must login manually.", { error: String(err) });
        }
      })();
    });
  }

  // Intercept new tabs/windows opened by the portal (window.open / target="_blank")
  // and redirect the navigation to the current page instead
  browser.on("targetcreated", (target) => {
    if (session.status !== "PENDING_LOGIN") return;
    void (async () => {
      try {
        const newPage = await target.page();
        if (!newPage || newPage === page) return;
        const url = newPage.url() || target.url();
        await newPage.close().catch(() => null);
        if (url && url !== "about:blank" && url.startsWith("http")) {
          await page.goto(url, { waitUntil: "domcontentloaded", timeout: 20_000 }).catch(() => null);
        }
      } catch {
        // ignore
      }
    })();
  });

  // Override window.open to navigate in the same tab
  await page.evaluateOnNewDocument(() => {
    window.open = (url?: string | URL) => {
      if (url) {
        window.location.href = url.toString();
      }
      return null;
    };
  });

  await page.goto(session.entryLoginUrl, {
    waitUntil: "domcontentloaded",
    timeout: 30_000
  });
}

function getSessionForUser(input: {
  userId: string;
  portal: BatchListPortal;
  id?: string;
}) {
  if (input.id) {
    const session = sessionsById.get(input.id);
    if (!session || session.userId !== input.userId || session.portal !== input.portal) {
      return null;
    }
    return session;
  }

  const key = buildPortalSessionKey(input.userId, input.portal);
  const currentId = sessionIdByUserIdAndPortal.get(key);
  if (!currentId) {
    return null;
  }

  const session = sessionsById.get(currentId);
  if (!session) {
    sessionIdByUserIdAndPortal.delete(key);
    return null;
  }

  return session;
}

function toPublicState(session: CloudSessionInternalState): CloudSessionPublicState {
  return {
    id: session.id,
    portal: session.portal,
    status: session.status,
    loginUrl: session.loginUrl,
    createdAt: session.createdAt,
    expiresAt: session.expiresAt,
    completedAt: session.completedAt,
    error: session.error,
    capture: session.capture
  };
}

export async function startBatchListPortalCloudSession(input: {
  userId: string;
  portal: BatchListPortal;
  credentials?: { email: string; password: string };
}) {
  ensureCloudSessionEnabled();
  const cloudConfig = resolveCloudBrowserConfig();
  ensureCloudTokenAvailable(cloudConfig);
  ensureGcTimer();

  const currentSession = getSessionForUser({
    userId: input.userId,
    portal: input.portal
  });
  if (currentSession && currentSession.status === "PENDING_LOGIN") {
    await markSessionFailed(currentSession, {
      status: "CANCELED",
      reason: "superseded-by-new-session",
      error: "Sessão anterior substituída por nova tentativa."
    });
  }

  const ttlMs = serverEnv.monitoringComprasGovCloudSessionTtlMs;
  const createdAt = new Date();
  const expiresAt = new Date(createdAt.getTime() + ttlMs);
  const sessionId = randomUUID();
  const defaults = portalDefaults[input.portal];

  const state: CloudSessionInternalState = {
    id: sessionId,
    userId: input.userId,
    portal: input.portal,
    status: "PENDING_LOGIN",
    loginUrl: "",
    createdAt: createdAt.toISOString(),
    expiresAt: expiresAt.toISOString(),
    baseUrl: defaults.baseUrl,
    entryLoginUrl: defaults.loginUrl,
    credentials: input.credentials
  };

  sessionsById.set(state.id, state);
  sessionIdByUserIdAndPortal.set(buildPortalSessionKey(input.userId, input.portal), state.id);

  try {
    const remote = await requestBrowserlessSession({
      userId: input.userId,
      ttlMs,
      cloudConfig
    });

    const browser = await connectToRemoteBrowserWithFallback(remote.connectCandidates);
    const existingPages = await browser.pages();
    const page = existingPages[0] ?? (await browser.newPage());
    await page.setViewport({ width: 1280, height: 720 });

    // The live URL is our own viewer page that streams screenshots from Puppeteer
    const liveURL = `/cloud-session/${state.id}`;

    state.loginUrl = liveURL;
    state.browser = browser;
    state.page = page;

    state.timeoutHandle = setTimeout(() => {
      void markSessionFailed(state, {
        status: "EXPIRED",
        reason: "session-timeout",
        error: "Tempo de login expirado. Abra o login novamente."
      });
    }, ttlMs + 2_000);

    if (typeof state.timeoutHandle.unref === "function") {
      state.timeoutHandle.unref();
    }

    await attachSessionAutomation(state);

    batchListCloudLogger.info("BatchList cloud session started.", {
      sessionId: state.id,
      userId: state.userId,
      portal: state.portal,
      expiresAt: state.expiresAt
    });

    return {
      session: toPublicState(state)
    };
  } catch (error) {
    state.status = "FAILED";
    state.error = error instanceof Error ? error.message : "Falha ao iniciar sessão em nuvem.";
    await finalizeSession(state, "start-failed");
    throw error;
  }
}

export function getBatchListPortalCloudSessionStatus(input: {
  userId: string;
  portal: BatchListPortal;
  sessionId?: string;
}) {
  const session = getSessionForUser({
    userId: input.userId,
    portal: input.portal,
    id: input.sessionId
  });
  if (!session) {
    throw new AppError({
      message: "Sessão de login em nuvem não encontrada.",
      code: "PORTAL_CLOUD_SESSION_NOT_FOUND",
      statusCode: 404,
      exposeMessage: true
    });
  }

  return {
    session: toPublicState(session)
  };
}

export async function cancelBatchListPortalCloudSession(input: {
  userId: string;
  portal: BatchListPortal;
  sessionId?: string;
}) {
  const session = getSessionForUser({
    userId: input.userId,
    portal: input.portal,
    id: input.sessionId
  });
  if (!session) {
    return {
      ok: true
    };
  }

  await markSessionFailed(session, {
    status: "CANCELED",
    reason: "manual-cancel",
    error: "Sessão de login encerrada pelo usuário."
  });

  return {
    ok: true,
    session: toPublicState(session)
  };
}

export function getBatchListCloudSessionById(sessionId: string): string | null {
  const session = sessionsById.get(sessionId);
  if (!session) return null;
  return session.status;
}

export async function takeBatchListCloudSessionScreenshot(sessionId: string): Promise<Buffer | null> {
  const session = sessionsById.get(sessionId);
  if (!session?.page) return null;
  try {
    return (await session.page.screenshot({ type: "jpeg", quality: 60 })) as Buffer;
  } catch {
    return null;
  }
}

export async function sendBatchListCloudSessionInput(
  sessionId: string,
  input: { type: "click"; x: number; y: number } | { type: "key"; key: string } | { type: "scroll"; x: number; y: number; deltaY: number }
): Promise<void> {
  const session = sessionsById.get(sessionId);
  if (!session?.page) return;
  if (input.type === "click") {
    await session.page.mouse.click(input.x, input.y);
  } else if (input.type === "key") {
    await session.page.keyboard.press(input.key as Parameters<typeof session.page.keyboard.press>[0]);
  } else if (input.type === "scroll") {
    await session.page.mouse.move(input.x, input.y);
    await session.page.evaluate(({ x, y, d }: { x: number; y: number; d: number }) => {
      window.scrollBy({ top: d });
      const el = document.elementFromPoint(x, y);
      if (el) el.scrollBy({ top: d });
    }, { x: input.x, y: input.y, d: input.deltaY });
  }
}
