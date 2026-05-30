import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { chromium } from "playwright";

const BASE_URL = process.env.AUDIT_BASE_URL ?? "https://app.licitacheck.com.br";
const OUT_DIR = process.env.AUDIT_OUT_DIR ?? "tmp/visual-audit";
const PROJECT = process.env.GCLOUD_PROJECT ?? "project-d6144ab9-9c6c-4e1a-85f";
const routes = (process.env.AUDIT_ROUTES
  ? process.env.AUDIT_ROUTES.split(",")
  : [
      "/dashboard",
      "/radar",
      "/opportunities",
      "/analyses",
      "/reports",
      "/agenda",
      "/notifications",
      "/ferramentas",
      "/ferramentas/habilitacao",
      "/ferramentas/homologados",
      "/ferramentas/precificacao",
      "/ferramentas/propostas",
      "/monitoring",
      "/account",
    ]
).map((route) => route.trim()).filter(Boolean);

function secret(name) {
  return execFileSync(
    "gcloud",
    ["secrets", "versions", "access", "latest", `--secret=${name}`, `--project=${PROJECT}`],
    { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }
  ).trim();
}

function luminance([r, g, b]) {
  const srgb = [r, g, b].map((value) => {
    const channel = value / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * srgb[0] + 0.7152 * srgb[1] + 0.0722 * srgb[2];
}

function contrastRatio(fg, bg) {
  const lighter = Math.max(luminance(fg), luminance(bg));
  const darker = Math.min(luminance(fg), luminance(bg));
  return (lighter + 0.05) / (darker + 0.05);
}

mkdirSync(OUT_DIR, { recursive: true });

const email = process.env.AUDIT_EMAIL ?? secret("ADMIN_BOOTSTRAP_EMAIL");
const password = process.env.AUDIT_PASSWORD ?? secret("ADMIN_BOOTSTRAP_PASSWORD");

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
const page = await context.newPage();

await page.goto(`${BASE_URL}/login`, { waitUntil: "networkidle" });
await page.getByLabel(/email/i).fill(email);
await page.getByLabel(/senha|password/i).fill(password);
await page.getByRole("button", { name: /entrar/i }).click();
await page.waitForLoadState("networkidle");

const findings = [];

for (const theme of ["light", "dark"]) {
  await page.evaluate((nextTheme) => {
    localStorage.setItem("licitacheck:workspace-theme", nextTheme);
  }, theme);

  for (const route of routes) {
    const url = `${BASE_URL}${route}`;
    await page.goto(url, { waitUntil: "networkidle" });
    await page.waitForTimeout(1200);

    const safeName = `${theme}${route.replaceAll("/", "_") || "_home"}`.replace(/[^a-z0-9_-]/gi, "_");
    const screenshotPath = path.join(OUT_DIR, `${safeName}.png`);
    await page.screenshot({ path: screenshotPath, fullPage: false });

    const routeFindings = await page.evaluate((themeName) => {
      function parseRgb(value) {
        const match = String(value).match(/rgba?\(([^)]+)\)/);
        if (!match) return null;
        const parts = match[1].split(",").map((item) => Number.parseFloat(item.trim()));
        if (parts.length < 3 || parts.some((part) => Number.isNaN(part))) return null;
        return [parts[0], parts[1], parts[2], parts[3] ?? 1];
      }

      function effectiveBackground(element) {
        let current = element;
        while (current && current !== document.documentElement) {
          const bg = parseRgb(getComputedStyle(current).backgroundColor);
          if (bg && bg[3] > 0.85) return bg;
          current = current.parentElement;
        }
        return themeName === "dark" ? [7, 17, 31, 1] : [246, 249, 252, 1];
      }

      function localContrast(fg, bg) {
        const lum = (rgb) => {
          const [r, g, b] = rgb.map((value) => {
            const channel = value / 255;
            return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
          });
          return 0.2126 * r + 0.7152 * g + 0.0722 * b;
        };
        const lighter = Math.max(lum(fg), lum(bg));
        const darker = Math.min(lum(fg), lum(bg));
        return (lighter + 0.05) / (darker + 0.05);
      }

      const bad = [];
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT);
      while (walker.nextNode()) {
        const element = walker.currentNode;
        const text = (element.innerText || "").replace(/\s+/g, " ").trim();
        if (!text || text.length > 140 || element.children.length > 2) continue;
        const rect = element.getBoundingClientRect();
        if (rect.width < 4 || rect.height < 4 || rect.bottom < 0 || rect.top > window.innerHeight) continue;
        const style = getComputedStyle(element);
        if (style.visibility === "hidden" || style.display === "none" || Number(style.opacity) < 0.4) continue;
        const fg = parseRgb(style.color);
        const bg = effectiveBackground(element);
        if (!fg || !bg) continue;
        const ratio = localContrast(fg, bg);
        const fontSize = Number.parseFloat(style.fontSize);
        const minRatio = fontSize >= 24 || (fontSize >= 18.66 && Number.parseInt(style.fontWeight, 10) >= 600) ? 3 : 4.5;
        if (ratio < minRatio) {
          bad.push({
            text: text.slice(0, 100),
            ratio: Number(ratio.toFixed(2)),
            color: style.color,
            background: getComputedStyle(element.parentElement || document.body).backgroundColor,
            className: element.className?.toString().slice(0, 180) ?? "",
          });
        }
      }
      return bad.slice(0, 20);
    }, theme);

    findings.push({ theme, route, screenshotPath, lowContrast: routeFindings });
  }
}

writeFileSync(path.join(OUT_DIR, "findings.json"), JSON.stringify(findings, null, 2));
await browser.close();

const summary = findings
  .filter((entry) => entry.lowContrast.length > 0)
  .map((entry) => ({
    theme: entry.theme,
    route: entry.route,
    count: entry.lowContrast.length,
    examples: entry.lowContrast.slice(0, 5).map((item) => ({
      text: item.text,
      ratio: item.ratio,
      className: item.className,
    })),
  }));

console.log(JSON.stringify({ outDir: OUT_DIR, checked: findings.length, problemRoutes: summary }, null, 2));
