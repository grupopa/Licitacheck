import Link from "next/link";
import {
  ArrowRight,
  BriefcaseBusiness,
  CreditCard,
  Mail,
  ReceiptText,
  ShieldCheck,
  Sparkles,
  Users
} from "lucide-react";
import { AccountProfileForm } from "@/components/account/account-profile-form";
import { AccountPrivacyCenter } from "@/components/account/account-privacy-center";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { getPlanKeyLabel, getPlanLinkedCnpjLimit } from "@/lib/constants";
import { formatCnpj } from "@/lib/cnpj";
import { formatCurrencyBRL, formatDate } from "@/lib/format";
import {
  canAccessWorkspaceModule,
  getWorkspaceModuleRequirement
} from "@/lib/tool-suite-access";
import { requireCurrentUser } from "@/server/auth/session";
import { countAnalysesInCurrentPeriod } from "@/server/billing/plan-service";
import { prisma } from "@/server/db";
import { getUserPrivacyOverview } from "@/server/services/privacy/privacy-service";

export const dynamic = "force-dynamic";

const SUBSCRIPTION_STATUS_LABELS = {
  TRIALING: "Teste",
  ACTIVE: "Ativo",
  PAST_DUE: "Ajuste pendente",
  CANCELED: "Cancelado"
} as const;

export default async function AccountPage() {
  const user = await requireCurrentUser();
  const businessProfile = await prisma.userBusinessProfile.findUnique({
    where: {
      userId: user.id
    }
  });

  const usage = await countAnalysesInCurrentPeriod(user.id);
  const privacyOverview = await getUserPrivacyOverview(user.id);
  const subscription = usage.subscription;
  const currentPlanLabel = getPlanKeyLabel(subscription.plan.key);
  const planLinkedCnpjLimit = getPlanLinkedCnpjLimit(subscription.plan.key);
  const competitorRequirement = getWorkspaceModuleRequirement(
    subscription.plan.key,
    "COMPETITOR_ANALYSIS"
  );
  const canAccessCompetitor = canAccessWorkspaceModule(
    subscription.plan.key,
    "COMPETITOR_ANALYSIS"
  );
  const isEssentialView = !competitorRequirement.allowed;

  const billingSummary =
    subscription.plan.key === "FREE_TRIAL"
      ? `Acesso grátis até ${formatDate(subscription.currentPeriodEnd)}.`
      : `${formatCurrencyBRL(subscription.plan.priceMonthlyCents)} por mês, com renovação em ${formatDate(subscription.currentPeriodEnd)}.`;

  const usagePercent = Math.min(
    100,
    Math.round((usage.count / Math.max(subscription.plan.analysesPerMonth, 1)) * 100)
  );

  return (
    <div className="p-6 lg:p-8">
      <div className="mx-auto max-w-7xl space-y-6">
        {/* Header */}
        <div className="rounded-xl border border-[#E5E7EB] bg-white p-6">
          <div className="flex flex-col gap-5 xl:flex-row xl:items-end xl:justify-between">
            <div className="max-w-3xl">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#9CA3AF]">CONTA</p>
              <h2 className="mt-2 text-2xl font-semibold text-[#0B0F1A]">
                Bem-vindo, {user.name.split(/\s+/)[0]}
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-[#475467]">
                {isEssentialView
                  ? `Visão essencial da conta no plano ${currentPlanLabel}: perfil, consumo e próximos passos comerciais.`
                  : "Edite seus dados de contato, centralize informações de faturamento e acompanhe o resumo do plano sem poluir o restante da operação."}
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <Button asChild variant="outline">
                <Link href="/pricing">Ver planos</Link>
              </Button>
              <Button asChild variant="outline" className="gap-2 hover:bg-[#22C55E] hover:text-white hover:border-[#22C55E]">
                <Link href={canAccessCompetitor ? "/analyses/new" : "/opportunities/new"}>
                  {canAccessCompetitor ? "Nova análise" : "Nova revisão"}
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
            </div>
          </div>
        </div>

        {/* Two column layout */}
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1.3fr)_380px]">
          {/* Left column - Profile form */}
          <div className="rounded-xl border border-[#E5E7EB] bg-white">
            <div className="border-b border-[#E5E7EB] px-6 py-4">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#9CA3AF]">PERFIL E CONTATO</p>
              <h3 className="mt-2 text-lg font-semibold text-[#0B0F1A]">Editar conta do cliente</h3>
              <p className="mt-1 text-sm text-[#475467]">
                Atualize nome, e-mail de acesso, empresa e dados de faturamento para manter a conta
                pronta para operação e futura cobrança.
              </p>
            </div>
            <div className="p-6">
              <AccountProfileForm
                defaultValues={{
                  name: user.name,
                  email: user.email,
                  phone: user.phone ?? "",
                  companyName: user.companyName ?? "",
                  jobTitle: user.jobTitle ?? "",
                  billingEmail: user.billingEmail ?? "",
                  billingDocument: user.billingDocument ?? "",
                  billingAddress: user.billingAddress ?? "",
                  businessCnpj: businessProfile?.cnpj ? formatCnpj(businessProfile.cnpj) : "",
                  opportunityDigestEnabled:
                    businessProfile?.weeklyOpportunityDigestEnabled ??
                    businessProfile?.opportunityDigestEnabled ??
                    true,
                  opportunityDigestEmail:
                    businessProfile?.opportunityDigestEmail ??
                    (businessProfile?.opportunityDigestEnabled ? user.email : "")
                }}
                planName={subscription.plan.name}
                planLinkedCnpjLimit={planLinkedCnpjLimit}
              />
            </div>
          </div>

          {/* Right column - Plan info */}
          <div className="space-y-6">
            {/* Current plan card */}
            <div className="rounded-xl border border-[#E5E7EB] bg-white">
              <div className="border-b border-[#E5E7EB] px-6 py-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-[#9CA3AF]">PLANO ATUAL</p>
                    <h3 className="mt-2 text-lg font-semibold text-[#0B0F1A]">{subscription.plan.name}</h3>
                  </div>
                  <Badge variant="success">
                    {SUBSCRIPTION_STATUS_LABELS[subscription.status]}
                  </Badge>
                </div>
                <p className="mt-2 text-sm text-[#475467]">
                  {billingSummary}
                </p>
              </div>
              <div className="p-6 space-y-4">
                <div className="rounded-lg border border-[#E5E7EB] bg-[#F5F7FA] p-4">
                  <div className="flex items-center justify-between gap-3 text-sm">
                    <span className="font-semibold text-[#0B0F1A]">Uso do ciclo atual</span>
                    <span className="text-[#9CA3AF]">
                      {usage.count} / {subscription.plan.analysesPerMonth} análises
                    </span>
                  </div>
                  <Progress className="mt-3" value={usagePercent} />
                  <p className="mt-3 text-sm leading-relaxed text-[#475467]">
                    Acompanhe aqui o consumo mensal do plano para evitar surpresas durante as
                    diligências.
                  </p>
                </div>
                <SummaryRow
                  icon={Users}
                  label="Assentos"
                  value={`${subscription.plan.teamSeats} usuário(s) incluídos`}
                />
                {!isEssentialView ? (
                  <SummaryRow
                    icon={Sparkles}
                    label="IA assistiva"
                    value={
                      subscription.plan.aiEnabled
                        ? "Habilitada no plano"
                        : "Não incluída nesta assinatura"
                    }
                  />
                ) : null}
                {!isEssentialView ? (
                  <SummaryRow
                    icon={ShieldCheck}
                    label="Exportações"
                    value={
                      subscription.plan.exportEnabled
                        ? "Relatórios e impressão liberados"
                        : "Exportação indisponível"
                    }
                  />
                ) : null}
              </div>
            </div>

            {isEssentialView ? (
              <div className="rounded-xl border border-[#E5E7EB] bg-white">
                <div className="border-b border-[#E5E7EB] px-6 py-4">
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#9CA3AF]">
                    PRÓXIMO NÍVEL
                  </p>
                  <h3 className="mt-2 text-lg font-semibold text-[#0B0F1A]">Fluxo avançado</h3>
                  <p className="mt-1 text-sm text-[#475467]">
                    A análise de concorrente por CNPJ está disponível a partir do plano{" "}
                    {competitorRequirement.requiredPlanLabel}.
                  </p>
                </div>
                <div className="p-6">
                  <Button asChild size="sm" className="bg-[#2563EB] text-white hover:bg-[#1D4ED8]">
                    <Link href="/pricing">Ver upgrade</Link>
                  </Button>
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-[#E5E7EB] bg-white">
                <div className="border-b border-[#E5E7EB] px-6 py-4">
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#9CA3AF]">FATURAMENTO</p>
                  <h3 className="mt-2 text-lg font-semibold text-[#0B0F1A]">Resumo comercial</h3>
                  <p className="mt-1 text-sm text-[#475467]">
                    Altere plano em tempo real na página de preços e conclua a assinatura via Mercado
                    Pago.
                  </p>
                </div>
                <div className="p-6 space-y-4">
                  <InfoBlock
                    icon={Mail}
                    label="E-mail de faturamento"
                    value={user.billingEmail ?? "Não informado"}
                  />
                  <InfoBlock
                    icon={ReceiptText}
                    label="Documento"
                    value={user.billingDocument ?? "Não informado"}
                  />
                  <InfoBlock
                    icon={BriefcaseBusiness}
                    label="Empresa"
                    value={user.companyName ?? "Não informada"}
                  />
                  <InfoBlock
                    icon={ReceiptText}
                    label="CNPJ inteligente"
                    value={businessProfile?.cnpj ? formatCnpj(businessProfile.cnpj) : "Não informado"}
                  />
                  <InfoBlock
                    icon={Mail}
                    label="Digest de licitacoes"
                    value={
                      businessProfile?.opportunityDigestEnabled
                        ? `Ativo (${businessProfile.opportunityDigestEmail ?? user.email})`
                        : "Desativado"
                    }
                  />
                  <InfoBlock
                    icon={CreditCard}
                    label="Modelo de cobrança"
                    value="Assinatura online via Mercado Pago"
                  />
                  <div className="rounded-lg border border-dashed border-[#E5E7EB] bg-[#F5F7FA] p-4 text-sm leading-relaxed text-[#475467]">
                    Mantenha os dados de contato e faturamento atualizados para reduzir falhas em
                    pagamento, suporte e renovação.
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        <AccountPrivacyCenter
          initialOverview={{
            dsrSlaDays: privacyOverview.dsrSlaDays,
            consentVersion: privacyOverview.consentVersion,
            consents: privacyOverview.consents.map((consent) => ({
              ...consent,
              grantedAt: consent.grantedAt ? consent.grantedAt.toISOString() : null,
              revokedAt: consent.revokedAt ? consent.revokedAt.toISOString() : null,
              updatedAt: consent.updatedAt ? consent.updatedAt.toISOString() : null
            })),
            requests: privacyOverview.requests.map((request) => ({
              ...request,
              requestedAt: request.requestedAt.toISOString(),
              dueAt: request.dueAt ? request.dueAt.toISOString() : null,
              resolvedAt: request.resolvedAt ? request.resolvedAt.toISOString() : null,
              updatedAt: request.updatedAt.toISOString()
            }))
          }}
        />
      </div>
    </div>
  );
}

function SummaryRow({
  icon: Icon,
  label,
  value
}: {
  icon: typeof Users;
  label: string;
  value: string;
}) {
  return (
    <div className="flex items-start gap-3 rounded-lg border border-[#E5E7EB] bg-white p-4">
      <span className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-[#EFF6FF] text-[#2563EB]">
        <Icon className="h-4 w-4" />
      </span>
      <div className="min-w-0">
        <p className="text-sm font-semibold text-[#0B0F1A]">{label}</p>
        <p className="mt-1 text-sm leading-relaxed text-[#475467]">{value}</p>
      </div>
    </div>
  );
}

function InfoBlock({
  icon: Icon,
  label,
  value
}: {
  icon: typeof Mail;
  label: string;
  value: string;
}) {
  return (
    <div className="rounded-lg border border-[#E5E7EB] bg-white p-4">
      <div className="flex items-center gap-3">
        <span className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-[#EFF6FF] text-[#2563EB]">
          <Icon className="h-4 w-4" />
        </span>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-[#0B0F1A]">{label}</p>
          <p className="mt-1 break-words text-sm leading-relaxed text-[#475467]">{value}</p>
        </div>
      </div>
    </div>
  );
}

