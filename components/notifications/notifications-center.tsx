"use client";

import { useCallback, useEffect, useState } from "react";
import { BellRing, CheckCheck, Loader2, RefreshCcw } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  SectionCard,
  WorkspaceHeader,
  WorkspacePage
} from "@/components/workspace/ops-components";
import { formatDateTime } from "@/lib/format";
import type { UserNotificationItem, UserNotificationListResult } from "@/types/notifications";

const pageSize = 20;
const notificationsUpdatedEvent = "licitacheck:notifications-updated";
const notificationsCacheTtlMs = 30_000;
const notificationsPayloadCache = new Map<
  number,
  {
    fetchedAt: number;
    payload: UserNotificationListResult;
  }
>();

function resolveTypeLabel(type: UserNotificationItem["type"]) {
  if (type === "ANALYSIS_CREATED") return "Analise criada";
  if (type === "ANALYSIS_UPDATED") return "Análise atualizada";
  if (type === "REPORT_READY") return "Relatório pronto";
  if (type === "RADAR_IMPORTED") return "Importação Radar";
  return "Sistema";
}

function normalizeGeneratedOpportunityPrefix(value: string) {
  return value.replace(/\bOportunidade\s+(?=\d)/gi, "Licitação ");
}

function replaceOpportunityWord(value: string) {
  return value.replace(/\boportunidades\b/gi, "licitações").replace(/\boportunidade\b/gi, "licitação");
}

function formatNotificationTitle(item: UserNotificationItem) {
  if (item.type === "RADAR_IMPORTED") {
    return "Importação do Radar";
  }

  return replaceOpportunityWord(
    normalizeGeneratedOpportunityPrefix(item.title)
      .replace(/\bAnalise de oportunidade criada\b/i, "Análise criada")
      .replace(/\bRelatorio de oportunidade atualizado\b/i, "Relatório atualizado")
      .replace(/\bOportunidade importada do Radar\b/i, "Importação do Radar")
  );
}

function formatNotificationMessage(item: UserNotificationItem) {
  return replaceOpportunityWord(
    normalizeGeneratedOpportunityPrefix(item.message)
      .replace(/\banalise de oportunidade\b/gi, "analise")
      .replace(/\brelatorio de oportunidade\b/gi, "relatorio")
  );
}

export function NotificationsCenter() {
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [payload, setPayload] = useState<UserNotificationListResult>({
    items: [],
    unreadCount: 0,
    total: 0,
    page: 1,
    pageSize
  });
  const [markingAll, setMarkingAll] = useState(false);
  const [markingId, setMarkingId] = useState<string | null>(null);

  const load = useCallback(async (nextPage: number, options?: { force?: boolean }) => {
    const cached = notificationsPayloadCache.get(nextPage);
    if (!options?.force && cached && Date.now() - cached.fetchedAt < notificationsCacheTtlMs) {
      setPayload(cached.payload);
      setPage(cached.payload.page);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const response = await fetch(`/api/notifications?page=${nextPage}&pageSize=${pageSize}`, {
        method: "GET"
      });

      if (!response.ok) {
        const failedPayload = (await response.json().catch(() => null)) as { error?: string } | null;
        setError(failedPayload?.error ?? "Falha ao carregar notificações.");
        return;
      }

      const nextPayload = (await response.json()) as UserNotificationListResult;
      notificationsPayloadCache.set(nextPayload.page, {
        fetchedAt: Date.now(),
        payload: nextPayload
      });
      setPayload(nextPayload);
      setPage(nextPayload.page);
    } catch {
      setError("Falha de comunicação ao carregar notificações.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(1);
  }, [load]);

  async function markAsRead(notificationId: string) {
    setMarkingId(notificationId);
    setError(null);

    try {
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
        setError(failedPayload?.error ?? "Falha ao marcar notificação.");
        return;
      }

      notificationsPayloadCache.clear();
      await load(page, { force: true });
      window.dispatchEvent(new Event(notificationsUpdatedEvent));
    } catch {
      setError("Falha de comunicação ao marcar notificação.");
    } finally {
      setMarkingId(null);
    }
  }

  async function markAllAsRead() {
    setMarkingAll(true);
    setError(null);

    try {
      const response = await fetch("/api/notifications/mark-all-read", {
        method: "POST"
      });

      if (!response.ok) {
        const failedPayload = (await response.json().catch(() => null)) as { error?: string } | null;
        setError(failedPayload?.error ?? "Falha ao marcar notificações.");
        return;
      }

      notificationsPayloadCache.clear();
      await load(page, { force: true });
      window.dispatchEvent(new Event(notificationsUpdatedEvent));
    } catch {
      setError("Falha de comunicação ao marcar notificações.");
    } finally {
      setMarkingAll(false);
    }
  }

  return (
    <WorkspacePage>
        <WorkspaceHeader
          eyebrow="Central"
          title="Notificações"
          description={
            payload.hasMore
              ? `${payload.unreadCount} nao lida(s) nesta pagina. Ha mais notificacoes.`
              : `${payload.unreadCount} nao lida(s) nesta pagina.`
          }
          actions={
            <>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="gap-2"
              onClick={() => void load(page, { force: true })}
              disabled={loading || markingAll || markingId !== null}
            >
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <RefreshCcw className="h-4 w-4" />
              )}
              Atualizar
            </Button>

            <Button
              type="button"
              size="sm"
              className="gap-2 bg-success hover:bg-success/90"
              onClick={() => void markAllAsRead()}
              disabled={payload.unreadCount === 0 || loading || markingAll || markingId !== null}
            >
              {markingAll ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <CheckCheck className="h-4 w-4" />
              )}
              Marcar todas como lidas
            </Button>
            </>
          }
        />

        {error ? (
          <div className="rounded-xl border border-destructive/20 bg-destructive/5 px-4 py-3 text-sm text-destructive">
            {error}
          </div>
        ) : null}

        <SectionCard title="Feed de notificações" subtitle="Eventos importantes da operação e do Radar.">
          {payload.items.length === 0 ? (
          <div className="flex min-h-[360px] items-center justify-center rounded-2xl border border-dashed border-border bg-muted/45">
            <div className="text-center">
              <div className="icon-tile mx-auto h-12 w-12">
                <BellRing className="h-6 w-6" />
              </div>
              <h3 className="mt-4 text-lg font-semibold text-foreground">Nenhuma notificacao</h3>
              <p className="mt-2 text-sm text-muted-foreground">Voce nao tem notificacoes no momento</p>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {payload.items.map((item) => (
              <div
                key={item.id}
                className={`rounded-xl border p-4 transition-colors ${
                  item.readAt
                    ? "border-border bg-card"
                    : "border-primary/25 bg-primary/10"
                }`}
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex items-center gap-2">
                      <span
                        className={`inline-flex h-2 w-2 rounded-full ${
                          item.readAt ? "bg-muted-foreground" : "bg-primary"
                        }`}
                      />
                      <h4 className="font-semibold text-foreground">
                        {formatNotificationTitle(item)}
                      </h4>
                      <span className="rounded-md bg-card px-2 py-0.5 text-xs font-medium text-primary">
                        {resolveTypeLabel(item.type)}
                      </span>
                    </div>
                    <p className="text-sm leading-relaxed text-muted-foreground">
                      {formatNotificationMessage(item)}
                    </p>
                    <p className="text-xs text-muted-foreground">{formatDateTime(item.createdAt)}</p>
                  </div>

                  <div className="flex shrink-0 gap-2">
                    {item.linkUrl ? (
                      <Button asChild variant="outline" size="sm">
                        <a href={item.linkUrl}>Abrir</a>
                      </Button>
                    ) : null}

                    {!item.readAt ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => void markAsRead(item.id)}
                        disabled={markingId !== null || markingAll || loading}
                      >
                        {markingId === item.id ? (
                          <span className="inline-flex items-center gap-1.5">
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            Salvando
                          </span>
                        ) : (
                          "Marcar como lida"
                        )}
                      </Button>
                    ) : null}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {page > 1 || payload.hasMore ? (
          <div className="mt-4 flex items-center justify-between rounded-xl border border-border bg-card px-6 py-4">
            <p className="text-sm text-muted-foreground">
              Pagina {page}
            </p>
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void load(page - 1)}
                disabled={page <= 1 || loading}
              >
                Anterior
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void load(page + 1)}
                disabled={!payload.hasMore || loading}
              >
                Proxima
              </Button>
            </div>
          </div>
        ) : null}
        </SectionCard>
    </WorkspacePage>
  );
}
