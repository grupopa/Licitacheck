/**
 * Licitar Digital — Puppeteer API scraper
 *
 * Opens a browser, navigates to the API through the frontend,
 * lets Cloudflare challenge resolve, then intercepts API responses.
 */

import "dotenv/config";

async function main() {
  console.log("=== Licitar Digital Puppeteer Scraper ===\n");

  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const puppeteer = require("puppeteer-extra");
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const StealthPlugin = require("puppeteer-extra-plugin-stealth");
  puppeteer.use(StealthPlugin());

  const executablePath =
    process.env["PUPPETEER_EXECUTABLE_PATH"] ??
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

  console.log("1. Launching browser...");
  const browser = await puppeteer.launch({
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

  const page = (await browser.pages())[0] ?? (await browser.newPage());
  await page.setUserAgent(
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Safari/537.36"
  );
  await page.setViewport({ width: 1280, height: 720 });

  // Override navigator.webdriver
  await page.evaluateOnNewDocument(() => {
    Object.defineProperty(navigator, "webdriver", { get: () => undefined });
  });

  // Collect API responses
  const apiData: Record<string, unknown> = {};

  page.on("response", async (response: { url(): string; json(): Promise<unknown> }) => {
    const url = response.url();
    try {
      if (url.includes("doSearchAuctionNotice")) {
        const json = await response.json();
        apiData["search"] = json;
        console.log(`   [INTERCEPT] doSearchAuctionNotice captured`);
      } else if (url.includes("getSearchResume")) {
        const json = await response.json();
        apiData["resume"] = json;
        console.log(`   [INTERCEPT] getSearchResume captured`);
      } else if (url.includes("getMe")) {
        const json = await response.json();
        apiData["user"] = json;
        console.log(`   [INTERCEPT] getMe captured`);
      } else if (url.includes("getTokenByCode")) {
        const json = await response.json();
        apiData["auth"] = json;
        console.log(`   [INTERCEPT] getTokenByCode captured`);
      } else if (url.includes("listSupplyCategories")) {
        const json = await response.json();
        apiData["categories"] = json;
        console.log(`   [INTERCEPT] listSupplyCategories captured`);
      }
    } catch {
      // Not JSON or other error
    }
  });

  // Navigate to the frontend - this will trigger Cloudflare challenge
  console.log("2. Navigating to Licitar Digital...");
  await page.goto("https://app2.licitardigital.com.br/", {
    waitUntil: "networkidle0",
    timeout: 60_000,
  });

  console.log(`   URL: ${page.url()}`);

  // Wait for Cloudflare to resolve
  console.log("3. Waiting for Cloudflare challenge...");
  for (let i = 0; i < 20; i++) {
    await new Promise((r) => setTimeout(r, 2000));
    const url = page.url();
    console.log(`   [${(i + 1) * 2}s] ${url}`);

    // Check if we're past the challenge
    if (!url.includes("challenge") && !url.includes("just a moment")) {
      console.log("   Cloudflare resolved!");
      break;
    }
  }

  await page.screenshot({ path: "/tmp/licitar-home.png" });
  console.log("   Screenshot: /tmp/licitar-home.png");

  // Now try to make API calls through the page context
  console.log("\n4. Making API calls through browser context...");

  const searchResult = await page.evaluate(async () => {
    const res = await fetch(
      "https://manager-api.licitardigital.com.br/auction-notice/doSearchAuctionNotice",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json, text/plain, */*",
        },
        body: JSON.stringify({
          filter: {
            supliesProviders: [],
            startDate: 0,
            startDatePublication: 0,
            isMarketplace: 0,
          },
          offset: 0,
        }),
      }
    );
    return { status: res.status, data: await res.json() };
  });

  console.log(`   Search API status: ${searchResult.status}`);
  if (searchResult.status === 200 || searchResult.status === 201) {
    const data = searchResult.data as {
      status: string;
      data: Array<{
        id: number;
        auctionType: string;
        auctionNumber: string;
        simpleDescription: string;
        organizationName: string;
        auctionStartDate: string;
        startDateTimeDispute: string;
      }>;
      meta: { count: number; limit: number; offset: number };
    };
    console.log(`   Total auctions: ${data.meta?.count ?? 0}`);
    console.log(`   First page: ${data.data?.length ?? 0} items`);
    console.log("\n   First 10 auctions:");
    for (const item of (data.data ?? []).slice(0, 10)) {
      console.log(
        `   [${item.auctionType}] ${item.auctionNumber} | ${item.organizationName}`
      );
      console.log(`     ${item.simpleDescription?.slice(0, 100)}`);
      console.log(`     Start: ${item.auctionStartDate ?? "N/A"} | Dispute: ${item.startDateTimeDispute ?? "N/A"}`);
    }
  } else {
    console.log(`   Error: ${JSON.stringify(searchResult.data).slice(0, 300)}`);
  }

  // Get categories
  console.log("\n5. Getting supply categories...");
  const catResult = await page.evaluate(async () => {
    const res = await fetch(
      "https://manager-api.licitardigital.com.br/supply-categories/listSupplyCategories",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json, text/plain, */*",
        },
        body: JSON.stringify({}),
      }
    );
    return { status: res.status, data: await res.json() };
  });

  console.log(`   Categories API status: ${catResult.status}`);
  if (catResult.status === 200 || catResult.status === 201) {
    const data = catResult.data as {
      status: string;
      data: Array<{ id: number; categoryName: string; supplyCategoryType: string }>;
      meta: { count: number };
    };
    console.log(`   Total categories: ${data.meta?.count ?? 0}`);
    console.log("   First 5:");
    for (const cat of (data.data ?? []).slice(0, 5)) {
      console.log(`   - [${cat.supplyCategoryType}] ${cat.categoryName}`);
    }
  }

  // Get regions
  console.log("\n6. Getting regions...");
  const regionResult = await page.evaluate(async () => {
    const res = await fetch("https://api-pricebase.licitardigital.com.br/regions/uf");
    return { status: res.status, data: await res.json() };
  });

  console.log(`   Regions API status: ${regionResult.status}`);
  if (regionResult.status === 200) {
    const data = regionResult.data as Array<{ uf: string }>;
    console.log(`   UFs: ${data.map((d) => d.uf.toUpperCase()).join(", ")}`);
  }

  await browser.close();
  console.log("\n=== Done ===");
}

main().catch(console.error);
