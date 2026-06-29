import { PLAN_KEY_LABELS, type AppPlanKey, getPlanKeyLabel } from "@/lib/constants";

const PLAN_TIER_SCORE: Record<AppPlanKey, number> = {
  FREE_TRIAL: 0,
  STARTER: 1,
  PRO: 2,
  ENTERPRISE: 3
};

type ToolSuiteFeatureDefinition = {
  key: string;
  label: string;
  shortLabel: string;
  requiredPlanKey: AppPlanKey;
  comingSoon?: boolean;
};

export const TOOL_SUITE_FEATURE_CATALOG = [
  {
    key: "QUALIFICATION_CENTER",
    label: "Centro de certidoes e habilitacao",
    shortLabel: "Centro de habilitacao",
    requiredPlanKey: "STARTER"
  },
  {
    key: "HOMOLOGATED_SEARCH",
    label: "Busca de fornecedores e processos homologados",
    shortLabel: "Busca homologada",
    requiredPlanKey: "STARTER"
  },
  {
    key: "PRICING_AUTOMATION",
    label: "Precificacao automatica",
    shortLabel: "Precificacao automatica",
    requiredPlanKey: "PRO"
  },
  {
    key: "PROPOSAL_AUTOMATION",
    label: "Editor de propostas",
    shortLabel: "Propostas",
    requiredPlanKey: "PRO"
  },
  {
    key: "CONTRACT_RECEIPT",
    label: "Monitor de recebimento contratual",
    shortLabel: "Recebimento",
    requiredPlanKey: "PRO"
  },
  {
    key: "BID_AUTOMATION",
    label: "Automacao de disputa (em breve)",
    shortLabel: "Em breve",
    requiredPlanKey: "ENTERPRISE",
    comingSoon: true
  },
  {
    key: "CHAT_MONITORING",
    label: "Monitoramento do chat (em breve)",
    shortLabel: "Em breve",
    requiredPlanKey: "ENTERPRISE",
    comingSoon: true
  }
] as const satisfies readonly ToolSuiteFeatureDefinition[];

export type ToolSuiteFeature = (typeof TOOL_SUITE_FEATURE_CATALOG)[number];
export type ToolSuiteFeatureKey = ToolSuiteFeature["key"];

type ToolSuiteRequirement = {
  allowed: boolean;
  requiredPlanKey: AppPlanKey;
  requiredPlanLabel: string;
};

export const WORKSPACE_MODULE_CATALOG = [
  {
    key: "MAP",
    label: "Mapa de licitacoes",
    requiredPlanKey: "STARTER"
  },
  {
    key: "REPORTS",
    label: "Analises executivas",
    requiredPlanKey: "STARTER"
  },
  {
    key: "COMPETITOR_ANALYSIS",
    label: "Analise de concorrente",
    requiredPlanKey: "PRO"
  }
] as const;

export type WorkspaceModule = (typeof WORKSPACE_MODULE_CATALOG)[number];
export type WorkspaceModuleKey = WorkspaceModule["key"];

export function normalizeAppPlanKey(planKey: string | null | undefined): AppPlanKey {
  if (planKey && planKey in PLAN_KEY_LABELS) {
    return planKey as AppPlanKey;
  }

  return "FREE_TRIAL";
}

function hasPlanTierAccess(currentPlanKey: AppPlanKey, requiredPlanKey: AppPlanKey) {
  return PLAN_TIER_SCORE[currentPlanKey] >= PLAN_TIER_SCORE[requiredPlanKey];
}

function getToolSuiteFeatureDefinition(featureKey: ToolSuiteFeatureKey) {
  const feature = TOOL_SUITE_FEATURE_CATALOG.find((item) => item.key === featureKey);

  if (!feature) {
    return null;
  }

  return feature;
}

function getWorkspaceModuleDefinition(moduleKey: WorkspaceModuleKey) {
  const workspaceModule = WORKSPACE_MODULE_CATALOG.find((item) => item.key === moduleKey);

  if (!workspaceModule) {
    return null;
  }

  return workspaceModule;
}

export function canAccessToolSuiteFeature(
  planKey: string | null | undefined,
  featureKey: ToolSuiteFeatureKey
) {
  const feature = getToolSuiteFeatureDefinition(featureKey);

  if (!feature) {
    return false;
  }

  if ("comingSoon" in feature && feature.comingSoon) {
    return false;
  }

  const normalizedPlanKey = normalizeAppPlanKey(planKey);
  return hasPlanTierAccess(normalizedPlanKey, feature.requiredPlanKey);
}

export function canAccessWorkspaceModule(
  planKey: string | null | undefined,
  moduleKey: WorkspaceModuleKey
) {
  const workspaceModule = getWorkspaceModuleDefinition(moduleKey);

  if (!workspaceModule) {
    return false;
  }

  const normalizedPlanKey = normalizeAppPlanKey(planKey);
  return hasPlanTierAccess(normalizedPlanKey, workspaceModule.requiredPlanKey);
}

export function getToolSuiteFeatureRequirement(
  planKey: string | null | undefined,
  featureKey: ToolSuiteFeatureKey
): ToolSuiteRequirement {
  const feature = getToolSuiteFeatureDefinition(featureKey);
  const requiredPlanKey = feature?.requiredPlanKey ?? "ENTERPRISE";
  const normalizedPlanKey = normalizeAppPlanKey(planKey);

  return {
    allowed: hasPlanTierAccess(normalizedPlanKey, requiredPlanKey),
    requiredPlanKey,
    requiredPlanLabel: getPlanKeyLabel(requiredPlanKey)
  };
}

export function getWorkspaceModuleRequirement(
  planKey: string | null | undefined,
  moduleKey: WorkspaceModuleKey
): ToolSuiteRequirement {
  const workspaceModule = getWorkspaceModuleDefinition(moduleKey);
  const requiredPlanKey = workspaceModule?.requiredPlanKey ?? "ENTERPRISE";
  const normalizedPlanKey = normalizeAppPlanKey(planKey);

  return {
    allowed: hasPlanTierAccess(normalizedPlanKey, requiredPlanKey),
    requiredPlanKey,
    requiredPlanLabel: getPlanKeyLabel(requiredPlanKey)
  };
}

export function listUnlockedToolSuiteFeatures(planKey: string | null | undefined) {
  return TOOL_SUITE_FEATURE_CATALOG.filter((feature) =>
    canAccessToolSuiteFeature(planKey, feature.key)
  );
}

export function listLockedToolSuiteFeatures(planKey: string | null | undefined) {
  return TOOL_SUITE_FEATURE_CATALOG.filter(
    (feature) => !canAccessToolSuiteFeature(planKey, feature.key)
  );
}
