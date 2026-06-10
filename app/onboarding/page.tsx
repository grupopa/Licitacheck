import type { Route } from "next";
import Link from "next/link";
import { ArrowRight, CheckCircle2, Circle } from "lucide-react";

import { Button } from "@/components/ui/button";
import { BRAZIL_STATES } from "@/lib/brazil-geo";
import { getPlanKeyLabel, getPlanLinkedCnpjLimit } from "@/lib/constants";
import {
  canAccessToolSuiteFeature,
  canAccessWorkspaceModule,
  getWorkspaceModuleRequirement
} from "@/lib/tool-suite-access";
import { RadarTimeToValueWizard } from "@/components/radar/radar-time-to-value-wizard";
import {
  MetricCard,
  WorkspacePage,
  WorkspaceHeader,
  SectionCard
} from "@/components/workspace/ops-components";
import { requireCurrentUser } from "@/server/auth/session";
import { getInternalContent } from "@/server/admin/internal-content-service";
import { getUserDocumentValiditySummary } from "@/server/services/compliance/document-validity-service";
import { prisma } from "@/server/db";

type OnboardingStep = {
  id: string;
  title: string;
  description: string;
  done: boolean;
  href: string;
  cta: string;
};

export const dynamic = "force-dynamic";

export default async function OnboardingPage() {
  const user = await requireCurrentUser();
  const currentPlanLabel = getPlanKeyLabel(user.subscription.plan.key);
  const canAccessCompetitor = canAccessWorkspaceModule(
    user.subscription.plan.key,
    "COMPETITOR_ANALYSIS"
  );
  const competitorRequirement = getWorkspaceModuleRequirement(
    user.subscription.plan.key,
    "COMPETITOR_ANALYSIS"
  );
  const internalContent = await getInternalContent();
  const onboardingCopy = internalContent.onboarding;
  const isEssentialView = !competitorRequirement.allowed;
  const linkedCnpjLimit = getPlanLinkedCnpjLimit(user.subscription.plan.key);
  const [businessProfile, radarPreference, analysesCount, reportsCount, documentValidity] =
    await Promise.all([
      prisma.userBusinessProfile.findUnique({
        where: {
          userId: user.id
        },
        select: {
          cnpj: true,
          additionalCnpjs: true,
          companyName: true,
          tradeName: true,
          primaryCnaeCode: true,
          primaryCnaeDescription: true,
          secondaryCnaeDescriptions: true,
          keywordHints: true
        }
      }),
      prisma.radarPreference.findUnique({
        where: {
          userId: user.id
        },
        select: {
          keywords: true,
          ufs: true,
          modalities: true,
          city: true,
          daysBack: true
        }
      }),
      prisma.analysis.count({
        where: {
          userId: user.id
        }
      }),
      prisma.analysisSnapshot.count({
        where: {
          analysis: {
            is: {
              userId: user.id
            }
          }
        }
      }),
      getUserDocumentValiditySummary({
        userId: user.id,
        limit: 4
      }).catch(() => ({
        windowDays: 30,
        expiredCount: 0,
        expiringSoonCount: 0,
        totalAlerts: 0,
        issues: []
      }))
    ]);
  const linkedCnpjCount = businessProfile?.cnpj ? 1 + (businessProfile.additionalCnpjs?.length ?? 0) : 0;
  const canAddMoreCnpjs = linkedCnpjLimit > 1 && linkedCnpjCount < linkedCnpjLimit;

  const onboardingSteps: OnboardingStep[] = [
    {
      id: "profile",
      title: "Completar perfil da empresa",
      description:
        `Preencha CNPJ e dados da empresa para personalizar analises e recomendacoes. ` +
        `Plano atual: ate ${linkedCnpjLimit} CNPJ(s).`,
      done: Boolean(businessProfile?.cnpj?.trim()),
      href: "/account",
      cta: "Completar perfil"
    },
    {
      id: "first-analysis",
      title: canAccessCompetitor ? "Criar primeira análise" : "Criar primeira licitação",
      description: canAccessCompetitor
        ? "Inicie uma análise de concorrente ou licitação para abrir seu fluxo operacional."
        : "Inicie sua primeira licitação para começar o fluxo de decisão.",
      done: analysesCount > 0,
      href: canAccessCompetitor ? "/analyses/new" : "/opportunities/new",
      cta: canAccessCompetitor ? "Criar análise" : "Criar licitação"
    },
    {
      id: "first-report",
      title: "Concluir primeira análise",
      description:
        "Consolide checklist, riscos e recomendação final em uma análise executiva reutilizável.",
      done: reportsCount > 0,
      href: "/inicio",
      cta: "Abrir Início"
    },
    {
      id: "execution-coming-soon",
      title: "Automação de disputa e monitoramento",
      description:
        "Esses módulos estão em estabilização e serão liberados em breve.",
      done: false,
      href: "/ferramentas",
      cta: "Acompanhar novidades"
    }
  ];

  if (analysesCount > 0) {
    onboardingSteps.splice(2, 0, {
      id: "document-validity",
      title: "Resolver validade documental",
      description:
        "Revise certidões vencidas ou próximas do vencimento para evitar desclassificação por documentação.",
      done: documentValidity.totalAlerts === 0,
      href: "/inicio",
      cta: "Revisar validade"
    });
  }

  const visibleOnboardingSteps = isEssentialView
    ? onboardingSteps.filter((step) =>
        ["profile", "first-analysis", "first-report"].includes(step.id)
      )
    : onboardingSteps;
  const completedSteps = visibleOnboardingSteps.filter((step) => step.done).length;
  const onboardingProgressPercent = Math.round(
    (completedSteps / Math.max(visibleOnboardingSteps.length, 1)) * 100
  );
  const nextPendingStep = visibleOnboardingSteps.find((step) => !step.done);
  const primaryCtaHref =
    nextPendingStep?.href ?? (canAccessCompetitor ? "/analyses/new" : "/opportunities/new");
  const primaryCtaLabel =
    nextPendingStep?.cta ??
    (canAccessCompetitor ? "Começar primeira análise" : "Começar primeira licitação");
  return (
    <WorkspacePage>
      <WorkspaceHeader
        eyebrow={onboardingCopy.eyebrow}
        title={onboardingCopy.title}
        description={
          isEssentialView
            ? formatInternalCopy(onboardingCopy.essentialDescription, {
                plan: currentPlanLabel
              })
            : onboardingCopy.advancedDescription
        }
      />

      {onboardingCopy.showActivation ? (
        <SectionCard
          title={
            isEssentialView
              ? onboardingCopy.activationEssentialTitle
              : onboardingCopy.activationAdvancedTitle
          }
          subtitle={
            isEssentialView
              ? onboardingCopy.activationEssentialSubtitle
              : onboardingCopy.activationAdvancedSubtitle
          }
        >
        <RadarTimeToValueWizard
          states={BRAZIL_STATES}
          initialBusinessProfile={
            businessProfile
              ? {
                  cnpj: businessProfile.cnpj,
                  companyName: businessProfile.companyName,
                  tradeName: businessProfile.tradeName,
                  primaryCnaeCode: businessProfile.primaryCnaeCode,
                  primaryCnaeDescription: businessProfile.primaryCnaeDescription,
                  secondaryCnaeDescriptions: businessProfile.secondaryCnaeDescriptions,
                  keywordHints: businessProfile.keywordHints
                }
              : null
          }
          initialPreferences={
            radarPreference
              ? {
                  keywords: radarPreference.keywords ?? "",
                  ufs: radarPreference.ufs,
                  modalities: radarPreference.modalities,
                  city: radarPreference.city ?? "",
                  daysBack: radarPreference.daysBack
                }
              : null
          }
        />
      </SectionCard>
      ) : null}

      {onboardingCopy.showChecklist ? (
      <SectionCard
        title={onboardingCopy.checklistTitle}
        subtitle={
          isEssentialView
            ? onboardingCopy.checklistEssentialSubtitle
            : onboardingCopy.checklistAdvancedSubtitle
        }
      >
        <div className="space-y-5">
          <div className="grid gap-4 md:grid-cols-3">
            <MetricCard
              label="Progresso"
              value={`${onboardingProgressPercent}%`}
              tone={onboardingProgressPercent >= 100 ? "success" : "info"}
              hint={`${completedSteps}/${visibleOnboardingSteps.length} etapas concluídas`}
            />
            <MetricCard
              label="Casos criados"
              value={String(analysesCount)}
              hint="Análises ou licitações já iniciadas"
            />
            <MetricCard
              label="CNPJs vinculados"
              value={`${linkedCnpjCount}/${linkedCnpjLimit}`}
              tone={linkedCnpjCount >= linkedCnpjLimit ? "success" : "neutral"}
              hint={
                linkedCnpjLimit > 1
                  ? "Plano atual permite CNPJ adicional"
                  : "Upgrade para Empresa libera 2 CNPJs"
              }
            />
          </div>

          {canAddMoreCnpjs ? (
            <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-[#1E3A8A] dark:border-blue-800/60 dark:bg-blue-950/30 dark:text-blue-200">
              Seu plano permite mais 1 CNPJ. Vincule no perfil para ampliar a personalizacao do
              Radar por CNAE.
            </div>
          ) : null}

          <div className="h-2 overflow-hidden rounded-full bg-[#E5E7EB]">
            <div
              className="h-full rounded-full bg-[#2563EB] transition-all"
              style={{
                width: `${onboardingProgressPercent}%`
              }}
            />
          </div>

          <div className="grid gap-3">
            {visibleOnboardingSteps.map((step) => (
              <div
                key={step.id}
                className="flex flex-col gap-3 rounded-xl border border-border bg-white p-4 dark:bg-[#0B1220] md:flex-row md:items-center md:justify-between"
              >
                <div className="flex items-start gap-3">
                  {step.done ? (
                    <CheckCircle2 className="mt-0.5 h-5 w-5 text-[#16A34A]" />
                  ) : (
                    <Circle className="mt-0.5 h-5 w-5 text-muted-foreground" />
                  )}
                  <div>
                    <p className="text-sm font-semibold text-foreground">{step.title}</p>
                    <p className="mt-1 text-sm text-muted-foreground">{step.description}</p>
                  </div>
                </div>

                {!step.done ? (
                  <Button asChild variant="outline" className="border-[#D7DEEA] dark:border-[#334155] dark:bg-[#0F172A] dark:text-slate-200 dark:hover:bg-[#1E293B]">
                    <Link href={step.href as Route}>{step.cta}</Link>
                  </Button>
                ) : (
                  <span className="inline-flex items-center rounded-full border border-[#BBF7D0] bg-[#F0FDF4] px-2.5 py-1 text-xs font-semibold text-[#166534] dark:border-emerald-800/70 dark:bg-emerald-950/50 dark:text-emerald-200">
                    Concluído
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      </SectionCard>
      ) : null}

      {onboardingCopy.showNextAction ? (
      <SectionCard
        title={onboardingCopy.nextActionTitle}
        subtitle={onboardingCopy.nextActionSubtitle}
      >
        <div className="flex flex-col items-center justify-center gap-4 py-6">
          <p className="text-sm text-muted-foreground text-center max-w-md">
            {nextPendingStep
              ? `Próximo passo recomendado: ${nextPendingStep.title}.`
              : "Checklist concluído. Você já pode operar com fluxo completo na plataforma."}
          </p>

          <Button
            asChild
            size="lg"
            className="bg-primary text-primary-foreground hover:bg-primary/95 gap-2"
          >
            <Link href={primaryCtaHref as Route}>
              {primaryCtaLabel}
              <ArrowRight className="h-4 w-4" />
            </Link>
          </Button>

          <p className="text-xs text-muted-foreground">
            {onboardingCopy.nextActionFooter}
          </p>
        </div>
      </SectionCard>
      ) : null}
    </WorkspacePage>
  );
}

function formatInternalCopy(template: string, values: Record<string, string>) {
  return Object.entries(values).reduce(
    (current, [key, value]) => current.replaceAll(`{${key}}`, value),
    template
  );
}
