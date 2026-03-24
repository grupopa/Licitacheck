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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { formatCnpj } from "@/lib/cnpj";
import { formatCurrencyBRL, formatDate } from "@/lib/format";
import { requireCurrentUser } from "@/server/auth/session";
import { countAnalysesInCurrentPeriod } from "@/server/billing/plan-service";
import { prisma } from "@/server/db";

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
  const subscription = usage.subscription;
  const canAccessCompetitor = subscription.plan.key !== "FREE_TRIAL";
  const billingSummary =
    subscription.plan.key === "FREE_TRIAL"
      ? `Acesso grÃ¡tis atÃ© ${formatDate(subscription.currentPeriodEnd)}.`
      : `${formatCurrencyBRL(subscription.plan.priceMonthlyCents)} por mÃªs, com renovaÃ§Ã£o em ${formatDate(subscription.currentPeriodEnd)}.`;
  const usagePercent = Math.min(
    100,
    Math.round((usage.count / Math.max(subscription.plan.analysesPerMonth, 1)) * 100)
  );

  return (
    <div className="space-y-5">
      <section className="surface px-7 py-6">
        <div className="flex flex-col gap-5 xl:flex-row xl:items-end xl:justify-between">
          <div className="max-w-3xl">
            <p className="panel-label">Conta</p>
            <h2 className="mt-2 text-2xl font-semibold md:text-[34px]">
              Bem-vindo, {user.name.split(/\s+/)[0]}
            </h2>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              Edite seus dados de contato, centralize informaÃ§Ãµes de faturamento e acompanhe o
              resumo do plano sem poluir o restante da operaÃ§Ã£o.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Button asChild variant="outline">
              <Link href="/pricing">Ver planos</Link>
            </Button>
            <Button asChild>
              <Link href={canAccessCompetitor ? "/analyses/new" : "/opportunities/new"} className="gap-2">
                {canAccessCompetitor ? "Nova anÃ¡lise" : "Nova revisÃ£o"}
                <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
          </div>
        </div>
      </section>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.3fr)_380px]">
        <Card className="surface-strong">
          <CardHeader>
            <p className="panel-label">Perfil e contato</p>
            <CardTitle className="mt-2 text-2xl">Editar conta do cliente</CardTitle>
            <CardDescription>
              Atualize nome, e-mail de acesso, empresa e dados de faturamento para manter a conta
              pronta para operaÃ§Ã£o e futura cobranÃ§a.
            </CardDescription>
          </CardHeader>
          <CardContent>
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
                opportunityDigestEnabled: businessProfile?.opportunityDigestEnabled ?? false,
                opportunityDigestEmail:
                  businessProfile?.opportunityDigestEmail ??
                  (businessProfile?.opportunityDigestEnabled ? user.email : "")
              }}
            />
          </CardContent>
        </Card>

        <div className="space-y-5">
          <Card className="surface">
            <CardHeader>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="panel-label">Plano atual</p>
                  <CardTitle className="mt-2">{subscription.plan.name}</CardTitle>
                </div>
                <Badge variant="success">
                  {SUBSCRIPTION_STATUS_LABELS[subscription.status]}
                </Badge>
              </div>
              <CardDescription>
                {billingSummary}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="rounded-[24px] border border-border/70 bg-slate-50/90 p-4">
                <div className="flex items-center justify-between gap-3 text-sm">
                  <span className="font-semibold text-slate-900">Uso do ciclo atual</span>
                  <span className="text-muted-foreground">
                    {usage.count} / {subscription.plan.analysesPerMonth} anÃ¡lises
                  </span>
                </div>
                <Progress className="mt-3" value={usagePercent} />
                <p className="mt-3 text-sm leading-6 text-muted-foreground">
                  Acompanhe aqui o consumo mensal do plano para evitar surpresas durante as
                  diligÃªncias.
                </p>
              </div>

              <SummaryRow
                icon={Users}
                label="Assentos"
                value={`${subscription.plan.teamSeats} usuÃ¡rio(s) incluÃ­dos`}
              />
              <SummaryRow
                icon={Sparkles}
                label="IA assistiva"
                value={
                  subscription.plan.aiEnabled
                    ? "Habilitada no plano"
                    : "NÃ£o incluÃ­da nesta assinatura"
                }
              />
              <SummaryRow
                icon={ShieldCheck}
                label="ExportaÃ§Ãµes"
                value={
                  subscription.plan.exportEnabled
                    ? "RelatÃ³rios e impressÃ£o liberados"
                    : "ExportaÃ§Ã£o indisponÃ­vel"
                }
              />
            </CardContent>
          </Card>

          <Card className="surface">
            <CardHeader>
              <p className="panel-label">Faturamento</p>
              <CardTitle className="mt-2">Resumo comercial</CardTitle>
              <CardDescription>
                Altere plano em tempo real na pÃ¡gina de preÃ§os e conclua a assinatura via Mercado
                Pago.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <InfoBlock
                icon={Mail}
                label="E-mail de faturamento"
                value={user.billingEmail ?? "NÃ£o informado"}
              />
              <InfoBlock
                icon={ReceiptText}
                label="Documento"
                value={user.billingDocument ?? "NÃ£o informado"}
              />
              <InfoBlock
                icon={BriefcaseBusiness}
                label="Empresa"
                value={user.companyName ?? "NÃ£o informada"}
              />
              <InfoBlock
                icon={ReceiptText}
                label="CNPJ inteligente"
                value={businessProfile?.cnpj ? formatCnpj(businessProfile.cnpj) : "NÃ£o informado"}
              />
              <InfoBlock
                icon={Mail}
                label="Digest de oportunidades"
                value={
                  businessProfile?.opportunityDigestEnabled
                    ? `Ativo (${businessProfile.opportunityDigestEmail ?? user.email})`
                    : "Desativado"
                }
              />
              <InfoBlock
                icon={CreditCard}
                label="Modelo de cobranÃ§a"
                value="Assinatura online via Mercado Pago"
              />

              <div className="rounded-[22px] border border-dashed border-border/80 bg-secondary/40 px-4 py-4 text-sm leading-6 text-slate-700">
                Mantenha os dados de contato e faturamento atualizados para reduzir falhas em
                pagamento, suporte e renovaÃ§Ã£o.
              </div>
            </CardContent>
          </Card>
        </div>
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
    <div className="flex items-start gap-3 rounded-[22px] border border-border/70 bg-white/80 px-4 py-4">
      <span className="inline-flex h-10 w-10 items-center justify-center rounded-2xl bg-secondary text-primary">
        <Icon className="h-4 w-4" />
      </span>
      <div className="min-w-0">
        <p className="text-sm font-semibold text-slate-900">{label}</p>
        <p className="mt-1 text-sm leading-6 text-muted-foreground">{value}</p>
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
    <div className="rounded-[22px] border border-border/70 bg-white/78 px-4 py-4">
      <div className="flex items-center gap-3">
        <span className="inline-flex h-10 w-10 items-center justify-center rounded-2xl bg-secondary text-primary">
          <Icon className="h-4 w-4" />
        </span>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-slate-900">{label}</p>
          <p className="mt-1 break-words text-sm leading-6 text-muted-foreground">{value}</p>
        </div>
      </div>
    </div>
  );
}



