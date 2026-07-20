"use client";

import { useEffect } from "react";

const SW_VERSION_TAG = "v4-2026-07-20";

export function ServiceWorkerRegister() {
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!("serviceWorker" in navigator)) return;

    if (process.env.NODE_ENV !== "production") {
      // In dev, stale SW caches can break Turbopack chunk loading.
      navigator.serviceWorker
        .getRegistrations()
        .then((registrations) => Promise.all(registrations.map((registration) => registration.unregister())))
        .catch(() => {});

      if ("caches" in window) {
        caches
          .keys()
          .then((keys) => Promise.all(keys.map((key) => caches.delete(key))))
          .catch(() => {});
      }

      return;
    }

    // Limpar caches legados que ainda respondem no browser (defesa em profundidade).
    if ("caches" in window) {
      void (async () => {
        try {
          const names = await caches.keys();
          await Promise.all(
            names
              .filter((name) => name.startsWith("licitacheck-"))
              .map((name) => caches.delete(name))
          );
        } catch {
          // ignore
        }
      })();
    }

    // Unregister ALL service workers antes do novo registro garantir troca atômica.
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker
        .getRegistrations()
        .then((regs) => Promise.all(regs.map((reg) => reg.unregister())))
        .then(() => {
          // Re-registra só depois do unregister propagar.
          return navigator.serviceWorker.register(`/sw.js?v=${SW_VERSION_TAG}`, {
            updateViaCache: "none"
          });
        })
        .then((registration) => {
          if (registration.waiting) {
            registration.waiting.postMessage({ type: "SKIP_WAITING" });
          }
          return registration.update();
        })
        .catch(() => {
          // Fallback se unregister falhou: registra direto.
          return navigator.serviceWorker
            .register(`/sw.js?v=${SW_VERSION_TAG}`, { updateViaCache: "none" })
            .catch(() => {});
        });
    }
  }, []);

  return null;
}
