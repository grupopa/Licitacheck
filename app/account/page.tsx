import Link from "next/link";
import {
  BriefcaseBusiness,
  CreditCard,
  Mail,
  ReceiptText,
  ShieldCheck
} from "lucide-react";

import { AccountProfileForm } from "@/components/account/account-profile-form";
import { AccountPrivacyCenter } from "@/components/account/account-privacy-center";
import { AccountSecurityPassword } from "@/components/account/account-security-password";
import { AccountSecuritySessions } from "@/components/account/account-security-sessions";
import { Badge } from "@/components/ui/badge";
import { Breadcrumb } from "@/components/navigation/breadcrumb";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  WorkspaceHeader,
  WorkspacePage
} from "@/components/workspace/ops-components";
import { getPlanLinkedCnpjLimit } from "@/lib/constants";
import { formatCnpj } from "@/lib/cnpj";
import { formatCurrencyBRL, formatDate } from "@/lib/format";
import {
  getWorkspaceModuleRequirement
} from "@/lib/tool-suite-access";
import { requireCurrentUser } from "@/server/auth/session";
import { countAnalysesInCurrentPeriod } from "@/server/billing/plan-service";
import { prisma } from "@/server/infra/database/db";
import { getUserPrivacyOverview } from "@/server/services/privacy/privacy-service";

export const dynamic = "force-dynamic";

const SUBSCRIPTION_STATUS_LABELS: Record<string, string> = {
  TRIALING: "Teste",
  ACTIVE: "Ativo",
  PAST_DUE: "Ajuste pendente",
  CANCELED: "Cancelado"
};

export default async function AccountPage() {
  const user = await requireCurrentUser();
  const businessProfile = await prisma.userBusinessProfile.findUnique({
    where: { userId: user.id }
  });

  const usage = await countAnalysesInCurrentPeriod(user.id);
  const privacyOverview = await getUserPrivacyOverview(user.id);
  const subscription = usage.subscription;
  const planLinkedCnpjLimit = getPlanLinkedCnpjLimit(subscription.plan.key);
  const competitorRequirement = getWorkspaceModuleRequirement(
    subscription.plan.key,
    "COMPETITOR_ANALYSIS"
  );
  const isEssentialView = !competitorRequirement.allowed;

  const billingSummary =
    subscription.plan.key === "FREE_TRIAL"
      ? `Acesso grátis até ${formatDate(subscription.currentPeriodEnd)}.`
      : subscription.plan.key === "ENTERPRISE"
        ? "Condições comerciais sob consulta com o time de vendas."
        : `${formatCurrencyBRL(subscription.plan.priceMonthlyCents)} por mês, com renovação em ${formatDate(subscription.currentPeriodEnd)}.`;

  const usagePercent = Math.min(100, Math.round((usage.count / Math.max(subscription.plan.analysesPerMonth, 1)) * 100));

  return (
    <WorkspacePage>
      <Breadcrumb
        items={[
          { label: "Configurações", href: "/account" },
          { label: "Conta" }
        ]}
        className="mb-3"
      />
      <WorkspaceHeader
        eyebrow="Conta"
        title={`Bem-vindo, ${user.name.split(/\s+/)[0]}`}
        description="Edite seus dados, gerencie privacidade e proteja sua conta."
        actions={
          <Button asChild variant="outline" size="sm">
            <Link href="/pricing">Ver planos</Link>
          </Button>
        }
      />

      <Tabs defaultValue="profile" className="space-y-6">
        <TabsList className="w-full justify-start border-b border-border rounded-none bg-transparent p-0 h-auto gap-0">
          {["profile", "privacy", "security"].map((tab) => (
            <TabsTrigger
              key={tab}
              value={tab}
              className="rounded-none border-b-2 border-transparent px-4 py-3 text-sm font-medium text-muted-foreground data-[state=active]:border-primary data-[state=active]:text-foreground data-[state=active]:bg-transparent data-[state=active]:shadow-none"
            >
              {tab === "profile" && "Perfil"}
              {tab === "privacy" && "Privacidade"}
              {tab === "security" && "Segurança"}
            </TabsTrigger>
          ))}
        </TabsList>

        <TabsContent value="profile" className="space-y-0">
          <div className="grid gap-6 xl:grid-cols-[minmax(0,1.3fr)_380px]">
            <section className="content-card">
              <header className="content-card-header">
                <div>
                  <h2 className="text-lg font-semibold text-foreground">Editar conta</h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Atualize nome, e-mail, empresa e dados de faturamento.
                  </p>
                </div>
              </header>
              <div className="content-card-body">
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
                    agendaReminderEnabled:
                      businessProfile?.agendaReminderEnabled ?? true,
                    opportunityDigestEmail:
                      businessProfile?.opportunityDigestEmail ??
                      (businessProfile?.opportunityDigestEnabled ? user.email : "")
                  }}
                  planName={subscription.plan.name}
                  planLinkedCnpjLimit={planLinkedCnpjLimit}
                />
              </div>
            </section>

            <div className="space-y-6">
              <section className="content-card">
                <header className="content-card-header">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="panel-label">Plano atual</p>
                      <h3 className="mt-2 text-lg font-semibold text-foreground">
                        {subscription.plan.name}
                      </h3>
                    </div>
                    <Badge variant={
                      subscription.status === "PAST_DUE" ? "warning" :
                      subscription.status === "CANCELED" ? "destructive" :
                      "success"
                    }>
                      {SUBSCRIPTION_STATUS_LABELS[subscription.status] ?? subscription.status}
                    </Badge>
                  </div>
                  <p className="mt-2 text-sm text-muted-foreground">{billingSummary}</p>
                </header>
                <div className="content-card-body space-y-4">
                  <div className="rounded-lg border border-border bg-muted p-4">
                    <div className="flex items-center justify-between gap-3 text-sm">
                      <span className="font-semibold text-foreground">Uso do ciclo atual</span>
                      <span className="text-muted-foreground">
                        {usage.count} / {subscription.plan.analysesPerMonth} análises
                      </span>
                    </div>
                    <Progress className="mt-3" value={usagePercent} />
                  </div>
                </div>
              </section>

              {!isEssentialView && (
                <section className="content-card">
                  <header className="content-card-header">
                    <div>
                      <p className="panel-label">Faturamento</p>
                      <h3 className="mt-2 text-lg font-semibold text-foreground">Resumo</h3>
                    </div>
                  </header>
                  <div className="content-card-body space-y-3">
                    <InfoBlock icon={Mail} label="E-mail de faturamento" value={user.billingEmail ?? "Não informado"} />
                    <InfoBlock icon={ReceiptText} label="Documento" value={user.billingDocument ?? "Não informado"} />
                    <InfoBlock icon={BriefcaseBusiness} label="Empresa" value={user.companyName ?? "Não informada"} />
                    <InfoBlock icon={ReceiptText} label="CNPJ inteligente" value={businessProfile?.cnpj ? formatCnpj(businessProfile.cnpj) : "Não informado"} />
                    <InfoBlock icon={CreditCard} label="Cobrança" value="Assinatura online via Mercado Pago" />
                  </div>
                </section>
              )}
            </div>
          </div>
        </TabsContent>

        <TabsContent value="privacy" className="space-y-0">
          <AccountPrivacyCenter
            initialOverview={{
              dsrSlaDays: privacyOverview.dsrSlaDays,
              consentVersion: privacyOverview.consentVersion,
              consents: privacyOverview.consents.map((c) => ({
                ...c,
                grantedAt: c.grantedAt?.toISOString() ?? null,
                revokedAt: c.revokedAt?.toISOString() ?? null,
                updatedAt: c.updatedAt?.toISOString() ?? null
              })),
              requests: privacyOverview.requests.map((r) => ({
                ...r,
                requestedAt: r.requestedAt.toISOString(),
                dueAt: r.dueAt?.toISOString() ?? null,
                resolvedAt: r.resolvedAt?.toISOString() ?? null,
                updatedAt: r.updatedAt.toISOString()
              }))
            }}
          />
        </TabsContent>

        <TabsContent value="security" className="space-y-6">
          <AccountSecurityPassword />
          <AccountSecuritySessions />
        </TabsContent>
      </Tabs>
    </WorkspacePage>
  );
}

function InfoBlock({ icon: Icon, label, value }: { icon: typeof ShieldCheck; label: string; value: string }) {
  return (
    <div className="flex items-center gap-3 rounded-lg border border-border bg-background p-3">
      <span className="icon-tile">
        <Icon className="h-4 w-4" />
      </span>
      <div className="min-w-0">
        <p className="text-sm font-semibold text-foreground">{label}</p>
        <p className="truncate text-sm leading-relaxed text-muted-foreground">{value}</p>
      </div>
    </div>
  );
}
