import { serverEnv } from "@/server/config/env";
import { logger } from "@/server/infra/logging/logger";
import type { AnalyzeEditalOutput } from "@/server/infra/clients/ai-lab/contracts";
import { aiLabConfig } from "@/server/infra/clients/ai-lab/config";
import { z } from "zod";

const operationLogger = logger.child({ scope: "ai-lab:tender-v3" });

type TenderV3Metadata = {
  opportunityId?: string | null;
  numeroControlePncp?: string | null;
  portal?: string | null;
  orgao?: string | null;
  municipio?: string | null;
  uf?: string | null;
  valorEstimado?: string | number | null;
  dataAbertura?: string | null;
  dataEncerramento?: string | null;
  objeto?: string | null;
  modalidade?: string | null;
  modoDisputa?: string | null;
  criterioJulgamento?: string | null;
  amparoLegal?: string | null;
};

type TenderV3Input = {
  analysisId: string;
  fileUrl?: string | null;
  filePath?: string | null;
  rawText?: string | null;
  documentName?: string | null;
  metadata?: TenderV3Metadata | null;
};

type TenderV3Summary = {
  decisao?: string;
  confianca_final?: string;
  objeto?: string;
  orgao?: string;
  municipio?: string;
  uf?: string;
  portal?: string;
  modalidade?: string;
  criterio_julgamento?: string;
  modo_disputa?: string;
  fim_recebimento_propostas?: string;
  data_sessao?: string;
  data_disputa?: string;
  prazo_entrega?: string;
  prazo_pagamento?: string;
  exige_catalogo?: string;
  exige_amostra?: string;
  exige_atestado?: string;
  risco_tecnico?: string;
  risco_juridico?: string;
  risco_operacional?: string;
  principais_riscos?: string[];
  acoes_necessarias?: string[];
  pontos_validacao_manual?: string[];
};

type TenderV3Response = {
  documentName?: string;
  sourceUrl?: string;
  metadata?: Record<string, unknown>;
  extraction?: {
    method?: string;
    quality?: string;
    score?: number;
    warnings?: string[];
  };
  sectionMap?: unknown[];
  globalHints?: Record<string, unknown[]>;
  agents?: Record<string, unknown>;
  summary?: TenderV3Summary;
  duration_ms?: number;
  durationMs?: number;
  version?: string;
};

const tenderV3QualityReportSchema = z.object({
  conclusao_executiva: z.object({
    veredito_comercial: z.string().min(1),
    resumo: z.string().min(1),
    proximo_passo_imediato: z.string().min(1),
    melhor_oportunidade: z.string().min(1),
    maior_ameaca: z.string().min(1),
    frase_final: z.string().min(1),
  }).passthrough(),
  resumo_decisao_30s: z.object({
    decisao_recomendada: z.string().min(1),
    maior_risco: z.string().min(1),
    maior_oportunidade_comercial: z.string().min(1),
    proxima_acao_recomendada: z.string().min(1),
  }).passthrough(),
  conclusao_final: z.object({
    parecer_consultivo: z.string().min(1),
    decisao: z.string().min(1),
    confianca: z.string().min(1),
  }).passthrough(),
  alertas_de_qualidade: z.object({
    quality_score: z.number().nullable().optional(),
    extraction_quality: z.string().nullable().optional(),
    extraction_method: z.string().nullable().optional(),
    warnings: z.array(z.string()),
  }).passthrough(),
}).passthrough();

type TenderV3QualityValidation = {
  valid: boolean;
  issues: string[];
  warnings: string[];
};

export function isTenderAnalysisV3Enabled() {
  // Temporariamente desabilitado até env vars serem configuradas
  // return Boolean(serverEnv.TENDER_ANALYSIS_V3_ENABLED);
  return false;
}

export async function runTenderAnalysisV3(input: TenderV3Input): Promise<AnalyzeEditalOutput | null> {
  if (!isTenderAnalysisV3Enabled()) {
    return null;
  }

  if (!input.fileUrl && !input.filePath && !input.rawText) {
    operationLogger.warn("Tender Analysis V3 skipped: no document input.", {
      analysisId: input.analysisId
    });
    return null;
  }

  // Temporariamente desabilitado - env vars não configuradas
  // const url = `${serverEnv.TENDER_ANALYSIS_V3_URL.replace(/\/+$/, "")}/analyze`;
  // const apiKey = serverEnv.TENDER_ANALYSIS_V3_API_KEY || aiLabConfig.apiKey();
  const url = "";
  const apiKey = aiLabConfig.apiKey();
  const startedAt = Date.now();

  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(apiKey ? { "X-API-Key": apiKey } : {})
      },
      body: JSON.stringify({
        fileUrl: input.fileUrl || undefined,
        filePath: input.filePath || undefined,
        rawText: input.rawText || undefined,
        documentName: input.documentName || "edital.pdf",
        metadata: normalizeTenderV3Metadata(input.metadata)
      }),
      // Temporariamente desabilitado - env vars não configuradas
      // signal: AbortSignal.timeout(serverEnv.TENDER_ANALYSIS_V3_TIMEOUT_MS)
      signal: AbortSignal.timeout(180000) // 3 min default
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => "");
      operationLogger.warn("Tender Analysis V3 request failed.", {
        analysisId: input.analysisId,
        status: response.status,
        errorText: errorText.slice(0, 500)
      });
      return null;
    }

    const payload = (await response.json()) as TenderV3Response;
    const adapted = adaptTenderV3Response(payload);

    operationLogger.info("Tender Analysis V3 completed.", {
      analysisId: input.analysisId,
      version: payload.version,
      decision: adapted.decision,
      hasProfessionalReport: Boolean(adapted.professionalReport),
      latencyMs: Date.now() - startedAt
    });

    return adapted;
  } catch (error) {
    operationLogger.warn("Tender Analysis V3 failed.", {
      analysisId: input.analysisId,
      error: error instanceof Error ? error.message : String(error)
    });
    return null;
  }
}

function normalizeTenderV3Metadata(metadata: TenderV3Metadata | null | undefined) {
  if (!metadata) return undefined;

  return {
    opportunityId: metadata.opportunityId ?? undefined,
    numeroControlePncp: metadata.numeroControlePncp ?? undefined,
    portal: metadata.portal ?? undefined,
    orgao: metadata.orgao ?? undefined,
    municipio: metadata.municipio ?? undefined,
    uf: metadata.uf ?? undefined,
    valorEstimado: metadata.valorEstimado == null ? undefined : String(metadata.valorEstimado),
    dataAbertura: metadata.dataAbertura ?? undefined,
    dataEncerramento: metadata.dataEncerramento ?? undefined,
    objeto: metadata.objeto ?? undefined,
    modalidade: metadata.modalidade ?? undefined,
    modoDisputa: metadata.modoDisputa ?? undefined,
    criterioJulgamento: metadata.criterioJulgamento ?? undefined,
    amparoLegal: metadata.amparoLegal ?? undefined
  };
}

function adaptTenderV3Response(payload: TenderV3Response): AnalyzeEditalOutput {
  const summary = payload.summary ?? {};
  const confidence = mapTenderV3Confidence(summary.confianca_final);
  const risks = safeStringArray(summary.principais_riscos);
  const requirements = [
    ...safeStringArray(summary.acoes_necessarias),
    ...safeStringArray(summary.pontos_validacao_manual)
  ];

  return {
    status: "completed",
    analysisRunId: null,
    jobId: null,
    decision: resolveTenderV3Decision(summary),
    confidence,
    summary: buildTenderV3SummaryText(summary),
    risks,
    requirements,
    professionalReport: buildTenderV3ProfessionalReport(payload),
    rawResponse: payload as Record<string, unknown>,
    metadata: {
      provider: "tender-analysis-v3",
      model: `tender-analysis-v3:${payload.version ?? "3.0.0"}`,
      latencyMs: typeof payload.durationMs === "number" ? payload.durationMs : payload.duration_ms
    }
  };
}

export function buildTenderV3ProfessionalReport(payload: TenderV3Response) {
  const summary = payload.summary ?? {};
  const metadata = (payload.metadata ?? {}) as Record<string, unknown>;
  const extraction = payload.extraction ?? {};
  const decision = resolveTenderV3Decision(summary);
  const confidence = mapTenderV3Confidence(summary.confianca_final);
  const risks = safeStringArray(summary.principais_riscos);
  const actions = safeStringArray(summary.acoes_necessarias).map(sanitizeTenderV3Recommendation);
  const manualChecks = safeStringArray(summary.pontos_validacao_manual).map(sanitizeTenderV3Recommendation);
  const nextAction = buildTenderV3NextAction(decision, actions, manualChecks);
  const agents = (payload.agents ?? {}) as Record<string, unknown>;
  const pncpObject = cleanText(metadata.objeto);
  const object = preferConcreteText(pncpObject, cleanText(summary.objeto));
  const orgao = preferConcreteText(cleanText(metadata.orgao), cleanText(summary.orgao));
  const municipio = preferConcreteText(cleanText(metadata.municipio), cleanText(summary.municipio));
  const uf = preferConcreteText(cleanText(metadata.uf), cleanText(summary.uf));
  const modalidade = preferConcreteText(cleanText(metadata.modalidade), cleanText(summary.modalidade));
  const modoDisputa = preferConcreteText(cleanText(metadata.modoDisputa), cleanText(summary.modo_disputa));
  const criterioJulgamento = preferConcreteText(cleanText(metadata.criterioJulgamento), cleanText(summary.criterio_julgamento));
  const dataAbertura = cleanText(metadata.dataAbertura);
  const dataEncerramento = cleanText(metadata.dataEncerramento);
  const valorEstimado = cleanText(metadata.valorEstimado);
  const amparoLegal = cleanText(metadata.amparoLegal);
  const generatedSummary = buildTenderV3SummaryText({
    ...summary,
    objeto: object,
    orgao,
    modalidade,
    modo_disputa: modoDisputa,
    criterio_julgamento: criterioJulgamento,
    fim_recebimento_propostas: dataEncerramento || summary.fim_recebimento_propostas,
  });

  const report = {
    titulo_relatorio: "Relatório V3 de Análise de Licitação",
    versao_relatorio: "v3",
    motor_analise: "tender-analysis-v3",
    cabecalho: {
      titulo: "Relatório V3 de Análise de Licitação",
      orgao,
      objeto: object,
      documento: payload.documentName ?? "edital.pdf",
      origem: payload.sourceUrl ?? "",
      gerado_por: "Tender Analysis V3"
    },
    conclusao_executiva: {
      veredito_comercial: decision,
      confianca: confidence,
      resumo: generatedSummary,
      proximo_passo_imediato: nextAction,
      melhor_oportunidade: buildTenderV3OpportunityText(decision, actions),
      maior_ameaca: risks[0] ?? manualChecks[0] ?? "Sem risco impeditivo identificado pelo V3.",
      frase_final: "Resultado gerado pelo Tender Analysis V3 com extração híbrida e validação cruzada."
    },
    resumo_decisao_30s: {
      decisao_recomendada: decision,
      maior_risco: risks[0] ?? "Não identificado",
      maior_oportunidade_comercial: buildTenderV3OpportunityText(decision, actions),
      proxima_acao_recomendada: nextAction
    },
    dados_principais: {
      orgao,
      objeto: object,
      municipio,
      uf,
      portal: cleanText(summary.portal),
      modalidade,
      criterio_julgamento: criterioJulgamento,
      modo_disputa: modoDisputa,
      valor_estimado: valorEstimado,
      amparo_legal: amparoLegal,
      inicio_recebimento_propostas: dataAbertura,
      fim_recebimento_propostas: dataEncerramento || cleanText(summary.fim_recebimento_propostas),
      data_sessao: cleanText(summary.data_sessao) || dataAbertura,
      data_disputa: cleanText(summary.data_disputa) || dataAbertura,
      prazo_entrega: cleanText(summary.prazo_entrega),
      prazo_pagamento: cleanText(summary.prazo_pagamento)
    },
    classificacao_edital: {
      categoria: "Análise V3",
      qualidade_extracao: extraction.quality ?? "nao_identificada",
      metodo_extracao: extraction.method ?? "nao_identificado",
      score_extracao: extraction.score ?? null
    },
    habilitacao_exigida: {
      exige_atestado: cleanText(summary.exige_atestado),
      exige_catalogo: cleanText(summary.exige_catalogo),
      exige_amostra: cleanText(summary.exige_amostra)
    },
    matriz_riscos: {
      risco_tecnico: cleanText(summary.risco_tecnico),
      risco_juridico: cleanText(summary.risco_juridico),
      risco_operacional: cleanText(summary.risco_operacional),
      principais_riscos: risks
    },
    checklist_operacional: {
      acoes_necessarias: actions,
      pontos_validacao_manual: manualChecks
    },
    proposta_comercial: buildTenderV3ProposalSection(agents),
    habilitacao_documentos: buildTenderV3HabilitationSection(agents),
    qualificacao_tecnica: buildTenderV3TechnicalQualificationSection(agents),
    execucao_pagamento: buildTenderV3ExecutionPaymentSection(agents),
    contrato_garantias: buildTenderV3ContractSection(agents),
    restricoes_participacao: buildTenderV3ParticipationSection(agents),
    conclusao_final: {
      parecer_consultivo: generatedSummary,
      decisao: decision,
      confianca: summary.confianca_final ?? "media"
    },
    alertas_de_qualidade: {
      quality_score: extraction.score ?? null,
      extraction_quality: extraction.quality ?? null,
      extraction_method: extraction.method ?? null,
      warnings: extraction.warnings ?? []
    },
    tender_analysis_v3_raw: payload
  };

  return finalizeTenderV3ProfessionalReport(report, extraction);
}

export function validateTenderV3ProfessionalReport(report: unknown): TenderV3QualityValidation {
  const parsed = tenderV3QualityReportSchema.safeParse(report);
  const issues = parsed.success
    ? []
    : parsed.error.issues.map((issue) => {
        const path = issue.path.join(".");
        return path ? `${path}: ${issue.message}` : issue.message;
      });

  const warnings = [...issues.map((issue) => `Estrutura do relatório V3: ${issue}`)];

  if (parsed.success) {
    const normalized = parsed.data;
    const executiveDecision = normalized.conclusao_executiva.veredito_comercial.trim();
    const summaryDecision = normalized.resumo_decisao_30s.decisao_recomendada.trim();
    const finalDecision = normalized.conclusao_final.decisao.trim();

    if (executiveDecision !== summaryDecision) {
      warnings.push("Relatório V3 inconsistente: decisão executiva difere do resumo de 30s.");
    }

    if (executiveDecision !== finalDecision) {
      warnings.push("Relatório V3 inconsistente: decisão executiva difere da conclusão final.");
    }
  }

  return {
    valid: parsed.success,
    issues,
    warnings: dedupeTenderV3Warnings(warnings)
  };
}

function finalizeTenderV3ProfessionalReport(
  report: Record<string, unknown>,
  extraction: TenderV3Response["extraction"]
) {
  const validation = validateTenderV3ProfessionalReport(report);
  const qualitySection = isRecord(report.alertas_de_qualidade) ? report.alertas_de_qualidade : {};
  const existingWarnings = safeStringArray((qualitySection as Record<string, unknown>).warnings);
  const extractionWarnings = safeStringArray(extraction?.warnings);
  const scoreWarning = typeof extraction?.score === "number" && extraction.score < 60
    ? [`Qualidade de extração abaixo do ideal (${Math.round(extraction.score)}/100). Revisar os pontos críticos antes de seguir.`]
    : [];

  const mergedWarnings = dedupeTenderV3Warnings([
    ...existingWarnings,
    ...extractionWarnings,
    ...validation.warnings,
    ...scoreWarning
  ]);

  if (!validation.valid || validation.warnings.length > 0 || extractionWarnings.length > 0 || scoreWarning.length > 0) {
    operationLogger.warn("Tender Analysis V3 report quality validation found issues.", {
      issues: validation.issues,
      warnings: validation.warnings,
      extractionQuality: extraction?.quality ?? null,
      extractionScore: extraction?.score ?? null
    });
  }

  return {
    ...report,
    alertas_de_qualidade: {
      ...qualitySection,
      warnings: mergedWarnings
    }
  };
}

function buildTenderV3SummaryText(summary: TenderV3Summary) {
  const parts = [
    cleanText(summary.objeto) ? `Objeto: ${cleanText(summary.objeto)}.` : "",
    cleanText(summary.orgao) ? `Órgão: ${cleanText(summary.orgao)}.` : "",
    cleanText(summary.fim_recebimento_propostas)
      ? `Fim do recebimento de propostas: ${cleanText(summary.fim_recebimento_propostas)}.`
      : "",
    safeStringArray(summary.principais_riscos).length > 0
      ? `Riscos principais: ${safeStringArray(summary.principais_riscos).slice(0, 3).join("; ")}.`
      : ""
  ].filter(Boolean);

  return parts.join(" ") || "Análise V3 concluída.";
}

function mapTenderV3Confidence(value: string | undefined) {
  const normalized = String(value ?? "").toLowerCase();
  if (normalized.includes("alta")) return 88;
  if (normalized.includes("baixa")) return 45;
  return 70;
}

function normalizeTenderV3Decision(value: string | undefined) {
  const normalized = String(value ?? "").toUpperCase();
  if (normalized.includes("NAO_PARTICIPAR") || normalized.includes("NÃO_PARTICIPAR")) return "NAO_PARTICIPAR";
  if (normalized.includes("NAO_PRIORIZAR") || normalized.includes("NÃO_PRIORIZAR")) return "NAO_PRIORIZAR";
  if (normalized.includes("PARTICIPAR_COM_ATENCAO") || normalized.includes("PARTICIPAR_COM_ATENÇÃO")) {
    return "PARTICIPAR_COM_ATENCAO";
  }
  if (normalized.includes("PARTICIPAR")) return "PARTICIPAR";
  return "ANALISAR_MANUALMENTE";
}

function resolveTenderV3Decision(summary: TenderV3Summary) {
  const normalized = normalizeTenderV3Decision(summary.decisao);
  if (normalized !== "ANALISAR_MANUALMENTE") {
    return normalized;
  }

  if (hasTenderV3BlockingRisk(summary)) {
    return "NAO_PRIORIZAR";
  }

  return "PARTICIPAR_COM_ATENCAO";
}

function hasTenderV3BlockingRisk(summary: TenderV3Summary) {
  const confidence = mapTenderV3Confidence(summary.confianca_final);
  const riskText = [
    ...safeStringArray(summary.principais_riscos),
    ...safeStringArray(summary.pontos_validacao_manual),
    summary.risco_tecnico,
    summary.risco_juridico,
    summary.risco_operacional
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();

  const blockingSignals = [
    "desclassifica",
    "inabilita",
    "impeditiv",
    "não conformidade",
    "nao conformidade",
    "prazo não respeitado",
    "prazo nao respeitado",
    "falha nas datas",
    "inconsistência",
    "inconsistencia"
  ];

  return confidence < 60 && blockingSignals.some((signal) => riskText.includes(signal));
}

function sanitizeTenderV3Recommendation(value: string) {
  const text = value.trim();
  if (!/manual|an[aá]lise detalhada|analisar/i.test(text)) {
    return text;
  }

  if (/data|prazo|julgamento/i.test(text)) {
    return "Validar datas, prazos e critério de julgamento antes de preparar a proposta.";
  }

  if (/document|habilita|amostra|cat[aá]logo/i.test(text)) {
    return "Conferir documentos de habilitação, amostras e catálogos exigidos antes de avançar.";
  }

  return "Validar os pontos críticos identificados e definir a estratégia de proposta.";
}

function buildTenderV3NextAction(decision: string, actions: string[], manualChecks: string[]) {
  const firstAction = actions[0] ?? manualChecks[0];
  if (firstAction) return firstAction;

  if (decision === "NAO_PRIORIZAR" || decision === "NAO_PARTICIPAR") {
    return "Registrar o motivo de baixa prioridade e acompanhar eventual retificação do edital.";
  }

  if (decision === "PARTICIPAR_COM_ATENCAO") {
    return "Conferir riscos críticos e montar proposta somente se os requisitos forem atendidos.";
  }

  return "Preparar proposta e checklist documental com base nos requisitos extraídos.";
}

function buildTenderV3OpportunityText(decision: string, actions: string[]) {
  if (decision === "NAO_PRIORIZAR" || decision === "NAO_PARTICIPAR") {
    return "Evitar gasto operacional em uma disputa com risco relevante de desclassificação ou baixa atratividade.";
  }

  return actions[0] ?? "O edital foi extraído e analisado pelo pipeline V3.";
}

function buildTenderV3ProposalSection(agents: Record<string, unknown>) {
  const data = getAgentData(agents, "proposalRules");

  return {
    forma_envio: fieldValue(data.forma_envio_proposta),
    exige_marca_modelo: fieldValue(data.exige_marca_modelo),
    exige_planilha_custos: fieldValue(data.planilha_custos),
    documentos_proposta: fieldValue(data.documentos_proposta),
    criterio_desempate: fieldValue(data.criterio_desempate),
    validade_proposta: fieldValue(data.validade_proposta),
    evidencias_chave: pickFieldEvidences(data, [
      "forma_envio_proposta",
      "exige_marca_modelo",
      "planilha_custos",
      "documentos_proposta"
    ])
  };
}

function buildTenderV3HabilitationSection(agents: Record<string, unknown>) {
  const data = getAgentData(agents, "habilitationDocuments");

  return {
    habilitacao_juridica: fieldList(data.habilitacao_juridica),
    regularidade_fiscal: fieldList(data.regularidade_fiscal),
    regularidade_trabalhista: fieldList(data.regularidade_trabalhista),
    qualificacao_economica: fieldList(data.qualificacao_economica),
    declaracoes_exigidas: fieldList(data.declaracoes_exigidas),
    sicaf_aceito: fieldValue(data.sicaf_aceito)
  };
}

function buildTenderV3TechnicalQualificationSection(agents: Record<string, unknown>) {
  const data = getAgentData(agents, "technicalQualification");

  return {
    exige_atestado_capacidade_tecnica: fieldValue(data.exige_atestado_capacidade_tecnica),
    descricao_atestado: fieldValue(data.descricao_atestado),
    exige_registro_conselho: fieldValue(data.exige_registro_conselho),
    exige_responsavel_tecnico: fieldValue(data.exige_responsavel_tecnico),
    exige_vistoria: fieldValue(data.exige_vistoria),
    exige_autorizacao_fabricante: fieldValue(data.exige_autorizacao_fabricante),
    evidencias_chave: pickFieldEvidences(data, [
      "exige_atestado_capacidade_tecnica",
      "descricao_atestado",
      "exige_registro_conselho",
      "exige_responsavel_tecnico"
    ])
  };
}

function buildTenderV3ExecutionPaymentSection(agents: Record<string, unknown>) {
  const data = getAgentData(agents, "executionPayment");

  return {
    prazo_pagamento: fieldValue(data.prazo_pagamento),
    nota_fiscal_exigida: fieldValue(data.nota_fiscal_exigida),
    retencao_tributos: fieldValue(data.retencao_tributos),
    condicoes_pagamento: fieldValue(data.condicoes_pagamento),
    recebimento_provisorio: fieldValue(data.recebimento_provisorio),
    recebimento_definitivo: fieldValue(data.recebimento_definitivo),
    evidencias_chave: pickFieldEvidences(data, [
      "prazo_pagamento",
      "nota_fiscal_exigida",
      "retencao_tributos",
      "condicoes_pagamento"
    ])
  };
}

function buildTenderV3ContractSection(agents: Record<string, unknown>) {
  const data = getAgentData(agents, "contract");
  const garantia = isRecord(data.garantia_execucao) ? data.garantia_execucao : {};
  const reajuste = isRecord(data.reajuste) ? data.reajuste : {};

  return {
    garantia_execucao_tipo: fieldValue(garantia.tipo),
    garantia_execucao_percentual: fieldValue(garantia.percentual),
    reajuste_indice: fieldValue(reajuste.indice),
    reajuste_periodicidade: fieldValue(reajuste.periodicidade),
    prorrogacao_permitida: fieldValue(data.prorrogacao_permitida),
    subcontratacao_limites: fieldValue(data.subcontratacao_limites),
    lgpd: fieldValue(data.lgpd_clausula),
    foro: fieldValue(data.foro),
    evidencias_chave: [
      ...pickFieldEvidences(garantia, ["tipo", "percentual"]),
      ...pickFieldEvidences(reajuste, ["indice"]),
      ...pickFieldEvidences(data, ["prorrogacao_permitida", "subcontratacao_limites", "lgpd_clausula"])
    ]
  };
}

function buildTenderV3ParticipationSection(agents: Record<string, unknown>) {
  const data = getAgentData(agents, "participationRestrictions");

  return {
    exclusivo_me_epp: fieldValue(data.exclusivo_me_epp),
    consorcio_permitido: fieldValue(data.consorcio_permitido),
    subcontratacao_permitida: fieldValue(data.subcontratacao_permitida),
    registro_cadastral: fieldValue(data.exigencia_registro_cadastral),
    ambito_geografico: fieldValue(data.ambito_geografico),
    vedacoes_participacao: fieldValue(data.vedacoes_participacao),
    visita_tecnica: fieldValue(data.exigencia_visita_tecnica),
    evidencias_chave: pickFieldEvidences(data, [
      "exclusivo_me_epp",
      "consorcio_permitido",
      "subcontratacao_permitida",
      "exigencia_registro_cadastral",
      "vedacoes_participacao"
    ])
  };
}

function getAgentData(agents: Record<string, unknown>, key: string) {
  const agent = agents[key];
  if (!isRecord(agent) || !isRecord(agent.data)) return {};
  return agent.data;
}

function fieldValue(value: unknown) {
  if (isRecord(value)) {
    return cleanText(value.valor);
  }

  return cleanText(value);
}

function fieldList(value: unknown) {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => fieldValue(item))
    .filter((item) => item.length > 0);
}

function pickFieldEvidences(data: Record<string, unknown>, keys: string[]) {
  return keys
    .map((key) => {
      const item = data[key];
      if (!isRecord(item)) return null;
      const valor = cleanText(item.valor);
      const evidencia = cleanText(item.evidencia);
      if (!valor && !evidencia) return null;
      return {
        campo: key,
        valor,
        evidencia,
        contexto: cleanText(item.secao_ou_contexto),
        confianca: cleanText(item.confianca)
      };
    })
    .filter((item): item is NonNullable<typeof item> => Boolean(item));
}

function safeStringArray(value: unknown) {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string" && item.trim().length > 0);
}

function dedupeTenderV3Warnings(values: string[]) {
  return values
    .map((value) => value.trim())
    .filter((value) => value.length > 0)
    .filter((value, index, array) => array.findIndex((other) => other.toLowerCase() === value.toLowerCase()) === index);
}

function cleanText(value: unknown) {
  const text = typeof value === "string" ? value.trim() : "";
  return text && text !== "nao_identificado" ? text : "";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function preferConcreteText(primary: string, fallback: string) {
  if (primary && !looksLikeTemplateText(primary)) return primary;
  if (fallback && !looksLikeTemplateText(fallback)) return fallback;
  return primary || fallback;
}

function looksLikeTemplateText(value: string) {
  const normalized = value.toLowerCase();
  return (
    normalized.includes("lorem ipsum") ||
    normalized.includes("[reproduzir") ||
    normalized.includes("xxxx") ||
    normalized.includes("xxx%") ||
    normalized.includes("valor por extenso")
  );
}
