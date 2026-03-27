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
  CORRECTION: "Correcao de dados",
  DELETION: "Exclusao de dados",
  PORTABILITY: "Portabilidade",
  CONSENT_REVOCATION: "Revogacao de consentimento",
  OPPOSITION: "Oposicao ao tratamento",
  INCIDENT_INFORMATION: "Informacoes sobre incidente",
  OTHER: "Outro"
};

const REQUEST_STATUS_LABELS: Record<RequestStatus, string> = {
  OPEN: "Aberta",
  IN_REVIEW: "Em triagem",
  IN_PROGRESS: "Em andamento",
  COMPLETED: "Concluida",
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
            message: payload?.error ?? "Nao foi possivel atualizar consentimentos."
          });
          return;
        }

        setOverview(payload.overview);
        setToggles(toInitialToggles(payload.overview));
        setFeedback({
          tone: "success",
          message: "Preferencias de privacidade atualizadas com sucesso."
        });
      } catch {
        setFeedback({
          tone: "error",
          message: "Falha de comunicacao ao salvar preferencias de privacidade."
        });
      }
    });
  }

  function submitDataSubjectRequest() {
    const normalizedText = requestText.trim();
    if (normalizedText.length < 12) {
      setFeedback({
        tone: "error",
        message: "Descreva a solicitacao LGPD com no minimo 12 caracteres."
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
            message: payload?.error ?? "Nao foi possivel abrir a solicitacao LGPD."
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
          message: "Solicitacao LGPD aberta. Nosso time respondera dentro do prazo legal."
        });
      } catch {
        setFeedback({
          tone: "error",
          message: "Falha de comunicacao ao abrir solicitacao LGPD."
        });
      }
    });
  }

  return (
    <section className="rounded-xl border border-[#E5E7EB] bg-white">
      <div className="border-b border-[#E5E7EB] px-6 py-4">
        <p className="text-xs font-semibold uppercase tracking-wider text-[#9CA3AF]">LGPD</p>
        <h3 className="mt-2 text-lg font-semibold text-[#0B0F1A]">Centro de privacidade da conta</h3>
        <p className="mt-1 text-sm text-[#475467]">
          Gerencie consentimentos opcionais e abra solicitacoes do titular de dados.
        </p>
      </div>

      <div className="space-y-6 p-6">
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="space-y-3 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] p-4">
            <p className="text-sm font-semibold text-[#0B0F1A]">Consentimentos obrigatorios</p>
            <p className="text-xs text-[#64748B]">
              Necessarios para manter a prestacao do servico.
            </p>
            <div className="space-y-2">
              {requiredConsents.map((consent) => (
                <div
                  key={consent.type}
                  className="flex items-start justify-between gap-3 rounded-lg border border-[#E5E7EB] bg-white p-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#0B0F1A]">{consent.label}</p>
                    <p className="mt-1 text-xs text-[#64748B]">{consent.description}</p>
                    <p className="mt-1 text-[11px] text-[#94A3B8]">Versao {consent.version}</p>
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

          <div className="space-y-4 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] p-4">
            <p className="text-sm font-semibold text-[#0B0F1A]">Consentimentos opcionais</p>
            <label className="flex items-start gap-3 text-sm text-[#0B0F1A]">
              <input
                type="checkbox"
                className="mt-0.5 h-4 w-4 rounded border border-[#CBD5E1]"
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

            <label className="flex items-start gap-3 text-sm text-[#0B0F1A]">
              <input
                type="checkbox"
                className="mt-0.5 h-4 w-4 rounded border border-[#CBD5E1]"
                checked={toggles.radarPersonalization}
                onChange={(event) =>
                  setToggles((current) => ({
                    ...current,
                    radarPersonalization: event.target.checked
                  }))
                }
              />
              <span>Permitir personalizacao do Radar com base em CNPJ/CNAE.</span>
            </label>

            <div className="flex gap-3">
              <Button type="button" onClick={() => submitConsentPreferences()} disabled={isPending}>
                {isPending ? "Salvando..." : "Salvar preferencias"}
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

        <div className="rounded-xl border border-[#E5E7EB] bg-white p-4">
          <p className="text-sm font-semibold text-[#0B0F1A]">Solicitacao do titular (LGPD)</p>
          <p className="mt-1 text-xs text-[#64748B]">
            Abra pedidos de acesso, correcao, exclusao e demais direitos previstos na LGPD.
          </p>

          <div className="mt-4 grid gap-3 md:grid-cols-[240px_minmax(0,1fr)]">
            <div className="space-y-2">
              <Label htmlFor="dsr-type">Tipo de solicitacao</Label>
              <select
                id="dsr-type"
                className="h-11 w-full rounded-xl border border-[#CBD5E1] bg-white px-3 text-sm text-[#0B0F1A]"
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
                placeholder="Descreva objetivamente o pedido (dados, periodo e contexto)."
                rows={4}
              />
            </div>
          </div>

          <div className="mt-3">
            <Button type="button" onClick={submitDataSubjectRequest} disabled={isPending}>
              {isPending ? "Enviando..." : "Abrir solicitacao LGPD"}
            </Button>
          </div>
        </div>

        <div className="rounded-xl border border-[#E5E7EB] bg-white p-4">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-[#2563EB]" />
            <p className="text-sm font-semibold text-[#0B0F1A]">Historico de solicitacoes</p>
          </div>
          <div className="mt-3 space-y-2">
            {overview.requests.length === 0 ? (
              <p className="rounded-lg border border-dashed border-[#E5E7EB] px-3 py-4 text-sm text-[#64748B]">
                Nenhuma solicitacao LGPD aberta ate o momento.
              </p>
            ) : (
              overview.requests.slice(0, 12).map((item) => (
                <div key={item.id} className="rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant={getRequestStatusVariant(item.status)}>
                      {REQUEST_STATUS_LABELS[item.status]}
                    </Badge>
                    <span className="text-xs font-medium text-[#334155]">
                      {REQUEST_TYPE_LABELS[item.type]}
                    </span>
                    <span className="text-xs text-[#94A3B8]">
                      {formatDateTime(item.requestedAt)}
                    </span>
                  </div>
                  <p className="mt-2 text-sm text-[#0B0F1A]">{item.requestText}</p>
                  {item.responseText ? (
                    <p className="mt-2 rounded-md border border-[#E5E7EB] bg-white px-2 py-1 text-sm text-[#475467]">
                      Retorno: {item.responseText}
                    </p>
                  ) : null}
                </div>
              ))
            )}
          </div>
        </div>

        <div className="rounded-lg border border-dashed border-[#E5E7EB] bg-[#F8FAFC] px-4 py-3 text-xs text-[#64748B]">
          Prazo interno padrao de resposta: ate {overview.dsrSlaDays} dias. Requisicoes podem
          exigir validacao adicional de identidade antes da conclusao.
        </div>

        {feedback ? (
          <div
            className={
              feedback.tone === "success"
                ? "rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-700"
                : "rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
            }
          >
            {feedback.message}
          </div>
        ) : null}
      </div>
    </section>
  );
}
