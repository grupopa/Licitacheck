"use client";

import { useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatDateTime } from "@/lib/format";

type TicketStatus = "OPEN" | "IN_PROGRESS" | "CLOSED";
type TicketPriority = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";

type Ticket = {
  id: string;
  status: TicketStatus;
  priority: TicketPriority;
  subject: string;
  requesterName: string;
  requesterEmail: string;
  companyName: string | null;
  createdAt: string;
  updatedAt: string;
  messages: Array<{
    id: string;
    authorRole: "CUSTOMER" | "ADMIN";
    authorName: string;
    content: string;
    createdAt: string;
  }>;
};

function statusLabel(value: TicketStatus) {
  if (value === "OPEN") return "Aberto";
  if (value === "IN_PROGRESS") return "Em andamento";
  return "Fechado";
}

function priorityLabel(value: TicketPriority) {
  if (value === "LOW") return "Baixa";
  if (value === "MEDIUM") return "Média";
  if (value === "HIGH") return "Alta";
  return "Crítica";
}

function statusClass(value: TicketStatus) {
  const base = "inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold";
  if (value === "OPEN") return `${base} border-sky-300/70 bg-sky-50 text-sky-700`;
  if (value === "IN_PROGRESS") return `${base} border-amber-300/70 bg-amber-50 text-amber-700`;
  return `${base} border-slate-300/70 bg-slate-50 text-slate-700`;
}

export function AdminSupportConsole({ initialTickets }: { initialTickets: Ticket[] }) {
  const [tickets, setTickets] = useState(initialTickets);
  const [query, setQuery] = useState("");
  const [selectedTicketId, setSelectedTicketId] = useState(initialTickets[0]?.id ?? null);
  const [replyContent, setReplyContent] = useState("");
  const [creating, setCreating] = useState({
    subject: "",
    requesterName: "",
    requesterEmail: "",
    companyName: "",
    priority: "MEDIUM" as TicketPriority,
    message: ""
  });
  const [message, setMessage] = useState<string | null>(null);
  const [messageTone, setMessageTone] = useState<"success" | "error">("success");
  const [isSaving, setIsSaving] = useState(false);

  const filteredTickets = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    if (!normalized) return tickets;
    return tickets.filter((ticket) => {
      return (
        ticket.subject.toLowerCase().includes(normalized) ||
        ticket.requesterName.toLowerCase().includes(normalized) ||
        ticket.requesterEmail.toLowerCase().includes(normalized)
      );
    });
  }, [tickets, query]);

  const selectedTicket = filteredTickets.find((ticket) => ticket.id === selectedTicketId) ?? null;

  function feedback(tone: "success" | "error", content: string) {
    setMessageTone(tone);
    setMessage(content);
  }

  async function mutate(payload: Record<string, unknown>) {
    setIsSaving(true);
    setMessage(null);
    try {
      const response = await fetch("/api/admin/support-tickets", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify(payload)
      });
      const body = (await response.json().catch(() => null)) as
        | {
            error?: string;
            tickets?: Ticket[];
          }
        | null;

      if (!response.ok || !body?.tickets) {
        feedback("error", body?.error ?? "Falha ao atualizar suporte.");
        return null;
      }

      setTickets(body.tickets);
      return body.tickets;
    } catch {
      feedback("error", "Falha de comunicação com suporte.");
      return null;
    } finally {
      setIsSaving(false);
    }
  }

  async function createTicket() {
    if (
      !creating.subject.trim() ||
      !creating.requesterName.trim() ||
      !creating.requesterEmail.trim() ||
      !creating.message.trim()
    ) {
      feedback("error", "Preencha os campos obrigatórios do ticket.");
      return;
    }

    const result = await mutate({
      action: "CREATE",
      subject: creating.subject,
      requesterName: creating.requesterName,
      requesterEmail: creating.requesterEmail,
      companyName: creating.companyName,
      priority: creating.priority,
      message: creating.message
    });

    if (result) {
      setSelectedTicketId(result[0]?.id ?? null);
      setCreating({
        subject: "",
        requesterName: "",
        requesterEmail: "",
        companyName: "",
        priority: "MEDIUM",
        message: ""
      });
      feedback("success", "Ticket criado com sucesso.");
    }
  }

  async function replyTicket() {
    if (!selectedTicket || !replyContent.trim()) {
      feedback("error", "Selecione um ticket e preencha a resposta.");
      return;
    }

    const result = await mutate({
      action: "REPLY",
      ticketId: selectedTicket.id,
      content: replyContent
    });
    if (result) {
      setReplyContent("");
      setSelectedTicketId(selectedTicket.id);
      feedback("success", "Resposta registrada.");
    }
  }

  async function updateStatus(status: TicketStatus) {
    if (!selectedTicket) {
      feedback("error", "Selecione um ticket.");
      return;
    }
    const result = await mutate({
      action: "STATUS",
      ticketId: selectedTicket.id,
      status
    });
    if (result) {
      setSelectedTicketId(selectedTicket.id);
      feedback("success", "Status do ticket atualizado.");
    }
  }

  return (
    <div className="space-y-5">
      <div className="grid gap-5 xl:grid-cols-[380px_minmax(0,1fr)]">
        <div className="space-y-4">
          <div className="rounded-[24px] border border-[#D7DEEA] bg-white p-4">
            <p className="panel-label">Novo ticket</p>
            <h2 className="mt-2 text-lg font-semibold text-slate-950">Abrir atendimento</h2>
            <div className="mt-3 space-y-2">
              <Input
                value={creating.subject}
                onChange={(event) => setCreating((current) => ({ ...current, subject: event.target.value }))}
                placeholder="Assunto"
              />
              <Input
                value={creating.requesterName}
                onChange={(event) =>
                  setCreating((current) => ({ ...current, requesterName: event.target.value }))
                }
                placeholder="Nome do solicitante"
              />
              <Input
                value={creating.requesterEmail}
                onChange={(event) =>
                  setCreating((current) => ({ ...current, requesterEmail: event.target.value }))
                }
                placeholder="E-mail do solicitante"
              />
              <Input
                value={creating.companyName}
                onChange={(event) =>
                  setCreating((current) => ({ ...current, companyName: event.target.value }))
                }
                placeholder="Empresa (opcional)"
              />
              <select
                value={creating.priority}
                onChange={(event) =>
                  setCreating((current) => ({
                    ...current,
                    priority: event.target.value as TicketPriority
                  }))
                }
                className="h-12 w-full rounded-[20px] border border-input/90 bg-white/90 px-4 text-sm"
              >
                <option value="LOW">Prioridade baixa</option>
                <option value="MEDIUM">Prioridade média</option>
                <option value="HIGH">Prioridade alta</option>
                <option value="CRITICAL">Prioridade crítica</option>
              </select>
              <textarea
                value={creating.message}
                onChange={(event) =>
                  setCreating((current) => ({ ...current, message: event.target.value }))
                }
                placeholder="Descrição inicial"
                className="min-h-[120px] w-full rounded-[20px] border border-input/90 bg-white/90 px-4 py-3 text-sm outline-none"
              />
              <Button onClick={createTicket} disabled={isSaving}>
                {isSaving ? "Salvando..." : "Criar ticket"}
              </Button>
            </div>
          </div>

          <div className="rounded-[24px] border border-[#D7DEEA] bg-white p-4">
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Buscar tickets"
            />
            <div className="mt-3 space-y-2">
              {filteredTickets.length === 0 ? (
                <p className="text-sm text-muted-foreground">Nenhum ticket encontrado.</p>
              ) : (
                filteredTickets.map((ticket) => (
                  <button
                    key={ticket.id}
                    type="button"
                    onClick={() => setSelectedTicketId(ticket.id)}
                    className={
                      ticket.id === selectedTicketId
                        ? "w-full rounded-xl border border-[#2563EB]/40 bg-[#EFF6FF] px-3 py-3 text-left"
                        : "w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-3 text-left"
                    }
                  >
                    <p className="text-sm font-semibold text-slate-900">{ticket.subject}</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {ticket.requesterName} · {priorityLabel(ticket.priority)}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">Atualizado {formatDateTime(ticket.updatedAt)}</p>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>

        <div className="rounded-[24px] border border-[#D7DEEA] bg-white p-5">
          {!selectedTicket ? (
            <p className="text-sm text-muted-foreground">Selecione um ticket para visualizar.</p>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="panel-label">Ticket #{selectedTicket.id.slice(0, 8)}</p>
                  <h3 className="mt-1 text-xl font-semibold text-slate-950">{selectedTicket.subject}</h3>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {selectedTicket.requesterName} · {selectedTicket.requesterEmail}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className={statusClass(selectedTicket.status)}>
                    {statusLabel(selectedTicket.status)}
                  </span>
                  <span className="inline-flex rounded-full border border-[#CBD5E1] bg-[#F8FAFC] px-2 py-0.5 text-xs text-slate-700">
                    {priorityLabel(selectedTicket.priority)}
                  </span>
                </div>
              </div>

              <div className="mt-4 flex flex-wrap gap-2">
                <Button size="sm" variant="outline" onClick={() => updateStatus("OPEN")} disabled={isSaving}>
                  Reabrir
                </Button>
                <Button size="sm" variant="outline" onClick={() => updateStatus("IN_PROGRESS")} disabled={isSaving}>
                  Em andamento
                </Button>
                <Button size="sm" variant="outline" onClick={() => updateStatus("CLOSED")} disabled={isSaving}>
                  Fechar
                </Button>
              </div>

              <div className="mt-4 space-y-3">
                {selectedTicket.messages.map((messageItem) => (
                  <div
                    key={messageItem.id}
                    className={
                      messageItem.authorRole === "ADMIN"
                        ? "rounded-xl border border-[#BFDBFE] bg-[#EFF6FF] px-3 py-3"
                        : "rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-3"
                    }
                  >
                    <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#64748B]">
                      {messageItem.authorRole === "ADMIN" ? "Equipe admin" : "Cliente"} · {messageItem.authorName}
                    </p>
                    <p className="mt-2 text-sm text-slate-900">{messageItem.content}</p>
                    <p className="mt-2 text-xs text-muted-foreground">{formatDateTime(messageItem.createdAt)}</p>
                  </div>
                ))}
              </div>

              <div className="mt-4">
                <textarea
                  value={replyContent}
                  onChange={(event) => setReplyContent(event.target.value)}
                  placeholder="Responder ticket"
                  className="min-h-[110px] w-full rounded-[20px] border border-input/90 bg-white/90 px-4 py-3 text-sm outline-none"
                />
                <Button className="mt-2" onClick={replyTicket} disabled={isSaving}>
                  {isSaving ? "Salvando..." : "Enviar resposta"}
                </Button>
              </div>
            </>
          )}
        </div>
      </div>

      {message ? (
        <div
          className={
            messageTone === "success"
              ? "rounded-xl border border-emerald-300/70 bg-emerald-50 px-3 py-2 text-sm text-emerald-700"
              : "rounded-xl border border-rose-300/70 bg-rose-50 px-3 py-2 text-sm text-rose-700"
          }
        >
          {message}
        </div>
      ) : null}
    </div>
  );
}
