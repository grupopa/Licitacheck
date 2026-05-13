"use client";

import type { Route } from "next";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Bell,
  BellRing,
  Check,
  CheckCheck,
  Loader2,
  RefreshCcw,
  X
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { UserNotificationItem, UserNotificationListResult } from "@/types/notifications";

type UnreadPayload = {
  unreadCount?: number;
};

const notificationsUpdatedEvent = "licitacheck:notifications-updated";
const unreadPollIntervalMs = 60_000;
const minimumUnreadFetchIntervalMs = 60_000;
const panelPageSize = 8;

function resolveTypeLabel(type: UserNotificationItem["type"]) {
  if (type === "ANALYSIS_CREATED") return "Análise criada";
  if (type === "ANALYSIS_UPDATED") return "Análise atualizada";
  if (type === "REPORT_READY") return "Relatório pronto";
  if (type === "RADAR_IMPORTED") return "Importação Radar";
  return "Sistema";
}

function normalizeGeneratedOpportunityPrefix(value: string) {
  return value.replace(/\bOportunidade\s+(?=\d)/gi, "Licitacao ");
}

function replaceOpportunityWord(value: string) {
  return value.replace(/\boportunidades\b/gi, "licitacoes").replace(/\boportunidade\b/gi, "licitacao");
}

function formatNotificationTitle(item: UserNotificationItem) {
  if (item.type === "RADAR_IMPORTED") {
    return "Importacao do Radar";
  }

  return replaceOpportunityWord(
    normalizeGeneratedOpportunityPrefix(item.title)
      .replace(/\bAnalise de oportunidade criada\b/i, "Analise criada")
      .replace(/\bRelatorio de oportunidade atualizado\b/i, "Relatorio atualizado")
      .replace(/\bOportunidade importada do Radar\b/i, "Importacao do Radar")
  );
}

function formatNotificationMessage(item: UserNotificationItem) {
  return replaceOpportunityWord(
    normalizeGeneratedOpportunityPrefix(item.message)
      .replace(/\banalise de oportunidade\b/gi, "analise")
      .replace(/\brelatorio de oportunidade\b/gi, "relatorio")
  );
}

export function NotificationsBellButton({ theme = "light" }: { theme?: "light" | "dark" }) {
  const router = useRouter();
  const pathname = usePathname();
  const rootRef = useRef<HTMLDivElement>(null);
  const openRef = useRef(false);
  const lastPanelFetchAtRef = useRef(0);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [initialLoaded, setInitialLoaded] = useState(false);
  const [open, setOpen] = useState(false);
  const [panelLoading, setPanelLoading] = useState(false);
  const [panelError, setPanelError] = useState<string | null>(null);
  const [panelPayload, setPanelPayload] = useState<UserNotificationListResult>({
    items: [],
    unreadCount: 0,
    total: 0,
    page: 1,
    pageSize: panelPageSize,
    hasMore: false
  });
  const [markingAll, setMarkingAll] = useState(false);
  const [markingId, setMarkingId] = useState<string | null>(null);
  const [openingId, setOpeningId] = useState<string | null>(null);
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

  const loadPanel = useCallback(async (options?: { force?: boolean }) => {
    if (!options?.force && Date.now() - lastPanelFetchAtRef.current < 20_000) {
      return;
    }

    setPanelLoading(true);
    setPanelError(null);

    try {
      const response = await fetch(`/api/notifications?page=1&pageSize=${panelPageSize}`, {
        method: "GET",
        cache: "no-store"
      });

      if (!response.ok) {
        const failedPayload = (await response.json().catch(() => null)) as { error?: string } | null;
        setPanelError(failedPayload?.error ?? "Falha ao carregar notificacoes.");
        return;
      }

      const payload = (await response.json()) as UserNotificationListResult;
      setPanelPayload(payload);
      lastPanelFetchAtRef.current = Date.now();
    } catch {
      setPanelError("Falha de comunicacao ao carregar notificacoes.");
    } finally {
      setPanelLoading(false);
    }
  }, []);

  useEffect(() => {
    openRef.current = open;
  }, [open]);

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
      void loadUnreadCount(true);
    };

    lastFetchAt = Date.now();
    void loadUnreadCount(false);
    const intervalId = window.setInterval(() => {
      loadWhenVisible();
    }, unreadPollIntervalMs);
    const onNotificationsUpdated = () => {
      loadWhenVisible({ force: true });
      if (openRef.current) {
        void loadPanel({ force: true });
      }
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
  }, [loadPanel, loadUnreadCount]);

  useEffect(() => {
    if (!open) {
      return;
    }

    void loadPanel();
  }, [loadPanel, open]);

  useEffect(() => {
    if (!open) {
      return;
    }

    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
      }
    };

    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);

    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  const unreadLabel =
    unreadCount === 0 ? "Tudo em dia" : unreadCount === 1 ? "1 nao lida" : `${unreadCount} nao lidas`;

  function applyReadState(notificationId: string, wasUnread: boolean) {
    setPanelPayload((current) => ({
      ...current,
      items: current.items.map((item) =>
        item.id === notificationId
          ? {
              ...item,
              readAt: item.readAt ?? new Date().toISOString()
            }
          : item
      ),
      unreadCount: Math.max(0, current.unreadCount - (wasUnread ? 1 : 0))
    }));
    setUnreadCount((current) => Math.max(0, current - (wasUnread ? 1 : 0)));
    lastPanelFetchAtRef.current = 0;
  }

  async function persistReadState(notificationId: string) {
    const response = await fetch(`/api/notifications/${notificationId}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        read: true
      })
    });

    if (!response.ok) {
      const failedPayload = (await response.json().catch(() => null)) as { error?: string } | null;
      setPanelError(failedPayload?.error ?? "Falha ao marcar notificacao.");
      return;
    }

    window.dispatchEvent(new Event(notificationsUpdatedEvent));
  }

  async function markAsRead(notificationId: string) {
    if (markingId || markingAll) {
      return;
    }

    const currentItem = panelPayload.items.find((item) => item.id === notificationId);
    const wasUnread = !currentItem?.readAt;
    setMarkingId(notificationId);
    setPanelError(null);
    applyReadState(notificationId, wasUnread);

    try {
      await persistReadState(notificationId);
    } catch {
      setPanelError("Falha de comunicacao ao marcar notificacao.");
    } finally {
      setMarkingId(null);
    }
  }

  async function markAllAsRead() {
    if (unreadCount === 0 || markingAll || markingId) {
      return;
    }

    setMarkingAll(true);
    setPanelError(null);

    try {
      const response = await fetch("/api/notifications/mark-all-read", {
        method: "POST"
      });

      if (!response.ok) {
        const failedPayload = (await response.json().catch(() => null)) as { error?: string } | null;
        setPanelError(failedPayload?.error ?? "Falha ao marcar notificacoes.");
        return;
      }

      const readAt = new Date().toISOString();
      setPanelPayload((current) => ({
        ...current,
        items: current.items.map((item) => ({
          ...item,
          readAt: item.readAt ?? readAt
        })),
        unreadCount: 0
      }));
      setUnreadCount(0);
      lastPanelFetchAtRef.current = 0;
      window.dispatchEvent(new Event(notificationsUpdatedEvent));
    } catch {
      setPanelError("Falha de comunicacao ao marcar notificacoes.");
    } finally {
      setMarkingAll(false);
    }
  }

  function openNotification(item: UserNotificationItem) {
    if (!item.linkUrl || openingId) {
      return;
    }

    setOpeningId(item.id);

    if (!item.readAt) {
      applyReadState(item.id, true);
      void persistReadState(item.id).catch(() => undefined);
    }

    setOpen(false);
    router.push(item.linkUrl as Route);
    setOpeningId(null);
  }

  return (
    <div ref={rootRef} className="relative">
      <Button
        type="button"
        variant="outline"
        size="sm"
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label="Notificações"
        title="Notificações"
        onClick={() => {
          setOpen((current) => !current);
        }}
        className={cn(
          "relative h-10 rounded-[16px] px-3 shadow-none",
          isDark ? "border-[#2B3A55] bg-[#0F172A] text-[#E2E8F0] hover:bg-[#111C31]" : null
        )}
      >
        {loading && !initialLoaded ? <Loader2 className="h-4 w-4 animate-spin" /> : <Bell className="h-4 w-4" />}
        <span className="hidden sm:inline">Notificações</span>
        {unreadCount > 0 ? (
          <span className="absolute -right-1 -top-1 inline-flex min-w-[20px] items-center justify-center rounded-full bg-primary px-1.5 py-0.5 text-[11px] font-semibold text-primary-foreground">
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        ) : null}
      </Button>

      {open ? (
        <div
          role="dialog"
          aria-label="Notificações"
          className={cn(
            "fixed right-3 top-[72px] z-[110] w-[calc(100vw-1.5rem)] max-w-[420px] overflow-hidden rounded-[16px] border bg-card text-card-foreground shadow-2xl",
            "sm:absolute sm:right-0 sm:top-[calc(100%+0.5rem)] sm:w-[420px]",
            isDark ? "border-[#263852] bg-[#071321] shadow-black/40" : "border-border"
          )}
        >
          <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3 dark:border-[#263852]">
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                Central rápida
              </p>
              <div className="mt-1 flex items-center gap-2">
                <h2 className="text-sm font-semibold text-foreground">Notificações</h2>
                <span className="rounded-full border border-border px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">
                  {unreadLabel}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-1">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-8 w-8"
                title="Atualizar"
                onClick={() => void loadPanel({ force: true })}
                disabled={panelLoading || markingAll || markingId !== null}
              >
                {panelLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <RefreshCcw className="h-4 w-4" />
                )}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-8 w-8"
                title="Fechar"
                onClick={() => setOpen(false)}
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
          </div>

          {panelError ? (
            <div className="border-b border-destructive/20 bg-destructive/10 px-4 py-2 text-xs font-medium text-destructive">
              {panelError}
            </div>
          ) : null}

          <div className="max-h-[62vh] overflow-y-auto p-2">
            {panelLoading && panelPayload.items.length === 0 ? (
              <div className="flex min-h-[220px] items-center justify-center text-sm text-muted-foreground">
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Carregando notificacoes
              </div>
            ) : panelPayload.items.length === 0 ? (
              <div className="flex min-h-[220px] items-center justify-center px-6 text-center">
                <div>
                  <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full border border-border bg-muted/60">
                    <BellRing className="h-5 w-5 text-muted-foreground" />
                  </div>
                  <h3 className="mt-3 text-sm font-semibold text-foreground">Nenhuma notificacao</h3>
                  <p className="mt-1 text-xs text-muted-foreground">Tudo limpo por aqui.</p>
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                {panelPayload.items.map((item) => (
                  <div
                    key={item.id}
                    className={cn(
                      "rounded-xl border p-3 transition-colors",
                      item.readAt
                        ? "border-border bg-background/70"
                        : "border-primary/25 bg-primary/10"
                    )}
                  >
                    <div className="flex items-start gap-3">
                      <span
                        className={cn(
                          "mt-1.5 h-2 w-2 shrink-0 rounded-full",
                          item.readAt ? "bg-muted-foreground/60" : "bg-primary"
                        )}
                      />
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <h3 className="text-sm font-semibold leading-snug text-foreground">
                            {formatNotificationTitle(item)}
                          </h3>
                          <span className="rounded-md bg-background px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                            {resolveTypeLabel(item.type)}
                          </span>
                        </div>
                        <p className="line-clamp-2 text-xs leading-relaxed text-muted-foreground">
                          {formatNotificationMessage(item)}
                        </p>
                        <p className="text-[11px] text-muted-foreground">{formatDateTime(item.createdAt)}</p>

                        <div className="flex flex-wrap gap-2 pt-1">
                          {item.linkUrl ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="h-8 px-2.5"
                              onClick={() => void openNotification(item)}
                              disabled={openingId !== null || markingAll || markingId !== null}
                            >
                              {openingId === item.id ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : null}
                              Abrir
                            </Button>
                          ) : null}

                          {!item.readAt ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              className="h-8 px-2.5"
                              onClick={() => void markAsRead(item.id)}
                              disabled={markingId !== null || markingAll || panelLoading}
                            >
                              {markingId === item.id ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Check className="h-3.5 w-3.5" />
                              )}
                              Marcar lida
                            </Button>
                          ) : null}
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex items-center justify-between gap-3 border-t border-border px-4 py-3 dark:border-[#263852]">
            <p className="text-xs text-muted-foreground">
              {panelPayload.hasMore ? "Mostrando as mais recentes" : "Atualizado agora"}
            </p>
            <Button
              type="button"
              size="sm"
              className="h-8 gap-1.5 px-3"
              onClick={() => void markAllAsRead()}
              disabled={unreadCount === 0 || panelLoading || markingAll || markingId !== null}
            >
              {markingAll ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <CheckCheck className="h-3.5 w-3.5" />
              )}
              Marcar todas
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
