import { execFileSync, spawn, ChildProcessWithoutNullStreams } from "node:child_process";
import { mkdirSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { chromium, type APIRequestContext, type Page } from "playwright";

type RouteEntry = {
  route: string;
  sourceFile: string;
  isDynamic: boolean;
};

type CaptureResult = {
  route: string;
  sourceFile: string;
  isDynamic: boolean;
  outputFile: string;
  status: number | null;
  ok: boolean;
  finalUrl: string | null;
  error?: string;
};

const ROOT_DIR = process.cwd();
const APP_DIR = path.join(ROOT_DIR, "app");
const OUT_DIR = process.env.MHTML_OUT_DIR ?? "tmp/mhtml-pages";
const BASE_URL = (process.env.MHTML_BASE_URL ?? "http://127.0.0.1:3000").replace(/\/$/, "");
const START_SERVER = process.env.MHTML_START_SERVER !== "false";
const SERVER_TIMEOUT_MS = Number(process.env.MHTML_SERVER_TIMEOUT_MS ?? 180000);
const ROUTE_TIMEOUT_MS = Number(process.env.MHTML_ROUTE_TIMEOUT_MS ?? 60000);
const NAVIGATION_RETRIES = Number(process.env.MHTML_NAVIGATION_RETRIES ?? 3);
const AUTH_MODE = process.env.MHTML_AUTH_MODE ?? "auto";
const AUTH_EMAIL = process.env.MHTML_EMAIL?.trim() ?? "";
const AUTH_PASSWORD = process.env.MHTML_PASSWORD?.trim() ?? "";
const AUTH_LOGIN_PATH = process.env.MHTML_LOGIN_PATH?.trim() || "/login";
const AUTH_ADMIN_LOGIN_PATH = process.env.MHTML_ADMIN_LOGIN_PATH?.trim() || "/admin-login";
const AUTH_TIMEOUT_MS = Number(process.env.MHTML_AUTH_TIMEOUT_MS ?? 30000);
const GCLOUD_PROJECT =
  process.env.MHTML_GCLOUD_PROJECT?.trim() ||
  process.env.GCLOUD_PROJECT?.trim() ||
  "project-d6144ab9-9c6c-4e1a-85f";
const GCLOUD_EMAIL_SECRET = process.env.MHTML_GCLOUD_EMAIL_SECRET?.trim() || "ADMIN_BOOTSTRAP_EMAIL";
const GCLOUD_PASSWORD_SECRET = process.env.MHTML_GCLOUD_PASSWORD_SECRET?.trim() || "ADMIN_BOOTSTRAP_PASSWORD";
const ROUTE_FILTER = (process.env.MHTML_ROUTES ?? "")
  .split(",")
  .map((item) => item.trim())
  .filter(Boolean);

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function sanitizeFileName(input: string) {
  return input
    .replace(/^\/+/, "")
    .replace(/\//g, "__")
    .replace(/[^a-zA-Z0-9_.-]/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "")
    || "home";
}

function buildFallbackMhtml(route: string, url: string, error: string) {
  const boundary = "----=_NextPart_000_0000_01D00000.00000000";
  const html = `<!doctype html><html><head><meta charset=\"utf-8\"><title>Falha ao capturar ${route}</title></head><body><h1>Falha ao capturar rota</h1><p><strong>Rota:</strong> ${route}</p><p><strong>URL:</strong> ${url}</p><pre>${error}</pre></body></html>`;

  return [
    "From: <Saved by LicitaCheck MHTML Export>",
    "Subject: Falha ao capturar pagina",
    "MIME-Version: 1.0",
    `Content-Type: multipart/related;\n\ttype=\"text/html\";\n\tboundary=\"${boundary}\"`,
    "",
    `--${boundary}`,
    "Content-Type: text/html; charset=\"utf-8\"",
    "Content-Transfer-Encoding: 8bit",
    "Content-Location: about:blank",
    "",
    html,
    `--${boundary}--`,
    "",
  ].join("\n");
}

function routeFromSegments(segments: string[]) {
  const cleaned = segments
    .filter((segment) => !(segment.startsWith("(") && segment.endsWith(")")))
    .filter((segment) => !segment.startsWith("@"))
    .filter((segment) => segment !== "");

  if (cleaned.length === 0) {
    return "/";
  }

  const mapped = cleaned.map((segment) => {
    if (segment.startsWith("[[...") && segment.endsWith("]]")) return "sample-slug";
    if (segment.startsWith("[...") && segment.endsWith("]")) return "sample-slug";
    if (segment.startsWith("[") && segment.endsWith("]")) {
      const key = segment.slice(1, -1);
      return `sample-${key.toLowerCase()}`;
    }
    return segment;
  });

  return `/${mapped.join("/")}`;
}

function canUseGcloud() {
  try {
    execFileSync("gcloud", ["--version"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
    return true;
  } catch {
    return false;
  }
}

function getSecretFromGcloud(secretName: string) {
  try {
    const value = execFileSync(
      "gcloud",
      [
        "secrets",
        "versions",
        "access",
        "latest",
        `--secret=${secretName}`,
        `--project=${GCLOUD_PROJECT}`,
      ],
      {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
      },
    ).trim();

    return value || null;
  } catch {
    return null;
  }
}

function resolveAuthCredentials() {
  if (AUTH_EMAIL && AUTH_PASSWORD) {
    return { email: AUTH_EMAIL, password: AUTH_PASSWORD, source: "env" as const };
  }

  if (!canUseGcloud()) {
    return null;
  }

  const email = getSecretFromGcloud(GCLOUD_EMAIL_SECRET);
  const password = getSecretFromGcloud(GCLOUD_PASSWORD_SECRET);

  if (!email || !password) {
    return null;
  }

  return { email, password, source: "gcloud" as const };
}

function isLoginPath(pathname: string) {
  return pathname.startsWith("/login") || pathname.startsWith("/admin-login");
}

function isLoginUrl(url: string) {
  try {
    return isLoginPath(new URL(url).pathname);
  } catch {
    return false;
  }
}

async function navigateWithRetry(page: Page, url: string) {
  const attempts: Array<"networkidle" | "domcontentloaded"> = ["networkidle", "domcontentloaded"];
  let lastError: unknown;

  for (let i = 0; i < NAVIGATION_RETRIES; i++) {
    for (const waitUntil of attempts) {
      try {
        console.log(`  Tentativa ${i + 1}/${NAVIGATION_RETRIES} (${waitUntil}): ${url}`);
        
        const response = await page.goto(url, {
          waitUntil,
          timeout: ROUTE_TIMEOUT_MS,
        });

        if (waitUntil === "domcontentloaded") {
          await page.waitForLoadState("load", { timeout: 10000 }).catch(() => null);
        }

        // Verificar se nao fomos redirecionados para login
        const currentUrl = page.url();
        if (!isLoginUrl(currentUrl)) {
          console.log(`  Navegacao OK: ${currentUrl}`);
          return response;
        }

        console.log(`  Redirecionado para login: ${currentUrl}`);
        lastError = new Error(`Redirecionado para login: ${currentUrl}`);
      } catch (error) {
        lastError = error;
        console.log(`  Erro na tentativa: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    
    // Aguardar antes de tentar novamente
    if (i < NAVIGATION_RETRIES - 1) {
      console.log(`  Aguardando 2s antes da proxima tentativa...`);
      await sleep(2000);
    }
  }

  throw lastError;
}

async function performLogin(
  page: Page,
  loginPath: string,
  email: string,
  password: string,
) {
  console.log(`  Tentando login via formulario: ${loginPath}`);
  
  await page.goto(`${BASE_URL}${loginPath}`, {
    waitUntil: "domcontentloaded",
    timeout: AUTH_TIMEOUT_MS,
  });

  // Aguardar formulário carregar completamente
  await page.waitForLoadState("networkidle", { timeout: 10000 }).catch(() => null);

  const emailField = page.locator('input[type="email"], input[name="email"]').first();
  const passwordField = page.locator('input[type="password"], input[name="password"]').first();
  
  try {
    await emailField.waitFor({ state: "visible", timeout: AUTH_TIMEOUT_MS });
    await passwordField.waitFor({ state: "visible", timeout: AUTH_TIMEOUT_MS });
  } catch (e) {
    console.log(`  Campo de email/senha nao encontrado em ${loginPath}`);
    return false;
  }

  // Limpar e preencher campos
  await emailField.clear();
  await emailField.fill(email);
  await passwordField.clear();
  await passwordField.fill(password);

  // Clicar no botao de submit
  const submitButton = page
    .locator('button[type="submit"], button:has-text("Entrar"), button:has-text("Login"), button:has-text("Entrar no Admin")')
    .first();
  
  try {
    await submitButton.waitFor({ state: "visible", timeout: 5000 });
    await submitButton.click();
  } catch (e) {
    console.log(`  Botao de submit nao encontrado em ${loginPath}`);
    return false;
  }

  // Aguardar navegacao apos login
  try {
    await page.waitForURL((url) => !isLoginUrl(url.href), { timeout: AUTH_TIMEOUT_MS });
    console.log(`  Login bem-sucedido! URL atual: ${page.url()}`);
    return true;
  } catch (e) {
    console.log(`  Login falhou ou timeout. URL atual: ${page.url()}`);
    return false;
  }
}

async function performApiLogin(
  request: APIRequestContext,
  endpoint: string,
  loginPath: string,
  email: string,
  password: string,
) {
  console.log(`  Tentando login via API: ${endpoint}`);
  
  try {
    const response = await request.post(`${BASE_URL}${endpoint}`, {
      headers: {
        "Content-Type": "application/json",
        Origin: BASE_URL,
        Referer: `${BASE_URL}${loginPath}`,
      },
      data: {
        email,
        password,
      },
      failOnStatusCode: false,
    });

    const status = response.status();
    console.log(`  Resposta API: ${status}`);

    if (!response.ok()) {
      const body = await response.text().catch(() => "");
      console.log(`  Corpo da resposta: ${body.substring(0, 200)}`);
      return false;
    }

    const payload = (await response.json().catch(() => null)) as
      | { ok?: boolean; redirectTo?: string; error?: string }
      | null;

    if (payload?.error) {
      console.log(`  Erro na API: ${payload.error}`);
      return false;
    }

    console.log(`  Login API bem-sucedido: ${JSON.stringify(payload)}`);
    return payload?.ok === true;
  } catch (error) {
    console.log(`  Excecao na API: ${error instanceof Error ? error.message : String(error)}`);
    return false;
  }
}

function collectRoutesFromApp() {
  const found = new Map<string, RouteEntry>();

  function walk(currentDir: string, urlSegments: string[]) {
    const entries = readdirSync(currentDir, { withFileTypes: true });

    for (const entry of entries) {
      const abs = path.join(currentDir, entry.name);
      if (entry.isDirectory()) {
        walk(abs, [...urlSegments, entry.name]);
        continue;
      }

      if (!entry.isFile()) continue;
      if (!(entry.name === "page.tsx" || entry.name === "page.ts")) continue;

      const route = routeFromSegments(urlSegments);
      if (route.startsWith("/api")) continue;

      const relPath = path.relative(ROOT_DIR, abs).replaceAll(path.sep, "/");
      const isDynamic = urlSegments.some((segment) => segment.includes("[") && segment.includes("]"));

      found.set(route, {
        route,
        sourceFile: relPath,
        isDynamic,
      });
    }
  }

  walk(APP_DIR, []);
  const allRoutes = [...found.values()].sort((a, b) => a.route.localeCompare(b.route));

  if (ROUTE_FILTER.length === 0) {
    return allRoutes;
  }

  const allowed = new Set(ROUTE_FILTER);
  return allRoutes.filter((entry) => allowed.has(entry.route));
}

async function isServerUp() {
  try {
    const response = await fetch(`${BASE_URL}/login`, { redirect: "manual" });
    return response.status >= 200 && response.status < 500;
  } catch {
    return false;
  }
}

async function waitForServerReady(timeoutMs: number) {
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    if (await isServerUp()) return true;
    await sleep(1200);
  }
  return false;
}

function startDevServer() {
  const child = spawn("npm", ["run", "dev"], {
    cwd: ROOT_DIR,
    env: process.env,
    stdio: ["ignore", "pipe", "pipe"],
  });

  child.stdout.on("data", (chunk) => {
    process.stdout.write(`[dev] ${String(chunk)}`);
  });

  child.stderr.on("data", (chunk) => {
    process.stderr.write(`[dev] ${String(chunk)}`);
  });

  return child;
}

function stopChild(child: ChildProcessWithoutNullStreams | null) {
  if (!child || child.killed) return;
  child.kill("SIGTERM");
}

async function run() {
  if (!APP_DIR) {
    throw new Error("Diretorio app nao encontrado.");
  }

  const routes = collectRoutesFromApp();
  if (routes.length === 0) {
    throw new Error("Nenhuma rota encontrada em app/**/page.tsx.");
  }

  mkdirSync(OUT_DIR, { recursive: true });

  let child: ChildProcessWithoutNullStreams | null = null;
  let browser: Awaited<ReturnType<typeof chromium.launch>> | null = null;

  try {
    const alreadyUp = await isServerUp();

    if (!alreadyUp) {
      if (!START_SERVER) {
        throw new Error("Servidor nao esta ativo e MHTML_START_SERVER=false.");
      }

      child = startDevServer();
      const ready = await waitForServerReady(SERVER_TIMEOUT_MS);
      if (!ready) {
        throw new Error("Nao foi possivel subir o servidor dentro do timeout configurado.");
      }
    }

    browser = await chromium.launch({ headless: true });
    const context = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await cdp.send("Page.enable");

    const credentials = AUTH_MODE === "off" ? null : resolveAuthCredentials();
    let authReady = false;
    let authCookies: Array<{ name: string; value: string; domain: string; path: string }> = [];
    
    if (credentials) {
      console.log(`\n=== AUTENTICACAO ===`);
      console.log(`Email: ${credentials.email}`);
      console.log(`Fonte: ${credentials.source}`);
      
      // Tentar login via API primeiro (mais rapido)
      const appLoginOk = await performApiLogin(
        context.request,
        "/api/auth/login",
        AUTH_LOGIN_PATH,
        credentials.email,
        credentials.password,
      ).catch(() => false);
      
      // Se API falhou, tentar via formulario
      const formLoginOk = !appLoginOk ? await performLogin(
        page,
        AUTH_LOGIN_PATH,
        credentials.email,
        credentials.password,
      ).catch(() => false) : true;
      
      // Tentar login admin
      const adminLoginOk = await performApiLogin(
        context.request,
        "/api/auth/admin-login",
        AUTH_ADMIN_LOGIN_PATH,
        credentials.email,
        credentials.password,
      ).catch(() => false)
        || await performLogin(
          page,
          AUTH_ADMIN_LOGIN_PATH,
          credentials.email,
          credentials.password,
        ).catch(() => false);

      authReady = appLoginOk || formLoginOk || adminLoginOk;
      
      // Salvar cookies de autenticacao
      authCookies = await context.cookies();
      
      console.log(`\nResultado: app=${appLoginOk ? "ok" : "fail"} form=${formLoginOk ? "ok" : "fail"} admin=${adminLoginOk ? "ok" : "fail"}`);
      console.log(`Auth pronta: ${authReady ? "SIM" : "NAO"}`);
      console.log(`Cookies salvos: ${authCookies.length}`);
      console.log(`===================\n`);
    } else if (AUTH_MODE !== "off") {
      console.warn("\nWARN: Autenticacao nao configurada.");
      console.warn("Configure MHTML_EMAIL e MHTML_PASSWORD para capturar paginas autenticadas.");
      console.warn("Exemplo: MHTML_EMAIL=usuario@empresa.com MHTML_PASSWORD=senha npm run export-mhtml\n");
    }

    const results: CaptureResult[] = [];
    let successCount = 0;
    let warnCount = 0;

    console.log(`\n=== INICIANDO CAPTURA DE ${routes.length} ROTAS ===\n`);

    for (const routeEntry of routes) {
      const url = `${BASE_URL}${routeEntry.route}`;
      const filename = `${sanitizeFileName(routeEntry.route)}.mhtml`;
      const outputPath = path.join(OUT_DIR, filename);

      const result: CaptureResult = {
        route: routeEntry.route,
        sourceFile: routeEntry.sourceFile,
        isDynamic: routeEntry.isDynamic,
        outputFile: outputPath,
        status: null,
        ok: false,
        finalUrl: null,
      };

      try {
        console.log(`\n[${results.length + 1}/${routes.length}] Capturando: ${routeEntry.route}`);
        
        let response = await navigateWithRetry(page, url);

        // Se redirecionou para login e temos auth, tentar re-autenticar
        if (authReady && credentials && isLoginUrl(page.url())) {
            console.log(`  Sessao expirou. Tentando re-login...`);
            
            const reloginOk = await performApiLogin(
              context.request,
              routeEntry.route.startsWith("/admin") ? "/api/auth/admin-login" : "/api/auth/login",
              routeEntry.route.startsWith("/admin") ? AUTH_ADMIN_LOGIN_PATH : AUTH_LOGIN_PATH,
              credentials.email,
              credentials.password,
            ).catch(() => false) || await performLogin(
              page,
              routeEntry.route.startsWith("/admin") ? AUTH_ADMIN_LOGIN_PATH : AUTH_LOGIN_PATH,
              credentials.email,
              credentials.password,
            ).catch(() => false);

            if (reloginOk) {
              console.log(`  Re-login OK. Tentando capturar novamente...`);
              response = await navigateWithRetry(page, url);
            } else {
              console.log(`  Re-login falhou.`);
            }
        }

        result.status = response?.status() ?? null;
        result.finalUrl = page.url();
        const finalPath = result.finalUrl ? new URL(result.finalUrl).pathname : "";
        const redirectedToLogin = isLoginPath(finalPath);

        // Capturar MHTML via CDP
        const snapshot = await cdp.send("Page.captureSnapshot", { format: "mhtml" }) as { data: string };
        writeFileSync(outputPath, snapshot.data, "utf8");

        result.ok = !redirectedToLogin;
        if (redirectedToLogin) {
          result.error = "Redirecionado para login; captura autenticada nao concluiu.";
          warnCount++;
          console.log(`  WARN: Redirecionado para login`);
        } else {
          successCount++;
          console.log(`  OK: Capturado em ${filename} (${(snapshot.data.length / 1024).toFixed(1)}KB)`);
        }
      } catch (error) {
        result.error = error instanceof Error ? error.message : String(error);
        const fallback = buildFallbackMhtml(routeEntry.route, url, result.error);
        writeFileSync(outputPath, fallback, "utf8");
        warnCount++;
        console.log(`  ERRO: ${result.error}`);
      }

      results.push(result);
      
      // Pequena pausa entre capturas para nao sobrecarregar
      await sleep(500);
    }

    console.log(`\n=== RESUMO DA CAPTURA ===`);
    console.log(`Total: ${routes.length}`);
    console.log(`Sucesso: ${successCount}`);
    console.log(`Warnings: ${warnCount}`);
    console.log(`========================\n`);

    const manifestPath = path.join(OUT_DIR, "manifest.json");
    writeFileSync(
      manifestPath,
      JSON.stringify(
        {
          generatedAt: new Date().toISOString(),
          baseUrl: BASE_URL,
          outputDir: OUT_DIR,
          totalRoutes: results.length,
          okRoutes: results.filter((item) => item.ok).length,
          warnRoutes: results.filter((item) => !item.ok).length,
          authUsed: authReady,
          results,
        },
        null,
        2,
      ),
      "utf8",
    );

    console.log(`\n=== MHTMLs gerados em: ${OUT_DIR} ===`);
    console.log(`Manifesto: ${manifestPath}`);
    console.log(`\nPara analisar as paginas, use:`);
    console.log(`  Opencode na pasta do projeto e leia os arquivos .mhtml`);
    console.log(`\nPara ver apenas paginas autenticadas com sucesso:`);
    console.log(`  ls ${OUT_DIR}/*.mhtml | xargs -I {} sh -c 'grep -L "Redirecionado para login" {}'`);
  } finally {
    if (browser) {
      await browser.close();
    }
    stopChild(child);
  }
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
