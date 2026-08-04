/**
 * Licitar Digital Client — Configuration
 *
 * Reads from environment variables.
 * Credentials are used for Puppeteer-based OAuth2 login.
 */

export interface LdConfig {
  apiBaseUrl: string;
  priceBaseApiUrl: string;
  frontendUrl: string;
  oauthClientId: string;
  email: string;
  password: string;
  timeoutMs: number;
  maxRetries: number;
  rateLimitMs: number;
  headless: boolean;
  puppeteerExecutablePath: string | undefined;
  browserlessWsEndpoint: string | undefined;
}

function env(name: string, fallback?: string): string {
  const value = process.env[name] ?? fallback;
  if (value === undefined) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

function envBool(name: string, fallback: boolean): boolean {
  const raw = process.env[name];
  if (!raw) return fallback;
  return ["true", "1", "yes"].includes(raw.trim().toLowerCase());
}

function envNumber(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : fallback;
}

let cachedConfig: LdConfig | null = null;

export function getLdConfig(): LdConfig {
  if (cachedConfig) return cachedConfig;

  const config: LdConfig = {
    apiBaseUrl:
      process.env["LICITAR_DIGITAL_API_BASE_URL"] ??
      "https://manager-api.licitardigital.com.br",
    priceBaseApiUrl:
      process.env["LICITAR_DIGITAL_PRICE_BASE_URL"] ??
      "https://api-pricebase.licitardigital.com.br",
    frontendUrl:
      process.env["LICITAR_DIGITAL_FRONTEND_URL"] ??
      "https://app2.licitardigital.com.br",
    oauthClientId:
      process.env["LICITAR_DIGITAL_OAUTH_CLIENT_ID"] ?? "php-manager",
    email: env("LICITAR_DIGITAL_EMAIL"),
    password: env("LICITAR_DIGITAL_PASSWORD"),
    timeoutMs: envNumber("LICITAR_DIGITAL_TIMEOUT_MS", 30_000),
    maxRetries: envNumber("LICITAR_DIGITAL_MAX_RETRIES", 3),
    rateLimitMs: envNumber("LICITAR_DIGITAL_RATE_LIMIT_MS", 1200),
    headless: envBool("LICITAR_DIGITAL_HEADLESS", true),
    puppeteerExecutablePath: process.env["PUPPETEER_EXECUTABLE_PATH"],
    browserlessWsEndpoint: process.env["BROWSERLESS_WS_ENDPOINT"],
  };

  cachedConfig = config;
  return config;
}

export function resetLdConfig(): void {
  cachedConfig = null;
}
