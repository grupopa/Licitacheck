"use client";

import { useMemo, useState, useTransition } from "react";
import { ShieldCheck } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

type ConsentStatus = "GRANTED" | "REVOKED";
type ConsentType = "TERMS_OF_USE" | "PRIVACY_POLICY" | "MARKETING_EMAIL" | "RADAR_PERSONALIZATION";
type RequestType =
  | "ACCESS"
  | "CORRECTION"
  | "DELETION"
  | "PORTABILITY"
  | "CONSENT_REVOCATION"
  | "OPPOSITION"
  | "INCIDENT_INFORMATION"
  | "OTHER";
type RequestStatus = "OPEN" | "IN_REVIEW" | "IN_PROGRESS" | "COMPLETED" | "REJECTED" | "CANCELED";

type PrivacyOverview = {
  dsrSlaDays: number;
  consentVersion: {
    terms: string;
    privacyPolicy: string;
    marketing: string;
    radarPersonalization: string;
  };
  consents: Array<{
    type: ConsentType;
    label: string;
    description: string;
    required: boolean;
    version: string;
    status: ConsentStatus;
    grantedAt: string | null;
    revokedAt: string | null;
    updatedAt: string | null;
  }>;
  requests: Array<{
    id: string;
    type: RequestType;
    status: RequestStatus;
    requestText: string;
    responseText: string | null;
    requestedAt: string;
    dueAt: string | null;
    resolvedAt: string | null;
    updatedAt: string;
  }>;
};

const REQUEST_TYPE_LABELS: Record<RequestType, string> = {
  ACCESS: "Acesso aos dados",
  CORRECTION: "Correção de dados",
  DELETION: "Exclusão de dados",
  PORTABILITY: "Portabilidade",
  CONSENT_REVOCATION: "Revogação de consentimento",
  OPPOSITION: "Oposição ao tratamento",
  INCIDENT_INFORMATION: "Informações sobre incidente",
  OTHER: "Outro"
};

const REQUEST_STATUS_LABELS: Record<RequestStatus, string> = {
  OPEN: "Aberta",
  IN_REVIEW: "Em triagem",
  IN_PROGRESS: "Em andamento",
  COMPLETED: "Concluída",
  REJECTED: "Rejeitada",
  CANCELED: "Cancelada"
};

function getRequestStatusVariant(status: RequestStatus): "default" | "success" | "warning" | "destructive" | "outline" {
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

function toInitialToggles(overview: PrivacyOverview) {
  return {
    marketingEmail:
      overview.consents.find((item) => item.type === "MARKETING_EMAIL")?.status === "GRANTED",
    radarPersonalization:
      overview.consents.find((item) => item.type === "RADAR_PERSONALIZATION")?.status === "GRANTED"
  };
}

export function AccountPrivacyCenter({
  initialOverview
}: {
  initialOverview: PrivacyOverview;
}) {
  const [overview, setOverview] = useState(initialOverview);
  const [toggles, setToggles] = useState(toInitialToggles(initialOverview));
  const [requestType, setRequestType] = useState<RequestType>("ACCESS");
  const [requestText, setRequestText] = useState("");
  const [feedback, setFeedback] = useState<{
    tone: "success" | "error";
    message: string;
  } | null>(null);
  const [isPending, startTransition] = useTransition();

  const requiredConsents = useMemo(
    () => overview.consents.filter((item) => item.required),
    [overview.consents]
  );
  const hasPendingRequiredConsents = requiredConsents.some((item) => item.status !== "GRANTED");

  function submitConsentPreferences(acceptRequired = false) {
    setFeedback(null);

    startTransition(async () => {
      try {
        const response = await fetch("/api/account/privacy", {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            marketingEmail: toggles.marketingEmail,
            radarPersonalization: toggles.radarPersonalization,
            acceptRequired
          })
        });

        const payload = (await response.json().catch(() => null)) as
          | {
              error?: string;
              overview?: PrivacyOverview;
            }
          | null;

        if (!response.ok || !payload?.overview) {
          setFeedback({
            tone: "error",
            message: payload?.error ?? "Não foi possível atualizar consentimentos."
          });
          return;
        }

        setOverview(payload.overview);
        setToggles(toInitialToggles(payload.overview));
        setFeedback({
          tone: "success",
          message: "Preferências de privacidade atualizadas com sucesso."
        });
      } catch {
        setFeedback({
          tone: "error",
          message: "Falha de comunicação ao salvar preferências de privacidade."
        });
      }
    });
  }

  function submitDataSubjectRequest() {
    const normalizedText = requestText.trim();
    if (normalizedText.length < 12) {
      setFeedback({
        tone: "error",
        message: "Descreva a solicitação LGPD com no mínimo 12 caracteres."
      });
      return;
    }

    setFeedback(null);

    startTransition(async () => {
      try {
        const response = await fetch("/api/account/privacy/requests", {
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            type: requestType,
            requestText: normalizedText
          })
        });

        const payload = (await response.json().catch(() => null)) as
          | {
              error?: string;
              request?: PrivacyOverview["requests"][number];
            }
          | null;

        if (!response.ok || !payload?.request) {
          setFeedback({
            tone: "error",
            message: payload?.error ?? "Não foi possível abrir a solicitação LGPD."
          });
          return;
        }

        setOverview((current) => ({
          ...current,
          requests: [payload.request!, ...current.requests]
        }));
        setRequestText("");
        setFeedback({
          tone: "success",
          message: "Solicitação LGPD aberta. Nosso time responderá dentro do prazo legal."
        });
      } catch {
        setFeedback({
          tone: "error",
          message: "Falha de comunicação ao abrir solicitação LGPD."
        });
      }
    });
  }

  return (
    <section className="content-card">
      <div className="content-card-header">
        <div>
        <p className="panel-label">LGPD</p>
        <h3 className="mt-2 text-lg font-semibold text-foreground">Centro de privacidade da conta</h3>
        <p className="mt-1 text-sm text-muted-foreground">
          Gerencie consentimentos opcionais e abra solicitacoes do titular de dados.
        </p>
        </div>
      </div>

      <div className="content-card-body space-y-6">
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="subtle-card space-y-3">
            <p className="text-sm font-semibold text-foreground">Consentimentos obrigatorios</p>
            <p className="text-xs text-muted-foreground">
              Necessarios para manter a prestacao do servico.
            </p>
            <div className="space-y-2">
              {requiredConsents.map((consent) => (
                <div
                  key={consent.type}
                  className="subtle-card flex items-start justify-between gap-3 bg-background p-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-foreground">{consent.label}</p>
                    <p className="mt-1 text-xs text-muted-foreground">{consent.description}</p>
                    <p className="mt-1 text-xs text-muted-foreground">Versao {consent.version}</p>
                  </div>
                  <Badge variant={consent.status === "GRANTED" ? "success" : "destructive"}>
                    {consent.status === "GRANTED" ? "Aceito" : "Pendente"}
                  </Badge>
                </div>
              ))}
            </div>
            {hasPendingRequiredConsents ? (
              <Button
                type="button"
                variant="outline"
                disabled={isPending}
                onClick={() => submitConsentPreferences(true)}
              >
                Aceitar termos e politica
              </Button>
            ) : null}
          </div>

          <div className="subtle-card space-y-4">
            <p className="text-sm font-semibold text-foreground">Consentimentos opcionais</p>
            <label className="flex items-start gap-3 text-sm text-foreground">
              <input
                type="checkbox"
                className="mt-0.5 h-4 w-4 rounded border border-border"
                checked={toggles.marketingEmail}
                onChange={(event) =>
                  setToggles((current) => ({
                    ...current,
                    marketingEmail: event.target.checked
                  }))
                }
              />
              <span>Receber comunicacoes comerciais e conteudos por e-mail.</span>
            </label>

            <label className="flex items-start gap-3 text-sm text-foreground">
              <input
                type="checkbox"
                className="mt-0.5 h-4 w-4 rounded border border-border"
                checked={toggles.radarPersonalization}
                onChange={(event) =>
                  setToggles((current) => ({
                    ...current,
                    radarPersonalization: event.target.checked
                  }))
                }
              />
              <span>Permitir personalização do Radar com base em CNPJ/CNAE.</span>
            </label>

            <div className="flex gap-3">
              <Button type="button" onClick={() => submitConsentPreferences()} disabled={isPending}>
                {isPending ? "Salvando..." : "Salvar preferências"}
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={isPending}
                onClick={() => setToggles(toInitialToggles(overview))}
              >
                Restaurar
              </Button>
            </div>
          </div>
        </div>

        <div className="subtle-card bg-background">
          <p className="text-sm font-semibold text-foreground">Solicitacao do titular (LGPD)</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Abra pedidos de acesso, correcao, exclusao e demais direitos previstos na LGPD.
          </p>

          <div className="mt-4 grid gap-3 md:grid-cols-[240px_minmax(0,1fr)]">
            <div className="space-y-2">
              <Label htmlFor="dsr-type">Tipo de solicitacao</Label>
              <select
                id="dsr-type"
                className="h-11 w-full rounded-xl border border-input bg-background px-3 text-sm text-foreground"
                value={requestType}
                onChange={(event) => setRequestType(event.target.value as RequestType)}
              >
                {Object.entries(REQUEST_TYPE_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="dsr-text">Detalhes da solicitacao</Label>
              <Textarea
                id="dsr-text"
                value={requestText}
                onChange={(event) => setRequestText(event.target.value)}
                placeholder="Descreva objetivamente o pedido (dados, período e contexto)."
                rows={4}
              />
            </div>
          </div>

          <div className="mt-3">
            <Button type="button" onClick={submitDataSubjectRequest} disabled={isPending}>
              {isPending ? "Enviando..." : "Abrir solicitação LGPD"}
            </Button>
          </div>
        </div>

        <div className="subtle-card bg-background">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-primary" />
            <p className="text-sm font-semibold text-foreground">Historico de solicitacoes</p>
          </div>
          <div className="mt-3 space-y-2">
            {overview.requests.length === 0 ? (
              <p className="rounded-lg border border-dashed border-border px-3 py-4 text-sm text-muted-foreground">
                Nenhuma solicitacao LGPD aberta ate o momento.
              </p>
            ) : (
              overview.requests.slice(0, 12).map((item) => (
                <div key={item.id} className="subtle-card p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant={getRequestStatusVariant(item.status)}>
                      {REQUEST_STATUS_LABELS[item.status]}
                    </Badge>
                    <span className="text-xs font-medium text-foreground">
                      {REQUEST_TYPE_LABELS[item.type]}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {formatDateTime(item.requestedAt)}
                    </span>
                  </div>
                  <p className="mt-2 text-sm text-foreground">{item.requestText}</p>
                  {item.responseText ? (
                    <p className="mt-2 rounded-md border border-border bg-background px-2 py-1 text-sm text-muted-foreground">
                      Retorno: {item.responseText}
                    </p>
                  ) : null}
                </div>
              ))
            )}
          </div>
        </div>

        <div className="subtle-card border-dashed px-4 py-3 text-xs text-muted-foreground">
          Prazo interno padrao de resposta: ate {overview.dsrSlaDays} dias. Requisicoes podem
          exigir validacao adicional de identidade antes da conclusao.
        </div>

        {feedback ? (
          <div
            className={
              feedback.tone === "success"
                ? "rounded-lg border border-success/20 bg-success/10 px-3 py-2 text-sm text-success"
                : "rounded-lg border border-destructive/20 bg-destructive/5 px-3 py-2 text-sm text-destructive"
            }
          >
            {feedback.message}
          </div>
        ) : null}
      </div>
    </section>
  );
}
