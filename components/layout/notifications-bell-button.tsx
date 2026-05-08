"use client";

import type { Route } from "next";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Bell, Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type UnreadPayload = {
  unreadCount?: number;
};
const notificationsUpdatedEvent = "licitacheck:notifications-updated";
const unreadPollIntervalMs = 60_000;
const minimumUnreadFetchIntervalMs = 60_000;

export function NotificationsBellButton({ theme = "light" }: { theme?: "light" | "dark" }) {
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [initialLoaded, setInitialLoaded] = useState(false);
  const isDark = theme === "dark";

  const loadUnreadCount = useCallback(async (isBackground = false) => {
    if (!isBackground) setLoading(true);

    try {
      const response = await fetch("/api/notifications/unread", {
        method: "GET",
        cache: "no-store"
      });

      if (!response.ok) {
        setUnreadCount(0);
        return;
      }

      const payload = (await response.json()) as UnreadPayload;
      setUnreadCount(
        Number.isFinite(Number(payload.unreadCount)) ? Math.max(0, Number(payload.unreadCount)) : 0
      );
    } catch {
      setUnreadCount(0);
    } finally {
      if (!isBackground) {
        setLoading(false);
        setInitialLoaded(true);
      }
    }
  }, []);

  useEffect(() => {
    let lastFetchAt = 0;
    const loadWhenVisible = (options?: { force?: boolean }) => {
      if (document.visibilityState === "hidden") {
        return;
      }

      if (!options?.force && Date.now() - lastFetchAt < minimumUnreadFetchIntervalMs) {
        return;
      }

      lastFetchAt = Date.now();
      void loadUnreadCount(true); // background poll — não mostra spinner
    };

    lastFetchAt = Date.now();
    void loadUnreadCount(false); // carga inicial — mostra spinner
    const intervalId = window.setInterval(() => {
      loadWhenVisible();
    }, unreadPollIntervalMs);
    const onNotificationsUpdated = () => {
      loadWhenVisible({ force: true });
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        loadWhenVisible();
      }
    };

    window.addEventListener(notificationsUpdatedEvent, onNotificationsUpdated);
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener(notificationsUpdatedEvent, onNotificationsUpdated);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [loadUnreadCount]);

  return (
    <Button
      asChild
      variant="outline"
      size="sm"
      className={cn(
        "relative h-10 rounded-[16px] px-3 shadow-none",
        isDark ? "border-[#2B3A55] bg-[#0F172A] text-[#E2E8F0] hover:bg-[#111C31]" : null
      )}
    >
      <Link href={"/notifications" as Route} className="gap-2">
        {loading && !initialLoaded ? <Loader2 className="h-4 w-4 animate-spin" /> : <Bell className="h-4 w-4" />}
        Notificações
        {unreadCount > 0 ? (
          <span className="absolute -right-1 -top-1 inline-flex min-w-[20px] items-center justify-center rounded-full bg-primary px-1.5 py-0.5 text-[11px] font-semibold text-primary-foreground">
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        ) : null}
      </Link>
    </Button>
  );
}
