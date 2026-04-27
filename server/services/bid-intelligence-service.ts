import { normalizeSearchText } from "@/lib/text";

export type BidIntelligenceRecommendedAction =
  | "PARTICIPAR"
  | "MONITORAR"
  | "NAO_PARTICIPAR"
  | "PRECISA_COTACAO";

export type BidIntelligenceLevel =
  | "metadata_only"
  | "metadata_plus_report"
  | "metadata_plus_history"
  | "full";

export type BidIntelligenceInput = {
  opportunity: {
    id: string;
    title?: string | null;
    objeto?: string | null;
    orgao?: string | null;
    modalidade?: string | null;
    valorEstimado?: number | null;
    dataAbertura?: Date | string | null;
    dataDisputa?: Date | string | null;
    dataLimiteProposta?: Date | string | null;
    uf?: string | null;
    municipio?: string | null;
    source?: string | null;
  };
  assessment?: {
    decision?: string | null;
    score?: number | null;
    confidence?: number | null;
    reasons?: string[] | null;
    risks?: string[] | null;
    alerts?: string[] | null;
  } | null;
  report?: {
    habilitacao?: unknown;
    riscos?: unknown;
    prazos?: unknown;
    itens?: unknown;
    resumo?: string | null;
    enrichmentStatus?: string | null;
  } | null;
  historicalSignals?: {
    knownBuyer?: boolean;
    repeatedBuyer?: boolean;
    knownCompetitors?: number | null;
    averageWinningDiscount?: number | null;
    similarBidsCount?: number | null;
  } | null;
};

export type BidIntelligenceResult = {
  fitScore: number;
  riskScore: number;
  competitionScore: number;
  marginScore: number;
  readinessScore: number;
  winProbability: number;
  recommendedAction: BidIntelligenceRecommendedAction;
  executiveSummary: string;
  strategicReasons: string[];
  redFlags: string[];
  nextBestActions: string[];
  confidence: number;
  intelligenceLevel: BidIntelligenceLevel;
};

const COMMODITY_TERMS = [
  "material de expediente",
  "papel",
  "toner",
  "cartucho",
  "limpeza",
  "alimento",
  "genero alimenticio",
  "combustivel",
  "medicamento",
  "uniforme",
  "mobiliario",
  "notebook",
  "computador",
  "impressora",
  "equipamento comum"
];

const SPECIALIZED_TERMS = [
  "software",
  "licenca",
  "sistema",
  "consultoria",
  "engenharia",
  "instalacao",
  "manutencao especializada",
  "calibracao",
  "treinamento",
  "projeto executivo",
  "certificacao",
  "integracao",
  "servico tecnico"
];

const RISK_TERMS = [
  "engenharia",
  "obra",
  "instalacao",
  "montagem",
  "servico continuado",
  "dedicacao exclusiva",
  "marca exclusiva",
  "marca especifica",
  "certificacao",
  "crea",
  "cau",
  "vistoria",
  "visita tecnica",
  "atestado de capacidade",
  "responsavel tecnico",
  "garantia estendida"
];

const GENERIC_FIT_TERMS = [
  "aquisicao",
  "fornecimento",
  "contratacao",
  "servico",
  "solucao",
  "equipamento",
  "material",
  "manutencao",
  "licenca",
  "software",
  "sistema"
];

function clampScore(value: number) {
  return Math.max(0, Math.min(100, Math.round(value)));
}

function text(value: unknown) {
  return typeof value === "string" ? value : "";
}

function normalizeList(values: Array<string | null | undefined>) {
  return normalizeSearchText(values.filter(Boolean).join(" "));
}

function includesAny(normalized: string, terms: string[]) {
  return terms.some((term) => normalized.includes(normalizeSearchText(term)));
}

function countTerms(normalized: string, terms: string[]) {
  return terms.filter((term) => normalized.includes(normalizeSearchText(term))).length;
}

function unique(items: string[]) {
  const seen = new Set<string>();
  return items.filter((item) => {
    const key = normalizeSearchText(item);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function asArray(value: string[] | null | undefined) {
  return Array.isArray(value) ? value.filter((item) => typeof item === "string" && item.trim()) : [];
}

function hasReportData(report: BidIntelligenceInput["report"]) {
  if (!report) return false;
  return Boolean(
    report.resumo ||
      report.habilitacao ||
      report.riscos ||
      report.prazos ||
      report.itens
  );
}

function hasHistoryData(history: BidIntelligenceInput["historicalSignals"]) {
  if (!history) return false;
  return Boolean(
    history.knownBuyer ||
      history.repeatedBuyer ||
      typeof history.knownCompetitors === "number" ||
      typeof history.averageWinningDiscount === "number" ||
      typeof history.similarBidsCount === "number"
  );
}

function resolveIntelligenceLevel(input: BidIntelligenceInput): BidIntelligenceLevel {
  const report = hasReportData(input.report);
  const history = hasHistoryData(input.historicalSignals);

  if (report && history) return "full";
  if (report) return "metadata_plus_report";
  if (history) return "metadata_plus_history";
  return "metadata_only";
}

function daysUntil(value: Date | string | null | undefined) {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const now = Date.now();
  return Math.ceil((date.getTime() - now) / 86_400_000);
}

function nearestDeadline(input: BidIntelligenceInput) {
  const values = [
    input.opportunity.dataLimiteProposta,
    input.opportunity.dataDisputa,
    input.opportunity.dataAbertura
  ]
    .map(daysUntil)
    .filter((value): value is number => typeof value === "number" && value >= 0);

  return values.length > 0 ? Math.min(...values) : null;
}

function reportContains(report: BidIntelligenceInput["report"], terms: string[]) {
  const content = normalizeSearchText(
    [
      text(report?.resumo),
      JSON.stringify(report?.habilitacao ?? ""),
      JSON.stringify(report?.riscos ?? ""),
      JSON.stringify(report?.prazos ?? ""),
      JSON.stringify(report?.itens ?? "")
    ].join(" ")
  );
  return includesAny(content, terms);
}

function calculateFitScore(input: BidIntelligenceInput, normalizedObject: string) {
  if (typeof input.assessment?.score === "number") {
    return clampScore(input.assessment.score);
  }

  let score = 48;
  score += Math.min(18, countTerms(normalizedObject, GENERIC_FIT_TERMS) * 4);
  if (input.opportunity.objeto || input.opportunity.title) score += 8;
  if (input.opportunity.orgao) score += 4;
  if (input.opportunity.modalidade) score += 3;
  if (includesAny(normalizedObject, SPECIALIZED_TERMS)) score += 6;
  if (normalizedObject.length < 18) score -= 12;

  return clampScore(score);
}

function calculateRiskScore(input: BidIntelligenceInput, normalizedObject: string) {
  const risks = asArray(input.assessment?.risks);
  const alerts = asArray(input.assessment?.alerts);
  const enrichmentStatus = normalizeSearchText(input.report?.enrichmentStatus ?? "");
  const deadline = nearestDeadline(input);
  let score = 28;

  score += Math.min(26, risks.length * 8 + alerts.length * 6);
  if (includesAny(normalizedObject, RISK_TERMS)) score += 16;
  if (reportContains(input.report, RISK_TERMS)) score += 12;
  if (!input.opportunity.valorEstimado) score += 10;
  if (!input.opportunity.dataDisputa && !input.opportunity.dataLimiteProposta) score += 10;
  if (typeof deadline === "number" && deadline <= 2) score += 16;
  else if (typeof deadline === "number" && deadline <= 5) score += 9;
  if (/failed|falh|partial|parcial|metadata_only|pendente/.test(enrichmentStatus)) score += 14;
  if (hasReportData(input.report) && !/failed|falh/.test(enrichmentStatus)) score -= 10;
  if (input.opportunity.valorEstimado && input.opportunity.dataDisputa) score -= 6;
  if (risks.length === 0 && alerts.length === 0) score -= 6;
  if (
    (canonicalDecision(input).includes("descartar") ||
      canonicalDecision(input).includes("nao participar") ||
      canonicalDecision(input).includes("nao_priorizar")) &&
    !onlyMissingDataIssue(input)
  ) {
    score += 12;
  }

  return clampScore(score);
}

function calculateCompetitionScore(input: BidIntelligenceInput, normalizedObject: string) {
  const history = input.historicalSignals;
  let score = 48;

  if (typeof history?.knownCompetitors === "number") {
    score = Math.min(92, 34 + history.knownCompetitors * 8);
  } else {
    if (includesAny(normalizedObject, COMMODITY_TERMS)) score += 22;
    if (includesAny(normalizedObject, SPECIALIZED_TERMS)) score -= 8;
    if ((input.opportunity.valorEstimado ?? 0) >= 1_000_000) score += 12;
    if ((input.opportunity.valorEstimado ?? 0) >= 5_000_000) score += 8;
    if (normalizeSearchText(input.opportunity.modalidade ?? "").includes("pregao")) score += 14;
  }

  if (history?.knownBuyer || history?.repeatedBuyer) score -= 4;
  if (typeof history?.averageWinningDiscount === "number" && history.averageWinningDiscount >= 15) {
    score += 10;
  }
  if (typeof history?.similarBidsCount === "number" && history.similarBidsCount >= 8) {
    score += 8;
  }

  return clampScore(score);
}

function calculateMarginScore(input: BidIntelligenceInput, normalizedObject: string, competitionScore: number, riskScore: number) {
  if (!input.opportunity.valorEstimado) {
    return 30;
  }

  let score = 56;
  if (includesAny(normalizedObject, COMMODITY_TERMS)) score -= 12;
  if (includesAny(normalizedObject, SPECIALIZED_TERMS)) score += 10;
  if (input.opportunity.valorEstimado >= 1_000_000) score += 6;
  if (competitionScore >= 70) score -= 12;
  else if (competitionScore <= 40) score += 8;
  if (riskScore >= 70) score -= 14;
  else if (riskScore <= 40) score += 6;

  return clampScore(score);
}

function calculateReadinessScore(input: BidIntelligenceInput, riskScore: number) {
  const alerts = asArray(input.assessment?.alerts);
  const requiredDocs = reportContains(input.report, [
    "certidao",
    "habilitacao",
    "atestado",
    "balanco",
    "crea",
    "cau",
    "responsavel tecnico"
  ]);
  const enrichmentStatus = normalizeSearchText(input.report?.enrichmentStatus ?? "");
  const deadline = nearestDeadline(input);
  let score = 66;

  if (hasReportData(input.report)) score += 8;
  if (requiredDocs) score -= 12;
  score -= Math.min(18, alerts.length * 6);
  if (!input.opportunity.dataDisputa && !input.opportunity.dataLimiteProposta) score -= 12;
  if (typeof deadline === "number" && deadline <= 3) score -= 14;
  if (/failed|falh|partial|parcial|metadata_only|pendente/.test(enrichmentStatus)) score -= 12;
  if (riskScore >= 75) score -= 12;

  return clampScore(score);
}

function calculateConfidence(input: BidIntelligenceInput, intelligenceLevel: BidIntelligenceLevel) {
  let confidence =
    intelligenceLevel === "full"
      ? 82
      : intelligenceLevel === "metadata_plus_report"
        ? 74
        : intelligenceLevel === "metadata_plus_history"
          ? 68
          : 56;

  if (typeof input.assessment?.confidence === "number") {
    confidence = Math.round((confidence + input.assessment.confidence) / 2);
  }
  if (typeof input.assessment?.score === "number") confidence += 5;
  if (input.opportunity.valorEstimado) confidence += 4;
  else confidence -= 10;
  if (input.opportunity.dataDisputa || input.opportunity.dataLimiteProposta) confidence += 4;
  else confidence -= 8;
  if (/failed|falh/.test(normalizeSearchText(input.report?.enrichmentStatus ?? ""))) confidence -= 10;

  return clampScore(confidence);
}

function canonicalDecision(input: BidIntelligenceInput) {
  return normalizeSearchText(input.assessment?.decision ?? "");
}

function onlyMissingDataIssue(input: BidIntelligenceInput) {
  const joined = normalizeList([
    ...(input.assessment?.risks ?? []),
    ...(input.assessment?.alerts ?? []),
    ...(input.assessment?.reasons ?? [])
  ]);
  return Boolean(joined) && /ausente|falt|pendente|nao localizado|sem valor|sem documento|dados insuficientes|metadata/.test(joined);
}

function chooseAction(input: BidIntelligenceInput, scores: {
  fitScore: number;
  riskScore: number;
  competitionScore: number;
  marginScore: number;
  readinessScore: number;
  winProbability: number;
}) {
  const decision = canonicalDecision(input);

  if ((decision.includes("descartar") || decision.includes("nao participar") || decision.includes("nao_priorizar")) && !onlyMissingDataIssue(input)) {
    return "NAO_PARTICIPAR" as const;
  }
  if (scores.riskScore >= 80) return "NAO_PARTICIPAR" as const;
  if (scores.fitScore < 40) return "NAO_PARTICIPAR" as const;
  if (scores.marginScore < 35 && scores.fitScore >= 60) return "PRECISA_COTACAO" as const;
  if (scores.readinessScore < 45) {
    return scores.marginScore < 45 || !input.opportunity.valorEstimado
      ? "PRECISA_COTACAO" as const
      : "MONITORAR" as const;
  }
  if (decision.includes("analisar") && scores.winProbability < 72) {
    return !input.opportunity.valorEstimado ? "PRECISA_COTACAO" as const : "MONITORAR" as const;
  }
  if (!input.opportunity.valorEstimado && scores.fitScore >= 60) return "PRECISA_COTACAO" as const;
  if (scores.winProbability >= 70 && scores.riskScore < 60) return "PARTICIPAR" as const;
  if (scores.winProbability >= 45) return "MONITORAR" as const;
  return "NAO_PARTICIPAR" as const;
}

function actionLabel(action: BidIntelligenceRecommendedAction) {
  if (action === "NAO_PARTICIPAR") return "NÃO PARTICIPAR";
  if (action === "PRECISA_COTACAO") return "PRECISA COTAÇÃO";
  return action;
}

function buildStrategicReasons(input: BidIntelligenceInput, scores: {
  fitScore: number;
  riskScore: number;
  competitionScore: number;
  marginScore: number;
  readinessScore: number;
}) {
  const reasons = [
    ...asArray(input.assessment?.reasons).slice(0, 3)
  ];

  if (scores.fitScore >= 70) reasons.push("Boa aderência comercial ao objeto analisado.");
  else if (scores.fitScore >= 55) reasons.push("Aderência comercial razoável, com validação necessária.");
  if (scores.riskScore < 55) reasons.push("Risco operacional e documental controlável nesta leitura.");
  if (scores.competitionScore >= 70) reasons.push("Concorrência provável alta; proposta precisa ser agressiva e bem cotada.");
  else if (scores.competitionScore <= 45) reasons.push("Concorrência provável moderada pela especialização ou barreira de execução.");
  if (scores.marginScore < 40) reasons.push("Margem indefinida ou pressionada; cotação obrigatória antes da decisão final.");
  else if (scores.marginScore >= 60) reasons.push("Potencial comercial favorável após ajuste por risco e competição.");
  if (scores.readinessScore >= 65) reasons.push("Prontidão geral adequada para avançar para validação documental.");

  return unique(reasons).slice(0, 6);
}

function buildRedFlags(input: BidIntelligenceInput, scores: {
  riskScore: number;
  competitionScore: number;
  marginScore: number;
  readinessScore: number;
}, normalizedObject: string) {
  const flags = [
    ...asArray(input.assessment?.risks),
    ...asArray(input.assessment?.alerts)
  ];

  if (!input.opportunity.valorEstimado) flags.push("Valor estimado ausente; margem indefinida.");
  if (!input.opportunity.dataDisputa && !input.opportunity.dataLimiteProposta) {
    flags.push("Datas da disputa ou limite de proposta não estão claras.");
  }
  if (scores.riskScore >= 70) flags.push("Risco alto para execução, habilitação ou interpretação do edital.");
  if (scores.competitionScore >= 75) flags.push("Concorrência provável alta.");
  if (scores.marginScore < 35) flags.push("Margem comercial não pode ser concluída com segurança.");
  if (scores.readinessScore < 50) flags.push("Documentação deve ser confirmada antes da disputa.");
  if (includesAny(normalizedObject, RISK_TERMS)) {
    flags.push("Objeto indica exigência técnica, instalação, engenharia ou certificação.");
  }
  if (/failed|falh|partial|parcial|metadata_only|pendente/.test(normalizeSearchText(input.report?.enrichmentStatus ?? ""))) {
    flags.push("Enriquecimento do edital falhou ou ficou parcial; análise usa metadados e sinais disponíveis.");
  }

  return unique(flags).slice(0, 6);
}

function buildNextActions(input: BidIntelligenceInput, action: BidIntelligenceRecommendedAction, scores: {
  riskScore: number;
  competitionScore: number;
  marginScore: number;
  readinessScore: number;
}) {
  const actions: string[] = [];

  if (action === "PARTICIPAR") {
    actions.push("Iniciar cotação e travar preço mínimo aceitável antes da sessão.");
  }
  if (action === "PRECISA_COTACAO" || scores.marginScore < 45 || !input.opportunity.valorEstimado) {
    actions.push("Cotação obrigatória com fornecedores ou histórico interno antes de assumir margem.");
  }
  if (scores.readinessScore < 70) {
    actions.push("Validar certidões e documentos da empresa antes da disputa.");
  }
  if (scores.riskScore >= 60) {
    actions.push("Revisar habilitação, exigências técnicas e obrigações de execução.");
  }
  if (scores.competitionScore >= 70) {
    actions.push("Simular preço competitivo considerando concorrência provável alta.");
  }
  if (!input.report || !hasReportData(input.report)) {
    actions.push("Usar o edital/documentos oficiais para confirmar prazos, itens e habilitação.");
  }
  if (action === "NAO_PARTICIPAR") {
    actions.push("Registrar o motivo da recusa para calibrar próximas oportunidades.");
  }
  actions.push("Confirmar agenda interna para proposta, documentos e aprovação comercial.");

  return unique(actions).slice(0, 6);
}

function buildExecutiveSummary(action: BidIntelligenceRecommendedAction, scores: {
  fitScore: number;
  riskScore: number;
  competitionScore: number;
  marginScore: number;
  readinessScore: number;
  winProbability: number;
}, input: BidIntelligenceInput) {
  const base =
    action === "PARTICIPAR"
      ? "boa aderência, risco controlado e oportunidade com potencial comercial."
      : action === "MONITORAR"
        ? "edital aderente, mas exige validação documental, de prazo ou preço antes da disputa."
        : action === "PRECISA_COTACAO"
          ? "oportunidade interessante, porém o valor ou custo não permite concluir margem."
          : "baixa aderência, risco operacional elevado ou decisão canônica desfavorável.";
  const competition =
    scores.competitionScore >= 70
      ? " Concorrência provável alta."
      : scores.competitionScore <= 45
        ? " Concorrência provável moderada."
        : " Concorrência provável média.";
  const valueNote = input.opportunity.valorEstimado ? "" : " Valor estimado ausente exige cotação.";

  return `${actionLabel(action)} — ${base} Probabilidade estimada: ${scores.winProbability}%.${competition}${valueNote}`;
}

export function buildBidIntelligence(input: BidIntelligenceInput): BidIntelligenceResult {
  const normalizedObject = normalizeList([
    input.opportunity.title,
    input.opportunity.objeto,
    input.opportunity.modalidade
  ]);
  const intelligenceLevel = resolveIntelligenceLevel(input);
  const fitScore = calculateFitScore(input, normalizedObject);
  const riskScore = calculateRiskScore(input, normalizedObject);
  const competitionScore = calculateCompetitionScore(input, normalizedObject);
  const marginScore = calculateMarginScore(input, normalizedObject, competitionScore, riskScore);
  const readinessScore = calculateReadinessScore(input, riskScore);
  const confidence = calculateConfidence(input, intelligenceLevel);
  const winProbability = clampScore(
    fitScore * 0.3 +
      (100 - riskScore) * 0.2 +
      (100 - competitionScore) * 0.15 +
      marginScore * 0.15 +
      readinessScore * 0.2
  );
  const recommendedAction = chooseAction(input, {
    fitScore,
    riskScore,
    competitionScore,
    marginScore,
    readinessScore,
    winProbability
  });
  const scoreSet = {
    fitScore,
    riskScore,
    competitionScore,
    marginScore,
    readinessScore,
    winProbability
  };

  return {
    ...scoreSet,
    recommendedAction,
    executiveSummary: buildExecutiveSummary(recommendedAction, scoreSet, input),
    strategicReasons: buildStrategicReasons(input, scoreSet),
    redFlags: buildRedFlags(input, scoreSet, normalizedObject),
    nextBestActions: buildNextActions(input, recommendedAction, scoreSet),
    confidence,
    intelligenceLevel
  };
}
