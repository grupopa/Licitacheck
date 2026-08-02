import type { BidAutomationMode, OpportunityCompetitionLevel, Prisma } from "@prisma/client";

import { prisma } from "@/server/infra/database/db";
import { AppError } from "@/server/errors/app-error";
import { ensureUserSubscription } from "@/server/billing/plan-service";

type OpportunityBidSuggestion = {
  baseReferenceCents: number | null;
  initialBidCents: number | null;
  minBidCents: number | null;
  maxBidCents: number | null;
  decrementStepCents: number | null;
  maxRounds: number;
  targetWinRate: number;
  confidence: number;
  notes: string[];
};

type OpportunityBidSimulationRound = {
  round: number;
  yourBidCents: number;
  simulatedBestCompetitorBidCents: number;
  marginToFloorCents: number;
  estimatedWinRate: number;
};

type BidExecutionMode = Exclude<BidAutomationMode, "DISABLED">;

type OpportunityBidLiveGuardrailCheckKey =
  | "bounds"
  | "stop_loss"
  | "step"
  | "rounds"
  | "target_win_rate";

type OpportunityBidLiveGuardrailCheck = {
  key: OpportunityBidLiveGuardrailCheckKey;
  label: string;
  status: "PASS" | "FAIL";
  detail: string;
};

export type OpportunityBidLiveGuardrailStatus = {
  ready: boolean;
  stopLossCents: number | null;
  blockedReasonCodes: OpportunityBidLiveGuardrailCheckKey[];
  checks: OpportunityBidLiveGuardrailCheck[];
};

type OpportunityBidProfileView = {
  mode: BidAutomationMode;
  isEnabled: boolean;
  initialBidCents: number | null;
  minBidCents: number | null;
  maxBidCents: number | null;
  decrementStepCents: number | null;
  maxRounds: number;
  targetWinRate: number | null;
  strategyNotes: string[];
  lastSimulatedAt: string | null;
  simulationRounds: OpportunityBidSimulationRound[];
  liveGuardrails: OpportunityBidLiveGuardrailStatus;
};

type OpportunityBidBundle = {
  analysisId: string;
  suggestion: OpportunityBidSuggestion;
  profile: OpportunityBidProfileView | null;
  allowedModes: BidAutomationMode[];
};

const MAX_SIMULATION_ROUNDS = 30;
const MIN_SIMULATION_ROUNDS = 3;
const LIVE_MAX_SAFE_DROP_RATIO = 0.2;
const LIVE_MAX_STEP_RATIO = 0.055;
const LIVE_MIN_TARGET_WIN_RATE = 35;
const LIVE_MAX_ROUNDS = 20;

function clampInt(value: number, min: number, max: number) {
  if (!Number.isFinite(value)) {
    return min;
  }

  return Math.min(max, Math.max(min, Math.trunc(value)));
}

function normalizeCurrencyCents(value: number) {
  const normalized = Math.max(0, Math.round(value));
  return Math.round(normalized / 100) * 100;
}

function parseStrategyNotes(value: Prisma.JsonValue | null | undefined) {
  if (!Array.isArray(value)) {
    return [] as string[];
  }

  return value.filter((item): item is string => typeof item === "string");
}

export function parseBidSimulationRounds(value: Prisma.JsonValue | null | undefined) {
  if (!Array.isArray(value)) {
    return [] as OpportunityBidSimulationRound[];
  }

  const rounds: OpportunityBidSimulationRound[] = [];

  for (const item of value) {
    if (!item || typeof item !== "object") {
      continue;
    }

    const record = item as Record<string, unknown>;

    if (
      typeof record.round !== "number" ||
      typeof record.yourBidCents !== "number" ||
      typeof record.simulatedBestCompetitorBidCents !== "number" ||
      typeof record.marginToFloorCents !== "number" ||
      typeof record.estimatedWinRate !== "number"
    ) {
      continue;
    }

    rounds.push({
      round: Math.max(1, Math.trunc(record.round)),
      yourBidCents: Math.max(0, Math.round(record.yourBidCents)),
      simulatedBestCompetitorBidCents: Math.max(
        0,
        Math.round(record.simulatedBestCompetitorBidCents)
      ),
      marginToFloorCents: Math.round(record.marginToFloorCents),
      estimatedWinRate: clampInt(record.estimatedWinRate, 1, 99)
    });
  }

  return rounds;
}

function assertBidStrategyConsistency(input: {
  initialBidCents: number | null;
  minBidCents: number | null;
  maxBidCents: number | null;
  decrementStepCents: number | null;
}) {
  if (
    input.initialBidCents != null &&
    input.minBidCents != null &&
    input.initialBidCents < input.minBidCents
  ) {
    throw new AppError({
      message: "O lance inicial não pode ficar abaixo do piso mínimo.",
      code: "BID_STRATEGY_INVALID_INITIAL_BELOW_MIN",
      statusCode: 400,
      exposeMessage: true
    });
  }

  if (
    input.maxBidCents != null &&
    input.initialBidCents != null &&
    input.initialBidCents > input.maxBidCents
  ) {
    throw new AppError({
      message: "O lance inicial não pode ultrapassar o teto configurado.",
      code: "BID_STRATEGY_INVALID_INITIAL_ABOVE_MAX",
      statusCode: 400,
      exposeMessage: true
    });
  }

  if (
    input.maxBidCents != null &&
    input.minBidCents != null &&
    input.minBidCents > input.maxBidCents
  ) {
    throw new AppError({
      message: "O piso não pode ultrapassar o teto configurado.",
      code: "BID_STRATEGY_INVALID_MIN_ABOVE_MAX",
      statusCode: 400,
      exposeMessage: true
    });
  }

  if (input.decrementStepCents != null && input.decrementStepCents <= 0) {
    throw new AppError({
      message: "O passo por rodada deve ser maior que zero.",
      code: "BID_STRATEGY_INVALID_STEP",
      statusCode: 400,
      exposeMessage: true
    });
  }
}

function evaluateLiveGuardrails(input: {
  initialBidCents: number | null;
  minBidCents: number | null;
  maxBidCents: number | null;
  decrementStepCents: number | null;
  maxRounds: number;
  targetWinRate: number | null;
}): OpportunityBidLiveGuardrailStatus {
  const checks: OpportunityBidLiveGuardrailCheck[] = [];
  const boundedRounds = clampInt(input.maxRounds, MIN_SIMULATION_ROUNDS, MAX_SIMULATION_ROUNDS);
  const initialBidCents = input.initialBidCents;
  const minBidCents = input.minBidCents;
  const maxBidCents = input.maxBidCents;
  const decrementStepCents = input.decrementStepCents;
  const spreadCents =
    initialBidCents != null && minBidCents != null ? initialBidCents - minBidCents : null;

  const boundsPass =
    initialBidCents != null &&
    minBidCents != null &&
    maxBidCents != null &&
    minBidCents > 0 &&
    minBidCents <= initialBidCents &&
    initialBidCents <= maxBidCents &&
    minBidCents < maxBidCents;
  checks.push({
    key: "bounds",
    label: "Piso e teto",
    status: boundsPass ? "PASS" : "FAIL",
    detail: boundsPass
      ? "Faixa de lance válida para execução live."
      : "Defina piso, lance inicial e teto válidos (piso <= inicial <= teto)."
  });

  const stopLossPass =
    initialBidCents != null &&
    minBidCents != null &&
    initialBidCents > 0 &&
    minBidCents / initialBidCents >= 1 - LIVE_MAX_SAFE_DROP_RATIO;
  checks.push({
    key: "stop_loss",
    label: "Stop-loss",
    status: stopLossPass ? "PASS" : "FAIL",
    detail: stopLossPass
      ? "Stop-loss configurado dentro da faixa segura."
      : "Piso muito distante do lance inicial para modo live. Reduza o risco de queda total."
  });

  const stepCeilingBySpread =
    spreadCents != null && spreadCents > 0 ? Math.max(100, Math.floor(spreadCents * 0.45)) : 100;
  const stepCeilingByInitial =
    initialBidCents != null && initialBidCents > 0
      ? Math.max(100, Math.floor(initialBidCents * LIVE_MAX_STEP_RATIO))
      : 100;
  const safeStepCeiling = Math.max(100, Math.min(stepCeilingBySpread, stepCeilingByInitial));
  const stepPass =
    decrementStepCents != null &&
    decrementStepCents >= 100 &&
    decrementStepCents <= safeStepCeiling;
  checks.push({
    key: "step",
    label: "Passo por rodada",
    status: stepPass ? "PASS" : "FAIL",
    detail: stepPass
      ? "Passo de decremento dentro do limite de segurança."
      : "Passo fora da faixa segura para live (mínimo R$ 1,00 e sem quedas bruscas)."
  });

  const estimatedRoundCapacity =
    spreadCents != null &&
    spreadCents >= 0 &&
    decrementStepCents != null &&
    decrementStepCents > 0
      ? Math.floor(spreadCents / decrementStepCents) + 1
      : 0;
  const roundsPass =
    boundedRounds >= MIN_SIMULATION_ROUNDS &&
    boundedRounds <= LIVE_MAX_ROUNDS &&
    estimatedRoundCapacity >= boundedRounds;
  checks.push({
    key: "rounds",
    label: "Rodadas",
    status: roundsPass ? "PASS" : "FAIL",
    detail: roundsPass
      ? "Quantidade de rodadas compatível com o limite de preço."
      : `Rodadas excedem o limite seguro para live (máx ${LIVE_MAX_ROUNDS} ou capacidade da estratégia).`
  });

  const targetPass =
    typeof input.targetWinRate === "number" && input.targetWinRate >= LIVE_MIN_TARGET_WIN_RATE;
  checks.push({
    key: "target_win_rate",
    label: "Meta de vitória",
    status: targetPass ? "PASS" : "FAIL",
    detail: targetPass
      ? "Meta de vitória adequada para execução live."
      : `Defina meta de vitória de pelo menos ${LIVE_MIN_TARGET_WIN_RATE}% para modo live.`
  });

  const blockedReasonCodes = checks
    .filter((item) => item.status === "FAIL")
    .map((item) => item.key);

  return {
    ready: blockedReasonCodes.length === 0,
    stopLossCents: minBidCents,
    blockedReasonCodes,
    checks
  };
}

function readPricingReferenceValues(value: Prisma.JsonValue | null | undefined) {
  if (!Array.isArray(value)) {
    return [] as number[];
  }

  const refs: number[] = [];

  for (const entry of value) {
    if (!entry || typeof entry !== "object") {
      continue;
    }

    const record = entry as Record<string, unknown>;
    const estimatedTotalPriceCents =
      typeof record.estimatedTotalPriceCents === "number"
        ? record.estimatedTotalPriceCents
        : null;
    const averageUnitPriceCents =
      typeof record.averageUnitPriceCents === "number"
        ? record.averageUnitPriceCents
        : null;

    if (estimatedTotalPriceCents && estimatedTotalPriceCents > 0) {
      refs.push(estimatedTotalPriceCents);
      continue;
    }

    if (averageUnitPriceCents && averageUnitPriceCents > 0) {
      refs.push(averageUnitPriceCents);
    }
  }

  return refs;
}

function resolveCompetitionProfile(level: OpportunityCompetitionLevel | null | undefined) {
  if (level === "HIGH") {
    return {
      floorFactor: 0.9,
      initialFactor: 0.98,
      stepFactor: 0.0125,
      rounds: 12,
      targetWinRate: 44,
      confidence: 0.72
    };
  }

  if (level === "MEDIUM") {
    return {
      floorFactor: 0.935,
      initialFactor: 0.988,
      stepFactor: 0.01,
      rounds: 9,
      targetWinRate: 58,
      confidence: 0.8
    };
  }

  if (level === "LOW") {
    return {
      floorFactor: 0.96,
      initialFactor: 0.994,
      stepFactor: 0.0075,
      rounds: 6,
      targetWinRate: 72,
      confidence: 0.87
    };
  }

  return {
    floorFactor: 0.93,
    initialFactor: 0.985,
    stepFactor: 0.01,
    rounds: 8,
    targetWinRate: 52,
    confidence: 0.68
  };
}

function buildBidSuggestion(input: {
  estimatedTotalValueCents: number | null;
  pricingInsights: Prisma.JsonValue | null;
  competitionLevel: OpportunityCompetitionLevel | null;
}): OpportunityBidSuggestion {
  const referenceCandidates = readPricingReferenceValues(input.pricingInsights).sort(
    (left, right) => right - left
  );
  const bestReference =
    referenceCandidates.length > 0
      ? referenceCandidates[Math.floor(referenceCandidates.length / 2)]
      : input.estimatedTotalValueCents;
  const profile = resolveCompetitionProfile(input.competitionLevel);
  const notes: string[] = [];

  if (!bestReference || bestReference <= 0) {
    notes.push(
      "Sem base de preço consolidada nos dados atuais. Defina teto e piso manualmente antes de ativar automação."
    );

    return {
      baseReferenceCents: null,
      initialBidCents: null,
      minBidCents: null,
      maxBidCents: null,
      decrementStepCents: null,
      maxRounds: profile.rounds,
      targetWinRate: profile.targetWinRate,
      confidence: profile.confidence,
      notes
    };
  }

  const baseReferenceCents = normalizeCurrencyCents(bestReference);
  const initialBidCents = normalizeCurrencyCents(baseReferenceCents * profile.initialFactor);
  const minBidCents = normalizeCurrencyCents(baseReferenceCents * profile.floorFactor);
  const maxBidCents = normalizeCurrencyCents(baseReferenceCents);
  const decrementStepRaw = Math.max(
    100,
    Math.ceil((initialBidCents - minBidCents) / Math.max(profile.rounds, 1))
  );
  const decrementStepCents = normalizeCurrencyCents(
    Math.max(decrementStepRaw, baseReferenceCents * profile.stepFactor)
  );

  notes.push(
    "Estrategia sugerida com base em competicao e referencias de mercado da licitacao."
  );

  if (referenceCandidates.length < 2) {
    notes.push("Baixa quantidade de referências comparáveis: revise o piso antes da disputa.");
  }

  if (input.competitionLevel === "HIGH") {
    notes.push("Competição alta: entre com margem protegida e gatilho de recuo automático.");
  }

  return {
    baseReferenceCents,
    initialBidCents,
    minBidCents,
    maxBidCents,
    decrementStepCents,
    maxRounds: profile.rounds,
    targetWinRate: profile.targetWinRate,
    confidence: profile.confidence,
    notes
  };
}

async function getOpportunityWithAssessment(userId: string, analysisId: string) {
  const analysis = await prisma.analysis.findFirst({
    where: {
      id: analysisId,
      userId,
      kind: "OPPORTUNITY_SCOUT"
    },
    select: {
      id: true,
      opportunityAssessment: {
        select: {
          estimatedTotalValueCents: true,
          pricingInsights: true,
          competitionLevel: true
        }
      }
    }
  });

  if (!analysis) {
    throw new AppError({
      message: "Análise não localizada para esta conta.",
      code: "OPPORTUNITY_NOT_FOUND",
      statusCode: 404,
      exposeMessage: true
    });
  }

  return analysis;
}

function toProfileView(
  profile: {
    mode: BidAutomationMode;
    isEnabled: boolean;
    initialBidCents: number | null;
    minBidCents: number | null;
    maxBidCents: number | null;
    decrementStepCents: number | null;
    maxRounds: number;
    targetWinRate: number | null;
    strategyNotes: Prisma.JsonValue | null;
    simulationSnapshot: Prisma.JsonValue | null;
    lastSimulatedAt: Date | null;
  } | null
): OpportunityBidProfileView | null {
  if (!profile) {
    return null;
  }

  const liveGuardrails = evaluateLiveGuardrails({
    initialBidCents: profile.initialBidCents,
    minBidCents: profile.minBidCents,
    maxBidCents: profile.maxBidCents,
    decrementStepCents: profile.decrementStepCents,
    maxRounds: profile.maxRounds,
    targetWinRate: profile.targetWinRate
  });

  return {
    mode: profile.mode,
    isEnabled: profile.isEnabled,
    initialBidCents: profile.initialBidCents,
    minBidCents: profile.minBidCents,
    maxBidCents: profile.maxBidCents,
    decrementStepCents: profile.decrementStepCents,
    maxRounds: profile.maxRounds,
    targetWinRate: profile.targetWinRate,
    strategyNotes: parseStrategyNotes(profile.strategyNotes),
    lastSimulatedAt: profile.lastSimulatedAt?.toISOString() ?? null,
    simulationRounds: parseBidSimulationRounds(profile.simulationSnapshot),
    liveGuardrails
  };
}

export async function getOpportunityBidBundle(input: {
  userId: string;
  analysisId: string;
}): Promise<OpportunityBidBundle> {
  const analysis = await getOpportunityWithAssessment(input.userId, input.analysisId);
  const subscription = await ensureUserSubscription(input.userId);
  const profile = await prisma.opportunityBidProfile.findUnique({
    where: {
      analysisId: analysis.id
    },
    select: {
      mode: true,
      isEnabled: true,
      initialBidCents: true,
      minBidCents: true,
      maxBidCents: true,
      decrementStepCents: true,
      maxRounds: true,
      targetWinRate: true,
      strategyNotes: true,
      simulationSnapshot: true,
      lastSimulatedAt: true
    }
  });

  const suggestion = buildBidSuggestion({
    estimatedTotalValueCents: analysis.opportunityAssessment?.estimatedTotalValueCents ?? null,
    pricingInsights: analysis.opportunityAssessment?.pricingInsights ?? null,
    competitionLevel: analysis.opportunityAssessment?.competitionLevel ?? null
  });

  return {
    analysisId: analysis.id,
    suggestion,
    profile: toProfileView(profile),
    allowedModes: resolveAllowedBidModes(subscription.plan.key)
  };
}

export function resolveAutoBidLiveEnabled() {
  return process.env.BID_AUTOMATION_LIVE_ENABLED === "true";
}

export function resolveAllowedBidModes(planKey: string): BidAutomationMode[] {
  const allowed: BidAutomationMode[] = ["DISABLED", "ASSISTED", "AUTO_DRY_RUN"];

  if (planKey === "ENTERPRISE" && resolveAutoBidLiveEnabled()) {
    allowed.push("AUTO_LIVE");
  }

  return allowed;
}

function assertBidModeAllowedForPlan(mode: BidAutomationMode, planKey: string) {
  if (mode === "DISABLED" || mode === "ASSISTED") {
    return;
  }

  if (mode === "AUTO_DRY_RUN") {
    return;
  }

  if (mode === "AUTO_LIVE") {
    if (planKey !== "ENTERPRISE") {
      throw new AppError({
        message:
          "Automação LIVE de lances está disponível apenas no plano Enterprise.",
        code: "BID_AUTOMATION_LIVE_PLAN_RESTRICTED",
        statusCode: 403,
        exposeMessage: true
      });
    }
  }
}

export async function upsertOpportunityBidProfile(input: {
  userId: string;
  analysisId: string;
  mode: BidAutomationMode;
  isEnabled: boolean;
  initialBidCents: number | null;
  minBidCents: number | null;
  maxBidCents: number | null;
  decrementStepCents: number | null;
  maxRounds: number;
  targetWinRate: number | null;
  strategyNotes: string[];
}) {
  await getOpportunityWithAssessment(input.userId, input.analysisId);
  const subscription = await ensureUserSubscription(input.userId);
  assertBidModeAllowedForPlan(input.mode, subscription.plan.key);

  if (input.mode === "AUTO_LIVE" && !resolveAutoBidLiveEnabled()) {
    throw new AppError({
      message:
        "Automação de lance em modo LIVE está desativada no ambiente. Use ASSISTED ou AUTO_DRY_RUN.",
      code: "BID_AUTOMATION_LIVE_DISABLED",
      statusCode: 403,
      exposeMessage: true
    });
  }

  assertBidStrategyConsistency({
    initialBidCents: input.initialBidCents,
    minBidCents: input.minBidCents,
    maxBidCents: input.maxBidCents,
    decrementStepCents: input.decrementStepCents
  });
  const normalizedMaxRounds = clampInt(
    input.maxRounds,
    MIN_SIMULATION_ROUNDS,
    MAX_SIMULATION_ROUNDS
  );
  const liveGuardrails = evaluateLiveGuardrails({
    initialBidCents: input.initialBidCents,
    minBidCents: input.minBidCents,
    maxBidCents: input.maxBidCents,
    decrementStepCents: input.decrementStepCents,
    maxRounds: normalizedMaxRounds,
    targetWinRate: input.targetWinRate
  });

  if (input.mode === "AUTO_LIVE" && input.isEnabled && !liveGuardrails.ready) {
    const failedLabels = liveGuardrails.checks
      .filter((item) => item.status === "FAIL")
      .slice(0, 3)
      .map((item) => item.label.toLowerCase())
      .join(", ");
    throw new AppError({
      message: failedLabels
        ? `Modo LIVE bloqueado por guardrails: ajuste ${failedLabels} antes de ativar.`
        : "Modo LIVE bloqueado por guardrails de segurança.",
      code: "BID_AUTOMATION_LIVE_GUARDRAIL_BLOCKED",
      statusCode: 400,
      exposeMessage: true
    });
  }

  const profile = await prisma.opportunityBidProfile.upsert({
    where: {
      analysisId: input.analysisId
    },
    create: {
      analysisId: input.analysisId,
      userId: input.userId,
      mode: input.mode,
      isEnabled: input.isEnabled,
      initialBidCents: input.initialBidCents,
      minBidCents: input.minBidCents,
      maxBidCents: input.maxBidCents,
      decrementStepCents: input.decrementStepCents,
      maxRounds: normalizedMaxRounds,
      targetWinRate: input.targetWinRate,
      strategyNotes: input.strategyNotes
    },
    update: {
      mode: input.mode,
      isEnabled: input.isEnabled,
      initialBidCents: input.initialBidCents,
      minBidCents: input.minBidCents,
      maxBidCents: input.maxBidCents,
      decrementStepCents: input.decrementStepCents,
      maxRounds: normalizedMaxRounds,
      targetWinRate: input.targetWinRate,
      strategyNotes: input.strategyNotes
    },
    select: {
      mode: true,
      isEnabled: true,
      initialBidCents: true,
      minBidCents: true,
      maxBidCents: true,
      decrementStepCents: true,
      maxRounds: true,
      targetWinRate: true,
      strategyNotes: true,
      simulationSnapshot: true,
      lastSimulatedAt: true
    }
  });

  return toProfileView(profile);
}

function buildDeterministicDrift(seed: string, round: number) {
  let acc = 0;

  for (let index = 0; index < seed.length; index += 1) {
    acc += seed.charCodeAt(index) * (index + 1);
  }

  const drift = ((acc + round * 17) % 9) - 4;
  return drift * 10;
}

function resolveCompetitionPressure(level: OpportunityCompetitionLevel | null | undefined) {
  if (level === "HIGH") {
    return 1.2;
  }

  if (level === "LOW") {
    return 0.7;
  }

  if (level === "MEDIUM") {
    return 1;
  }

  return 1.05;
}

export async function simulateOpportunityBidding(input: {
  userId: string;
  analysisId: string;
  rounds?: number;
  executionMode?: BidExecutionMode;
}) {
  const analysis = await getOpportunityWithAssessment(input.userId, input.analysisId);
  const bundle = await getOpportunityBidBundle({
    userId: input.userId,
    analysisId: input.analysisId
  });

  const executionMode = input.executionMode ?? "ASSISTED";
  const activeInitial =
    bundle.profile?.initialBidCents ?? bundle.suggestion.initialBidCents ?? bundle.suggestion.maxBidCents;
  const activeMin = bundle.profile?.minBidCents ?? bundle.suggestion.minBidCents;
  const activeMax = bundle.profile?.maxBidCents ?? bundle.suggestion.maxBidCents;
  const activeStep = bundle.profile?.decrementStepCents ?? bundle.suggestion.decrementStepCents;
  const activeTargetWinRate = bundle.profile?.targetWinRate ?? bundle.suggestion.targetWinRate;
  const maxRoundsConfigured =
    bundle.profile?.maxRounds ?? bundle.suggestion.maxRounds ?? MIN_SIMULATION_ROUNDS;
  const rounds = clampInt(
    input.rounds ?? maxRoundsConfigured,
    MIN_SIMULATION_ROUNDS,
    Math.min(maxRoundsConfigured, MAX_SIMULATION_ROUNDS)
  );

  assertBidStrategyConsistency({
    initialBidCents: activeInitial,
    minBidCents: activeMin,
    maxBidCents: activeMax,
    decrementStepCents: activeStep
  });

  if (!activeInitial || !activeMin || !activeStep) {
    throw new AppError({
      message:
        "Não foi possível simular lances sem referência inicial, piso e passo. Ajuste a estratégia primeiro.",
      code: "BID_SIMULATION_MISSING_CONFIG",
      statusCode: 400,
      exposeMessage: true
    });
  }

  const liveGuardrails = evaluateLiveGuardrails({
    initialBidCents: activeInitial,
    minBidCents: activeMin,
    maxBidCents: activeMax,
    decrementStepCents: activeStep,
    maxRounds: rounds,
    targetWinRate: activeTargetWinRate
  });

  if (executionMode === "AUTO_LIVE" && !liveGuardrails.ready) {
    throw new AppError({
      message:
        "Execução live bloqueada por guardrails de segurança. Ajuste piso/teto, passo, rodadas e meta antes de ativar.",
      code: "BID_AUTOMATION_LIVE_GUARDRAIL_BLOCKED",
      statusCode: 409,
      exposeMessage: true
    });
  }

  const pressure = resolveCompetitionPressure(analysis.opportunityAssessment?.competitionLevel ?? null);
  const roundsOutput: OpportunityBidSimulationRound[] = [];
  const stopLossCents = activeMin;
  let currentBid = activeInitial;
  let stopLossTriggered = false;

  for (let round = 1; round <= rounds; round += 1) {
    if (round > 1) {
      const nextBid = currentBid - activeStep;

      if (nextBid < stopLossCents) {
        stopLossTriggered = true;
        break;
      }

      currentBid = nextBid;
    }

    const drift = buildDeterministicDrift(analysis.id, round);
    const competitorDrop = normalizeCurrencyCents(activeStep * pressure + round * 8 + drift);
    const simulatedBestCompetitorBidCents = Math.max(
      stopLossCents,
      normalizeCurrencyCents(currentBid - competitorDrop)
    );
    const marginToFloorCents = currentBid - stopLossCents;
    const marginRatio = marginToFloorCents > 0 ? marginToFloorCents / Math.max(currentBid, 1) : 0;
    const winRateBase = 72 - pressure * 14;
    const estimatedWinRate = clampInt(
      Math.round(winRateBase + marginRatio * 120 - round * pressure * 0.9),
      8,
      95
    );

    roundsOutput.push({
      round,
      yourBidCents: currentBid,
      simulatedBestCompetitorBidCents,
      marginToFloorCents,
      estimatedWinRate
    });
  }

  await prisma.opportunityBidProfile.upsert({
    where: {
      analysisId: analysis.id
    },
    create: {
      analysisId: analysis.id,
      userId: input.userId,
      mode: executionMode,
      isEnabled: false,
      initialBidCents: activeInitial,
      minBidCents: activeMin,
      maxBidCents: activeMax,
      decrementStepCents: activeStep,
      maxRounds: maxRoundsConfigured,
      targetWinRate: activeTargetWinRate,
      simulationSnapshot: roundsOutput,
      lastSimulatedAt: new Date()
    },
    update: {
      simulationSnapshot: roundsOutput,
      lastSimulatedAt: new Date()
    }
  });

  return {
    rounds: roundsOutput,
    strategy: {
      initialBidCents: activeInitial,
      minBidCents: activeMin,
      maxBidCents: activeMax,
      decrementStepCents: activeStep,
      rounds,
      stopLossCents,
      stopLossTriggered
    },
    execution: {
      mode: executionMode,
      liveGuardrails: executionMode === "AUTO_LIVE" ? liveGuardrails : null
    }
  };
}
