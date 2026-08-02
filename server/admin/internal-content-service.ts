import { Prisma } from "@prisma/client";

import { prisma } from "@/server/infra/database/db";

export type InternalContentPayload = {
  onboarding: {
    eyebrow: string;
    title: string;
    essentialDescription: string;
    advancedDescription: string;
    activationEssentialTitle: string;
    activationAdvancedTitle: string;
    activationEssentialSubtitle: string;
    activationAdvancedSubtitle: string;
    showActivation: boolean;
    checklistTitle: string;
    checklistEssentialSubtitle: string;
    checklistAdvancedSubtitle: string;
    showChecklist: boolean;
    nextActionTitle: string;
    nextActionSubtitle: string;
    nextActionFooter: string;
    showNextAction: boolean;
  };
  sidebar: {
    operationLabel: string;
    accountLabel: string;
    dashboardLabel: string;
    radarLabel: string;
    mapLabel: string;
    monitoringLabel: string;
    competitorLabel: string;
    qualificationLabel: string;
    pipelineLabel: string;
    biddingLabel: string;
    reportsLabel: string;
    toolsLabel: string;
    adminLabel: string;
    privacyLabel: string;
    settingsLabel: string;
    plansLabel: string;
    footerTitle: string;
    footerText: string;
    showFooter: boolean;
  };
};

const INTERNAL_CONTENT_SETTING_KEY = "workspace.internalContent";

export const DEFAULT_INTERNAL_CONTENT: InternalContentPayload = {
  onboarding: {
    eyebrow: "Bem-vindo",
    title: "Você não precisa mais entrar no escuro em licitações",
    essentialDescription:
      "Visão essencial ativa no plano {plan}. Foque no cadastro, primeira análise e decisão operacional.",
    advancedDescription:
      "Em poucos passos, vamos te mostrar como decidir melhor antes de participar.",
    activationEssentialTitle: "Ativação inicial em 5 minutos",
    activationAdvancedTitle: "Ativacao expressa",
    activationEssentialSubtitle:
      "Preencha CNPJ/CNAE e comece com licitacoes priorizadas no primeiro acesso.",
    activationAdvancedSubtitle:
      "Wizard guiado para personalizar por CNPJ/CNAE e mostrar licitacoes no primeiro acesso",
    showActivation: true,
    checklistTitle: "Voce esta a poucos passos de comecar",
    checklistEssentialSubtitle: "Checklist enxuto para comecar rapido sem sobrecarga.",
    checklistAdvancedSubtitle: "Checklist pratico para acelerar valor no primeiro uso.",
    showChecklist: true,
    nextActionTitle: "Proxima acao recomendada",
    nextActionSubtitle: "Uma unica acao principal para continuar sem ruido.",
    nextActionFooter: "Ative cada etapa para destravar mais valor no dia a dia",
    showNextAction: true
  },
  sidebar: {
    operationLabel: "Operacao",
    accountLabel: "Conta",
    dashboardLabel: "Início",
    radarLabel: "Radar de Oportunidades",
    mapLabel: "Mapa",
    monitoringLabel: "Monitoramento",
    competitorLabel: "Inteligência",
    qualificationLabel: "Habilitação",
    pipelineLabel: "Minhas Licitações",
    biddingLabel: "Lances",
    reportsLabel: "Analises",
    toolsLabel: "Ferramentas",
    adminLabel: "Admin",
    privacyLabel: "Privacidade",
    settingsLabel: "Configuracoes",
    plansLabel: "Planos",
    footerTitle: "Fluxo",
    footerText: "Encontrar, avaliar, decidir e agir com trilha operacional clara.",
    showFooter: true
  }
};

function readString(value: unknown, fallback: string) {
  return typeof value === "string" ? value : fallback;
}

function readBoolean(value: unknown, fallback: boolean) {
  return typeof value === "boolean" ? value : fallback;
}

export function normalizeInternalContent(value: unknown): InternalContentPayload {
  const source = value && typeof value === "object" ? value as Partial<InternalContentPayload> : {};
  const onboarding: Partial<InternalContentPayload["onboarding"]> =
    source.onboarding && typeof source.onboarding === "object" ? source.onboarding : {};
  const sidebar: Partial<InternalContentPayload["sidebar"]> =
    source.sidebar && typeof source.sidebar === "object" ? source.sidebar : {};

  return {
    onboarding: {
      eyebrow: readString(onboarding.eyebrow, DEFAULT_INTERNAL_CONTENT.onboarding.eyebrow),
      title: readString(onboarding.title, DEFAULT_INTERNAL_CONTENT.onboarding.title),
      essentialDescription: readString(
        onboarding.essentialDescription,
        DEFAULT_INTERNAL_CONTENT.onboarding.essentialDescription
      ),
      advancedDescription: readString(
        onboarding.advancedDescription,
        DEFAULT_INTERNAL_CONTENT.onboarding.advancedDescription
      ),
      activationEssentialTitle: readString(
        onboarding.activationEssentialTitle,
        DEFAULT_INTERNAL_CONTENT.onboarding.activationEssentialTitle
      ),
      activationAdvancedTitle: readString(
        onboarding.activationAdvancedTitle,
        DEFAULT_INTERNAL_CONTENT.onboarding.activationAdvancedTitle
      ),
      activationEssentialSubtitle: readString(
        onboarding.activationEssentialSubtitle,
        DEFAULT_INTERNAL_CONTENT.onboarding.activationEssentialSubtitle
      ),
      activationAdvancedSubtitle: readString(
        onboarding.activationAdvancedSubtitle,
        DEFAULT_INTERNAL_CONTENT.onboarding.activationAdvancedSubtitle
      ),
      showActivation: readBoolean(
        onboarding.showActivation,
        DEFAULT_INTERNAL_CONTENT.onboarding.showActivation
      ),
      checklistTitle: readString(
        onboarding.checklistTitle,
        DEFAULT_INTERNAL_CONTENT.onboarding.checklistTitle
      ),
      checklistEssentialSubtitle: readString(
        onboarding.checklistEssentialSubtitle,
        DEFAULT_INTERNAL_CONTENT.onboarding.checklistEssentialSubtitle
      ),
      checklistAdvancedSubtitle: readString(
        onboarding.checklistAdvancedSubtitle,
        DEFAULT_INTERNAL_CONTENT.onboarding.checklistAdvancedSubtitle
      ),
      showChecklist: readBoolean(
        onboarding.showChecklist,
        DEFAULT_INTERNAL_CONTENT.onboarding.showChecklist
      ),
      nextActionTitle: readString(
        onboarding.nextActionTitle,
        DEFAULT_INTERNAL_CONTENT.onboarding.nextActionTitle
      ),
      nextActionSubtitle: readString(
        onboarding.nextActionSubtitle,
        DEFAULT_INTERNAL_CONTENT.onboarding.nextActionSubtitle
      ),
      nextActionFooter: readString(
        onboarding.nextActionFooter,
        DEFAULT_INTERNAL_CONTENT.onboarding.nextActionFooter
      ),
      showNextAction: readBoolean(
        onboarding.showNextAction,
        DEFAULT_INTERNAL_CONTENT.onboarding.showNextAction
      )
    },
    sidebar: {
      operationLabel: readString(sidebar.operationLabel, DEFAULT_INTERNAL_CONTENT.sidebar.operationLabel),
      accountLabel: readString(sidebar.accountLabel, DEFAULT_INTERNAL_CONTENT.sidebar.accountLabel),
      dashboardLabel: readString(sidebar.dashboardLabel, DEFAULT_INTERNAL_CONTENT.sidebar.dashboardLabel),
      radarLabel: readString(sidebar.radarLabel, DEFAULT_INTERNAL_CONTENT.sidebar.radarLabel),
      mapLabel: readString(sidebar.mapLabel, DEFAULT_INTERNAL_CONTENT.sidebar.mapLabel),
      monitoringLabel: readString(sidebar.monitoringLabel, DEFAULT_INTERNAL_CONTENT.sidebar.monitoringLabel),
      competitorLabel: readString(sidebar.competitorLabel, DEFAULT_INTERNAL_CONTENT.sidebar.competitorLabel),
      qualificationLabel: readString(sidebar.qualificationLabel, DEFAULT_INTERNAL_CONTENT.sidebar.qualificationLabel),
      pipelineLabel: readString(sidebar.pipelineLabel, DEFAULT_INTERNAL_CONTENT.sidebar.pipelineLabel),
      biddingLabel: readString(sidebar.biddingLabel, DEFAULT_INTERNAL_CONTENT.sidebar.biddingLabel),
      reportsLabel: readString(sidebar.reportsLabel, DEFAULT_INTERNAL_CONTENT.sidebar.reportsLabel),
      toolsLabel: readString(sidebar.toolsLabel, DEFAULT_INTERNAL_CONTENT.sidebar.toolsLabel),
      adminLabel: readString(sidebar.adminLabel, DEFAULT_INTERNAL_CONTENT.sidebar.adminLabel),
      privacyLabel: readString(sidebar.privacyLabel, DEFAULT_INTERNAL_CONTENT.sidebar.privacyLabel),
      settingsLabel: readString(sidebar.settingsLabel, DEFAULT_INTERNAL_CONTENT.sidebar.settingsLabel),
      plansLabel: readString(sidebar.plansLabel, DEFAULT_INTERNAL_CONTENT.sidebar.plansLabel),
      footerTitle: readString(sidebar.footerTitle, DEFAULT_INTERNAL_CONTENT.sidebar.footerTitle),
      footerText: readString(sidebar.footerText, DEFAULT_INTERNAL_CONTENT.sidebar.footerText),
      showFooter: readBoolean(sidebar.showFooter, DEFAULT_INTERNAL_CONTENT.sidebar.showFooter)
    }
  };
}

export async function getInternalContent() {
  const setting = await prisma.siteSetting.findUnique({
    where: {
      key: INTERNAL_CONTENT_SETTING_KEY
    },
    select: {
      value: true
    }
  });

  return normalizeInternalContent(setting?.value);
}

export async function updateInternalContent(input: InternalContentPayload) {
  const normalized = normalizeInternalContent(input);

  const setting = await prisma.siteSetting.upsert({
    where: {
      key: INTERNAL_CONTENT_SETTING_KEY
    },
    create: {
      key: INTERNAL_CONTENT_SETTING_KEY,
      value: normalized as unknown as Prisma.InputJsonValue
    },
    update: {
      value: normalized as unknown as Prisma.InputJsonValue
    },
    select: {
      value: true
    }
  });

  return normalizeInternalContent(setting.value);
}
