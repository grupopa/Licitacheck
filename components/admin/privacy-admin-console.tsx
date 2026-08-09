"use client";

import { useState, useTransition } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

type DataSubjectRequestStatus = "OPEN" | "IN_REVIEW" | "IN_PROGRESS" | "COMPLETED" | "REJECTED" | "CANCELED";
type PrivacyIncidentStatus = "OPEN" | "INVESTIGATING" | "NOTIFIED" | "CLOSED";
type PrivacyIncidentSeverity = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";

type RequestsState = {
  page: number;
  pageSize: number;
  total: number;
  items: Array<{
    id: string;
    type: string;
    status: DataSubjectRequestStatus;
    subjectEmail: string | null;
    requestText: string;
    responseText: string | null;
    requestedAt: string;
    dueAt: string | null;
    resolvedAt: string | null;
    user: {
      id: string;
      name: string;
      email: string;
    };
  }>;
};

type IncidentsState = {
  page: number;
  pageSize: number;
  total: number;
  items: Array<{
    id: string;
    title: string;
    description: string | null;
    severity: PrivacyIncidentSeverity;
    status: PrivacyIncidentStatus;
    detectedAt: string;
    affectedSubjectsEstimate: number | null;
  }>;
};

const REQUEST_STATUS_LABELS: Record<DataSubjectRequestStatus, string> = {
  OPEN: "Aberta",
  IN_REVIEW: "Em triagem",
  IN_PROGRESS: "Em andamento",
  COMPLETED: "Concluida",
  REJECTED: "Rejeitada",
  CANCELED: "Cancelada"
};

const INCIDENT_STATUS_LABELS: Record<PrivacyIncidentStatus, string> = {
  OPEN: "Aberto",
  INVESTIGATING: "Investigando",
  NOTIFIED: "Notificado",
  CLOSED: "Encerrado"
};

const REQUEST_STATUS_OPTIONS: DataSubjectRequestStatus[] = [
  "OPEN",
  "IN_REVIEW",
  "IN_PROGRESS",
  "COMPLETED",
  "REJECTED",
  "CANCELED"
];
const INCIDENT_STATUS_OPTIONS: PrivacyIncidentStatus[] = [
  "OPEN",
  "INVESTIGATING",
  "NOTIFIED",
  "CLOSED"
];
const INCIDENT_SEVERITY_OPTIONS: PrivacyIncidentSeverity[] = ["LOW", "MEDIUM", "HIGH", "CRITICAL"];

function formatDateTime(value: string | null) {
  if (!value) {
    return "-";
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "-";
  }

  return new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "short",
    timeStyle: "short"
  }).format(date);
}

function getRequestStatusBadge(status: DataSubjectRequestStatus): "outline" | "success" | "warning" | "destructive" {
  if (status === "COMPLETED") {
    return "success";
  }
  if (status === "REJECTED" || status === "CANCELED") {
    return "destructive";
  }
  if (status === "IN_REVIEW" || status === "IN_PROGRESS") {
    return "warning";
  }
  return "outline";
}

function getIncidentSeverityBadge(severity: PrivacyIncidentSeverity): "outline" | "success" | "warning" | "destructive" {
  if (severity === "LOW") {
    return "success";
  }
  if (severity === "MEDIUM") {
    return "outline";
  }
  if (severity === "HIGH") {
    return "warning";
  }
  return "destructive";
}

export function PrivacyAdminConsole({
  initialRequests,
  initialIncidents
}: {
  initialRequests: RequestsState;
  initialIncidents: IncidentsState;
}) {
  const [requestsState, setRequestsState] = useState(initialRequests);
  const [incidentsState, setIncidentsState] = useState(initialIncidents);
  const [statusDraft, setStatusDraft] = useState<Record<string, DataSubjectRequestStatus>>({});
  const [responseDraft, setResponseDraft] = useState<Record<string, string>>({});
  const [incidentStatusDraft, setIncidentStatusDraft] = useState<Record<string, PrivacyIncidentStatus>>({});
  const [incidentDescriptionDraft, setIncidentDescriptionDraft] = useState<Record<string, string>>({});
  const [newIncident, setNewIncident] = useState({
    title: "",
    description: "",
    severity: "MEDIUM" as PrivacyIncidentSeverity,
    affectedSubjectsEstimate: ""
  });
  const [feedback, setFeedback] = useState<{
    tone: "success" | "error";
    message: string;
  } | null>(null);
  const [isPending, startTransition] = useTransition();

  function refreshRequests() {
    startTransition(async () => {
      try {
        const response = await fetch("/api/admin/privacy/requests?page=1&pageSize=20");
        const payload = (await response.json().catch(() => null)) as
          | {
              error?: string;
              result?: RequestsState;
            }
          | null;
        if (!response.ok || !payload?.result) {
          setFeedback({
            tone: "error",
            message: payload?.error ?? "Falha ao atualizar lista de solicitações."
          });
          return;
        }

        setRequestsState(payload.result);
      } catch {
        setFeedback({
          tone: "error",
          message: "Falha de comunicação ao atualizar solicitações."
        });
      }
    });
  }

  function refreshIncidents() {
    startTransition(async () => {
      try {
        const response = await fetch("/api/admin/privacy/incidents?page=1&pageSize=20");
        const payload = (await response.json().catch(() => null)) as
          | {
              error?: string;
              result?: IncidentsState;
            }
          | null;
        if (!response.ok || !payload?.result) {
          setFeedback({
            tone: "error",
            message: payload?.error ?? "Falha ao atualizar lista de incidentes."
          });
          return;
        }

        setIncidentsState(payload.result);
      } catch {
        setFeedback({
          tone: "error",
          message: "Falha de comunicação ao atualizar incidentes."
        });
      }
    });
  }

  function handleUpdateRequest(id: string) {
    const targetStatus =
      statusDraft[id] ??
      requestsState.items.find((item) => item.id === id)?.status ??
      "IN_REVIEW";
    const responseText = responseDraft[id] ?? "";
    setFeedback(null);

    startTransition(async () => {
      try {
        const response = await fetch(`/api/admin/privacy/requests/${id}`, {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            status: targetStatus,
            responseText
          })
        });

        const payload = (await response.json().catch(() => null)) as
          | {
              error?: string;
            }
          | null;
        if (!response.ok) {
          setFeedback({
            tone: "error",
            message: payload?.error ?? "Falha ao atualizar solicitação."
          });
          return;
        }

        setFeedback({
          tone: "success",
          message: "Solicitação LGPD atualizada."
        });
        refreshRequests();
      } catch {
        setFeedback({
          tone: "error",
          message: "Falha de comunicação ao atualizar solicitação."
        });
      }
    });
  }

  function handleCreateIncident() {
    if (newIncident.title.trim().length < 3) {
      setFeedback({
        tone: "error",
        message: "Informe um titulo valido para o incidente."
      });
      return;
    }

    setFeedback(null);
    startTransition(async () => {
      try {
        const response = await fetch("/api/admin/privacy/incidents", {
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            title: newIncident.title,
            description: newIncident.description,
            severity: newIncident.severity,
            affectedSubjectsEstimate: newIncident.affectedSubjectsEstimate
              ? Number(newIncident.affectedSubjectsEstimate)
              : undefined
          })
        });

        const payload = (await response.json().catch(() => null)) as
          | {
              error?: string;
            }
          | null;
        if (!response.ok) {
          setFeedback({
            tone: "error",
            message: payload?.error ?? "Falha ao registrar incidente."
          });
          return;
        }

        setNewIncident({
          title: "",
          description: "",
          severity: "MEDIUM",
          affectedSubjectsEstimate: ""
        });
        setFeedback({
          tone: "success",
          message: "Incidente de privacidade registrado."
        });
        refreshIncidents();
      } catch {
        setFeedback({
          tone: "error",
          message: "Falha de comunicação ao registrar incidente."
        });
      }
    });
  }

  function handleUpdateIncident(id: string) {
    const targetStatus =
      incidentStatusDraft[id] ??
      incidentsState.items.find((item) => item.id === id)?.status ??
      "INVESTIGATING";
    const description = incidentDescriptionDraft[id] ?? "";
    setFeedback(null);

    startTransition(async () => {
      try {
        const response = await fetch(`/api/admin/privacy/incidents/${id}`, {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            status: targetStatus,
            description
          })
        });

        const payload = (await response.json().catch(() => null)) as
          | {
              error?: string;
            }
          | null;
        if (!response.ok) {
          setFeedback({
            tone: "error",
            message: payload?.error ?? "Falha ao atualizar incidente."
          });
          return;
        }

        setFeedback({
          tone: "success",
          message: "Incidente atualizado."
        });
        refreshIncidents();
      } catch {
        setFeedback({
          tone: "error",
          message: "Falha de comunicação ao atualizar incidente."
        });
      }
    });
  }

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-border bg-background p-6">
        <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">LGPD</p>
        <h1 className="mt-2 text-2xl font-semibold text-foreground">Governanca de privacidade</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Painel para atender solicitacoes do titular e registrar incidentes com trilha de auditoria.
        </p>

        {feedback ? (
          <div
            className={
              feedback.tone === "success"
                ? "mt-4 rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-700"
                : "mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
            }
          >
            {feedback.message}
          </div>
        ) : null}
      </section>

      <section className="rounded-xl border border-border bg-background p-6">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-foreground">Solicitacoes do titular</h2>
            <p className="text-sm text-muted-foreground">
              {requestsState.total} solicitacoes registradas.
            </p>
          </div>
          <Button variant="outline" onClick={refreshRequests} disabled={isPending}>
            Atualizar
          </Button>
        </div>

        <div className="mt-4 space-y-3">
          {requestsState.items.length === 0 ? (
            <p className="rounded-lg border border-dashed border-border px-3 py-4 text-sm text-muted-foreground">
              Nenhuma solicitacao encontrada.
            </p>
          ) : (
            requestsState.items.map((item) => (
              <div key={item.id} className="rounded-lg border border-border bg-muted p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant={getRequestStatusBadge(item.status)}>
                    {REQUEST_STATUS_LABELS[item.status]}
                  </Badge>
                  <span className="text-sm font-medium text-foreground">{item.type}</span>
                  <span className="text-xs text-muted-foreground">{formatDateTime(item.requestedAt)}</span>
                  <span className="text-xs text-muted-foreground">
                    {item.user.name} ({item.user.email})
                  </span>
                </div>
                <p className="mt-2 text-sm text-foreground">{item.requestText}</p>
                <div className="mt-3 grid gap-3 lg:grid-cols-[220px_minmax(0,1fr)_140px]">
                  <select
                    className="h-11 rounded-xl border border-border bg-background px-3 text-sm"
                    value={statusDraft[item.id] ?? item.status}
                    onChange={(event) =>
                      setStatusDraft((current) => ({
                        ...current,
                        [item.id]: event.target.value as DataSubjectRequestStatus
                      }))
                    }
                  >
                    {REQUEST_STATUS_OPTIONS.map((status) => (
                      <option key={status} value={status}>
                        {REQUEST_STATUS_LABELS[status]}
                      </option>
                    ))}
                  </select>
                  <Input
                    placeholder="Resposta interna para o titular (opcional)"
                    value={responseDraft[item.id] ?? item.responseText ?? ""}
                    onChange={(event) =>
                      setResponseDraft((current) => ({
                        ...current,
                        [item.id]: event.target.value
                      }))
                    }
                  />
                  <Button type="button" onClick={() => handleUpdateRequest(item.id)} disabled={isPending}>
                    Salvar
                  </Button>
                </div>
              </div>
            ))
          )}
        </div>
      </section>

      <section className="rounded-xl border border-border bg-background p-6">
        <h2 className="text-lg font-semibold text-foreground">Registro de incidentes de privacidade</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Registre eventos relevantes e acompanhe o status de tratamento.
        </p>

        <div className="mt-4 grid gap-3 lg:grid-cols-[minmax(0,1fr)_220px_200px_160px]">
          <div className="space-y-2">
            <Label>Titulo do incidente</Label>
            <Input
              placeholder="Ex.: Compartilhamento indevido de anexo"
              value={newIncident.title}
              onChange={(event) =>
                setNewIncident((current) => ({
                  ...current,
                  title: event.target.value
                }))
              }
            />
          </div>
          <div className="space-y-2">
            <Label>Severidade</Label>
            <select
              className="h-11 w-full rounded-xl border border-border bg-background px-3 text-sm"
              value={newIncident.severity}
              onChange={(event) =>
                setNewIncident((current) => ({
                  ...current,
                  severity: event.target.value as PrivacyIncidentSeverity
                }))
              }
            >
              {INCIDENT_SEVERITY_OPTIONS.map((severity) => (
                <option key={severity} value={severity}>
                  {severity}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-2">
            <Label>Titulares afetados (estimado)</Label>
            <Input
              type="number"
              min={0}
              value={newIncident.affectedSubjectsEstimate}
              onChange={(event) =>
                setNewIncident((current) => ({
                  ...current,
                  affectedSubjectsEstimate: event.target.value
                }))
              }
            />
          </div>
          <div className="flex items-end">
            <Button type="button" onClick={handleCreateIncident} disabled={isPending} className="w-full">
              Registrar
            </Button>
          </div>
        </div>

        <div className="mt-3">
          <Label>Descricao</Label>
          <Textarea
            value={newIncident.description}
            onChange={(event) =>
              setNewIncident((current) => ({
                ...current,
                description: event.target.value
              }))
            }
            rows={3}
            placeholder="Descreva rapidamente o contexto, dados afetados e ação inicial."
          />
        </div>

        <div className="mt-4 space-y-3">
          {incidentsState.items.length === 0 ? (
            <p className="rounded-lg border border-dashed border-border px-3 py-4 text-sm text-muted-foreground">
              Nenhum incidente registrado.
            </p>
          ) : (
            incidentsState.items.map((incident) => (
              <div key={incident.id} className="rounded-lg border border-border bg-muted p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant={getIncidentSeverityBadge(incident.severity)}>
                    {incident.severity}
                  </Badge>
                  <Badge variant="outline">{INCIDENT_STATUS_LABELS[incident.status]}</Badge>
                  <span className="text-sm font-semibold text-foreground">{incident.title}</span>
                  <span className="text-xs text-muted-foreground">
                    {formatDateTime(incident.detectedAt)}
                  </span>
                </div>
                {incident.description ? (
                  <p className="mt-2 text-sm text-foreground">{incident.description}</p>
                ) : null}
                <div className="mt-3 grid gap-3 lg:grid-cols-[220px_minmax(0,1fr)_140px]">
                  <select
                    className="h-11 rounded-xl border border-border bg-background px-3 text-sm"
                    value={incidentStatusDraft[incident.id] ?? incident.status}
                    onChange={(event) =>
                      setIncidentStatusDraft((current) => ({
                        ...current,
                        [incident.id]: event.target.value as PrivacyIncidentStatus
                      }))
                    }
                  >
                    {INCIDENT_STATUS_OPTIONS.map((status) => (
                      <option key={status} value={status}>
                        {INCIDENT_STATUS_LABELS[status]}
                      </option>
                    ))}
                  </select>
                  <Input
                    placeholder="Atualização complementar (opcional)"
                    value={incidentDescriptionDraft[incident.id] ?? incident.description ?? ""}
                    onChange={(event) =>
                      setIncidentDescriptionDraft((current) => ({
                        ...current,
                        [incident.id]: event.target.value
                      }))
                    }
                  />
                  <Button type="button" onClick={() => handleUpdateIncident(incident.id)} disabled={isPending}>
                    Salvar
                  </Button>
                </div>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
