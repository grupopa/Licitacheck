"use client";

import type { Route } from "next";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { BellRing, Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import type { UserNotificationItem, UserNotificationListResult } from "@/types/notifications";

const notificationsUpdatedEvent = "licitacheck:notifications-updated";
const pollIntervalMs = 20_000;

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
  const [items, setItems] = useState<UserNotificationItem[]>([]);
  const [dismissedIds, setDismissedIds] = useState<string[]>([]);
  const [isOpening, setIsOpening] = useState(false);

  useEffect(() => {
    let active = true;

    const load = async () => {
      try {
        const response = await fetch("/api/notifications?page=1&pageSize=10", {
          method: "GET",
          cache: "no-store"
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
      void load();
    };

    window.addEventListener(notificationsUpdatedEvent, onNotificationsUpdated);

    return () => {
      active = false;
      window.clearInterval(interval);
      window.removeEventListener(notificationsUpdatedEvent, onNotificationsUpdated);
    };
  }, []);

  const activePopup = useMemo(
    () =>
      items.find((item) => isAnalysisReadyPopup(item) && !dismissedIds.includes(item.id)) ?? null,
    [dismissedIds, items]
  );

  async function markAsRead(notificationId: string) {
    await fetch(`/api/notifications/${notificationId}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        read: true
      })
    }).catch(() => undefined);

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
  }

  async function handleOpen(item: UserNotificationItem) {
    if (!item.linkUrl || isOpening) {
      return;
    }

    setIsOpening(true);
    await markAsRead(item.id);
    router.push(item.linkUrl as Route);
  }

  if (!activePopup) {
    return null;
  }

  return (
    <div className="fixed inset-0 z-[95] flex items-center justify-center bg-slate-950/45 p-4">
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-[#1E3A8A]/40 bg-white shadow-2xl">
        <div className="bg-gradient-to-r from-[#1D4ED8] via-[#2563EB] to-[#0EA5E9] px-5 py-4 text-white">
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
              onClick={() =>
                setDismissedIds((current) =>
                  current.includes(activePopup.id) ? current : [...current, activePopup.id]
                )
              }
            >
              Agora nao
            </Button>
            <Button type="button" onClick={() => void handleOpen(activePopup)} disabled={isOpening}>
              {isOpening ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              Ver analise
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
