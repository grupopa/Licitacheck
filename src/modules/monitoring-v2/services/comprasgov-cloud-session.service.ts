import { randomUUID } from "node:crypto";

import type { Browser, HTTPRequest, Page } from "puppeteer-core";
import puppeteerExtra from "puppeteer-extra";
// eslint-disable-next-line @typescript-eslint/no-var-requires
const StealthPlugin = require("puppeteer-extra-plugin-stealth");
puppeteerExtra.use(StealthPlugin());

import { serverEnv } from "@/server/config/env";
import { AppError } from "@/server/errors/app-error";
import { logger } from "@/server/logging/logger";
import {
  runMonitoringOrchestrator,
  saveComprasGovSessionCapture
} from "@/src/modules/monitoring-v2/services/monitoring-orchestrator.service";

const cloudSessionLogger = logger.child({
  scope: "monitoring-v2-comprasgov-cloud-session"
});

const DEFAULT_COMPRAS_GOV_BASE_URL = "https://cnetmobile.estaleiro.serpro.gov.br";
// Navigate directly to Gov.br SSO authorize URL — skips the Compras.gov landing page
const DEFAULT_LOGIN_URL =
  "https://sso.acesso.gov.br/authorize?response_type=code&client_id=comprasnet.gov.br" +
  "&scope=openid+profile+email+phone+govbr_confiabilidades&state=F" +
  "&redirect_uri=https://www.comprasnet.gov.br/seguro/landing_sso.asp";
const STATUS_RETENTION_MS = 15 * 60 * 1000;

type CloudSessionStatus = "PENDING_LOGIN" | "CAPTURED" | "FAILED" | "EXPIRED" | "CANCELED";

type CapturedSessionData = {
  captchaToken: string;
  baseUrl: string;
  referer?: string;
  xVersionNumber?: string;
  xDevicePlatform?: string;
  cookie?: string;
  sourceUrl?: string;
  capturedAt: string;
};

type CloudSessionPublicState = {
  id: string;
  status: CloudSessionStatus;
  loginUrl: string;
  createdAt: string;
  expiresAt: string;
  completedAt?: string;
  error?: string;
  capture?: Omit<CapturedSessionData, "captchaToken" | "cookie"> & {
    hasCaptchaToken: boolean;
    hasCookie: boolean;
  };
};

type CloudSessionInternalState = {
  id: string;
  userId: string;
  status: CloudSessionStatus;
  loginUrl: string;
  createdAt: string;
  expiresAt: string;
  completedAt?: string;
  error?: string;
  capture?: CapturedSessionData;
  stopUrl?: string;
  baseUrl: string;
  browser?: Browser;
  page?: Page;
  timeoutHandle?: ReturnType<typeof setTimeout>;
  navigationHandle?: ReturnType<typeof setInterval>;
  cleanupAt?: number;
  finalizing?: boolean;
  proxy?: ParsedProxy;
  credentials?: { cpf: string; password: string };
};

type CloudBrowserConfig = {
  baseUrl: string;
  token: string;
};

type ParsedProxy = {
  host: string;
  port: number;
  username?: string;
  password?: string;
};

function parseProxyList(raw: string): ParsedProxy[] {
  const trimmed = raw.trim();

  // Format: JSON array [{"ip_address": "...", "port": ..., "username"?: "...", "password"?: "..."}]
  if (trimmed.startsWith("[")) {
    try {
      const arr = JSON.parse(trimmed) as Array<Record<string, unknown>>;
      const proxies: ParsedProxy[] = [];
      for (const item of arr) {
        const host = (item.ip_address ?? item.host ?? item.ip ?? "") as string;
        const port = typeof item.port === "number" ? item.port : parseInt(String(item.port), 10);
        const username = (item.username ?? item.user ?? "") as string;
        const password = (item.password ?? item.pass ?? "") as string;
        if (host && port > 0 && !isNaN(port)) {
          proxies.push({
            host: host.trim(),
            port,
            username: username.trim() || undefined,
            password: password.trim() || undefined
          });
        }
      }
      return proxies;
    } catch {
      // fall through to line-based parsing
    }
  }

  const lines = raw
    .split(/[\n,]+/)
    .map((l) => l.trim())
    .filter(Boolean);

  const proxies: ParsedProxy[] = [];

  for (const line of lines) {
    // Format: http://user:pass@host:port or socks5://user:pass@host:port
    if (/^https?:\/\//i.test(line) || /^socks[45]?:\/\//i.test(line)) {
      try {
        const parsed = new URL(line);
        const host = parsed.hostname;
        const port = parsed.port ? parseInt(parsed.port, 10) : 80;
        const username = parsed.username ? decodeURIComponent(parsed.username) : undefined;
        const password = parsed.password ? decodeURIComponent(parsed.password) : undefined;
        if (host && port > 0) {
          proxies.push({ host, port, username: username || undefined, password: password || undefined });
        }
      } catch {
        // skip invalid
      }
      continue;
    }

    // Format: host:port:user:pass or host:port
    const parts = line.split(":");
    if (parts.length >= 2) {
      const host = parts[0].trim();
      const port = parseInt(parts[1], 10);
      const username = parts[2]?.trim() || undefined;
      const password = parts[3]?.trim() || undefined;
      if (host && port > 0 && !isNaN(port)) {
        proxies.push({ host, port, username, password });
      }
    }
  }

  return proxies;
}

function pickRandomProxy(): ParsedProxy | null {
  const raw = serverEnv.monitoringComprasGovProxyList;
  if (!raw) return null;
  const list = parseProxyList(raw);
  if (list.length === 0) return null;
  return list[Math.floor(Math.random() * list.length)];
}

async function launchLocalStealthBrowser(): Promise<Browser> {
  const executablePath =
    process.env.PUPPETEER_EXECUTABLE_PATH ??
    process.env.CHROMIUM_PATH ??
    "/usr/bin/chromium";

  cloudSessionLogger.info("Launching local stealth browser.", { executablePath });

  const browser = await (puppeteerExtra as unknown as { launch: (opts: object) => Promise<Browser> }).launch({
    executablePath,
    headless: true,
    args: [
      "--no-sandbox",
      "--disable-setuid-sandbox",
      "--disable-dev-shm-usage",
      "--disable-gpu",
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-infobars",
      "--disable-blink-features=AutomationControlled",
      "--disable-features=IsolateOrigins,site-per-process",
      "--disable-background-timer-throttling",
      "--disable-renderer-backgrounding",
      "--disable-ipc-flooding-protection",
      "--disable-client-side-phishing-detection",
      "--disable-sync",
      "--metrics-recording-only",
      "--password-store=basic",
      "--use-mock-keychain",
      "--window-size=1280,720"
    ]
  });

  return browser;
}

const sessionsById = new Map<string, CloudSessionInternalState>();
const sessionIdByUserId = new Map<string, string>();

let gcTimer: ReturnType<typeof setInterval> | null = null;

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
        if (sessionIdByUserId.get(session.userId) === sessionId) {
          sessionIdByUserId.delete(session.userId);
        }
      }
    }
  }, 60_000);

  if (typeof gcTimer.unref === "function") {
    gcTimer.unref();
  }
}

function usingLocalBrowser(): boolean {
  return !!(process.env.PUPPETEER_EXECUTABLE_PATH ?? process.env.CHROMIUM_PATH);
}

function ensureCloudSessionEnabled() {
  if (!serverEnv.monitoringComprasGovCloudEnabled) {
    throw new AppError({
      message: "Login em nuvem do Compras.gov desabilitado no ambiente.",
      code: "COMPRASGOV_CLOUD_DISABLED",
      statusCode: 503,
      exposeMessage: true
    });
  }

  // When using local Chromium (PUPPETEER_EXECUTABLE_PATH set), no Browserless token required
  if (!usingLocalBrowser() && !serverEnv.monitoringComprasGovCloudToken) {
    throw new AppError({
      message: "Configuração ausente: token do navegador em nuvem não foi definido.",
      code: "COMPRASGOV_CLOUD_TOKEN_MISSING",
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
      // fallback to raw value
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
      code: "COMPRASGOV_CLOUD_TOKEN_MISSING",
      statusCode: 503,
      exposeMessage: true
    });
  }
}

function withTimeoutSignal(timeoutMs: number) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  return {
    signal: controller.signal,
    cleanup: () => clearTimeout(timeout)
  };
}

function normalizeOrigin(url: string) {
  try {
    const parsed = new URL(url);
    return `${parsed.protocol}//${parsed.host}`;
  } catch {
    return DEFAULT_COMPRAS_GOV_BASE_URL;
  }
}

function readString(record: Record<string, unknown>, keys: string[]) {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "string" && value.trim()) {
      return value.trim();
    }
  }
  return "";
}

function isCaptureUrl(url: string) {
  return (
    url.includes("/comprasnet-fase-externa/v1/compras/participacoes") ||
    url.includes("/comprasnet-mensagem/v2/chat/")
  );
}

function shouldAttemptNavigation(url: string) {
  const normalized = url.toLowerCase();
  if (!normalized) {
    return false;
  }

  if (normalized.includes("sso.acesso.gov.br") || normalized.includes("acesso.gov.br/login")) {
    return false;
  }

  if (normalized.includes("/loginportalfornecedor.asp")) {
    return false;
  }

  if (!normalized.includes("comprasnet-web/seguro/fornecedor")) {
    return false;
  }

  return true;
}

function publicStateFromInternal(session: CloudSessionInternalState): CloudSessionPublicState {
  return {
    id: session.id,
    status: session.status,
    loginUrl: session.loginUrl,
    createdAt: session.createdAt,
    expiresAt: session.expiresAt,
    completedAt: session.completedAt,
    error: session.error,
    capture: session.capture
      ? {
          baseUrl: session.capture.baseUrl,
          referer: session.capture.referer,
          xVersionNumber: session.capture.xVersionNumber,
          xDevicePlatform: session.capture.xDevicePlatform,
          sourceUrl: session.capture.sourceUrl,
          capturedAt: session.capture.capturedAt,
          hasCaptchaToken: Boolean(session.capture.captchaToken),
          hasCookie: Boolean(session.capture.cookie)
        }
      : undefined
  };
}

async function requestBrowserlessSession(input: {
  userId: string;
  ttlMs: number;
  cloudConfig: CloudBrowserConfig;
  proxy?: ParsedProxy;
}) {
  const baseUrl = input.cloudConfig.baseUrl.replace(/\/+$/, "");
  let parsedBase: URL;

  try {
    parsedBase = new URL(baseUrl);
  } catch {
    throw new AppError({
      message: "URL base inválida para sessão em nuvem do Compras.gov.",
      code: "COMPRASGOV_CLOUD_BASE_URL_INVALID",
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

  const proxyParam = input.proxy
    ? `&--proxy-server=${encodeURIComponent(`${input.proxy.host}:${input.proxy.port}`)}`
    : "";

  const stealthParams =
    "&stealth=true" +
    "&--disable-blink-features=AutomationControlled" +
    "&--disable-features=IsolateOrigins,site-per-process" +
    "&--flag-switches-begin&--flag-switches-end" +
    "&--no-first-run" +
    "&--no-default-browser-check" +
    "&--disable-infobars" +
    "&--disable-background-timer-throttling" +
    "&--disable-renderer-backgrounding" +
    "&--disable-ipc-flooding-protection" +
    "&--disable-client-side-phishing-detection" +
    "&--disable-sync" +
    "&--metrics-recording-only" +
    "&--use-mock-keychain" +
    "&--password-store=basic";

  const connectCandidates = Array.from(
    new Set([
      ...candidateBases.map((base) => `${base}?token=${token}${proxyParam}${stealthParams}`),
      ...candidateBases.map((base) => `${base}/?token=${token}${proxyParam}${stealthParams}`)
    ])
  );

  cloudSessionLogger.info("Using direct Browserless websocket endpoint.", {
    userId: input.userId,
    ttlMs: input.ttlMs,
    host: parsedBase.host,
    basePath: normalizedPath || "/",
    candidates: connectCandidates.length,
    proxy: input.proxy ? `${input.proxy.host}:${input.proxy.port}` : null
  });

  return {
    connectCandidates
  };
}

async function stopRemoteSession(session: CloudSessionInternalState) {
  if (!session.stopUrl) {
    return;
  }

  const { signal, cleanup } = withTimeoutSignal(6_000);
  try {
    await fetch(session.stopUrl, {
      method: "DELETE",
      headers: {
        Accept: "application/json"
      },
      signal
    }).catch(() => null);
  } finally {
    cleanup();
  }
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

  if (session.navigationHandle) {
    clearInterval(session.navigationHandle);
    session.navigationHandle = undefined;
  }

  try {
    if (session.browser) {
      await session.browser.close().catch(() => null);
    }
  } catch {
    // ignore browser close failures
  }

  await stopRemoteSession(session);

  session.browser = undefined;
  session.page = undefined;
  session.finalizing = false;
  session.completedAt = new Date().toISOString();
  session.cleanupAt = Date.now() + STATUS_RETENTION_MS;

  cloudSessionLogger.info("Compras.gov cloud session finalized.", {
    sessionId: session.id,
    userId: session.userId,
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

function buildCaptureData(input: {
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

  const captchaToken = parsed.searchParams.get("captcha")?.trim() || "";
  if (!captchaToken) {
    return null;
  }

  const baseUrl = `${parsed.protocol}//${parsed.host}`;

  return {
    captchaToken,
    baseUrl,
    referer: input.headers.referer?.trim() || undefined,
    xVersionNumber: input.headers["x-version-number"]?.trim() || undefined,
    xDevicePlatform: input.headers["x-device-platform"]?.trim() || undefined,
    cookie: input.headers.cookie?.trim() || undefined,
    sourceUrl: input.sourceUrl,
    capturedAt: new Date().toISOString()
  } satisfies CapturedSessionData;
}

async function persistCapturedSession(input: {
  session: CloudSessionInternalState;
  capture: CapturedSessionData;
}) {
  await saveComprasGovSessionCapture({
    userId: input.session.userId,
    captchaToken: input.capture.captchaToken,
    baseUrl: input.capture.baseUrl,
    referer: input.capture.referer,
    xVersionNumber: input.capture.xVersionNumber,
    xDevicePlatform: input.capture.xDevicePlatform,
    sourceUrl: input.capture.sourceUrl,
    cookie: input.capture.cookie
  });

  await runMonitoringOrchestrator({
    userId: input.session.userId,
    portal: "comprasgov",
    maxEvents: 200
  }).catch(() => null);
}

async function tryCaptureFromRequest(input: {
  session: CloudSessionInternalState;
  request: HTTPRequest;
}) {
  if (input.session.status !== "PENDING_LOGIN") {
    return;
  }

  const requestUrl = input.request.url();
  if (!isCaptureUrl(requestUrl)) {
    return;
  }

  const headers = input.request.headers();
  const capture = buildCaptureData({
    requestUrl,
    headers,
    sourceUrl: input.session.page?.url() || DEFAULT_LOGIN_URL
  });

  if (!capture) {
    return;
  }

  try {
    await persistCapturedSession({
      session: input.session,
      capture
    });

    input.session.status = "CAPTURED";
    input.session.capture = capture;
    input.session.error = undefined;

    await finalizeSession(input.session, "capture-success");
  } catch (error) {
    await markSessionFailed(input.session, {
      status: "FAILED",
      reason: "capture-persist-error",
      error: error instanceof Error ? error.message : "Falha ao salvar sessão do Compras.gov."
    });
  }
}

// Known Gov.br SSO hCaptcha sitekey — fallback if DOM detection fails
const GOVBR_HCAPTCHA_SITEKEY = "93b08d40-d46c-400a-ba07-6f91cda815b";

async function solveHCaptchaIfPresent(page: Page, sessionId: string): Promise<boolean> {
  const apiKey = serverEnv.monitoringCaptchaApiKey;
  if (!apiKey) {
    cloudSessionLogger.warn("2captcha key not set (MONITORING_CAPTCHA_API_KEY missing).", { sessionId });
    return false;
  }

  try {
    await page.waitForSelector("[data-sitekey]", { timeout: 10_000 }).catch(() => null);

    const sitekey = await page.evaluate((fallback) => {
      const el = document.querySelector("[data-sitekey]");
      return (el ? el.getAttribute("data-sitekey") : null) || fallback;
    }, GOVBR_HCAPTCHA_SITEKEY);

    // Use base URL only to avoid issues with long OAuth query strings
    const rawUrl = page.url();
    const pageUrl = (() => {
      try {
        const u = new URL(rawUrl);
        return `${u.protocol}//${u.host}${u.pathname}`;
      } catch {
        return rawUrl;
      }
    })();

    cloudSessionLogger.info("Submitting hCaptcha to 2captcha (enterprise JSON API)...", {
      sessionId,
      sitekey,
      pageUrl
    });

    cloudSessionLogger.info("CapSolver: submitting hCaptcha task...", {
      sessionId,
      keyPrefix: apiKey.slice(0, 6),
      sitekey,
      pageUrl
    });

    // CapSolver — supports hCaptcha Enterprise (2captcha does NOT support hCaptcha)
    const createRes = await fetch("https://api.capsolver.com/createTask", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        clientKey: apiKey,
        task: {
          type: "HCaptchaTaskProxyLess",
          websiteURL: pageUrl,
          websiteKey: sitekey,
          enterprisePayload: {}
        }
      })
    });

    const createText = await createRes.text();
    let createData: { errorId: number; errorCode?: string; taskId?: string };
    try {
      createData = JSON.parse(createText) as typeof createData;
    } catch {
      cloudSessionLogger.warn("CapSolver: non-JSON response on createTask.", { sessionId, body: createText.slice(0, 200) });
      return false;
    }

    if (createData.errorId !== 0 || !createData.taskId) {
      cloudSessionLogger.warn("CapSolver: createTask failed.", { sessionId, errorCode: createData.errorCode, full: createData });
      return false;
    }

    const taskId = createData.taskId;
    cloudSessionLogger.info("CapSolver: task created, polling...", { sessionId, taskId });

    for (let i = 0; i < 24; i++) {
      await new Promise<void>((resolve) => setTimeout(resolve, 5_000));

      const resultRes = await fetch("https://api.capsolver.com/getTaskResult", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clientKey: apiKey, taskId })
      });

      const resultText = await resultRes.text();
      let resultData: { errorId: number; errorCode?: string; status: string; solution?: { gRecaptchaResponse?: string } };
      try {
        resultData = JSON.parse(resultText) as typeof resultData;
      } catch {
        cloudSessionLogger.warn("CapSolver: non-JSON on poll.", { sessionId, body: resultText.slice(0, 100) });
        continue;
      }

      if (resultData.errorId !== 0) {
        cloudSessionLogger.warn("CapSolver: poll error.", { sessionId, errorCode: resultData.errorCode });
        return false;
      }

      if (resultData.status === "ready") {
        const token = resultData.solution?.gRecaptchaResponse;
        if (!token) {
          cloudSessionLogger.warn("CapSolver: solution missing gRecaptchaResponse.", { sessionId });
          return false;
        }
        await page.evaluate((t) => {
          document
            .querySelectorAll('[name="h-captcha-response"], [name="g-recaptcha-response"]')
            .forEach((el) => {
              (el as HTMLTextAreaElement).value = t;
              el.dispatchEvent(new Event("input", { bubbles: true }));
              el.dispatchEvent(new Event("change", { bubbles: true }));
            });
        }, token);
        cloudSessionLogger.info("hCaptcha solved and token injected via CapSolver.", { sessionId });
        return true;
      }

      cloudSessionLogger.info(`CapSolver: not ready, poll ${i + 1}/24.`, { sessionId });
    }

    cloudSessionLogger.warn("2captcha timed out after 2 minutes.", { sessionId });
    return false;
  } catch (err) {
    cloudSessionLogger.error("Error during captcha solving.", { sessionId, err });
    return false;
  }
}

async function handleGovBrPage(page: Page, session: CloudSessionInternalState): Promise<void> {
  const url = page.url();
  const sessionId = session.id;

  cloudSessionLogger.info("Gov.br: page detected.", { sessionId, url: url.substring(0, 100) });
  await new Promise<void>((r) => setTimeout(r, 1_200));

  // Dump inputs for selector discovery
  const inputDump = await page.evaluate(() =>
    Array.from(document.querySelectorAll("input")).map((el) => ({
      id: el.id,
      name: el.name,
      type: el.type,
      autocomplete: el.autocomplete,
      placeholder: el.placeholder
    }))
  );
  cloudSessionLogger.info("Gov.br: inputs on page.", { sessionId, inputs: inputDump });

  // --- Password step ---
  const passwordField = await page.$(
    'input[type="password"], input#password, input[name="password"], input[name="senha"]'
  );
  if (passwordField) {
    cloudSessionLogger.info("Gov.br: password page detected.", {
      sessionId,
      hasCredentials: !!session.credentials
    });
    if (session.credentials) {
      await passwordField.click({ clickCount: 3 });
      await passwordField.type(session.credentials.password, { delay: 50 });
      await new Promise<void>((r) => setTimeout(r, 400));
      const submitted = await page.evaluate(() => {
        const btn = document.querySelector<HTMLButtonElement>(
          "button[type='submit'], input[type='submit']"
        );
        if (btn) {
          btn.click();
          return true;
        }
        return false;
      });
      if (!submitted) await page.keyboard.press("Enter");
      cloudSessionLogger.info("Gov.br: password submitted.", { sessionId });
    }
    return;
  }

  // --- CPF step ---
  const CPF_SELECTORS =
    'input#account, input[name="account"], input[autocomplete="username"], ' +
    'input[name="cpf"], input#cpf, input[placeholder*="CPF"], ' +
    'input[type="text"]:not([name="token"])';

  const cpfField = await page.$(CPF_SELECTORS);
  cloudSessionLogger.info("Gov.br: CPF step.", {
    sessionId,
    found: !!cpfField,
    hasCredentials: !!session.credentials
  });

  if (!cpfField || !session.credentials) {
    cloudSessionLogger.warn("Gov.br: CPF field not found or no credentials.", { sessionId });
    return;
  }

  // Fill CPF
  await cpfField.click({ clickCount: 3 });
  await cpfField.type(session.credentials.cpf.replace(/\D/g, ""), { delay: 60 });
  await new Promise<void>((r) => setTimeout(r, 400));
  cloudSessionLogger.info("Gov.br: CPF filled, waiting for captcha to be solved...", { sessionId });

  const password = session.credentials.password;

  // Poll until captcha is solved (token injected by CapSolver OR manually by user in viewer)
  // then click Continuar and poll for password field — up to 5 min total
  for (let i = 0; i < 150; i++) {
    await new Promise<void>((r) => setTimeout(r, 2_000));

    const currentUrl = page.url();

    // If already navigated to password page (URL changed) — stop polling captcha
    if (!currentUrl.includes("acesso.gov.br")) {
      cloudSessionLogger.info("Gov.br: navigated away from Gov.br.", { sessionId, url: currentUrl.substring(0, 80) });
      return;
    }

    // Check if password field appeared (captcha + submit already happened somehow)
    const pwdField = await page.$('input[type="password"], input#password, input[name="password"], input[name="senha"]');
    if (pwdField) {
      cloudSessionLogger.info("Gov.br: password field detected, filling...", { sessionId });
      await pwdField.click({ clickCount: 3 });
      await pwdField.type(password, { delay: 50 });
      await new Promise<void>((r) => setTimeout(r, 400));
      const submittedPwd = await page.evaluate(() => {
        const btn = document.querySelector<HTMLButtonElement>("button[type='submit'], input[type='submit']");
        if (btn) { btn.click(); return true; }
        return false;
      });
      if (!submittedPwd) await page.keyboard.press("Enter");
      cloudSessionLogger.info("Gov.br: password submitted.", { sessionId });
      return;
    }

    // Check if captcha token is present (solved by user manually in viewer)
    const captchaToken = await page.evaluate(() => {
      const el = document.querySelector<HTMLTextAreaElement>('[name="h-captcha-response"], [name="g-recaptcha-response"]');
      return el?.value ?? "";
    });

    if (captchaToken) {
      cloudSessionLogger.info("Gov.br: captcha token detected, clicking Continuar.", { sessionId });
      const submitted = await page.evaluate(() => {
        const btn = document.querySelector<HTMLButtonElement>("button[type='submit'], input[type='submit']");
        if (btn) { btn.click(); return true; }
        return false;
      });
      if (!submitted) await page.keyboard.press("Enter");
      // Continue polling to detect password field after submit
      continue;
    }

    if (i === 0 || i % 10 === 0) {
      cloudSessionLogger.info(`Gov.br: waiting for captcha solve, poll ${i + 1}/150...`, { sessionId });
    }
  }

  cloudSessionLogger.warn("Gov.br: timed out waiting for captcha solve (5 min).", { sessionId });
}

async function handleComprasGovLandingPage(page: Page, sessionId: string): Promise<void> {
  const initialUrl = page.url();
  if (
    initialUrl.includes("loginFornecedorSelecEmpresa") ||
    initialUrl.includes("intro.htm") ||
    initialUrl.includes("acesso.gov.br")
  ) return;

  cloudSessionLogger.info("Compras.gov: landing page detected, searching for Gov.br login button.", {
    sessionId,
    url: initialUrl.substring(0, 100)
  });

  // Retry up to 8 times (up to ~16s) waiting for SPA to render the button
  for (let attempt = 0; attempt < 8; attempt++) {
    await new Promise<void>((r) => setTimeout(r, 2_000));

    // Check if we already navigated away (redirect happened)
    const currentUrl = page.url();
    if (
      currentUrl.includes("acesso.gov.br") ||
      currentUrl.includes("loginFornecedorSelecEmpresa") ||
      currentUrl.includes("intro.htm")
    ) {
      cloudSessionLogger.info("Compras.gov: already navigated past landing page.", { sessionId, url: currentUrl });
      return;
    }

    // Try main frame + all sub-frames
    const allFrames = [page.mainFrame(), ...page.frames().filter((f) => f !== page.mainFrame())];
    for (const frame of allFrames) {
      const result = await frame
        .evaluate(() => {
          const all = Array.from(
            document.querySelectorAll<HTMLElement>("button, a, [role='button']")
          );
          const btn = all.find((el) => {
            const txt = (el.textContent ?? "").trim();
            return /entrar com gov/i.test(txt) || /gov\.br/i.test(txt);
          });
          if (btn) {
            btn.click();
            return (btn.textContent ?? "").trim().slice(0, 60);
          }
          return null;
        })
        .catch(() => null);

      if (result) {
        cloudSessionLogger.info("Compras.gov: clicked Gov.br login button.", {
          sessionId,
          attempt,
          button: result
        });
        return;
      }
    }

    // Log page state on last attempt
    if (attempt === 7) {
      const dump = await page
        .evaluate(() =>
          Array.from(document.querySelectorAll("a, button, [role='button']"))
            .slice(0, 25)
            .map((el) => ({
              tag: el.tagName,
              text: el.textContent?.trim().slice(0, 60) ?? "",
              href: (el as HTMLAnchorElement).href?.slice(0, 80) ?? ""
            }))
        )
        .catch(() => []);
      cloudSessionLogger.warn("Compras.gov: Gov.br login button not found after retries.", {
        sessionId,
        elements: dump
      });
    }
  }
}

async function handleComprasGovCompanySelection(page: Page, sessionId: string): Promise<void> {
  const url = page.url();
  // Only act on the known company selection page
  if (!url.includes("loginFornecedorSelecEmpresa")) return;

  await new Promise<void>((r) => setTimeout(r, 1_500));

  // Find links/buttons that navigate to loginPortalAssocEmpresa (company selection action)
  const companies = await page.evaluate(() => {
    const all = Array.from(document.querySelectorAll<HTMLElement>("a, button, tr, td, input[type='submit']"));
    return all
      .filter((el) => {
        const href = (el as HTMLAnchorElement).href ?? "";
        const onclick = el.getAttribute("onclick") ?? "";
        const action = el.closest("form")
          ? (el.closest("form") as HTMLFormElement).action ?? ""
          : "";
        return (
          href.includes("loginPortalAssocEmpresa") ||
          onclick.includes("loginPortalAssocEmpresa") ||
          onclick.includes("CNPJ") ||
          action.includes("loginPortalAssocEmpresa")
        );
      })
      .map((el) => ({
        tag: el.tagName,
        text: el.textContent?.trim().slice(0, 80) ?? "",
        href: (el as HTMLAnchorElement).href ?? "",
        onclick: el.getAttribute("onclick")?.slice(0, 80) ?? ""
      }));
  });

  cloudSessionLogger.info("Compras.gov: company selection items found.", {
    sessionId,
    count: companies.length,
    companies
  });

  if (companies.length === 1) {
    cloudSessionLogger.info("Compras.gov: single company, auto-selecting.", { sessionId });
    await page.evaluate(() => {
      const el = document.querySelector<HTMLElement>(
        'a[href*="loginPortalAssocEmpresa"], [onclick*="loginPortalAssocEmpresa"], [onclick*="CNPJ"]'
      );
      if (el) {
        el.click();
      } else {
        // Fallback: submit the first form on the page
        const form = document.querySelector<HTMLFormElement>("form");
        form?.submit();
      }
    });
  }
  // Multiple companies → user picks interactively
}

async function attachSessionAutomation(session: CloudSessionInternalState) {
  const page = session.page;
  if (!page) {
    return;
  }

  const onRequest = (request: HTTPRequest) => {
    void tryCaptureFromRequest({
      session,
      request
    });
  };

  page.on("request", onRequest);

  page.on("framenavigated", (frame) => {
    if (frame !== page.mainFrame()) return;
    const url = frame.url();
    if (url.includes("acesso.gov.br")) {
      void handleGovBrPage(page, session);
    } else if (url.includes("loginFornecedorSelecEmpresa")) {
      void handleComprasGovCompanySelection(page, session.id);
    } else if (url.includes("compras.gov.br") || url.includes("comprasnet.gov.br")) {
      void handleComprasGovLandingPage(page, session.id);
    }
  });

  session.navigationHandle = setInterval(() => {
    if (session.status !== "PENDING_LOGIN" || !session.page) {
      return;
    }

    const currentUrl = session.page.url();
    if (!shouldAttemptNavigation(currentUrl)) {
      return;
    }

    void session.page
      .goto(`${session.baseUrl}/comprasnet-web/seguro/fornecedor/compras`, {
        waitUntil: "domcontentloaded",
        timeout: 30_000
      })
      .catch(() => null);
  }, 12_000);

  if (typeof session.navigationHandle.unref === "function") {
    session.navigationHandle.unref();
  }

  await page.goto(DEFAULT_LOGIN_URL, {
    waitUntil: "domcontentloaded",
    timeout: 30_000
  });
}

function parseSessionTtlMs() {
  return serverEnv.monitoringComprasGovCloudSessionTtlMs;
}

function getSessionForUser(input: { userId: string; id?: string }) {
  if (input.id) {
    const session = sessionsById.get(input.id);
    if (!session || session.userId !== input.userId) {
      return null;
    }
    return session;
  }

  const currentId = sessionIdByUserId.get(input.userId);
  if (!currentId) {
    return null;
  }

  const session = sessionsById.get(currentId);
  if (!session) {
    sessionIdByUserId.delete(input.userId);
    return null;
  }

  return session;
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

function extractConnectErrorDetails(error: unknown) {
  let message = "";
  let statusCode = 0;

  if (error instanceof Error && error.message.trim()) {
    message = error.message.trim();
  }

  if (error && typeof error === "object") {
    const candidate = error as Record<string | symbol, unknown>;

    const directMessage = candidate.message;
    if (!message && typeof directMessage === "string" && directMessage.trim()) {
      message = directMessage.trim();
    }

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

    const symbols = Object.getOwnPropertySymbols(candidate);
    for (const symbol of symbols) {
      const symbolName = symbol.toString();
      const symbolValue = candidate[symbol];

      if (
        !message &&
        symbolName.includes("kMessage") &&
        typeof symbolValue === "string" &&
        symbolValue.trim()
      ) {
        message = symbolValue.trim();
      }

      if (!message && symbolName.includes("kError") && symbolValue instanceof Error) {
        message = symbolValue.message;
      }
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
      code: "COMPRASGOV_CLOUD_UNAUTHORIZED",
      statusCode: 502,
      exposeMessage: true,
      details: { attempts }
    });
  }

  if (has403) {
    throw new AppError({
      message: "Acesso negado ao navegador em nuvem (403). Verifique plano/permissões.",
      code: "COMPRASGOV_CLOUD_FORBIDDEN",
      statusCode: 502,
      exposeMessage: true,
      details: { attempts }
    });
  }

  if (has429) {
    throw new AppError({
      message: "Limite de sessões do navegador em nuvem atingido (429). Tente novamente em instantes.",
      code: "COMPRASGOV_CLOUD_RATE_LIMIT",
      statusCode: 429,
      exposeMessage: true,
      details: { attempts }
    });
  }

  throw new AppError({
    message: "Falha ao conectar no navegador em nuvem do Compras.gov.",
    code: "COMPRASGOV_CLOUD_CONNECT_FAILED",
    statusCode: 502,
    exposeMessage: true,
    details: { attempts }
  });
}

export async function startComprasGovCloudSession(input: {
  userId: string;
  credentials?: { cpf: string; password: string };
}) {
  ensureCloudSessionEnabled();
  const cloudConfig = resolveCloudBrowserConfig();
  ensureCloudTokenAvailable(cloudConfig);
  ensureGcTimer();

  const currentSession = getSessionForUser({ userId: input.userId });
  if (currentSession && currentSession.status === "PENDING_LOGIN") {
    await markSessionFailed(currentSession, {
      status: "CANCELED",
      reason: "superseded-by-new-session",
      error: "Sessão anterior substituída por nova tentativa."
    });
  }

  const ttlMs = parseSessionTtlMs();
  const createdAt = new Date();
  const expiresAt = new Date(createdAt.getTime() + ttlMs);
  const sessionId = randomUUID();

  const selectedProxy = pickRandomProxy();

  const state: CloudSessionInternalState = {
    id: sessionId,
    userId: input.userId,
    status: "PENDING_LOGIN",
    loginUrl: "",
    createdAt: createdAt.toISOString(),
    expiresAt: expiresAt.toISOString(),
    baseUrl: DEFAULT_COMPRAS_GOV_BASE_URL,
    proxy: selectedProxy ?? undefined,
    credentials: input.credentials
  };

  sessionsById.set(state.id, state);
  sessionIdByUserId.set(input.userId, state.id);

  try {
    let browser: Browser;
    let page: Page;

    if (usingLocalBrowser()) {
      browser = await launchLocalStealthBrowser();
      page = await browser.newPage();
    } else {
      const remote = await requestBrowserlessSession({
        userId: input.userId,
        ttlMs,
        cloudConfig,
        proxy: selectedProxy ?? undefined
      });
      browser = await connectToRemoteBrowserWithFallback(remote.connectCandidates);
      const existingPages = await browser.pages();
      page = existingPages[0] ?? (await browser.newPage());
    }
    await page.setViewport({ width: 1280, height: 720 });
    await page.setUserAgent(
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
    );
    await page.evaluateOnNewDocument(() => {
      const win = window as unknown as Record<string, unknown>;

      // Remove automation flag
      Object.defineProperty(navigator, "webdriver", { get: () => undefined });

      // Full chrome object matching real Chrome
      win.chrome = {
        app: { isInstalled: false, InstallState: {}, RunningState: {} },
        runtime: {
          PlatformOs: { MAC: "mac", WIN: "win", ANDROID: "android", CROS: "cros", LINUX: "linux", OPENBSD: "openbsd" },
          PlatformArch: { ARM: "arm", X86_32: "x86-32", X86_64: "x86-64" },
          RequestUpdateCheckStatus: { THROTTLED: "throttled", NO_UPDATE: "no_update", UPDATE_AVAILABLE: "update_available" },
          OnInstalledReason: { INSTALL: "install", UPDATE: "update", CHROME_UPDATE: "chrome_update", SHARED_MODULE_UPDATE: "shared_module_update" },
          OnRestartRequiredReason: { APP_UPDATE: "app_update", OS_UPDATE: "os_update", PERIODIC: "periodic" }
        },
        loadTimes: function() { return {}; },
        csi: function() { return {}; }
      };

      // Realistic languages
      Object.defineProperty(navigator, "languages", { get: () => ["pt-BR", "pt", "en-US", "en"] });

      // Realistic plugins (headless has 0)
      Object.defineProperty(navigator, "plugins", {
        get: () => {
          const plugins = [
            { name: "Chrome PDF Plugin", filename: "internal-pdf-viewer", description: "Portable Document Format" },
            { name: "Chrome PDF Viewer", filename: "mhjfbmdgcfjbbpaeojofohoefgiehjai", description: "" },
            { name: "Native Client", filename: "internal-nacl-plugin", description: "" }
          ];
          return Object.assign(plugins, { length: plugins.length, item: (i: number) => plugins[i], namedItem: (n: string) => plugins.find(p => p.name === n) ?? null, refresh: () => {} });
        }
      });

      // Realistic screen dimensions
      Object.defineProperty(screen, "width", { get: () => 1920 });
      Object.defineProperty(screen, "height", { get: () => 1080 });
      Object.defineProperty(screen, "availWidth", { get: () => 1920 });
      Object.defineProperty(screen, "availHeight", { get: () => 1040 });
      Object.defineProperty(screen, "colorDepth", { get: () => 24 });
      Object.defineProperty(screen, "pixelDepth", { get: () => 24 });

      // Non-zero outer dimensions
      Object.defineProperty(window, "outerWidth", { get: () => 1920 });
      Object.defineProperty(window, "outerHeight", { get: () => 1080 });

      // Hardware concurrency (headless defaults differ)
      Object.defineProperty(navigator, "hardwareConcurrency", { get: () => 8 });
      Object.defineProperty(navigator, "deviceMemory", { get: () => 8 });

      // Permissions (headless returns 'denied' for notifications which is detectable)
      const origPermissions = navigator.permissions;
      // @ts-ignore
      navigator.permissions = {
        query: async (params: { name: string }) => {
          if (params.name === "notifications") return { state: "default", onchange: null };
          return origPermissions.query(params as PermissionDescriptor);
        }
      };

      // Remove CDP injection markers
      const toDelete = Object.keys(window).filter((k) => k.startsWith("cdc_") || k.startsWith("$cdc_"));
      for (const k of toDelete) {
        try { delete win[k]; } catch { /* ignore */ }
      }
    });

    if (selectedProxy?.username && selectedProxy.password) {
      await page.authenticate({
        username: selectedProxy.username,
        password: selectedProxy.password
      });
      cloudSessionLogger.info("Proxy authentication set.", {
        sessionId,
        proxyHost: selectedProxy.host,
        proxyPort: selectedProxy.port
      });
    }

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

    cloudSessionLogger.info("Compras.gov cloud session started.", {
      sessionId: state.id,
      userId: state.userId,
      expiresAt: state.expiresAt
    });

    return {
      session: publicStateFromInternal(state)
    };
  } catch (error) {
    state.status = "FAILED";
    state.error = error instanceof Error ? error.message : "Falha ao iniciar sessão em nuvem.";
    await finalizeSession(state, "start-failed");
    throw error;
  }
}

export function getComprasGovCloudSessionStatus(input: {
  userId: string;
  sessionId?: string;
}) {
  const session = getSessionForUser({
    userId: input.userId,
    id: input.sessionId
  });

  if (!session) {
    throw new AppError({
      message: "Sessão de login em nuvem não encontrada.",
      code: "COMPRASGOV_CLOUD_SESSION_NOT_FOUND",
      statusCode: 404,
      exposeMessage: true
    });
  }

  return {
    session: publicStateFromInternal(session)
  };
}

export async function cancelComprasGovCloudSession(input: {
  userId: string;
  sessionId?: string;
}) {
  const session = getSessionForUser({
    userId: input.userId,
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
    session: publicStateFromInternal(session)
  };
}

export function getComprasGovCloudSessionById(sessionId: string): string | null {
  const session = sessionsById.get(sessionId);
  if (!session) return null;
  return session.status;
}

export async function takeComprasGovCloudSessionScreenshot(sessionId: string): Promise<Buffer | null> {
  const session = sessionsById.get(sessionId);
  if (!session?.page) return null;
  try {
    return (await session.page.screenshot({ type: "jpeg", quality: 60 })) as Buffer;
  } catch {
    return null;
  }
}

export async function sendComprasGovCloudSessionInput(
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
