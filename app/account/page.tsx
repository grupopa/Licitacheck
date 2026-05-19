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
import { Progress } from "@/components/ui/progress";
import {
  SectionCard,
  WorkspaceHeader,
  WorkspacePage
} from "@/components/workspace/ops-components";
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
    <WorkspacePage>
      <WorkspaceHeader
        eyebrow="Conta"
        title={`Bem-vindo, ${user.name.split(/\s+/)[0]}`}
        description={
          isEssentialView
            ? `Visão essencial da conta no plano ${currentPlanLabel}: perfil, consumo e próximos passos comerciais.`
            : "Edite seus dados de contato, centralize informações de faturamento e acompanhe o resumo do plano sem poluir o restante da operação."
        }
        actions={
          <>
            <Button asChild variant="outline">
              <Link href="/pricing">Ver planos</Link>
            </Button>
            <Button asChild className="gap-2">
              <Link href={canAccessCompetitor ? "/analyses/new" : "/opportunities/new"}>
                {canAccessCompetitor ? "Nova análise" : "Nova revisão"}
                <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
          </>
        }
      />

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.3fr)_380px]">
        <SectionCard
          title="Editar conta do cliente"
          subtitle="Atualize nome, e-mail de acesso, empresa e dados de faturamento para manter a conta pronta para operação e futura cobrança."
        >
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
                  dailyOpportunityDigestEnabled:
                    businessProfile?.dailyOpportunityDigestEnabled ?? false,
                  opportunityDigestEmail:
                    businessProfile?.opportunityDigestEmail ??
                    (businessProfile?.opportunityDigestEnabled ? user.email : ""),
                  commercialAreasOfExpertise:
                    (businessProfile?.areasOfExpertise ?? []).join("\n"),
                  commercialAverageTicketValue:
                    businessProfile?.averageTicketValueCents
                      ? String(Math.round(businessProfile.averageTicketValueCents / 100))
                      : "",
                  commercialMinimumMarginPercent:
                    businessProfile?.minimumMarginPercent != null
                      ? String(businessProfile.minimumMarginPercent)
                      : "",
                  commercialOperationalCapacity:
                    (businessProfile?.operationalCapacity ?? "media") as "baixa" | "media" | "alta",
                  commercialPreferredAgencies:
                    (businessProfile?.preferredAgencies ?? []).join("\n"),
                  commercialRestrictedAgencies:
                    (businessProfile?.restrictedAgencies ?? []).join("\n"),
                  commercialAvoidedKeywords:
                    (businessProfile?.avoidedKeywords ?? []).join(", ")
                }}
                planName={subscription.plan.name}
                planLinkedCnpjLimit={planLinkedCnpjLimit}
              />
        </SectionCard>

        <div className="space-y-6">
          <section className="content-card">
            <header className="content-card-header">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="panel-label">Plano atual</p>
                    <h3 className="mt-2 text-lg font-semibold text-foreground">{subscription.plan.name}</h3>
                  </div>
                  <Badge variant={
                    subscription.status === "PAST_DUE" ? "warning" :
                    subscription.status === "CANCELED" ? "destructive" :
                    "success"
                  }>
                    {SUBSCRIPTION_STATUS_LABELS[subscription.status]}
                  </Badge>
                </div>
                <p className="mt-2 text-sm text-muted-foreground">
                  {billingSummary}
                </p>
            </header>
            <div className="content-card-body space-y-4">
                <div className="subtle-card">
                  <div className="flex items-center justify-between gap-3 text-sm">
                    <span className="font-semibold text-foreground">Uso do ciclo atual</span>
                    <span className="text-muted-foreground">
                      {usage.count} / {subscription.plan.analysesPerMonth} análises
                    </span>
                  </div>
                  <Progress className="mt-3" value={usagePercent} />
                  <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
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
          </section>

            {isEssentialView ? (
              <section className="content-card">
                <header className="content-card-header">
                  <p className="panel-label">
                    PRÓXIMO NÍVEL
                  </p>
                  <h3 className="mt-2 text-lg font-semibold text-foreground">Fluxo avançado</h3>
                  <p className="mt-1 text-sm text-muted-foreground">
                    A análise de concorrente por CNPJ está disponível a partir do plano{" "}
                    {competitorRequirement.requiredPlanLabel}.
                  </p>
                </header>
                <div className="content-card-body">
                  <Button asChild size="sm">
                    <Link href="/pricing">Ver planos</Link>
                  </Button>
                </div>
              </section>
            ) : (
              <section className="content-card">
                <header className="content-card-header">
                  <div>
                  <p className="panel-label">Faturamento</p>
                  <h3 className="mt-2 text-lg font-semibold text-foreground">Resumo comercial</h3>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Altere plano em tempo real na página de preços e conclua a assinatura via Mercado
                    Pago.
                  </p>
                  </div>
                </header>
                <div className="content-card-body space-y-4">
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
                    label="Digest de licitações"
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
                  <div className="subtle-card border-dashed text-sm leading-relaxed text-muted-foreground">
                    Mantenha os dados de contato e faturamento atualizados para reduzir falhas em
                    pagamento, suporte e renovação.
                  </div>
                </div>
              </section>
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
    </WorkspacePage>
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
    <div className="subtle-card flex items-start gap-3 bg-card">
      <span className="icon-tile">
        <Icon className="h-4 w-4" />
      </span>
      <div className="min-w-0">
        <p className="text-sm font-semibold text-foreground">{label}</p>
        <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{value}</p>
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
    <div className="subtle-card bg-card">
      <div className="flex items-center gap-3">
        <span className="icon-tile">
          <Icon className="h-4 w-4" />
        </span>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-foreground">{label}</p>
          <p className="mt-1 break-words text-sm leading-relaxed text-muted-foreground">{value}</p>
        </div>
      </div>
    </div>
  );
}

