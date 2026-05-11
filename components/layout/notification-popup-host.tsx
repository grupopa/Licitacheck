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
    <div className="fixed bottom-4 right-4 z-[95] w-[calc(100vw-2rem)] max-w-md print:hidden">
      <div className="overflow-hidden rounded-2xl border border-[#1E3A8A]/40 bg-white shadow-2xl">
        <div className="bg-[#1D4ED8] px-5 py-4 text-white">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-white/80">
            Analise concluida
          </p>
          <h3 className="mt-1 text-lg font-semibold">{activePopup.title}</h3>
        </div>

        <div className="space-y-4 p-5">
          <div className="rounded-xl border border-[#DBEAFE] bg-[#EFF6FF] px-4 py-3 text-sm text-[#1E3A8A]">
            <div className="flex items-start gap-2">
              <BellRing className="mt-0.5 h-4 w-4 shrink-0" />
              <p>{activePopup.message}</p>
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => dismissReadyPopupBatch(activePopup.id)}
            >
              Agora nao
            </Button>
            <Button type="button" onClick={() => void handleOpen(activePopup)} disabled={isOpening}>
              {isOpening ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              Ver relatório
            </Button>
          </div>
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
