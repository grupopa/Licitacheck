"use client";

import { useEffect, useMemo, useState } from "react";
import { ShieldCheck } from "lucide-react";

import { Button } from "@/components/ui/button";
import { formatDateTime } from "@/lib/format";

type AccountSessionItem = {
  id: string;
  createdAt: string;
  expiresAt: string;
  userAgent: string | null;
  ipAddress: string | null;
  isCurrent: boolean;
};

type SessionsPayload = {
  sessions?: AccountSessionItem[];
  error?: string;
  revokedCurrent?: boolean;
  revokedCount?: number;
};

export function AccountSecuritySessions() {
  const [sessions, setSessions] = useState<AccountSessionItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRevokingOthers, setIsRevokingOthers] = useState(false);
  const [revokingSessionId, setRevokingSessionId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    tone: "success" | "error";
    message: string;
  } | null>(null);

  const currentSession = useMemo(
    () => sessions.find((session) => session.isCurrent) ?? null,
    [sessions]
  );

  useEffect(() => {
    let cancelled = false;

    async function fetchSessions() {
      try {
        const response = await fetch("/api/account/sessions", {
          method: "GET"
        });
        const payload = (await response.json().catch(() => null)) as SessionsPayload | null;
        if (cancelled) return;
        if (!response.ok) {
          setFeedback({
            tone: "error",
            message: payload?.error ?? "Falha ao carregar sessões ativas."
          });
          return;
        }
        setSessions(payload?.sessions ?? []);
      } catch {
        if (cancelled) return;
        setFeedback({
          tone: "error",
          message: "Falha de comunicação ao carregar sessões."
        });
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }

    void fetchSessions();
    return () => { cancelled = true; };
  }, []);

  async function revokeOthers() {
    setFeedback(null);
    setIsRevokingOthers(true);
    try {
      const response = await fetch("/api/account/sessions", {
        method: "DELETE"
      });
      const payload = (await response.json().catch(() => null)) as SessionsPayload | null;
      if (!response.ok) {
        setFeedback({
          tone: "error",
          message: payload?.error ?? "Não foi possível encerrar outras sessões."
        });
        return;
      }

      setSessions(payload?.sessions ?? []);
      const revokedCount =
        typeof payload?.revokedCount === "number" ? payload.revokedCount : 0;
      setFeedback({
        tone: "success",
        message:
          revokedCount > 0
            ? `${revokedCount} sessão(ões) encerrada(s).`
            : "Nenhuma sessão adicional encontrada."
      });
    } catch {
      setFeedback({
        tone: "error",
        message: "Falha de comunicação ao encerrar outras sessões."
      });
    } finally {
      setIsRevokingOthers(false);
    }
  }

  async function revokeSession(sessionId: string) {
    setFeedback(null);
    setRevokingSessionId(sessionId);

    try {
      const response = await fetch(`/api/account/sessions/${encodeURIComponent(sessionId)}`, {
        method: "DELETE"
      });
      const payload = (await response.json().catch(() => null)) as SessionsPayload | null;
      if (!response.ok) {
        setFeedback({
          tone: "error",
          message: payload?.error ?? "Falha ao encerrar a sessão selecionada."
        });
        return;
      }

      if (payload?.revokedCurrent) {
        // eslint-disable-next-line react-hooks/immutability
        window.location.href = "/login?session=encerrada";
        return;
      }

      setSessions(payload?.sessions ?? []);
      setFeedback({
        tone: "success",
        message: "Sessão encerrada com sucesso."
      });
    } catch {
      setFeedback({
        tone: "error",
        message: "Falha de comunicação ao encerrar a sessão."
      });
    } finally {
      setRevokingSessionId(null);
    }
  }

  return (
    <div className="rounded-xl border border-border bg-card">
      <div className="border-b border-border px-6 py-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              SEGURANÇA
            </p>
            <h3 className="mt-2 text-lg font-semibold text-foreground">
              Sessões ativas da conta
            </h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Revogue acessos antigos para proteger os dados do cliente.
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            disabled={isLoading || isRevokingOthers}
            onClick={() => {
              void revokeOthers();
            }}
          >
            {isRevokingOthers ? "Encerrando..." : "Encerrar outras sessões"}
          </Button>
        </div>
      </div>
      <div className="space-y-3 p-6">
        {feedback ? (
          <div
            className={
              feedback.tone === "success"
                ? "rounded-lg border border-[#86EFAC] bg-[#F0FDF4] px-3 py-2 text-sm text-[#166534]"
                : "rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-sm text-[#991B1B]"
            }
          >
            {feedback.message}
          </div>
        ) : null}
        {isLoading ? (
          <p className="text-sm text-muted-foreground">Carregando sessões...</p>
        ) : sessions.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhuma sessão ativa encontrada.</p>
        ) : (
          <div className="space-y-2">
            {sessions.map((session) => (
              <div
                key={session.id}
                className="rounded-lg border border-border bg-card p-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-foreground">
                      {session.userAgent?.trim() || "Dispositivo não identificado"}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      IP: {session.ipAddress || "não informado"}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Início: {formatDateTime(session.createdAt)} | Expira:{" "}
                      {formatDateTime(session.expiresAt)}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {session.isCurrent ? (
                      <span className="inline-flex items-center gap-1 rounded-full border border-blue-200 bg-blue-50 dark:bg-blue-950/30 px-2 py-0.5 text-[11px] font-semibold text-blue-600 dark:text-blue-400">
                        <ShieldCheck className="h-3.5 w-3.5" />
                        Atual
                      </span>
                    ) : null}
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={revokingSessionId === session.id}
                      onClick={() => {
                        void revokeSession(session.id);
                      }}
                    >
                      {revokingSessionId === session.id ? "Encerrando..." : "Encerrar"}
                    </Button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
        {currentSession ? (
          <p className="text-xs text-muted-foreground">
            Sessão atual iniciada em {formatDateTime(currentSession.createdAt)}.
          </p>
        ) : null}
      </div>
    </div>
  );
}
