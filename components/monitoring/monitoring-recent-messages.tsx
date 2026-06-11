"use client";

import Link from "next/link";
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  MessageSquare,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

// ─── Types ────────────────────────────────────────────────────────────────────

interface RecentMessage {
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

interface Props {
  messages: RecentMessage[];
  onRefresh: () => void;
}

// ─── Component ────────────────────────────────────────────────────────────────

export function RecentMessagesPanel({ messages, onRefresh }: Props) {
  const handleMarkRead = async (messageId: string) => {
    try {
      await fetch("/api/monitoring-v2/agent-messages", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messageIds: [messageId] }),
      });
      onRefresh();
    } catch {
      // silent
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await fetch("/api/monitoring-v2/agent-messages", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ markAll: true }),
      });
      onRefresh();
    } catch {
      // silent
    }
  };

  const unreadCount = messages.filter((m) => !m.readAt).length;

  return (
    <Card className="h-fit">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <Bell className="h-4 w-4 text-primary" />
              Alertas prioritários
              {unreadCount > 0 && (
                <Badge variant="destructive" className="text-[10px]">
                  {unreadCount} nova{unreadCount !== 1 ? "s" : ""}
                </Badge>
              )}
            </CardTitle>
            <CardDescription>
              Mensagens recentes que citam sua empresa por CNPJ, razão social ou alias.
            </CardDescription>
          </div>
          {unreadCount > 0 && (
            <Button variant="ghost" size="sm" onClick={handleMarkAllRead} className="text-xs">
              <CheckCircle2 className="mr-1.5 h-3 w-3" />
              Marcar todas
            </Button>
          )}
        </div>
      </CardHeader>
      <CardContent>
        {messages.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border bg-muted/20 px-5 py-8 text-center">
            <MessageSquare className="mx-auto h-8 w-8 text-muted-foreground/50" />
            <p className="mt-3 text-sm font-medium text-foreground">
              Nenhum alerta prioritário recebido até agora.
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Configure o Compras.gov no monitor local ou cadastre links BLL/BNC para começar a receber alertas.
            </p>
          </div>
        ) : (
          <div className="space-y-1" role="feed" aria-label="Alertas prioritários">
            {messages.map((msg) => (
              <article key={msg.id} aria-label={`Alerta de ${msg.sender || "monitoramento"}`}>
                <MessageRow
                  message={msg}
                  onMarkRead={() => handleMarkRead(msg.id)}
                />
              </article>
            ))}

            <div className="pt-3 text-center">
              <Button variant="outline" size="sm" asChild>
                <Link href="/monitoring/messages">
                  Ver todas as mensagens
                </Link>
              </Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// ─── Message row ──────────────────────────────────────────────────────────────

function MessageRow({
  message,
  onMarkRead,
}: {
  message: RecentMessage;
  onMarkRead: () => void;
}) {
  const isUnread = !message.readAt;
  const portalLabel = formatPortal(message.portal);
  const timeStr = message.parsedDate || message.collectedAt || message.createdAt;

  return (
    <div
      className={`group rounded-lg px-3 py-2.5 transition-colors ${
        isUnread
          ? "bg-primary/[0.03] border border-primary/10"
          : "hover:bg-muted/30"
      }`}
    >
      <div className="flex items-start gap-2">
        <div className="mt-0.5 flex shrink-0 flex-col items-center gap-1">
          {message.isHighPriority ? (
            <AlertTriangle className="h-3.5 w-3.5 text-red-500" />
          ) : isUnread ? (
            <div className="h-2 w-2 rounded-full bg-primary" />
          ) : (
            <div className="h-2 w-2 rounded-full bg-transparent" />
          )}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <Badge variant="outline" className="text-[9px] shrink-0">
              {portalLabel}
            </Badge>
            {message.isHighPriority && (
              <Badge variant="destructive" className="text-[9px]">
                Alta prioridade
              </Badge>
            )}
            <span className="ml-auto text-[10px] text-muted-foreground shrink-0">
              {formatMessageTime(timeStr)}
            </span>
          </div>

          <p className="mt-1 text-xs font-medium text-foreground">
            {message.sender || "Sistema"}
          </p>
          <p className="mt-0.5 text-[11px] text-muted-foreground line-clamp-2">
            {message.text}
          </p>

          {message.isHighPriority && message.matchedClientName && (
            <p className="mt-1 text-[10px] text-red-600">
              Citou: {message.matchedClientName}
            </p>
          )}
        </div>

        {isUnread && (
          <button
            onClick={onMarkRead}
            title="Marcar como lida"
            className="mt-1 shrink-0 rounded p-1 text-muted-foreground opacity-0 transition-opacity hover:bg-muted hover:text-foreground group-hover:opacity-100"
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatPortal(portal: string): string {
  const map: Record<string, string> = {
    comprasgov: "Compras.gov",
    comprasnet: "Comprasnet",
    cn: "Compras.gov",
    bll: "BLL",
    bnc: "BNC",
  };
  return map[portal.toLowerCase()] || portal;
}

function formatMessageTime(dateStr: string): string {
  const date = new Date(dateStr);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMin = Math.floor(diffMs / 60_000);

  if (diffMin < 1) return "agora";
  if (diffMin < 60) return `${diffMin}min`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours}h`;

  return date.toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}
