const CACHE_VERSION = "v2";
const CACHE_NAME = `licitacheck-${CACHE_VERSION}`;

const CACHEABLE_DESTINATIONS = new Set(["style", "script", "worker", "image", "font"]);

self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all([
        self.clients.claim(),
        ...keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)),
      ]);
    })
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;

  const requestUrl = new URL(event.request.url);

  if (requestUrl.origin !== self.location.origin) return;
  if (event.request.mode === "navigate" || event.request.destination === "document") return;
  if (requestUrl.pathname.startsWith("/api/")) return;
  if (!CACHEABLE_DESTINATIONS.has(event.request.destination)) return;

  event.respondWith(
    caches.match(event.request).then((cached) => {
      const fetched = fetch(event.request)
        .then((response) => {
          if (response.ok) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => {
              cache.put(event.request, clone);
            });
          }
          return response;
        })
        .catch(() => cached || new Response("Offline"));

      return cached || fetched;
    })
  );
});
