/**
 * Licitar Digital — Browser-based API scraper
 *
 * Uses Puppeteer to bypass Cloudflare, then makes API calls
 * through the browser context.
 *
 * Supports:
 * - Browserless cloud (production) via BROWSERLESS_WS_ENDPOINT + BROWSERLESS_TOKEN
 * - Local Chromium (development) via PUPPETEER_EXECUTABLE_PATH
 */

import "dotenv/config";

interface AuctionNotice {
  id: number;
  auctionType: string;
  auctionNumber: string | null;
  unenforceableNumber: string | null;
  accreditationNumber: string | null;
  auctionFinished: number;
  startDateTimeDispute: string | null;
  methodDispute: number;
  auctionFile: string | null;
  simpleDescription: string | null;
  auctionStartDate: string | null;
  auctionEndDate: string | null;
  organizationUnitId: number | null;
  organizationUnitName: string | null;
  organizationId: number;
  organizationName: string | null;
  platform: string;
  urlOriginalIcon: string;
  isFavorite: boolean;
  hasProposal: boolean;
  isSuggestion: boolean;
  dateTimeInsert: string;
  dateTimeUpdate: string;
  legalSupportId: number | null;
  typeCancel: string | null;
  auctionCanceled: number;
}

interface SearchResult {
  status: string;
  data: AuctionNotice[];
  meta: { count: number; limit: number; offset: number };
}

interface SupplyCategory {
  id: number;
  categoryName: string;
  supplyCategoryType: string;
}

// ---------------------------------------------------------------------------
// Browser launcher
// ---------------------------------------------------------------------------

let browserInstance: any = null;
let pageInstance: any = null;

export async function getBrowserPage(): Promise<any> {
  if (pageInstance) return pageInstance;

  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const puppeteer = require("puppeteer-extra");
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const StealthPlugin = require("puppeteer-extra-plugin-stealth");
  puppeteer.use(StealthPlugin());

  const wsEndpoint = process.env["BROWSERLESS_WS_ENDPOINT"];
  const token = process.env["BROWSERLESS_TOKEN"];
  const executablePath = process.env["PUPPETEER_EXECUTABLE_PATH"];

  if (wsEndpoint && token) {
    // Production: connect to Browserless cloud
    const wsUrl = `${wsEndpoint}?token=${token}&--disable-blink-features=AutomationControlled&--disable-features=IsolateOrigins,site-per-process&stealth=true`;
    console.log(`[browser] Connecting to Browserless: ${wsEndpoint}`);
    browserInstance = await puppeteer.connect({
      browserWSEndpoint: wsUrl,
    });
  } else if (executablePath) {
    // Development: launch local Chromium
    console.log(`[browser] Launching local browser: ${executablePath}`);
    browserInstance = await puppeteer.launch({
      executablePath,
      headless: "new" as unknown as boolean,
      args: [
        "--no-sandbox",
        "--disable-setuid-sandbox",
        "--disable-dev-shm-usage",
        "--disable-gpu",
        "--no-first-run",
        "--disable-blink-features=AutomationControlled",
        "--disable-features=IsolateOrigins,site-per-process",
        "--window-size=1280,720",
      ],
    });
  } else {
    throw new Error(
      "No browser configured. Set BROWSERLESS_WS_ENDPOINT + BROWSERLESS_TOKEN or PUPPETEER_EXECUTABLE_PATH"
    );
  }

  pageInstance = (await browserInstance.pages())[0] ?? (await browserInstance.newPage());
  await pageInstance.setUserAgent(
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Safari/537.36"
  );
  await pageInstance.setViewport({ width: 1280, height: 720 });

  // Override navigator.webdriver
  await pageInstance.evaluateOnNewDocument(() => {
    Object.defineProperty(navigator, "webdriver", { get: () => undefined });
  });

  // Navigate to frontend to solve Cloudflare challenge
  console.log("[browser] Navigating to Licitar Digital...");
  await pageInstance.goto("https://app2.licitardigital.com.br/", {
    waitUntil: "domcontentloaded",
    timeout: 60_000,
  }).catch(async () => {
    console.log("[browser] Initial navigation failed, waiting for page load...");
    await new Promise((r) => setTimeout(r, 5000));
  });

  // Wait for Cloudflare to resolve
  console.log("[browser] Waiting for Cloudflare challenge...");
  for (let i = 0; i < 20; i++) {
    await new Promise((r) => setTimeout(r, 2000));
    try {
      const url = pageInstance.url();
      console.log(`   [${(i + 1) * 2}s] ${url}`);
      if (!url.includes("challenge") && !url.includes("just a moment")) {
        console.log("[browser] Cloudflare resolved!");
        break;
      }
    } catch {
      // URL might not be accessible yet
    }
  }

  return pageInstance;
}

export async function closeBrowser(): Promise<void> {
  if (browserInstance) {
    await browserInstance.close().catch(() => undefined);
    browserInstance = null;
    pageInstance = null;
  }
}

// ---------------------------------------------------------------------------
// API calls through browser context
// ---------------------------------------------------------------------------

async function apiCall<T>(path: string, body?: unknown): Promise<T> {
  const page = await getBrowserPage();

  const result = await page.evaluate(
    async (url: string, requestBody: string | null) => {
      const res = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json, text/plain, */*",
        },
        body: requestBody,
      });
      return { status: res.status, data: await res.json() };
    },
    `https://manager-api.licitardigital.com.br${path}`,
    body ? JSON.stringify(body) : null
  );

  if (result.status !== 200 && result.status !== 201) {
    throw new Error(`API call failed: HTTP ${result.status} for ${path}`);
  }

  return result.data as T;
}

async function apiGet<T>(path: string): Promise<T> {
  const page = await getBrowserPage();

  const result = await page.evaluate(async (url: string) => {
    const res = await fetch(url);
    return { status: res.status, data: await res.json() };
  }, path.startsWith("http") ? path : `https://api-pricebase.licitardigital.com.br${path}`);

  if (result.status !== 200) {
    throw new Error(`API call failed: HTTP ${result.status} for ${path}`);
  }

  return result.data as T;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Search auction notices with pagination.
 */
export async function searchAuctions(
  filters: {
    search?: string;
    state?: string;
    supplyCategoryIds?: number[];
    startDate?: number;
    endDate?: number;
    startDatePublication?: number;
    endDatePublication?: number;
    isMarketplace?: number;
    auctionType?: string;
  } = {},
  offset = 0
): Promise<{ items: AuctionNotice[]; meta: { count: number; limit: number; offset: number } }> {
  const body = {
    filter: {
      search: filters.search,
      state: filters.state,
      supliesProviders: filters.supplyCategoryIds ?? [],
      startDate: filters.startDate ?? 0,
      endDate: filters.endDate,
      startDatePublication: filters.startDatePublication ?? 0,
      endDatePublication: filters.endDatePublication,
      isMarketplace: filters.isMarketplace ?? 0,
      auctionType: filters.auctionType,
    },
    offset,
  };

  const response = await apiCall<SearchResult>(
    "/auction-notice/doSearchAuctionNotice",
    body
  );

  return {
    items: response.data ?? [],
    meta: response.meta ?? { count: 0, limit: 20, offset },
  };
}

/**
 * Get search resume (counts for suggestions, favorites, proposals).
 */
export async function getSearchResume(): Promise<{
  suggestionCount: number;
  favoriteCount: number;
  proposalCount: number;
}> {
  return apiCall("/auction-notice/getSearchResume", {});
}

/**
 * List all supply categories.
 */
export async function listSupplyCategories(): Promise<SupplyCategory[]> {
  const response = await apiCall<{
    status: string;
    data: SupplyCategory[];
    meta: { count: number };
  }>("/supply-categories/listSupplyCategories", {});

  return response.data ?? [];
}

/**
 * List all Brazilian states (UFs).
 */
export async function listUfs(): Promise<string[]> {
  const data = await apiGet<Array<{ uf: string }>>(
    "https://api-pricebase.licitardigital.com.br/regions/uf"
  );
  return data.map((d) => d.uf.toUpperCase());
}

/**
 * Get current user info.
 */
export async function getCurrentUser(): Promise<{
  id: number;
  name: string;
  email: string;
  typeUser: string;
}> {
  return apiCall("/users/getMe", {});
}

/**
 * Close the browser session.
 */
export { closeBrowser as close };

// ---------------------------------------------------------------------------
// Types export
// ---------------------------------------------------------------------------

export type { AuctionNotice, SupplyCategory };
