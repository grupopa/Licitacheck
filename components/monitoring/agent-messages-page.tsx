"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Circle,
  Filter,
  Inbox,
  RefreshCw,
  Wifi,
  WifiOff,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  WorkspaceHeader,
  WorkspacePage,
} from "@/components/workspace/ops-components";

interface Message {
  id: string;
  portal: string;
  cnpj: string;
  compraId: string;
  sender: string;
  text: string;
  parsedDate: string | null;
  rawDate: string | null;
  isHighPriority: boolean;
  highPriorityReason: string | null;
  matchedClientCnpj: string | null;
  matchedClientName: string | null;
  readAt: string | null;
  collectedAt: string | null;
  createdAt: string;
  sourceUrl: string | null;
}

interface Pagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export function AgentMessagesPage() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [pagination, setPagination] = useState<Pagination | null>(null);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [marking, setMarking] = useState<string | null>(null);

  const loadMessages = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: "50",
        ...(unreadOnly && { unreadOnly: "true" }),
      });
      const res = await fetch(`/api/monitoring-v2/agent-messages?${params}`);
      const data = await res.json();
      if (data.ok) {
        setMessages(data.messages);
        setPagination(data.pagination);
      }
    } catch {
      // silent
    } finally {
      setLoading(false);
    }
  }, [page, unreadOnly]);

  useEffect(() => {
    loadMessages();
  }, [loadMessages]);

  const handleMarkRead = async (messageId: string) => {
    setMarking(messageId);
    try {
      await fetch("/api/monitoring-v2/agent-messages", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messageIds: [messageId] }),
      });
      setMessages((prev) =>
        prev.map((m) =>
          m.id === messageId ? { ...m, readAt: new Date().toISOString() } : m
        )
      );
    } catch {
      // silent
    } finally {
      setMarking(null);
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await fetch("/api/monitoring-v2/agent-messages", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ markAll: true }),
      });
      setMessages((prev) =>
        prev.map((m) => ({ ...m, readAt: m.readAt || new Date().toISOString() }))
      );
    } catch {
      // silent
    }
  };

  const unreadCount = messages.filter((m) => !m.readAt).length;

  return (
    <WorkspacePage>
      <WorkspaceHeader
        eyebrow="Monitoramento"
        title="Mensagens do Monitor"
        description="Mensagens coletadas pelo monitor local nos portais de licitação."
        actions={
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setUnreadOnly(!unreadOnly)}
            >
              <Filter className="mr-2 h-3.5 w-3.5" />
              {unreadOnly ? "Mostrar todas" : "Somente não lidas"}
            </Button>
            <Button variant="outline" size="sm" onClick={loadMessages}>
              <RefreshCw className="mr-2 h-3.5 w-3.5" />
              Atualizar
            </Button>
            {unreadCount > 0 && (
              <Button variant="outline" size="sm" onClick={handleMarkAllRead}>
                <CheckCircle2 className="mr-2 h-3.5 w-3.5" />
                Marcar todas como lidas
              </Button>
            )}
          </div>
        }
      />

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Inbox className="h-5 w-5 text-primary" />
            Mensagens
            {pagination && (
              <span className="text-sm font-normal text-muted-foreground">
                ({pagination.total} total)
              </span>
            )}
          </CardTitle>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="space-y-3">
              {[1, 2, 3, 4, 5].map((i) => (
                <div
                  key={i}
                  className="h-20 animate-pulse rounded-lg border border-border bg-muted/30"
                />
              ))}
            </div>
          ) : messages.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border px-6 py-12 text-center">
              <Inbox className="mx-auto h-10 w-10 text-muted-foreground/40" />
              <p className="mt-3 text-sm text-muted-foreground">
                {unreadOnly
                  ? "Nenhuma mensagem não lida."
                  : "Nenhuma mensagem recebida ainda."}
              </p>
              <p className="text-xs text-muted-foreground/70">
                As mensagens aparecerao aqui quando o monitor local enviar dados.
              </p>
            </div>
          ) : (
            <div className="space-y-2" role="feed" aria-label="Mensagens de monitoramento">
              {messages.map((msg) => (
                <article key={msg.id} aria-label={`Mensagem de ${msg.sender || "monitoramento"}`}>
                  <MessageRow
                    message={msg}
                    onMarkRead={handleMarkRead}
                    marking={marking === msg.id}
                  />
                </article>
              ))}
            </div>
          )}

          {/* Pagination */}
          {pagination && pagination.totalPages > 1 && (
            <div className="mt-4 flex items-center justify-between">
              <p className="text-xs text-muted-foreground">
                Pagina {pagination.page} de {pagination.totalPages}
              </p>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => p - 1)}
                >
                  Anterior
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page >= pagination.totalPages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Proxima
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </WorkspacePage>
  );
}

function MessageRow({
  message,
  onMarkRead,
  marking,
}: {
  message: Message;
  onMarkRead: (id: string) => void;
  marking: boolean;
}) {
  const dateStr = message.parsedDate
    ? new Date(message.parsedDate).toLocaleString("pt-BR", {
        dateStyle: "short",
        timeStyle: "short",
      })
    : message.rawDate || "—";

  const isUnread = !message.readAt;

  return (
    <div
      className={`flex items-start gap-3 rounded-lg border px-4 py-3 transition-colors ${
        isUnread
          ? "border-primary/20 bg-primary/[0.02]"
          : "border-border bg-card"
      }`}
    >
      {/* Unread indicator */}
      <div className="mt-1 shrink-0">
        {isUnread ? (
          <Circle className="h-3 w-3 fill-primary text-primary" />
        ) : (
          <CheckCircle2 className="h-3 w-3 text-muted-foreground/40" />
        )}
      </div>

      {/* Content */}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline" className="text-[10px]">
            {message.portal}
          </Badge>
          <span className="text-xs font-medium text-foreground">
            {message.sender}
          </span>
          {message.isHighPriority && (
            <Badge variant="warning" className="text-[10px]">
              <AlertTriangle className="mr-1 h-3 w-3" />
              Prioridade
            </Badge>
          )}
          <span className="text-[10px] text-muted-foreground">{dateStr}</span>
        </div>

        <p className="mt-1 line-clamp-2 text-sm text-foreground/90">
          {message.text}
        </p>

        <div className="mt-1 flex flex-wrap items-center gap-3 text-[10px] text-muted-foreground">
          <span>CNPJ: {message.cnpj}</span>
          <span>Compra: {message.compraId}</span>
          {message.matchedClientName && (
            <span>Cliente: {message.matchedClientName}</span>
          )}
        </div>
      </div>

      {/* Mark as read button */}
      {isUnread && (
        <Button
          variant="ghost"
          size="sm"
          onClick={() => onMarkRead(message.id)}
          disabled={marking}
          className="shrink-0 text-xs"
        >
          <CheckCircle2 className="mr-1 h-3.5 w-3.5" />
          Lida
        </Button>
      )}
    </div>
  );
}
