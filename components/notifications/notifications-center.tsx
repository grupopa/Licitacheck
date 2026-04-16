"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { BellRing, CheckCheck, Loader2, RefreshCcw } from "lucide-react";

import { Button } from "@/components/ui/button";
import { formatDateTime } from "@/lib/format";
import type { UserNotificationItem, UserNotificationListResult } from "@/types/notifications";

const pageSize = 20;
const notificationsUpdatedEvent = "licitacheck:notifications-updated";

function resolveTypeLabel(type: UserNotificationItem["type"]) {
  if (type === "ANALYSIS_CREATED") return "Analise criada";
  if (type === "ANALYSIS_UPDATED") return "Analise atualizada";
  if (type === "REPORT_READY") return "Relatorio pronto";
  if (type === "RADAR_IMPORTED") return "Importacao Radar";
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

  const pageCount = useMemo(
    () => Math.max(1, Math.ceil(payload.total / payload.pageSize)),
    [payload.pageSize, payload.total]
  );

  const load = useCallback(async (nextPage: number) => {
    setLoading(true);
    setError(null);

    try {
      const response = await fetch(`/api/notifications?page=${nextPage}&pageSize=${pageSize}`, {
        method: "GET",
        cache: "no-store"
      });

      if (!response.ok) {
        const failedPayload = (await response.json().catch(() => null)) as { error?: string } | null;
        setError(failedPayload?.error ?? "Falha ao carregar notificacoes.");
        return;
      }

      const nextPayload = (await response.json()) as UserNotificationListResult;
      setPayload(nextPayload);
      setPage(nextPayload.page);
    } catch {
      setError("Falha de comunicacao ao carregar notificacoes.");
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
        setError(failedPayload?.error ?? "Falha ao marcar notificacao.");
        return;
      }

      await load(page);
      window.dispatchEvent(new Event(notificationsUpdatedEvent));
    } catch {
      setError("Falha de comunicacao ao marcar notificacao.");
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
        setError(failedPayload?.error ?? "Falha ao marcar notificacoes.");
        return;
      }

      await load(page);
      window.dispatchEvent(new Event(notificationsUpdatedEvent));
    } catch {
      setError("Falha de comunicacao ao marcar notificacoes.");
    } finally {
      setMarkingAll(false);
    }
  }

  return (
    <div className="p-6 lg:p-8">
      <div className="mx-auto max-w-7xl space-y-6">
        <div className="flex items-end justify-between">
          <div>
            <h2 className="text-2xl font-semibold text-[#0B0F1A] dark:text-[#E2E8F0]">Notificacoes</h2>
            <p className="mt-1 text-sm text-[#475467] dark:text-[#94A3B8]">
              {payload.unreadCount} nao lida(s) de {payload.total} notificacao(oes)
            </p>
          </div>

          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="gap-2"
              onClick={() => void load(page)}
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
              className="gap-2 bg-[#22C55E] hover:bg-[#16A34A]"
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
          </div>
        </div>

        {error ? (
          <div className="rounded-xl border border-[#FEE2E2] bg-[#FEF2F2] px-4 py-3 text-sm text-[#DC2626] dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-200">
            {error}
          </div>
        ) : null}

        {payload.items.length === 0 ? (
          <div className="flex min-h-[400px] items-center justify-center rounded-xl border border-[#E5E7EB] bg-white dark:border-[#1E2A44] dark:bg-[#0F172A]">
            <div className="text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-lg bg-[#EFF6FF] dark:bg-[#111C31]">
                <BellRing className="h-6 w-6 text-[#2563EB]" />
              </div>
              <h3 className="mt-4 text-lg font-semibold text-[#0B0F1A] dark:text-[#E2E8F0]">Nenhuma notificacao</h3>
              <p className="mt-2 text-sm text-[#475467] dark:text-[#94A3B8]">Voce nao tem notificacoes no momento</p>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {payload.items.map((item) => (
              <div
                key={item.id}
                className={`rounded-xl border p-4 transition-colors ${
                  item.readAt
                    ? "border-[#E5E7EB] bg-white dark:border-[#1E2A44] dark:bg-[#0F172A]"
                    : "border-[#DBEAFE] bg-[#EFF6FF] dark:border-[#1D4ED8]/40 dark:bg-[#1D4ED8]/15"
                }`}
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex items-center gap-2">
                      <span
                        className={`inline-flex h-2 w-2 rounded-full ${
                          item.readAt ? "bg-[#9CA3AF]" : "bg-[#2563EB]"
                        }`}
                      />
                      <h4 className="font-semibold text-[#0B0F1A] dark:text-[#E2E8F0]">
                        {formatNotificationTitle(item)}
                      </h4>
                      <span className="rounded-md bg-white px-2 py-0.5 text-xs font-medium text-[#2563EB] dark:bg-[#0F172A] dark:text-[#93C5FD]">
                        {resolveTypeLabel(item.type)}
                      </span>
                    </div>
                    <p className="text-sm leading-relaxed text-[#475467] dark:text-[#CBD5E1]">
                      {formatNotificationMessage(item)}
                    </p>
                    <p className="text-xs text-[#9CA3AF] dark:text-[#94A3B8]">{formatDateTime(item.createdAt)}</p>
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

        {payload.total > payload.pageSize ? (
          <div className="flex items-center justify-between rounded-xl border border-[#E5E7EB] bg-white px-6 py-4 dark:border-[#1E2A44] dark:bg-[#0F172A]">
            <p className="text-sm text-[#475467] dark:text-[#94A3B8]">
              Pagina {page} de {pageCount}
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
                disabled={page >= pageCount || loading}
              >
                Proxima
              </Button>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
