"use client";

import type { ReactNode } from "react";
import { useMemo, useState } from "react";
import type { Route } from "next";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { PLAN_KEY_LABELS, USER_ROLE_LABELS } from "@/lib/constants";
import { formatCompanyIdentifier, formatCurrencyBRL, formatDateTime } from "@/lib/format";
import type { RuntimeAiProvider } from "@/server/services/ai/ai-provider-config";

type AdminPlan = {
  id: string;
  key: "FREE_TRIAL" | "STARTER" | "PRO" | "ENTERPRISE";
  name: string;
  description: string | null;
  priceMonthlyCents: number;
  analysesPerMonth: number;
  aiEnabled: boolean;
  exportEnabled: boolean;
  prioritySupport: boolean;
  teamSeats: number;
  displayOrder: number;
  isActive: boolean;
};

type AdminUser = {
  id: string;
  name: string;
  email: string;
  role: "ADMIN" | "CUSTOMER";
  createdAt: string;
  analysesCount: number;
  subscription: {
    id: string;
    planKey: "FREE_TRIAL" | "STARTER" | "PRO" | "ENTERPRISE";
    planName: string;
    status: "TRIALING" | "ACTIVE" | "PAST_DUE" | "CANCELED";
    currentPeriodEnd: string;
  } | null;
};

type SiteSettings = {
  marketingHeroTitle?: string;
  marketingHeroSubtitle?: string;
  pricingFootnote?: string;
  marketingHighlights?: string[];
  aiProvider?: RuntimeAiProvider;
};

type RadarMetrics = {
  windowDays: number;
  totalSearches: number;
  successfulSearches: number;
  failedSearches: number;
  errorRatePercent: number;
  averageLatencyMs: number | null;
  p95LatencyMs: number | null;
  cacheHitRatePercent: number;
  mostUsedSource: string | null;
  sourceBreakdown: Array<{
    source: string;
    count: number;
    sharePercent: number;
  }>;
  recentLogs: Array<{
    id: string;
    userId: string | null;
    query: string | null;
    source: string;
    success: boolean;
    totalResults: number | null;
    returnedResults: number | null;
    durationMs: number | null;
    errorCode: string | null;
    createdAt: string;
  }>;
};

type MonitoringMetrics = {
  windowDays: number;
  totalEvents: number;
  highSeverityEvents: number;
  unreadEvents: number;
  deliveredSent: number;
  deliveredFailed: number;
  deliveryFailureRatePercent: number;
  channelBreakdown: Array<{
    channel: "INAPP" | "EMAIL" | "WHATSAPP";
    sent: number;
    failed: number;
    failureRatePercent: number;
  }>;
};

type DocumentValidityMetrics = {
  windowDays: number;
  expiredCount: number;
  expiringSoonCount: number;
  totalAlerts: number;
  affectedUsers: number;
  dispatchToday: {
    sentUsers: number;
    reengagementUsers: number;
    affectedUsers: number;
    coveragePercent: number;
  };
  planBreakdown: Array<{
    planKey: "FREE_TRIAL" | "STARTER" | "PRO" | "ENTERPRISE";
    affectedUsers: number;
    expiredUsers: number;
    expiringSoonUsers: number;
    sentTodayUsers: number;
    reengagementTodayUsers: number;
    sendCoveragePercent: number;
  }>;
  issues: Array<{
    uploadedDocumentId: string;
    analysisId: string;
    analysisKind: string;
    caseName: string;
    agency: string;
    originalName: string;
    category: string;
    expiryDate: string;
    status: "EXPIRED" | "EXPIRING_SOON";
    daysUntilExpiry: number;
    userId: string;
    userName: string;
    userEmail: string;
    tenantCnpj: string | null;
  }>;
};

type RadarDigestMetrics = {
  enabledProfiles: number;
  withRecipientOverride: number;
  sentThisWeek: number;
  eligibleRecipients: Array<{
    userId: string;
    userName: string;
    userEmail: string;
    recipientEmail: string;
    cnpj: string;
    lastDigestSentAt: string | null;
    lastDigestWeekKey: string | null;
    lastDigestItemCount: number | null;
  }>;
  recentDispatches: Array<{
    id: string;
    userId: string;
    recipientEmail: string;
    itemCount: number;
    weekKey: string;
    sentAt: string;
  }>;
};

type SaasReadinessMetrics = {
  customers: number;
  activeSubscriptions: number;
  verifiedEmails: number;
  withCnpjProfile: number;
  withRadarPreferences: number;
  withFirstAnalysis: number;
  withMonitoringSetup: number;
  withDigestEnabled: number;
  fullyActivated: number;
  fullyActivatedPercent: number;
  funnel: Array<{
    key:
      | "verified_email"
      | "cnpj_synced"
      | "radar_preferences"
      | "first_analysis"
      | "monitoring_active"
      | "digest_enabled";
    label: string;
    users: number;
    percentOfCustomers: number;
    conversionFromPreviousPercent: number | null;
  }>;
};

type BillingOverview = {
  monthLabel: string;
  receivedCentsInMonth: number;
  approvedTransactionsInMonth: number;
  pendingTransactionsInMonth: number;
  rejectedTransactionsInMonth: number;
  canceledTransactionsInMonth: number;
  buyersInMonth: number;
  approvalRatePercent: number;
  topPlansThisMonth: Array<{
    planKey: "FREE_TRIAL" | "STARTER" | "PRO" | "ENTERPRISE";
    count: number;
    amountCents: number;
  }>;
  recentTransactions: Array<{
    id: string;
    userId: string;
    userName: string;
    userEmail: string;
    provider: "MERCADO_PAGO" | "STRIPE";
    planKey: "FREE_TRIAL" | "STARTER" | "PRO" | "ENTERPRISE";
    amountCents: number;
    status: "PENDING" | "APPROVED" | "REJECTED" | "CANCELED";
    externalReference: string;
    providerCheckoutId: string | null;
    createdAt: string;
    paidAt: string | null;
  }>;
};

type AiProviderHealthMetric = {
  provider: string;
  attempts: number;
  successes: number;
  failures: number;
  cooldownSkips: number;
  successRatePercent: number;
  cooldownRemainingMs: number;
  lastErrorCode: string | null;
  lastErrorAt: string | null;
  lastSuccessAt: string | null;
  lastUpdatedAt: string | null;
};

type AiOrchestrationMetrics = {
  startedAt: string;
  report: {
    cacheHits: number;
    cacheMisses: number;
    inFlightReused: number;
    generated: number;
    failures: number;
    lastUpdatedAt: string | null;
  };
  chat: {
    cacheHits: number;
    cacheMisses: number;
    inFlightReused: number;
    generated: number;
    failures: number;
    lastUpdatedAt: string | null;
  };
  assistant: {
    cacheHits: number;
    cacheMisses: number;
    inFlightReused: number;
    generated: number;
    failures: number;
    lastUpdatedAt: string | null;
  };
  providerHealth: {
    report: AiProviderHealthMetric[];
    chat: AiProviderHealthMetric[];
    assistant: AiProviderHealthMetric[];
  };
  cache: {
    entries: number;
    inFlight: number;
  };
};

export function AdminConsole({
  plans,
  users,
  siteSettings,
  radarMetrics,
  monitoringMetrics,
  documentValidityMetrics,
  radarDigest,
  saasReadiness,
  aiOrchestrationMetrics,
  billing
}: {
  plans: AdminPlan[];
  users: AdminUser[];
  siteSettings: SiteSettings;
  radarMetrics: RadarMetrics;
  monitoringMetrics: MonitoringMetrics;
  documentValidityMetrics: DocumentValidityMetrics;
  radarDigest: RadarDigestMetrics;
  saasReadiness: SaasReadinessMetrics;
  aiOrchestrationMetrics: AiOrchestrationMetrics;
  billing: BillingOverview;
}) {
  const router = useRouter();
  const [message, setMessage] = useState<string | null>(null);
  const [messageTone, setMessageTone] = useState<"success" | "error">("success");
  const [savingPlanId, setSavingPlanId] = useState<string | null>(null);
  const [savingUserId, setSavingUserId] = useState<string | null>(null);
  const [isSavingSiteSettings, setIsSavingSiteSettings] = useState(false);
  const [digestEmailFilter, setDigestEmailFilter] = useState("");
  const [selectedDigestUserId, setSelectedDigestUserId] = useState("");
  const [documentValidityPlanFilter, setDocumentValidityPlanFilter] = useState<
    "ALL" | AdminPlan["key"]
  >("ALL");
  const [documentValidityTenantFilter, setDocumentValidityTenantFilter] = useState("");
  const [isDispatchingRadarDigest, setIsDispatchingRadarDigest] = useState(false);
  const [isDispatchingDocumentAlerts, setIsDispatchingDocumentAlerts] = useState(false);
  const [planState, setPlanState] = useState(plans);
  const [userState, setUserState] = useState(
    users.map((user) => ({
      ...user,
      planKey: user.subscription?.planKey ?? "FREE_TRIAL"
    }))
  );
  const [settingsState, setSettingsState] = useState({
    marketingHeroTitle: siteSettings.marketingHeroTitle ?? "",
    marketingHeroSubtitle: siteSettings.marketingHeroSubtitle ?? "",
    pricingFootnote: siteSettings.pricingFootnote ?? "",
    marketingHighlights: (siteSettings.marketingHighlights ?? []).join("\n"),
    aiProvider: siteSettings.aiProvider ?? "openai"
  });

  const metrics = useMemo(() => {
    const activePlans = planState.filter((plan) => plan.isActive).length;
    const aiPlans = planState.filter((plan) => plan.aiEnabled).length;
    const admins = userState.filter((user) => user.role === "ADMIN").length;
    const subscribed = userState.filter((user) => user.subscription).length;

    return { activePlans, aiPlans, admins, subscribed };
  }, [planState, userState]);
  const reportTotalEvents =
    aiOrchestrationMetrics.report.cacheHits +
    aiOrchestrationMetrics.report.cacheMisses +
    aiOrchestrationMetrics.report.failures;
  const reportCacheHitRate =
    reportTotalEvents > 0
      ? (aiOrchestrationMetrics.report.cacheHits / reportTotalEvents) * 100
      : 0;
  const chatTotalEvents =
    aiOrchestrationMetrics.chat.cacheHits +
    aiOrchestrationMetrics.chat.cacheMisses +
    aiOrchestrationMetrics.chat.failures;
  const chatCacheHitRate =
    chatTotalEvents > 0 ? (aiOrchestrationMetrics.chat.cacheHits / chatTotalEvents) * 100 : 0;
  const assistantTotalEvents =
    aiOrchestrationMetrics.assistant.cacheHits +
    aiOrchestrationMetrics.assistant.cacheMisses +
    aiOrchestrationMetrics.assistant.failures;
  const assistantCacheHitRate =
    assistantTotalEvents > 0
      ? (aiOrchestrationMetrics.assistant.cacheHits / assistantTotalEvents) * 100
      : 0;
  const trackedAiProviders =
    aiOrchestrationMetrics.providerHealth.report.length +
    aiOrchestrationMetrics.providerHealth.chat.length +
    aiOrchestrationMetrics.providerHealth.assistant.length;
  const aiProvidersInCooldown =
    aiOrchestrationMetrics.providerHealth.report.filter((item) => item.cooldownRemainingMs > 0).length +
    aiOrchestrationMetrics.providerHealth.chat.filter((item) => item.cooldownRemainingMs > 0).length +
    aiOrchestrationMetrics.providerHealth.assistant.filter((item) => item.cooldownRemainingMs > 0).length;

  const planByUserId = useMemo(
    () => new Map(userState.map((user) => [user.id, user.planKey])),
    [userState]
  );
  const normalizedDocumentTenantFilter = documentValidityTenantFilter.trim().toLowerCase();
  const normalizedDigestEmailFilter = digestEmailFilter.trim().toLowerCase();

  const filteredDocumentValidityIssues = useMemo(() => {
    return documentValidityMetrics.issues.filter((issue) => {
      const issuePlanKey = planByUserId.get(issue.userId) ?? "FREE_TRIAL";

      if (documentValidityPlanFilter !== "ALL" && issuePlanKey !== documentValidityPlanFilter) {
        return false;
      }

      if (!normalizedDocumentTenantFilter) {
        return true;
      }

      return [
        issue.userName,
        issue.userEmail,
        issue.tenantCnpj ?? "",
        formatCompanyIdentifier(issue.tenantCnpj)
      ]
        .join(" ")
        .toLowerCase()
        .includes(normalizedDocumentTenantFilter);
    });
  }, [
    documentValidityMetrics.issues,
    documentValidityPlanFilter,
    normalizedDocumentTenantFilter,
    planByUserId
  ]);

  const filteredDigestRecipients = useMemo(() => {
    if (!normalizedDigestEmailFilter) {
      return radarDigest.eligibleRecipients;
    }

    return radarDigest.eligibleRecipients.filter((recipient) =>
      [
        recipient.userName,
        recipient.userEmail,
        recipient.recipientEmail,
        formatCompanyIdentifier(recipient.cnpj)
      ]
        .join(" ")
        .toLowerCase()
        .includes(normalizedDigestEmailFilter)
    );
  }, [normalizedDigestEmailFilter, radarDigest.eligibleRecipients]);

  const filteredDigestDispatches = useMemo(() => {
    if (!normalizedDigestEmailFilter) {
      return radarDigest.recentDispatches;
    }

    return radarDigest.recentDispatches.filter((dispatch) =>
      [dispatch.recipientEmail, dispatch.userId, dispatch.weekKey]
        .join(" ")
        .toLowerCase()
        .includes(normalizedDigestEmailFilter)
    );
  }, [normalizedDigestEmailFilter, radarDigest.recentDispatches]);
  const digestRecipientOptions =
    filteredDigestRecipients.length > 0
      ? filteredDigestRecipients
      : radarDigest.eligibleRecipients;
  const selectedDigestRecipient =
    digestRecipientOptions.find((recipient) => recipient.userId === selectedDigestUserId) ??
    digestRecipientOptions[0] ??
    null;

  const showMessage = (text: string, tone: "success" | "error") => {
    setMessage(text);
    setMessageTone(tone);
  };

  const savePlan = async (plan: AdminPlan) => {
    setSavingPlanId(plan.id);

    try {
      const response = await fetch(`/api/admin/plans/${plan.id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          name: plan.name,
          description: plan.description ?? "",
          priceMonthlyCents: plan.priceMonthlyCents,
          analysesPerMonth: plan.analysesPerMonth,
          aiEnabled: plan.aiEnabled,
          exportEnabled: plan.exportEnabled,
          prioritySupport: plan.prioritySupport,
          teamSeats: plan.teamSeats,
          displayOrder: plan.displayOrder,
          isActive: plan.isActive
        })
      });

      const payload = (await response.json().catch(() => null)) as { error?: string } | null;

      if (!response.ok) {
        showMessage(payload?.error ?? "Falha ao salvar o plano.", "error");
        return;
      }

      showMessage(`Plano ${plan.name} atualizado.`, "success");
      router.refresh();
    } catch {
      showMessage("Falha de comunicação ao salvar o plano.", "error");
    } finally {
      setSavingPlanId((current) => (current === plan.id ? null : current));
    }
  };

  const exportDigestRecipientsCsv = () => {
    const csv = toCsv(
      [
        "usuario",
        "email_conta",
        "email_destino",
        "cnpj",
        "ultimo_envio",
        "ultima_semana",
        "itens_ultimo_envio"
      ],
      filteredDigestRecipients.map((recipient) => [
        recipient.userName,
        recipient.userEmail,
        recipient.recipientEmail,
        formatCompanyIdentifier(recipient.cnpj),
        recipient.lastDigestSentAt ? formatDateTime(recipient.lastDigestSentAt) : "",
        recipient.lastDigestWeekKey ?? "",
        recipient.lastDigestItemCount ?? ""
      ])
    );

    downloadCsvFile("radar-digest-destinatarios.csv", csv);
  };

  const exportDigestDispatchesCsv = () => {
    const csv = toCsv(
      ["enviado_em", "email_destino", "user_id", "semana", "itens"],
      filteredDigestDispatches.map((dispatch) => [
        formatDateTime(dispatch.sentAt),
        dispatch.recipientEmail,
        dispatch.userId,
        dispatch.weekKey,
        dispatch.itemCount
      ])
    );

    downloadCsvFile("radar-digest-historico.csv", csv);
  };

  const exportDocumentCoverageCsv = () => {
    const csv = toCsv(
      [
        "plano",
        "clientes_em_risco",
        "com_vencidos",
        "a_vencer",
        "alertados_hoje",
        "reengajados_d1_hoje",
        "cobertura_percentual"
      ],
      documentValidityMetrics.planBreakdown.map((item) => [
        PLAN_KEY_LABELS[item.planKey],
        item.affectedUsers,
        item.expiredUsers,
        item.expiringSoonUsers,
        item.sentTodayUsers,
        item.reengagementTodayUsers,
        item.sendCoveragePercent.toFixed(2)
      ])
    );

    downloadCsvFile("validade-documental-cobertura-planos.csv", csv);
  };

  const dispatchDocumentValidityAlerts = async (dryRun: boolean) => {
    setIsDispatchingDocumentAlerts(true);

    try {
      const response = await fetch("/api/admin/radar/digest", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          job: "DOCUMENT_VALIDITY_ALERTS",
          dryRun,
          planKey: documentValidityPlanFilter !== "ALL" ? documentValidityPlanFilter : undefined,
          windowDays: documentValidityMetrics.windowDays
        })
      });

      const payload = (await response.json().catch(() => null)) as
        | {
            error?: string;
            result?: {
              lockSkipped?: boolean;
              sentUsers: number;
              skippedUsers: number;
              failedUsers: number;
              reengagementUsers?: number;
            };
          }
        | null;

      if (!response.ok) {
        showMessage(payload?.error ?? "Falha ao disparar alertas documentais.", "error");
        return;
      }

      const sentUsers = payload?.result?.sentUsers ?? 0;
      const skippedUsers = payload?.result?.skippedUsers ?? 0;
      const failedUsers = payload?.result?.failedUsers ?? 0;
      const reengagementUsers = payload?.result?.reengagementUsers ?? 0;
      const lockSkipped = payload?.result?.lockSkipped === true;
      const modeLabel = dryRun ? "Simulação" : "Disparo";
      const tone: "success" | "error" = failedUsers > 0 ? "error" : "success";

      if (lockSkipped) {
        showMessage(
          "Rotina de alertas documentais já está em execução em outro processo. Tente novamente em alguns instantes.",
          "error"
        );
        return;
      }

      showMessage(
        `${modeLabel} de alertas documentais concluído: ${sentUsers} enviados, ${skippedUsers} ignorados, ${failedUsers} falhas, ${reengagementUsers} reengajamentos D+1.`,
        tone
      );
      router.refresh();
    } catch {
      showMessage("Falha de comunicação ao disparar alertas documentais.", "error");
    } finally {
      setIsDispatchingDocumentAlerts(false);
    }
  };

  const dispatchManualRadarDigest = async () => {
    const targetUserId = selectedDigestRecipient?.userId;

    if (!targetUserId) {
      showMessage("Selecione um cliente elegível para disparar o digest manual.", "error");
      return;
    }

    setIsDispatchingRadarDigest(true);

    try {
      const response = await fetch("/api/admin/radar/digest", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          job: "RADAR_DIGEST",
          userId: targetUserId,
          dryRun: false,
          force: true,
          maxUsers: 1
        })
      });

      const payload = (await response.json().catch(() => null)) as
        | {
            error?: string;
            result?: {
              queued?: number;
              sent?: number;
              skipped?: number;
              failed?: number;
            };
          }
        | null;

      if (!response.ok) {
        showMessage(payload?.error ?? "Falha ao disparar digest manual do Radar.", "error");
        return;
      }

      const sent = payload?.result?.sent ?? 0;
      const queued = payload?.result?.queued ?? 0;
      const skipped = payload?.result?.skipped ?? 0;
      const failed = payload?.result?.failed ?? 0;

      showMessage(
        `Digest manual disparado para ${selectedDigestRecipient.recipientEmail}: ${sent} enviados, ${queued} enfileirados, ${skipped} ignorados, ${failed} falhas.`,
        failed > 0 ? "error" : "success"
      );
      router.refresh();
    } catch {
      showMessage("Falha de comunicação ao disparar digest manual do Radar.", "error");
    } finally {
      setIsDispatchingRadarDigest(false);
    }
  };

  const saveSiteSettings = async () => {
    setIsSavingSiteSettings(true);

    try {
      const response = await fetch("/api/admin/site-settings", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          marketingHeroTitle: settingsState.marketingHeroTitle,
          marketingHeroSubtitle: settingsState.marketingHeroSubtitle,
          pricingFootnote: settingsState.pricingFootnote,
          aiProvider: settingsState.aiProvider,
          marketingHighlights: settingsState.marketingHighlights
            .split("\n")
            .map((item) => item.trim())
            .filter(Boolean)
        })
      });

      const payload = (await response.json().catch(() => null)) as { error?: string } | null;

      if (!response.ok) {
        showMessage(payload?.error ?? "Falha ao salvar as informações comerciais.", "error");
        return;
      }

      showMessage("Informações comerciais atualizadas.", "success");
      router.refresh();
    } catch {
      showMessage("Falha de comunicação ao salvar as informações comerciais.", "error");
    } finally {
      setIsSavingSiteSettings(false);
    }
  };

  const saveUser = (
    userId: string,
    role: "ADMIN" | "CUSTOMER",
    planKey: "FREE_TRIAL" | "STARTER" | "PRO" | "ENTERPRISE"
  ) => {
    setSavingUserId(userId);

    (async () => {
      try {
        const response = await fetch(`/api/admin/users/${userId}`, {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            role,
            planKey
          })
        });

        const payload = (await response.json().catch(() => null)) as { error?: string } | null;

        if (!response.ok) {
          showMessage(payload?.error ?? "Falha ao atualizar o usuário.", "error");
          return;
        }

        showMessage("Usuário atualizado.", "success");
        router.refresh();
      } catch {
        showMessage("Falha de comunicação ao atualizar o usuário.", "error");
      } finally {
        setSavingUserId((current) => (current === userId ? null : current));
      }
    })();
  };

  return (
    <div className="admin-page">
      {message ? (
        <div
          className={`rounded-[24px] border px-4 py-3 text-sm ${
            messageTone === "success"
              ? "border-success/20 bg-success/5 text-success"
              : "border-destructive/20 bg-destructive/5 text-destructive"
          }`}
        >
          {message}
        </div>
      ) : null}

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <MiniMetric label="Planos ativos" value={String(metrics.activePlans)} />
        <MiniMetric label="Planos com IA" value={String(metrics.aiPlans)} />
        <MiniMetric label="Admins" value={String(metrics.admins)} />
        <MiniMetric label="Usuários com plano" value={String(metrics.subscribed)} />
      </div>

      <Tabs defaultValue="plans" className="admin-page">
        <TabsList>
          <TabsTrigger value="plans">Planos</TabsTrigger>
          <TabsTrigger value="site">Conteúdo público</TabsTrigger>
          <TabsTrigger value="users">Usuários</TabsTrigger>
          <TabsTrigger value="radar">Radar</TabsTrigger>
          <TabsTrigger value="billing">Financeiro</TabsTrigger>
        </TabsList>

        <TabsContent value="plans" className="admin-page">
          <SectionIntro
            eyebrow="Monetização"
            title="Planos e preços"
            description="Mantenha a política comercial organizada sem concentrar todos os formulários da administração em uma única tela longa."
          />

          <div className="grid gap-5 xl:grid-cols-3">
            {planState.map((plan) => (
              <Card key={plan.id} className="surface-strong">
                <CardHeader>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="panel-label">{plan.key}</p>
                      <CardTitle className="mt-2">{plan.name}</CardTitle>
                      <p className="mt-2 text-sm text-muted-foreground">
                        Valor atual {formatCurrencyBRL(plan.priceMonthlyCents)}
                      </p>
                    </div>
                    <span className="admin-chip">
                      {plan.isActive ? "Ativo" : "Inativo"}
                    </span>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  <Field label="Nome">
                    <Input
                      value={plan.name}
                      onChange={(event) =>
                        setPlanState((current) =>
                          current.map((item) =>
                            item.id === plan.id ? { ...item, name: event.target.value } : item
                          )
                        )
                      }
                    />
                  </Field>

                  <Field label="Descrição">
                    <Textarea
                      className="min-h-[120px]"
                      value={plan.description ?? ""}
                      onChange={(event) =>
                        setPlanState((current) =>
                          current.map((item) =>
                            item.id === plan.id
                              ? { ...item, description: event.target.value }
                              : item
                          )
                        )
                      }
                    />
                  </Field>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Preço mensal (centavos)">
                      <Input
                        type="number"
                        value={String(plan.priceMonthlyCents)}
                        onChange={(event) =>
                          setPlanState((current) =>
                            current.map((item) =>
                              item.id === plan.id
                                ? {
                                    ...item,
                                    priceMonthlyCents: Number(event.target.value) || 0
                                  }
                                : item
                            )
                          )
                        }
                      />
                    </Field>

                    <Field label="Análises por mês">
                      <Input
                        type="number"
                        value={String(plan.analysesPerMonth)}
                        onChange={(event) =>
                          setPlanState((current) =>
                            current.map((item) =>
                              item.id === plan.id
                                ? {
                                    ...item,
                                    analysesPerMonth: Number(event.target.value) || 1
                                  }
                                : item
                            )
                          )
                        }
                      />
                    </Field>

                    <Field label="Assentos">
                      <Input
                        type="number"
                        value={String(plan.teamSeats)}
                        onChange={(event) =>
                          setPlanState((current) =>
                            current.map((item) =>
                              item.id === plan.id
                                ? {
                                    ...item,
                                    teamSeats: Number(event.target.value) || 1
                                  }
                                : item
                            )
                          )
                        }
                      />
                    </Field>

                    <Field label="Ordem de exibição">
                      <Input
                        type="number"
                        value={String(plan.displayOrder)}
                        onChange={(event) =>
                          setPlanState((current) =>
                            current.map((item) =>
                              item.id === plan.id
                                ? {
                                    ...item,
                                    displayOrder: Number(event.target.value) || 0
                                  }
                                : item
                            )
                          )
                        }
                      />
                    </Field>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <ToggleField
                      label="IA habilitada"
                      checked={plan.aiEnabled}
                      onChange={(checked) =>
                        setPlanState((current) =>
                          current.map((item) =>
                            item.id === plan.id ? { ...item, aiEnabled: checked } : item
                          )
                        )
                      }
                    />
                    <ToggleField
                      label="Exportação"
                      checked={plan.exportEnabled}
                      onChange={(checked) =>
                        setPlanState((current) =>
                          current.map((item) =>
                            item.id === plan.id ? { ...item, exportEnabled: checked } : item
                          )
                        )
                      }
                    />
                    <ToggleField
                      label="Suporte prioritário"
                      checked={plan.prioritySupport}
                      onChange={(checked) =>
                        setPlanState((current) =>
                          current.map((item) =>
                            item.id === plan.id
                              ? { ...item, prioritySupport: checked }
                              : item
                          )
                        )
                      }
                    />
                    <ToggleField
                      label="Plano ativo"
                      checked={plan.isActive}
                      onChange={(checked) =>
                        setPlanState((current) =>
                          current.map((item) =>
                            item.id === plan.id ? { ...item, isActive: checked } : item
                          )
                        )
                      }
                    />
                  </div>

                  <Button
                    onClick={() => savePlan(plan)}
                    disabled={savingPlanId === plan.id}
                    className="w-full"
                  >
                    {savingPlanId === plan.id ? "Salvando..." : "Salvar plano"}
                  </Button>
                </CardContent>
              </Card>
            ))}
          </div>
        </TabsContent>

        <TabsContent value="site" className="admin-page">
          <SectionIntro
            eyebrow="Site público"
            title="Conteúdo da landing e preços"
            description="Concentre título, subtítulo, destaques e rodapé comercial em uma área dedicada, com prévia textual ao lado."
          />

          <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(320px,0.8fr)]">
            <Card className="surface-strong">
              <CardHeader>
                <p className="panel-label">Editor comercial</p>
                <CardTitle className="mt-2">Textos públicos</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <Field label="Título principal">
                  <Input
                    value={settingsState.marketingHeroTitle}
                    onChange={(event) =>
                      setSettingsState((current) => ({
                        ...current,
                        marketingHeroTitle: event.target.value
                      }))
                    }
                  />
                </Field>

                <Field label="Subtítulo">
                  <Textarea
                    value={settingsState.marketingHeroSubtitle}
                    onChange={(event) =>
                      setSettingsState((current) => ({
                        ...current,
                        marketingHeroSubtitle: event.target.value
                      }))
                    }
                  />
                </Field>

                <Field label="Rodapé de preços">
                  <Textarea
                    className="min-h-[120px]"
                    value={settingsState.pricingFootnote}
                    onChange={(event) =>
                      setSettingsState((current) => ({
                        ...current,
                        pricingFootnote: event.target.value
                      }))
                    }
                  />
                </Field>

                <Field label="Destaques do produto">
                  <Textarea
                    className="min-h-[240px]"
                    value={settingsState.marketingHighlights}
                    onChange={(event) =>
                      setSettingsState((current) => ({
                        ...current,
                        marketingHighlights: event.target.value
                      }))
                    }
                  />
                </Field>


                <Field label="Provedor de IA (global)">
                  <select
                    className="flex h-11 w-full rounded-[18px] border border-input/90 bg-white/90 px-3 text-sm outline-none focus-visible:border-primary/40"
                    value={settingsState.aiProvider}
                    onChange={(event) =>
                      setSettingsState((current) => ({
                        ...current,
                        aiProvider: event.target.value as RuntimeAiProvider
                      }))
                    }
                  >
                    <option value="openai">OpenAI-compatible (OpenRouter)</option>
                    <option value="deepseek">DeepSeek</option>
                    <option value="groq">Groq</option>
                    <option value="gemini">Gemini</option>
                    <option value="ollama">Ollama</option>
                  </select>
                  <p className="mt-2 text-xs text-muted-foreground">
                    Esse provedor será usado no Assistente, Chat e Relatórios IA.
                  </p>
                </Field>
                <Button onClick={saveSiteSettings} disabled={isSavingSiteSettings}>
                  {isSavingSiteSettings ? "Salvando..." : "Salvar conteúdo comercial"}
                </Button>
              </CardContent>
            </Card>

            <Card className="surface-strong">
              <CardHeader>
                <p className="panel-label">Prévia textual</p>
                <CardTitle className="mt-2">Como o site está sendo comunicado</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="workspace-note">
                  <p className="panel-label">Headline</p>
                  <p className="mt-2 text-base font-semibold text-slate-900">
                    {settingsState.marketingHeroTitle || "Sem título definido"}
                  </p>
                </div>

                <div className="workspace-note">
                  <p className="panel-label">Subtítulo</p>
                  <p className="mt-2">
                    {settingsState.marketingHeroSubtitle || "Sem subtítulo definido"}
                  </p>
                </div>

                <div className="workspace-note">
                  <p className="panel-label">Destaques</p>
                  <ul className="mt-3 space-y-2">
                    {settingsState.marketingHighlights
                      .split("\n")
                      .map((item) => item.trim())
                      .filter(Boolean)
                      .map((item) => (
                        <li
                          key={item}
                          className="rounded-[18px] bg-white px-3 py-2 text-sm leading-6"
                        >
                          {item}
                        </li>
                      ))}
                  </ul>
                </div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="users" className="admin-page">
          <SectionIntro
            eyebrow="Acesso"
            title="Usuários e planos"
            description="Mantenha a base organizada por papel e assinatura, com uma tabela mais limpa e focada em ação."
          />

          <Card className="surface-strong">
            <CardHeader>
              <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
                <div>
                  <p className="panel-label">Base de acesso</p>
                  <CardTitle className="mt-2">Usuários cadastrados</CardTitle>
                </div>
                <div className="flex flex-wrap gap-2">
                  <span className="admin-chip">{userState.length} usuários</span>
                  <span className="admin-chip">{metrics.admins} administradores</span>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              <div className="overflow-hidden rounded-[28px] border border-border/70 bg-white/90">
                <Table>
                  <TableHeader className="bg-slate-50/90">
                    <TableRow className="hover:bg-slate-50/90">
                      <TableHead>Usuário</TableHead>
                      <TableHead>Papel</TableHead>
                      <TableHead>Plano</TableHead>
                      <TableHead>Análises</TableHead>
                      <TableHead>Período atual</TableHead>
                      <TableHead />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {userState.map((user) => (
                      <TableRow key={user.id}>
                        <TableCell>
                          <div className="space-y-1">
                            <p className="font-semibold text-slate-900">{user.name}</p>
                            <p className="text-xs text-muted-foreground">{user.email}</p>
                            <p className="text-xs text-muted-foreground">
                              Criado em {formatDateTime(user.createdAt)}
                            </p>
                          </div>
                        </TableCell>
                        <TableCell className="min-w-[180px]">
                          <select
                            className="flex h-11 w-full rounded-[18px] border border-input/90 bg-white/90 px-3 text-sm outline-none focus-visible:border-primary/40"
                            value={user.role}
                            onChange={(event) =>
                              setUserState((current) =>
                                current.map((item) =>
                                  item.id === user.id
                                    ? {
                                        ...item,
                                        role: event.target.value as "ADMIN" | "CUSTOMER"
                                      }
                                    : item
                                )
                              )
                            }
                          >
                            {Object.entries(USER_ROLE_LABELS).map(([value, label]) => (
                              <option key={value} value={value}>
                                {label}
                              </option>
                            ))}
                          </select>
                        </TableCell>
                        <TableCell className="min-w-[180px]">
                          <select
                            className="flex h-11 w-full rounded-[18px] border border-input/90 bg-white/90 px-3 text-sm outline-none focus-visible:border-primary/40"
                            value={user.planKey}
                            onChange={(event) =>
                              setUserState((current) =>
                                current.map((item) =>
                                  item.id === user.id
                                    ? {
                                        ...item,
                                        planKey: event.target.value as
                                          | "FREE_TRIAL"
                                          | "STARTER"
                                          | "PRO"
                                          | "ENTERPRISE"
                                      }
                                    : item
                                )
                              )
                            }
                          >
                            {Object.entries(PLAN_KEY_LABELS).map(([value, label]) => (
                              <option key={value} value={value}>
                                {label}
                              </option>
                            ))}
                          </select>
                        </TableCell>
                        <TableCell className="font-medium text-slate-700">
                          {user.analysesCount}
                        </TableCell>
                        <TableCell className="text-sm text-muted-foreground">
                          {user.subscription
                            ? `${user.subscription.status} até ${formatDateTime(
                                user.subscription.currentPeriodEnd
                              )}`
                            : "Sem assinatura ativa"}
                        </TableCell>
                        <TableCell className="text-right">
                          <Button
                            variant="outline"
                            onClick={() => saveUser(user.id, user.role, user.planKey)}
                            disabled={savingUserId === user.id}
                          >
                            {savingUserId === user.id ? "Salvando..." : "Salvar"}
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="radar" className="admin-page">
          <SectionIntro
            eyebrow="Observabilidade"
            title="Saúde das buscas do Radar"
            description="Monitore latência, falhas e origem das respostas para manter a busca rápida e confiável."
          />

          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            <MiniMetric
              label={`Buscas (${radarMetrics.windowDays} dias)`}
              value={String(radarMetrics.totalSearches)}
            />
            <MiniMetric
              label="Latência média"
              value={
                radarMetrics.averageLatencyMs != null
                  ? `${radarMetrics.averageLatencyMs} ms`
                  : "Sem dados"
              }
            />
            <MiniMetric
              label="Taxa de erro"
              value={`${radarMetrics.errorRatePercent.toFixed(2)}%`}
            />
            <MiniMetric
              label="Fonte mais usada"
              value={formatRadarSourceLabel(radarMetrics.mostUsedSource) || "Sem dados"}
            />
          </div>

          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
            <MiniMetric label="Clientes (base total)" value={String(saasReadiness.customers)} />
            <MiniMetric
              label="Assinaturas ativas"
              value={String(saasReadiness.activeSubscriptions)}
            />
            <MiniMetric label="CNPJ no perfil" value={String(saasReadiness.withCnpjProfile)} />
            <MiniMetric
              label="Preferências Radar"
              value={String(saasReadiness.withRadarPreferences)}
            />
            <MiniMetric
              label="Ativação completa"
              value={`${saasReadiness.fullyActivated} (${saasReadiness.fullyActivatedPercent.toFixed(1)}%)`}
            />
          </div>

          <Card className="surface-strong">
            <CardHeader>
              <p className="panel-label">Prontidão SaaS</p>
              <CardTitle className="mt-2">Funil de ativação de clientes</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {saasReadiness.funnel.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  Sem dados de ativação disponíveis no momento.
                </p>
              ) : (
                saasReadiness.funnel.map((step, index) => (
                  <div
                    key={step.key}
                    className="space-y-1 rounded-[18px] border border-border/70 bg-white/90 px-3 py-2"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <p className="text-sm font-medium text-slate-900">{step.label}</p>
                      <p className="text-xs text-muted-foreground">
                        {step.users} ({step.percentOfCustomers.toFixed(1)}%)
                      </p>
                    </div>
                    <div className="h-2 rounded-full bg-slate-100">
                      <div
                        className="h-full rounded-full bg-primary"
                        style={{
                          width: `${Math.max(0, Math.min(100, step.percentOfCustomers))}%`
                        }}
                      />
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      {index === 0
                        ? "Base inicial do funil."
                        : `Conversão da etapa anterior: ${(step.conversionFromPreviousPercent ?? 0).toFixed(1)}%`}
                    </p>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-7">
            <MiniMetric
              label="Cache hit IA (relatórios)"
              value={`${reportCacheHitRate.toFixed(1)}%`}
            />
            <MiniMetric
              label="Cache hit IA (chat)"
              value={`${chatCacheHitRate.toFixed(1)}%`}
            />
            <MiniMetric
              label="Cache hit IA (assistente)"
              value={`${assistantCacheHitRate.toFixed(1)}%`}
            />
            <MiniMetric
              label="Cache IA em memória"
              value={`${aiOrchestrationMetrics.cache.entries} itens`}
            />
            <MiniMetric
              label="IA em processamento"
              value={String(aiOrchestrationMetrics.cache.inFlight)}
            />
            <MiniMetric
              label="Provedores IA rastreados"
              value={String(trackedAiProviders)}
            />
            <MiniMetric
              label="Provedores em cooldown"
              value={String(aiProvidersInCooldown)}
            />
          </div>

          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {(["report", "chat", "assistant"] as const).map((scope) => (
              <Card key={`ai-provider-health-${scope}`} className="surface-strong">
                <CardContent className="space-y-3 pt-6">
                  <p className="panel-label">{formatAiScopeLabel(scope)}</p>
                  {aiOrchestrationMetrics.providerHealth[scope].length === 0 ? (
                    <p className="text-sm text-muted-foreground">
                      Sem eventos recentes de provedores neste escopo.
                    </p>
                  ) : (
                    aiOrchestrationMetrics.providerHealth[scope].map((item) => (
                      <MiniMetricRow
                        key={`${scope}-${item.provider}`}
                        label={`${formatAiProviderLabel(item.provider)}${item.cooldownRemainingMs > 0 ? " (cooldown)" : ""}`}
                        value={`${item.successRatePercent.toFixed(1)}% ok | ${item.failures} falha(s)`}
                      />
                    ))
                  )}
                </CardContent>
              </Card>
            ))}
          </div>

          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            <MiniMetric
              label={`Eventos monitorados (${monitoringMetrics.windowDays} dias)`}
              value={String(monitoringMetrics.totalEvents)}
            />
            <MiniMetric
              label="Eventos críticos/altos"
              value={String(monitoringMetrics.highSeverityEvents)}
            />
            <MiniMetric
              label="Alertas não lidos"
              value={String(monitoringMetrics.unreadEvents)}
            />
            <MiniMetric
              label="Falha de entrega"
              value={`${monitoringMetrics.deliveryFailureRatePercent.toFixed(2)}%`}
            />
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            {monitoringMetrics.channelBreakdown.map((item) => (
              <Card key={item.channel} className="surface-strong">
                <CardContent className="space-y-3 pt-6">
                  <p className="panel-label">{formatMonitoringChannelLabel(item.channel)}</p>
                  <MiniMetricRow label="Enviados" value={String(item.sent)} />
                  <MiniMetricRow label="Falhas" value={String(item.failed)} />
                  <MiniMetricRow
                    label="Taxa de falha"
                    value={`${item.failureRatePercent.toFixed(2)}%`}
                  />
                </CardContent>
              </Card>
            ))}
          </div>

          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-7">
            <MiniMetric
              label="Documentos vencidos"
              value={String(documentValidityMetrics.expiredCount)}
            />
            <MiniMetric
              label={`A vencer (${documentValidityMetrics.windowDays} dias)`}
              value={String(documentValidityMetrics.expiringSoonCount)}
            />
            <MiniMetric
              label="Alertas documentais totais"
              value={String(documentValidityMetrics.totalAlerts)}
            />
            <MiniMetric
              label="Clientes impactados"
              value={String(documentValidityMetrics.affectedUsers)}
            />
            <MiniMetric
              label="Alertas enviados hoje"
              value={String(documentValidityMetrics.dispatchToday.sentUsers)}
            />
            <MiniMetric
              label="Reengajados D+1 hoje"
              value={String(documentValidityMetrics.dispatchToday.reengagementUsers)}
            />
            <MiniMetric
              label="Cobertura hoje"
              value={`${documentValidityMetrics.dispatchToday.coveragePercent.toFixed(1)}%`}
            />
          </div>

          <Card className="surface-strong">
            <CardHeader>
              <p className="panel-label">Efetividade do alerta</p>
              <CardTitle className="mt-2">Cobertura diária por plano</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-muted-foreground">
                  Usuários alertados hoje: {documentValidityMetrics.dispatchToday.sentUsers}/
                  {documentValidityMetrics.dispatchToday.affectedUsers}
                  {" | "}Reengajados D+1: {documentValidityMetrics.dispatchToday.reengagementUsers}
                </p>
                <Button variant="outline" size="sm" onClick={exportDocumentCoverageCsv}>
                  Exportar cobertura (CSV)
                </Button>
              </div>
              <div className="overflow-x-auto rounded-[16px] border border-border/70">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Plano</TableHead>
                      <TableHead>Clientes em risco</TableHead>
                      <TableHead>Com vencidos</TableHead>
                      <TableHead>A vencer</TableHead>
                      <TableHead>Alertados hoje</TableHead>
                      <TableHead>Reengajados D+1</TableHead>
                      <TableHead>Cobertura</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {documentValidityMetrics.planBreakdown.map((item) => (
                      <TableRow key={item.planKey}>
                        <TableCell>{PLAN_KEY_LABELS[item.planKey]}</TableCell>
                        <TableCell>{item.affectedUsers}</TableCell>
                        <TableCell>{item.expiredUsers}</TableCell>
                        <TableCell>{item.expiringSoonUsers}</TableCell>
                        <TableCell>{item.sentTodayUsers}</TableCell>
                        <TableCell>{item.reengagementTodayUsers}</TableCell>
                        <TableCell>{item.sendCoveragePercent.toFixed(1)}%</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>

          <Card className="surface-strong">
            <CardHeader>
              <p className="panel-label">Validade documental</p>
              <CardTitle className="mt-2">Alertas críticos recentes</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_220px_auto] xl:items-end">
                <Field label="Filtrar por cliente/CNPJ">
                  <Input
                    value={documentValidityTenantFilter}
                    onChange={(event) => setDocumentValidityTenantFilter(event.target.value)}
                    placeholder="Ex.: 12.345.678/0001-99 ou nome do cliente"
                    maxLength={160}
                  />
                </Field>
                <Field label="Plano">
                  <select
                    className="h-10 w-full rounded-[14px] border border-border/70 bg-background px-3 text-sm"
                    value={documentValidityPlanFilter}
                    onChange={(event) =>
                      setDocumentValidityPlanFilter(event.target.value as "ALL" | AdminPlan["key"])
                    }
                  >
                    <option value="ALL">Todos os planos</option>
                    {(Object.keys(PLAN_KEY_LABELS) as AdminPlan["key"][]).map((planKey) => (
                      <option key={planKey} value={planKey}>
                        {PLAN_KEY_LABELS[planKey]}
                      </option>
                    ))}
                  </select>
                </Field>
                <div className="flex flex-wrap gap-2 xl:justify-end">
                  <Button
                    variant="outline"
                    onClick={() => dispatchDocumentValidityAlerts(true)}
                    disabled={isDispatchingDocumentAlerts}
                  >
                    Simular alerta
                  </Button>
                  <Button
                    onClick={() => dispatchDocumentValidityAlerts(false)}
                    disabled={isDispatchingDocumentAlerts}
                  >
                    {isDispatchingDocumentAlerts ? "Processando..." : "Disparar alertas"}
                  </Button>
                </div>
              </div>
              <p className="text-xs text-muted-foreground">
                Exibindo {filteredDocumentValidityIssues.length}/{documentValidityMetrics.issues.length}{" "}
                alertas críticos.
              </p>
              {filteredDocumentValidityIssues.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  Nenhum documento vencido ou próximo do vencimento no filtro atual.
                </p>
              ) : (
                filteredDocumentValidityIssues.map((issue) => {
                  const issuePlanKey = planByUserId.get(issue.userId) ?? "FREE_TRIAL";

                  return (
                    <div
                      key={issue.uploadedDocumentId}
                      className="rounded-[18px] border border-border/70 bg-white/90 px-3 py-3"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="space-y-0.5">
                          <p className="text-sm font-medium text-slate-900">{issue.originalName}</p>
                          <p className="text-xs text-muted-foreground">{issue.caseName}</p>
                          <p className="text-xs text-muted-foreground">
                            {issue.userName} · {issue.userEmail}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {PLAN_KEY_LABELS[issuePlanKey]} ·{" "}
                            {formatCompanyIdentifier(issue.tenantCnpj)}
                          </p>
                        </div>
                        <span
                          className={
                            issue.status === "EXPIRED"
                              ? "inline-flex rounded-full border border-rose-300/70 bg-rose-50 px-2 py-0.5 text-xs text-rose-700"
                              : "inline-flex rounded-full border border-amber-300/70 bg-amber-50 px-2 py-0.5 text-xs text-amber-700"
                          }
                        >
                          {formatDocumentValidityStatus(issue.status, issue.daysUntilExpiry)}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">
                        Validade detectada em {formatDateTime(issue.expiryDate)} · {issue.agency}
                      </p>
                    </div>
                  );
                })
              )}
            </CardContent>
          </Card>

          <div className="grid gap-4 md:grid-cols-3">
            <MiniMetric
              label="Destinos ativos no digest"
              value={String(radarDigest.enabledProfiles)}
            />
            <MiniMetric
              label="E-mails de destino customizados"
              value={String(radarDigest.withRecipientOverride)}
            />
            <MiniMetric
              label="Disparos enviados nesta semana"
              value={String(radarDigest.sentThisWeek)}
            />
          </div>

          <Card className="surface-strong">
            <CardContent className="space-y-3 pt-6">
              <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_auto] xl:items-end">
                <Field label="Filtrar por e-mail (conta/destino)">
                  <Input
                    value={digestEmailFilter}
                    onChange={(event) => setDigestEmailFilter(event.target.value)}
                    placeholder="Ex.: cristiano@empresa.com.br"
                    maxLength={120}
                  />
                </Field>
                <div className="flex flex-wrap gap-2 xl:justify-end">
                  <Button
                    variant="outline"
                    onClick={exportDigestRecipientsCsv}
                    disabled={filteredDigestRecipients.length === 0}
                  >
                    Exportar destinatarios (CSV)
                  </Button>
                  <Button
                    variant="outline"
                    onClick={exportDigestDispatchesCsv}
                    disabled={filteredDigestDispatches.length === 0}
                  >
                    Exportar historico (CSV)
                  </Button>
                </div>
              </div>
              <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_auto] xl:items-end">
                <Field label="Disparo manual por cliente">
                  <select
                    value={selectedDigestRecipient?.userId ?? ""}
                    onChange={(event) => setSelectedDigestUserId(event.target.value)}
                    className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground"
                  >
                    {digestRecipientOptions.length === 0 ? (
                      <option value="">Nenhum cliente elegível</option>
                    ) : (
                      digestRecipientOptions.map((recipient) => (
                        <option key={recipient.userId} value={recipient.userId}>
                          {recipient.userName} · {recipient.recipientEmail} ·{" "}
                          {formatCompanyIdentifier(recipient.cnpj)}
                        </option>
                      ))
                    )}
                  </select>
                </Field>
                <div className="flex flex-wrap gap-2 xl:justify-end">
                  <Button
                    onClick={dispatchManualRadarDigest}
                    disabled={isDispatchingRadarDigest || digestRecipientOptions.length === 0}
                  >
                    {isDispatchingRadarDigest ? "Disparando..." : "Disparar digest manual"}
                  </Button>
                </div>
              </div>
              <p className="text-xs text-muted-foreground">
                Destinatarios: {filteredDigestRecipients.length}/{radarDigest.eligibleRecipients.length}
                {" | "}Historico: {filteredDigestDispatches.length}/
                {radarDigest.recentDispatches.length}
              </p>
            </CardContent>
          </Card>

          <div className="grid gap-5 xl:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
            <Card className="surface-strong">
              <CardHeader>
                <p className="panel-label">Distribuicao por fonte</p>
                <CardTitle className="mt-2">Origem das respostas</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {radarMetrics.sourceBreakdown.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Sem logs de busca disponiveis.</p>
                ) : (
                  radarMetrics.sourceBreakdown.map((item) => (
                    <div
                      key={item.source}
                      className="space-y-1 rounded-[18px] border border-border/70 bg-white/90 px-3 py-2"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <p className="text-sm font-medium text-slate-900">
                          {formatRadarSourceLabel(item.source)}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {item.count} ({item.sharePercent.toFixed(1)}%)
                        </p>
                      </div>
                      <div className="h-2 rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-primary"
                          style={{
                            width: `${Math.max(0, Math.min(100, item.sharePercent))}%`
                          }}
                        />
                      </div>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>

            <Card className="surface-strong">
              <CardHeader>
                <p className="panel-label">Ultimas consultas</p>
                <CardTitle className="mt-2">Logs recentes do Radar</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="overflow-hidden rounded-2xl border border-border/80 bg-card shadow-sm">
                  <Table>
                    <TableHeader className="bg-slate-50/90">
                      <TableRow className="hover:bg-slate-50/90">
                        <TableHead>Quando</TableHead>
                        <TableHead>Fonte</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead>Latencia</TableHead>
                        <TableHead>Resultados</TableHead>
                        <TableHead>Filtro</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {radarMetrics.recentLogs.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={6} className="text-center text-muted-foreground">
                            Nenhum log disponivel.
                          </TableCell>
                        </TableRow>
                      ) : (
                        radarMetrics.recentLogs.slice(0, 40).map((log) => (
                          <TableRow key={log.id}>
                            <TableCell className="text-xs text-muted-foreground">
                              {formatDateTime(log.createdAt)}
                            </TableCell>
                            <TableCell className="text-xs">
                              {formatRadarSourceLabel(log.source)}
                            </TableCell>
                            <TableCell>
                              <span
                                className={
                                  log.success
                                    ? "inline-flex rounded-full border border-emerald-300/70 bg-emerald-50 px-2 py-0.5 text-xs text-emerald-700"
                                    : "inline-flex rounded-full border border-rose-300/70 bg-rose-50 px-2 py-0.5 text-xs text-rose-700"
                                }
                              >
                                {log.success ? "OK" : "Erro"}
                              </span>
                            </TableCell>
                            <TableCell className="text-xs text-muted-foreground">
                              {log.durationMs != null ? `${log.durationMs} ms` : "n/d"}
                            </TableCell>
                            <TableCell className="text-xs text-muted-foreground">
                              {log.returnedResults ?? 0}/{log.totalResults ?? 0}
                            </TableCell>
                            <TableCell className="max-w-[220px] truncate text-xs text-muted-foreground">
                              {log.query?.trim() ? log.query : "-"}
                              {!log.success && log.errorCode ? ` (${log.errorCode})` : ""}
                            </TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                </div>
              </CardContent>
            </Card>
          </div>

          <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <Card className="surface-strong">
              <CardHeader>
                <p className="panel-label">Digest semanal</p>
                <CardTitle className="mt-2">Destinatarios habilitados</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="overflow-hidden rounded-2xl border border-border/80 bg-card shadow-sm">
                  <Table>
                    <TableHeader className="bg-slate-50/90">
                      <TableRow className="hover:bg-slate-50/90">
                        <TableHead>Usuario</TableHead>
                        <TableHead>E-mail da conta</TableHead>
                        <TableHead>E-mail de destino</TableHead>
                        <TableHead>CNPJ</TableHead>
                        <TableHead>Ultimo envio</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredDigestRecipients.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={5} className="text-center text-muted-foreground">
                            Nenhum destinatario encontrado para este filtro.
                          </TableCell>
                        </TableRow>
                      ) : (
                        filteredDigestRecipients.map((recipient) => (
                          <TableRow key={recipient.userId}>
                            <TableCell className="text-xs font-medium text-slate-900">
                              {recipient.userName}
                            </TableCell>
                            <TableCell className="text-xs text-muted-foreground">
                              {recipient.userEmail}
                            </TableCell>
                            <TableCell className="text-xs text-slate-800">
                              {recipient.recipientEmail}
                            </TableCell>
                            <TableCell className="text-xs text-muted-foreground">
                              {formatCompanyIdentifier(recipient.cnpj)}
                            </TableCell>
                            <TableCell className="text-xs text-muted-foreground">
                              {recipient.lastDigestSentAt
                                ? `${formatDateTime(recipient.lastDigestSentAt)} | ${
                                    recipient.lastDigestItemCount ?? 0
                                  } itens (${recipient.lastDigestWeekKey ?? "sem semana"})`
                                : "Nunca enviado"}
                            </TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                </div>
              </CardContent>
            </Card>

            <Card className="surface-strong">
              <CardHeader>
                <p className="panel-label">Rastro operacional</p>
                <CardTitle className="mt-2">Historico de disparos</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="overflow-hidden rounded-2xl border border-border/80 bg-card shadow-sm">
                  <Table>
                    <TableHeader className="bg-slate-50/90">
                      <TableRow className="hover:bg-slate-50/90">
                        <TableHead>Quando</TableHead>
                        <TableHead>Destino</TableHead>
                        <TableHead>User ID</TableHead>
                        <TableHead>Semana</TableHead>
                        <TableHead>Itens</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredDigestDispatches.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={5} className="text-center text-muted-foreground">
                            Nenhum disparo encontrado para este filtro.
                          </TableCell>
                        </TableRow>
                      ) : (
                        filteredDigestDispatches.map((dispatch) => (
                          <TableRow key={dispatch.id}>
                            <TableCell className="text-xs text-muted-foreground">
                              {formatDateTime(dispatch.sentAt)}
                            </TableCell>
                            <TableCell className="text-xs text-slate-800">
                              {dispatch.recipientEmail}
                            </TableCell>
                            <TableCell className="max-w-[200px] truncate text-xs text-muted-foreground">
                              {dispatch.userId}
                            </TableCell>
                            <TableCell className="text-xs text-muted-foreground">
                              {dispatch.weekKey}
                            </TableCell>
                            <TableCell className="text-xs font-medium text-slate-900">
                              {dispatch.itemCount}
                            </TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                </div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="billing" className="admin-page">
          <SectionIntro
            eyebrow="Financeiro"
            title="Transações e receita"
            description="Acompanhe quem comprou, valores recebidos no mês e status de checkout."
          />

          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            <MiniMetric
              label={`Recebido em ${billing.monthLabel}`}
              value={formatCurrencyBRL(billing.receivedCentsInMonth)}
            />
            <MiniMetric
              label="Aprovadas no mês"
              value={String(billing.approvedTransactionsInMonth)}
            />
            <MiniMetric label="Compradores no mês" value={String(billing.buyersInMonth)} />
            <MiniMetric
              label="Taxa de aprovação"
              value={`${billing.approvalRatePercent.toFixed(2)}%`}
            />
          </div>

          <div className="grid gap-5 xl:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
            <Card className="surface-strong">
              <CardHeader>
                <p className="panel-label">Resumo mensal</p>
                <CardTitle className="mt-2">Status das transacoes</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <MiniMetricRow label="Pendentes" value={String(billing.pendingTransactionsInMonth)} />
                <MiniMetricRow label="Rejeitadas" value={String(billing.rejectedTransactionsInMonth)} />
                <MiniMetricRow label="Canceladas" value={String(billing.canceledTransactionsInMonth)} />
                <div className="rounded-[18px] border border-border/70 bg-white/90 px-3 py-2">
                  <p className="panel-label">Planos vendidos no mês</p>
                  <ul className="mt-2 space-y-2">
                    {billing.topPlansThisMonth.length === 0 ? (
                      <li className="text-sm text-muted-foreground">Sem vendas aprovadas neste mês.</li>
                    ) : (
                      billing.topPlansThisMonth.map((plan) => (
                        <li
                          key={plan.planKey}
                          className="flex items-center justify-between gap-2 text-sm"
                        >
                          <span>{PLAN_KEY_LABELS[plan.planKey]}</span>
                          <span className="text-muted-foreground">
                            {plan.count} ({formatCurrencyBRL(plan.amountCents)})
                          </span>
                        </li>
                      ))
                    )}
                  </ul>
                </div>
                <Button asChild variant="outline" className="w-full">
                  <Link href={"/admin/transacoes" as Route}>
                    Abrir pagina completa de transacoes
                  </Link>
                </Button>
              </CardContent>
            </Card>

            <Card className="surface-strong">
              <CardHeader>
                <p className="panel-label">Ultimas movimentacoes</p>
                <CardTitle className="mt-2">Transacoes recentes</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="overflow-hidden rounded-2xl border border-border/80 bg-card shadow-sm">
                  <Table>
                    <TableHeader className="bg-slate-50/90">
                      <TableRow className="hover:bg-slate-50/90">
                        <TableHead>Cliente</TableHead>
                        <TableHead>Plano</TableHead>
                        <TableHead>Valor</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead>Criada em</TableHead>
                        <TableHead>Paga em</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {billing.recentTransactions.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={6} className="text-center text-muted-foreground">
                            Nenhuma transacao encontrada.
                          </TableCell>
                        </TableRow>
                      ) : (
                        billing.recentTransactions.slice(0, 40).map((transaction) => (
                          <TableRow key={transaction.id}>
                            <TableCell>
                              <div className="space-y-1">
                                <p className="text-sm font-medium text-slate-900">{transaction.userName}</p>
                                <p className="text-xs text-muted-foreground">{transaction.userEmail}</p>
                              </div>
                            </TableCell>
                            <TableCell className="text-xs text-muted-foreground">
                              {PLAN_KEY_LABELS[transaction.planKey]}
                            </TableCell>
                            <TableCell className="text-xs text-muted-foreground">
                              {formatCurrencyBRL(transaction.amountCents)}
                            </TableCell>
                            <TableCell>
                              <span className={billingStatusBadgeClass(transaction.status)}>
                                {formatBillingStatusLabel(transaction.status)}
                              </span>
                            </TableCell>
                            <TableCell className="text-xs text-muted-foreground">
                              {formatDateTime(transaction.createdAt)}
                            </TableCell>
                            <TableCell className="text-xs text-muted-foreground">
                              {transaction.paidAt ? formatDateTime(transaction.paidAt) : "-"}
                            </TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                </div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}

function SectionIntro({
  eyebrow,
  title,
  description
}: {
  eyebrow: string;
  title: string;
  description: string;
}) {
  return (
    <section className="workspace-intro">
      <p className="panel-label">{eyebrow}</p>
      <h2 className="mt-2 text-2xl font-semibold md:text-[32px]">{title}</h2>
      <p className="mt-2 max-w-3xl text-sm leading-7 text-muted-foreground">{description}</p>
    </section>
  );
}

function MiniMetric({ label, value }: { label: string; value: string }) {
  return (
    <div className="workspace-stat-card">
      <p className="panel-label">{label}</p>
      <p className="mt-2 text-2xl font-semibold tracking-tight text-slate-900">{value}</p>
    </div>
  );
}

function MiniMetricRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between rounded-[14px] border border-border/70 bg-white/90 px-3 py-2">
      <p className="text-sm text-slate-700">{label}</p>
      <p className="text-sm font-semibold text-slate-900">{value}</p>
    </div>
  );
}

function formatAiScopeLabel(scope: "report" | "chat" | "assistant") {
  if (scope === "report") {
    return "Saude IA - Relatorios";
  }

  if (scope === "chat") {
    return "Saude IA - Chat";
  }

  return "Saude IA - Assistente";
}

function formatAiProviderLabel(provider: string) {
  const labels: Record<string, string> = {
    openai: "OpenAI",
    deepseek: "DeepSeek",
    groq: "Groq",
    gemini: "Gemini",
    ollama: "Ollama"
  };

  return labels[provider] ?? provider;
}

function formatRadarSourceLabel(source: string | null) {
  if (!source) {
    return null;
  }

  const labels: Record<string, string> = {
    "index-fresh": "Indice local (fresh)",
    "index-stale": "Indice local (stale)",
    "pncp-live": "PNCP ao vivo",
    "pncp-hybrid": "PNCP hibrido",
    "pncp-search-live": "PNCP search",
    "pncp-stale-cache": "Cache local stale",
    "memory-cache": "Cache em memoria",
    "route-memory-cache": "Cache rota (memoria)",
    "route-shared-cache": "Cache rota (Redis)",
    "route-persistent-cache": "Cache rota (persistente)"
  };

  return labels[source] ?? source;
}

function formatMonitoringChannelLabel(channel: "INAPP" | "EMAIL" | "WHATSAPP") {
  const labels: Record<"INAPP" | "EMAIL" | "WHATSAPP", string> = {
    INAPP: "Canal in-app",
    EMAIL: "Canal e-mail",
    WHATSAPP: "Canal WhatsApp"
  };

  return labels[channel];
}

function formatDocumentValidityStatus(status: "EXPIRED" | "EXPIRING_SOON", daysUntilExpiry: number) {
  if (status === "EXPIRED") {
    return `Vencido há ${Math.abs(daysUntilExpiry)} dia(s)`;
  }

  if (daysUntilExpiry === 0) {
    return "Vence hoje";
  }

  return `Vence em ${Math.max(daysUntilExpiry, 1)} dia(s)`;
}

function formatBillingStatusLabel(status: BillingOverview["recentTransactions"][number]["status"]) {
  const labels: Record<BillingOverview["recentTransactions"][number]["status"], string> = {
    PENDING: "Pendente",
    APPROVED: "Aprovada",
    REJECTED: "Rejeitada",
    CANCELED: "Cancelada"
  };

  return labels[status];
}

function billingStatusBadgeClass(status: BillingOverview["recentTransactions"][number]["status"]) {
  const base = "inline-flex rounded-full border px-2 py-0.5 text-xs";
  if (status === "APPROVED") {
    return `${base} border-emerald-300/70 bg-emerald-50 text-emerald-700`;
  }

  if (status === "PENDING") {
    return `${base} border-amber-300/70 bg-amber-50 text-amber-700`;
  }

  if (status === "REJECTED") {
    return `${base} border-rose-300/70 bg-rose-50 text-rose-700`;
  }

  return `${base} border-slate-300/70 bg-slate-50 text-slate-700`;
}

function csvEscape(value: string | number | null | undefined) {
  const text = value == null ? "" : String(value);
  if (!/[",\n\r]/.test(text)) {
    return text;
  }

  return `"${text.replace(/"/g, "\"\"")}"`;
}

function toCsv(
  headers: string[],
  rows: Array<Array<string | number | null | undefined>>
) {
  const headerLine = headers.map((value) => csvEscape(value)).join(",");
  const rowLines = rows.map((row) => row.map((value) => csvEscape(value)).join(","));
  return [headerLine, ...rowLines].join("\n");
}

function downloadCsvFile(filename: string, csvContent: string) {
  if (typeof window === "undefined") {
    return;
  }

  const blob = new Blob([`\uFEFF${csvContent}`], { type: "text/csv;charset=utf-8" });
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = objectUrl;
  anchor.download = filename;
  anchor.style.display = "none";
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(objectUrl);
}

function Field({
  label,
  children
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="space-y-2">
      <Label>{label}</Label>
      {children}
    </div>
  );
}

function ToggleField({
  label,
  checked,
  onChange
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex items-center justify-between rounded-[18px] border border-border/80 bg-secondary/35 px-3 py-3 text-sm text-slate-700">
      <span>{label}</span>
      <input
        type="checkbox"
        className="h-4 w-4 accent-slate-900"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
    </label>
  );
}
