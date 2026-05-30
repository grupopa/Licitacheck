"use client";

import type { Route } from "next";
import { useCallback, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { BellRing, Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import type { UserNotificationItem, UserNotificationListResult } from "@/types/notifications";

const notificationsUpdatedEvent = "licitacheck:notifications-updated";
const pollIntervalMs = 60_000;
const minimumFetchIntervalMs = 60_000;
const dismissedPopupStorageKey = "licitacheck:dismissed-notification-popups";

function isAnalysisReadyPopup(item: UserNotificationItem) {
  if (item.readAt) {
    return false;
  }

  if (!item.linkUrl) {
    return false;
  }

  const popup = item.metadata?.popup;
  if (popup === "analysis-ready") {
    return true;
  }

  return item.type === "ANALYSIS_UPDATED" || item.type === "REPORT_READY";
}

export function NotificationPopupHost() {
  const router = useRouter();
  const pathname = usePathname();
  const [items, setItems] = useState<UserNotificationItem[]>([]);
  const [dismissedIds, setDismissedIds] = useState<string[]>(() => readDismissedPopupIds());
  const [isOpening, setIsOpening] = useState(false);

  useEffect(() => {
    let active = true;
    let lastFetchAt = 0;

    const load = async (options?: { force?: boolean }) => {
      if (document.visibilityState === "hidden") {
        return;
      }

      if (!options?.force && Date.now() - lastFetchAt < minimumFetchIntervalMs) {
        return;
      }

      lastFetchAt = Date.now();

      try {
        const response = await fetch("/api/notifications?page=1&pageSize=10", {
          method: "GET"
        });
        if (!response.ok || !active) {
          return;
        }

        const payload = (await response.json()) as UserNotificationListResult;
        if (!active) {
          return;
        }

        setItems(payload.items);
      } catch {
        // Ignore polling failures and keep the app usable.
      }
    };

    void load();
    const interval = window.setInterval(() => {
      void load();
    }, pollIntervalMs);

    const onNotificationsUpdated = () => {
      void load({ force: true });
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        void load();
      }
    };

    window.addEventListener(notificationsUpdatedEvent, onNotificationsUpdated);
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      active = false;
      window.clearInterval(interval);
      window.removeEventListener(notificationsUpdatedEvent, onNotificationsUpdated);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, []);

  const activePopup = useMemo(
    () =>
      items.find((item) => isAnalysisReadyPopup(item) && !dismissedIds.includes(item.id)) ?? null,
    [dismissedIds, items]
  );

  const markAsRead = useCallback((notificationId: string) => {
    setItems((current) =>
      current.map((item) =>
        item.id === notificationId
          ? {
              ...item,
              readAt: new Date().toISOString()
            }
          : item
      )
    );

    void fetch(`/api/notifications/${notificationId}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        read: true
      })
    })
      .catch(() => undefined)
      .then(() => {
        window.dispatchEvent(new Event(notificationsUpdatedEvent));
      });
  }, []);

  const dismissReadyPopupBatch = useCallback((notificationId: string) => {
    setDismissedIds((current) => {
      const popupIds = items.filter(isAnalysisReadyPopup).map((item) => item.id);
      const next = Array.from(new Set([...current, notificationId, ...popupIds])).slice(-80);
      window.localStorage.setItem(dismissedPopupStorageKey, JSON.stringify(next));
      return next;
    });
  }, [items]);

  useEffect(() => {
    const currentPath = normalizeNotificationPath(pathname);
    if (!currentPath) {
      return;
    }

    const alreadyOpenedNotification = items.find((item) => {
      if (!isAnalysisReadyPopup(item)) {
        return false;
      }

      const linkPath = normalizeNotificationPath(item.linkUrl);
      return linkPath ? currentPath === linkPath || currentPath.startsWith(`${linkPath}/`) : false;
    });

    if (!alreadyOpenedNotification) {
      return;
    }

    const notificationId = alreadyOpenedNotification.id;
    void fetch(`/api/notifications/${notificationId}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        read: true
      })
    })
      .catch(() => undefined)
      .then(() => {
        setItems((current) =>
          current.map((item) =>
            item.id === notificationId
              ? {
                  ...item,
                  readAt: new Date().toISOString()
                }
              : item
          )
        );
        window.dispatchEvent(new Event(notificationsUpdatedEvent));
      });
  }, [items, pathname]);

  useEffect(() => {
    if (!activePopup?.linkUrl) {
      return;
    }

    router.prefetch(activePopup.linkUrl as Route);
  }, [activePopup?.linkUrl, router]);

  function handleOpen(item: UserNotificationItem) {
    if (!item.linkUrl || isOpening) {
      return;
    }

    setIsOpening(true);
    dismissReadyPopupBatch(item.id);
    markAsRead(item.id);
    router.push(item.linkUrl as Route);
    window.setTimeout(() => setIsOpening(false), 1000);
  }

  if (!activePopup) {
    return null;
  }

  return (
    <div className="fixed bottom-4 right-4 z-[95] w-[calc(100vw-2rem)] max-w-sm print:hidden">
      <div className="overflow-hidden rounded-2xl border border-[#1E3A8A]/30 bg-white shadow-2xl">
        <div className="flex items-start gap-3 p-4">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 dark:bg-blue-950/30">
            <BellRing className="h-4 w-4 text-blue-600 dark:text-blue-400" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
              Análise concluída
            </p>
            <p className="mt-0.5 text-sm font-semibold text-foreground">
              Relatório AI Lab pronto
            </p>
            <p className="mt-1 text-xs leading-5 text-muted-foreground">
              A análise completa do edital está disponível para consulta.
            </p>
          </div>
          <button
            type="button"
            aria-label="Fechar"
            className="shrink-0 rounded-lg p-1 text-[#94A3B8] hover:bg-[#F1F5F9] hover:text-[#334155]"
            onClick={() => dismissReadyPopupBatch(activePopup.id)}
          >
            ×
          </button>
        </div>

        <div className="flex gap-2 border-t border-[#F1F5F9] px-4 py-3">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="flex-1"
            onClick={() => dismissReadyPopupBatch(activePopup.id)}
          >
            Agora não
          </Button>
          <Button
            type="button"
            size="sm"
            className="flex-1"
            onClick={() => void handleOpen(activePopup)}
            disabled={isOpening}
          >
            {isOpening ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : null}
            Ver relatório
          </Button>
        </div>
      </div>
    </div>
  );
}

function normalizeNotificationPath(value: string | null | undefined) {
  if (!value) {
    return null;
  }

  try {
    const url = value.startsWith("http") ? new URL(value) : new URL(value, "https://app.local");
    const pathname = url.pathname.replace(/\/+$/, "");
    return pathname || "/";
  } catch {
    const pathname = value.split("?")[0]?.replace(/\/+$/, "");
    return pathname || null;
  }
}

function readDismissedPopupIds() {
  if (typeof window === "undefined") {
    return [];
  }

  const stored = window.localStorage.getItem(dismissedPopupStorageKey);
  if (!stored) {
    return [];
  }

  try {
    const parsed = JSON.parse(stored);
    return Array.isArray(parsed)
      ? parsed.filter((value): value is string => typeof value === "string")
      : [];
  } catch {
    window.localStorage.removeItem(dismissedPopupStorageKey);
    return [];
  }
}
