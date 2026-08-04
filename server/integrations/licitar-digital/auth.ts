/**
 * Licitar Digital Client — Authentication
 *
 * Handles OAuth2 login via Puppeteer and JWT token management.
 *
 * Flow:
 *   1. Launch browser with stealth plugin
 *   2. Navigate to Licitar Digital login page
 *   3. Fill email/password and submit
 *   4. Wait for redirect to /oauth2/callback?code=...&state=...
 *   5. Extract code + state from URL
 *   6. Call POST /auth/getTokenByCode to exchange for JWT
 *   7. Cache JWT until expiration
 */

import type { Page } from "puppeteer-core";
import puppeteerExtra from "puppeteer-extra";

import { logger } from "@/server/infra/logging/logger";
import { getLdConfig } from "./config";
import type { LdAuthResponse } from "./types";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const StealthPlugin = require("puppeteer-extra-plugin-stealth");
puppeteerExtra.use(StealthPlugin());

const log = logger.child({ scope: "licitar-digital-auth" });

// ---------------------------------------------------------------------------
// Token cache
// ---------------------------------------------------------------------------

interface CachedToken {
  accessToken: string;
  expiresAt: number;
  userId: number;
  companyId: number;
}

let tokenCache: CachedToken | null = null;

const JWT_BUFFER_MS = 5 * 60 * 1000; // refresh 5 min before expiry

function parseJwtPayload(token: string): Record<string, unknown> | null {
  try {
    const base64 = token.split(".")[1];
    if (!base64) return null;
    const json = Buffer.from(base64, "base64url").toString("utf-8");
    return JSON.parse(json) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function isTokenExpired(token: CachedToken): boolean {
  return Date.now() >= token.expiresAt - JWT_BUFFER_MS;
}

export function getCachedToken(): CachedToken | null {
  if (tokenCache && !isTokenExpired(tokenCache)) {
    return tokenCache;
  }
  return null;
}

function cacheToken(authData: LdAuthResponse["data"]): CachedToken {
  const payload = parseJwtPayload(authData.accessToken);
  const exp = payload?.exp;
  const expiresAt =
    typeof exp === "number" ? exp * 1000 : Date.now() + 60 * 60 * 1000;

  tokenCache = {
    accessToken: authData.accessToken,
    expiresAt,
    userId: authData.user.id,
    companyId: authData.companyId,
  };

  log.info("Token cached", {
    userId: authData.user.id,
    companyId: authData.companyId,
    expiresAt: new Date(expiresAt).toISOString(),
  });

  return tokenCache;
}

export function clearTokenCache(): void {
  tokenCache = null;
}

// ---------------------------------------------------------------------------
// Browser helpers
// ---------------------------------------------------------------------------

const STEALTH_ARGS = [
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
  "--window-size=1280,720",
];

const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Safari/537.36";

async function launchBrowser(): Promise<Awaited<ReturnType<typeof puppeteerExtra.launch>>> {
  const config = getLdConfig();

  if (config.browserlessWsEndpoint) {
    log.info("Connecting to remote Browserless", {
      endpoint: config.browserlessWsEndpoint,
    });
    const puppeteer = await import("puppeteer-core");
    const browser = await puppeteer.default.connect({
      browserWSEndpoint: config.browserlessWsEndpoint,
    });
    return browser;
  }

  const executablePath =
    config.puppeteerExecutablePath ?? "/usr/bin/chromium";

  log.info("Launching local browser", { executablePath, headless: config.headless });

  return puppeteerExtra.launch({
    executablePath,
    headless: config.headless,
    args: STEALTH_ARGS,
  });
}

async function applyStealthToPage(page: Page): Promise<void> {
  await page.setUserAgent(USER_AGENT);
  await page.setViewport({ width: 1280, height: 720 });

  await page.evaluateOnNewDocument(() => {
    const win = window as unknown as Record<string, unknown>;
    Object.defineProperty(navigator, "webdriver", { get: () => undefined });

    win.chrome = {
      app: { isInstalled: false, InstallState: {}, RunningState: {} },
      runtime: {},
      loadTimes: () => ({}),
      csi: () => ({}),
    };

    Object.defineProperty(navigator, "languages", {
      get: () => ["pt-BR", "pt", "en-US", "en"],
    });

    Object.defineProperty(navigator, "hardwareConcurrency", {
      get: () => 8,
    });
    Object.defineProperty(navigator, "deviceMemory", { get: () => 8 });
  });
}

// ---------------------------------------------------------------------------
// OAuth2 login via Puppeteer
// ---------------------------------------------------------------------------

export interface LdLoginResult {
  accessToken: string;
  userId: number;
  companyId: number;
}

/**
 * Perform full OAuth2 login via Puppeteer.
 *
 * Navigates to the Licitar Digital login page, fills credentials,
 * waits for the OAuth2 callback, and exchanges the code for a JWT.
 */
export async function loginAndGetToken(): Promise<LdLoginResult> {
  const cached = getCachedToken();
  if (cached) {
    log.info("Using cached token", { userId: cached.userId });
    return {
      accessToken: cached.accessToken,
      userId: cached.userId,
      companyId: cached.companyId,
    };
  }

  const config = getLdConfig();
  const browser = await launchBrowser();

  try {
    const page = (await browser.pages())[0] ?? (await browser.newPage());
    await applyStealthToPage(page);

    // Intercept the callback to capture code + state
    let capturedCode: string | null = null;
    let capturedState: string | null = null;

    page.on("framenavigated", (frame: { url(): string }) => {
      if (frame !== page.mainFrame()) return;
      const url = frame.url();

      if (url.includes("/oauth2/callback")) {
        const parsed = new URL(url);
        capturedCode = parsed.searchParams.get("code");
        capturedState = parsed.searchParams.get("state");
        log.info("OAuth2 callback captured", {
          hasCode: !!capturedCode,
          hasState: !!capturedState,
        });
      }
    });

    // Navigate to login page
    const loginUrl = `${config.frontendUrl}/login`;
    log.info("Navigating to login page", { url: loginUrl });
    await page.goto(loginUrl, {
      waitUntil: "domcontentloaded",
      timeout: config.timeoutMs,
    });

    // Wait for the login form and fill credentials
    // Try multiple selectors for email/CPF field
    const emailSelectors = [
      'input[type="email"]',
      'input[name="email"]',
      'input[autocomplete="username"]',
      'input[placeholder*="e-mail"]',
      'input[placeholder*="Email"]',
      'input[placeholder*="CPF"]',
      'input#cpf',
      'input[name="cpf"]',
      'input[name="document"]',
    ];

    let emailField = null;
    for (const sel of emailSelectors) {
      emailField = await page.$(sel);
      if (emailField) {
        log.info("Found email field", { selector: sel });
        break;
      }
    }

    if (!emailField) {
      // Wait a bit for the page to fully render
      await page.waitForSelector("input", { timeout: 10_000 }).catch(() => null);
      for (const sel of emailSelectors) {
        emailField = await page.$(sel);
        if (emailField) {
          log.info("Found email field (after wait)", { selector: sel });
          break;
        }
      }
    }

    if (!emailField) {
      throw new Error("Could not find email/CPF input field on login page");
    }

    // Type email with realistic delay
    await emailField.click({ clickCount: 3 });
    await page.keyboard.type(config.email, { delay: 40 });

    // Find password field
    const passwordSelectors = [
      'input[type="password"]',
      'input[name="password"]',
      'input[name="senha"]',
      'input#password',
      'input[placeholder*="senha"]',
      'input[placeholder*="Senha"]',
    ];

    let passwordField = null;
    for (const sel of passwordSelectors) {
      passwordField = await page.$(sel);
      if (passwordField) {
        log.info("Found password field", { selector: sel });
        break;
      }
    }

    if (!passwordField) {
      throw new Error("Could not find password input field on login page");
    }

    await passwordField.click({ clickCount: 3 });
    await page.keyboard.type(config.password, { delay: 40 });

    // Submit the form
    const submitSelectors = [
      'button[type="submit"]',
      'button:has-text("Entrar")',
      'button:has-text("Acessar")',
      'input[type="submit"]',
      "form button",
    ];

    let submitted = false;
    for (const sel of submitSelectors) {
      try {
        const btn = await page.$(sel);
        if (btn) {
          await btn.click();
          submitted = true;
          log.info("Login form submitted", { selector: sel });
          break;
        }
      } catch {
        // selector might not match, continue
      }
    }

    if (!submitted) {
      // Fallback: press Enter
      await page.keyboard.press("Enter");
      log.info("Login form submitted via Enter key");
    }

    // Wait for the OAuth2 callback to be captured
    const maxWaitMs = 60_000;
    const startTime = Date.now();
    while (!capturedCode && Date.now() - startTime < maxWaitMs) {
      await new Promise((r) => setTimeout(r, 500));
    }

    if (!capturedCode || !capturedState) {
      // Check if we ended up on the dashboard (already logged in)
      const currentUrl = page.url();
      log.warn("OAuth2 callback not captured", { currentUrl });

      // Try to extract from current URL if we're on the callback
      if (currentUrl.includes("/oauth2/callback")) {
        const parsed = new URL(currentUrl);
        capturedCode = parsed.searchParams.get("code");
        capturedState = parsed.searchParams.get("state");
      }

      if (!capturedCode || !capturedState) {
        throw new Error(
          `Login failed: OAuth2 callback not received within ${maxWaitMs}ms. ` +
          `Current URL: ${currentUrl}`
        );
      }
    }

    log.info("Exchanging OAuth2 code for JWT", {
      clientId: config.oauthClientId,
    });

    // Exchange code for JWT
    const authResponse = await fetch(
      `${config.apiBaseUrl}/auth/getTokenByCode`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json, text/plain, */*",
          Origin: config.frontendUrl,
          Referer: `${config.frontendUrl}/`,
        },
        body: JSON.stringify({
          clientId: config.oauthClientId,
          code: capturedCode,
          state: capturedState,
        }),
        signal: AbortSignal.timeout(config.timeoutMs),
      }
    );

    if (!authResponse.ok) {
      const errorBody = await authResponse.text().catch(() => "");
      throw new Error(
        `Token exchange failed: HTTP ${authResponse.status} - ${errorBody.slice(0, 300)}`
      );
    }

    const authData = (await authResponse.json()) as LdAuthResponse;

    if (authData.status !== "success" || !authData.data?.accessToken) {
      throw new Error(
        `Token exchange returned unexpected response: ${JSON.stringify(authData).slice(0, 300)}`
      );
    }

    const cached = cacheToken(authData.data);

    return {
      accessToken: cached.accessToken,
      userId: cached.userId,
      companyId: cached.companyId,
    };
  } finally {
    await browser.close().catch(() => undefined);
  }
}

/**
 * Get a valid access token, refreshing via Puppeteer if needed.
 */
export async function getAccessToken(): Promise<string> {
  const cached = getCachedToken();
  if (cached) return cached.accessToken;

  const result = await loginAndGetToken();
  return result.accessToken;
}
