/**
 * Service Worker do LicitaCheck (v4).
 *
 * Mudanças vs v2:
 * - Guard de scheme em todas as estratégias (Cache API rejeita non-http(s)).
 * - Cache.put envolto em try/catch pra absorver erros sem derrubar o handler.
 * - Cache name novo força substituição do cache bugado.
 *
 * O número de versão fica no nome do cache E também neste comentário
 * pra facilitar inspeção em produção.
 */

const SW_VERSION = "v4";
const CACHE_NAME = `licitacheck-${SW_VERSION}`;
const STATIC_ASSETS = [
  "/",
  "/manifest.json",
  "/icons/icon-192x192.png",
  "/icons/icon-512x512.png"
];

function isCacheableScheme(request) {
  try {
    return /^https?:$/.test(new URL(request.url).protocol);
  } catch {
    return false;
  }
}

// Install event - cache static assets
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(STATIC_ASSETS)).catch(() => {})
  );
  self.skipWaiting();
});

// Activate event - cleanup old caches
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((cacheNames) =>
        Promise.all(
          cacheNames
            .filter((name) => name !== CACHE_NAME && name.startsWith("licitacheck-"))
            .map((name) => caches.delete(name))
        )
      )
      .then(() => self.clients.claim())
  );
});

// Allow page to trigger skipWaiting for instant activation.
self.addEventListener("message", (event) => {
  if (event?.data?.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

// Fetch event - caching strategies
self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  // Schemes não-http(s) (chrome-extension://, data:, blob:) passam direto.
  if (!isCacheableScheme(request)) {
    event.respondWith(
      fetch(request).catch(
        () => new Response(JSON.stringify({ error: "Offline" }), { status: 503 })
      )
    );
    return;
  }

  const url = new URL(request.url);

  // API: Network First
  if (url.pathname.startsWith("/api/")) {
    event.respondWith(networkFirst(request));
    return;
  }

  // Static assets: Cache First
  if (
    url.pathname.match(/\.(js|css|png|jpg|jpeg|gif|svg|woff|woff2)$/) ||
    url.pathname.startsWith("/_next/static/")
  ) {
    event.respondWith(cacheFirst(request));
    return;
  }

  // Navigation: Network First com fallback
  if (request.mode === "navigate") {
    event.respondWith(networkFirstWithFallback(request));
    return;
  }

  // Default: Network First
  event.respondWith(networkFirst(request));
});

async function safeCachePut(request, response) {
  try {
    const cache = await caches.open(CACHE_NAME);
    await cache.put(request, response);
  } catch {
    // Cache.put throws em scheme inválido e em resposta opaca cross-origin.
    // Falha de cache nunca deve derrubar a resposta.
  }
}

async function cacheFirst(request) {
  const cached = await caches.match(request);
  if (cached) return cached;

  let response;
  try {
    response = await fetch(request);
  } catch {
    return new Response("Offline", { status: 503 });
  }

  if (response?.ok) {
    await safeCachePut(request, response.clone());
  }
  return response;
}

async function networkFirst(request) {
  let response;
  try {
    response = await fetch(request);
  } catch {
    const cached = await caches.match(request);
    if (cached) return cached;
    return new Response(JSON.stringify({ error: "Offline" }), {
      status: 503,
      headers: { "Content-Type": "application/json" }
    });
  }

  if (response?.ok) {
    await safeCachePut(request, response.clone());
  }
  return response;
}

async function networkFirstWithFallback(request) {
  let response;
  try {
    response = await fetch(request);
  } catch {
    const cached = await caches.match(request);
    if (cached) return cached;
    const offline = await caches.match("/");
    if (offline) return offline;
    return new Response("Offline", { status: 503 });
  }

  if (response?.ok) {
    await safeCachePut(request, response.clone());
  }
  return response;
}

// Push notifications
self.addEventListener("push", (event) => {
  if (!event.data) return;
  const data = event.data.json();
  const options = {
    body: data.body || "Nova notificação do LicitaCheck",
    icon: "/icons/icon-192x192.png",
    badge: "/icons/badge-72x72.png",
    vibrate: [100, 50, 100],
    data: { url: data.url || "/", dateOfArrival: Date.now() },
    actions: [
      { action: "open", title: "Abrir" },
      { action: "dismiss", title: "Dispensar" }
    ]
  };
  event.waitUntil(self.registration.showNotification(data.title || "LicitaCheck", options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  if (event.action === "dismiss") return;
  const urlToOpen = event.notification.data?.url || "/";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if (client.url.includes(self.location.origin) && "focus" in client) {
          client.navigate(urlToOpen);
          return client.focus();
        }
      }
      if (self.clients.openWindow) return self.clients.openWindow(urlToOpen);
    })
  );
});
