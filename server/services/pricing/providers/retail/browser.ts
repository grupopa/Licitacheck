import type { Browser, Page } from "puppeteer-core";
import puppeteerExtra from "puppeteer-extra";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const StealthPlugin = require("puppeteer-extra-plugin-stealth");
puppeteerExtra.use(StealthPlugin());

function normalizeBaseUrl(value: string) {
  const parsed = new URL(value);
  parsed.pathname = "";
  parsed.search = "";
  parsed.hash = "";
  return parsed.toString().replace(/\/$/, "");
}

function buildBrowserlessEndpoint(baseUrl: string, token: string) {
  const normalized = normalizeBaseUrl(baseUrl);
  const http = new URL(normalized);
  const protocol = http.protocol === "https:" ? "wss:" : "ws:";
  return `${protocol}//${http.host}?token=${encodeURIComponent(token)}`;
}

async function connectRemoteBrowser(): Promise<Browser | null> {
  const baseUrl = process.env.BROWSERLESS_BASE_URL?.trim();
  const token = process.env.BROWSERLESS_TOKEN?.trim();
  const fallbackBase = process.env.MONITORING_COMPRASGOV_CLOUD_REST_BASE_URL?.trim();
  const fallbackToken = process.env.MONITORING_COMPRASGOV_CLOUD_TOKEN?.trim();
  const effectiveBase = baseUrl || fallbackBase;
  const effectiveToken = token || fallbackToken;

  if (!effectiveBase || !effectiveToken) {
    return null;
  }

  const puppeteer = await import("puppeteer-core");
  return puppeteer.connect({
    browserWSEndpoint: buildBrowserlessEndpoint(effectiveBase, effectiveToken),
    protocolTimeout: 60_000
  });
}

async function launchLocalBrowser(): Promise<Browser> {
  const executablePath = process.env.PUPPETEER_EXECUTABLE_PATH?.trim() || undefined;
  return (puppeteerExtra as unknown as {
    launch: (options: object) => Promise<Browser>;
  }).launch({
    headless: true,
    executablePath,
    args: [
      "--no-sandbox",
      "--disable-setuid-sandbox",
      "--disable-dev-shm-usage",
      "--disable-blink-features=AutomationControlled"
    ]
  });
}

export async function withRetailBrowserPage<T>(
  callback: (page: Page) => Promise<T>
): Promise<T> {
  const browser = (await connectRemoteBrowser()) ?? (await launchLocalBrowser());

  try {
    const page = (await browser.pages())[0] ?? (await browser.newPage());
    await page.setViewport({ width: 1440, height: 900 });
    await page.setUserAgent(
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
    );
    return await callback(page);
  } finally {
    await browser.close().catch(() => undefined);
  }
}
