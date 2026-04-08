const CAPTURE_STORAGE_KEY = "licitacheck_comprasgov_capture_v1";
const CAPTURE_MAX_AGE_MS = 30 * 60 * 1000;
const TARGET_ORIGIN = "https://cnetmobile.estaleiro.serpro.gov.br";
const TARGET_PATTERNS = [
  /\/comprasnet-fase-externa\/v1\/compras\/participacoes/i,
  /\/comprasnet-mensagem\/v2\/chat\//i,
  /\/comprasnet-fase-externa\/v1\/compras\/.+\/itens\/em-selecao-fornecedores/i
];

function isTargetRequest(url) {
  try {
    const parsed = new URL(url);
    if (parsed.origin !== TARGET_ORIGIN) {
      return false;
    }
    return TARGET_PATTERNS.some((pattern) => pattern.test(parsed.pathname));
  } catch {
    return false;
  }
}

function readHeader(headers, targetName) {
  const normalized = targetName.toLowerCase();
  for (const header of headers || []) {
    if ((header.name || "").toLowerCase() === normalized) {
      return String(header.value || "").trim();
    }
  }
  return "";
}

function storeCapture(details) {
  if (!isTargetRequest(details.url)) {
    return;
  }

  let parsed;
  try {
    parsed = new URL(details.url);
  } catch {
    return;
  }

  const captchaToken = parsed.searchParams.get("captcha");
  if (!captchaToken) {
    return;
  }

  const referer = readHeader(details.requestHeaders, "referer");
  const cookie = readHeader(details.requestHeaders, "cookie");
  const xVersionNumber = readHeader(details.requestHeaders, "x-version-number") || "6.0.1";
  const xDevicePlatform = readHeader(details.requestHeaders, "x-device-platform") || "web";

  const capture = {
    captchaToken,
    baseUrl: `${parsed.protocol}//${parsed.host}`,
    referer,
    xVersionNumber,
    xDevicePlatform,
    sourceUrl: details.url,
    capturedAt: new Date().toISOString()
  };
  if (cookie) {
    capture.cookie = cookie;
  }

  chrome.storage.local.set({
    [CAPTURE_STORAGE_KEY]: capture
  });
}

const comprasGovRequestFilter = {
  urls: ["https://cnetmobile.estaleiro.serpro.gov.br/*"]
};

try {
  chrome.webRequest.onBeforeSendHeaders.addListener(
    storeCapture,
    comprasGovRequestFilter,
    ["requestHeaders", "extraHeaders"]
  );
} catch {
  chrome.webRequest.onBeforeSendHeaders.addListener(
    storeCapture,
    comprasGovRequestFilter,
    ["requestHeaders"]
  );
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || typeof message !== "object") {
    return;
  }

  if (message.type === "LICITACHECK_COMPRASGOV_GET_CAPTURE") {
    chrome.storage.local.get([CAPTURE_STORAGE_KEY], (result) => {
      const capture = result[CAPTURE_STORAGE_KEY];
      if (!capture || typeof capture !== "object") {
        sendResponse({
          ok: false,
          error:
            "Nenhuma sessão do Compras.gov foi capturada ainda. Faça o login no Compras.gov primeiro."
        });
        return;
      }

      const capturedAtMs = new Date(String(capture.capturedAt || "")).getTime();
      const expired = Number.isFinite(capturedAtMs)
        ? Date.now() - capturedAtMs > CAPTURE_MAX_AGE_MS
        : true;

      if (expired) {
        sendResponse({
          ok: false,
          error: "A sessão capturada expirou. Refaça o login no Compras.gov e tente novamente."
        });
        return;
      }

      sendResponse({
        ok: true,
        capture
      });
    });
    return true;
  }

  if (message.type === "LICITACHECK_COMPRASGOV_CLEAR_CAPTURE") {
    chrome.storage.local.remove([CAPTURE_STORAGE_KEY], () => {
      sendResponse({ ok: true });
    });
    return true;
  }

  if (message.type === "LICITACHECK_COMPRASGOV_HEALTH") {
    sendResponse({ ok: true });
    return;
  }
});
