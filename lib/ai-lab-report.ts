import type { AiLabReportData } from "@/components/analyses/ai-lab-report";
import type { AnalysisDetailView, AnalysisSnapshotView } from "@/types/view-models";

type InsightView = NonNullable<AnalysisSnapshotView["aiInsight"]>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asText(value: unknown, fallback: string) {
  return typeof value === "string" && value.trim() ? value.trim() : fallback;
}

function asNumber(value: unknown, fallback: number) {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string" && item.trim().length > 0);
}

function toSeverity(value: unknown): "Crítico" | "Alto" | "Médio" {
  return value === "Crítico" || value === "Alto" || value === "Médio" ? value : "Médio";
}

function toRisk(value: unknown): "BAIXO" | "MÉDIO" | "ALTO" {
  return value === "BAIXO" || value === "MÉDIO" || value === "ALTO" ? value : "MÉDIO";
}

function toQualificationStatus(value: unknown): "Atendido" | "Atenção" | "Pendente" {
  return value === "Atendido" || value === "Atenção" || value === "Pendente" ? value : "Pendente";
}

function mapDecisionLabel(decision: InsightView["finalDecision"] | undefined) {
  const label = decision?.decision ?? "ANALISAR_MANUALMENTE";

  if (label === "PARTICIPAR") return "PARTICIPAR";
  if (label === "PARTICIPAR_COM_ATENCAO") return "PARTICIPAR COM ATENCAO";
  if (label === "NAO_PARTICIPAR") return "NAO PARTICIPAR";
  if (label === "NAO_PRIORIZAR") return "NAO PRIORIZAR";
  return "ANALISAR MANUALMENTE";
}

function mapQuickSummaryFromInsight(insight: InsightView): AiLabReportData["quickSummary"] {
  const items = [
    ...(insight.evidenceHighlights ?? []),
    ...(insight.finalDecision?.favorPoints ?? []),
    ...(insight.finalDecision?.attentionPoints ?? []),
  ].slice(0, 6);

  if (items.length === 0) {
    return [{ text: insight.executiveSummary, type: "warning" }];
  }

  return items.map((text, index) => ({
    text,
    type: index <= 1 ? "positive" : "warning"
  }));
}

function mapExecutiveScores(candidate: Record<string, unknown>): AiLabReportData["executiveScores"] {
  if (!Array.isArray(candidate.executiveScores)) {
    return [];
  }

  return candidate.executiveScores
    .filter(isRecord)
    .map((item) => ({
      label: asText(item.label, "Indicador"),
      score: Math.min(100, Math.max(0, asNumber(item.score, 50))),
      description: asText(item.description, "Sem detalhamento adicional."),
      icon: typeof item.icon === "string" ? item.icon : undefined,
    }));
}

function pickCandidateReport(insight: InsightView): Record<string, unknown> | null {
  const raw = insight.professionalReport;
  if (isRecord(raw)) {
    // AI LAB outputs fields in Portuguese snake_case (ProfessionalReport interface).
    // Normalize to the camelCase shape expected by AiLabReportData.
    return normalizeAiLabReport(raw);
  }

  if (
    asText(insight.executiveSummary, "").length > 0 ||
    asText(insight.fullReport, "").length > 0 ||
    insight.finalDecision ||
    (insight.criticalFindings?.length ?? 0) > 0 ||
    (insight.sectionAnalyses?.length ?? 0) > 0
  ) {
    return {};
  }

  return null;
}

/**
 * Normalize AI LAB's ProfessionalReport (Portuguese snake_case fields)
 * into the shape expected by AiLabReportData (camelCase).
 */
function normalizeAiLabReport(report: Record<string, unknown>): Record<string, unknown> {
  const header = isRecord(report.cabecalho) ? report.cabecalho : {};
  const execSummary = isRecord(report.conclusao_executiva) ? report.conclusao_executiva : {};
  const resumo30s = isRecord(report.resumo_decisao_30s) ? report.resumo_decisao_30s : {};
  const dados = isRecord(report.dados_principais) ? report.dados_principais : {};
  const valorInfo = isRecord(report.viabilidade_comercial) ? report.viabilidade_comercial : {};
  const objTecnico = isRecord(report.objeto_escopo_tecnico) ? report.objeto_escopo_tecnico : {};
  const inconsistencias: string[] = Array.isArray(report.inconsistencias_saneamento)
    ? report.inconsistencias_saneamento.filter((i): i is string => typeof i === "string")
    : [];
  const checklistOper = isRecord(report.checklist_operacional) ? report.checklist_operacional : {};
  const matrizRiscos = isRecord(report.matriz_riscos) ? report.matriz_riscos : {};
  const classifEdital = isRecord(report.classificacao_edital) ? report.classificacao_edital : {};
  const habilitacao = isRecord(report.habilitacao_exigida) ? report.habilitacao_exigida : {};
  const habilitacaoDocs = isRecord(report.habilitacao_documentos) ? report.habilitacao_documentos : {};
  const estrategiaPreco = isRecord(report.estrategia_preco) ? report.estrategia_preco : {};
  const estrategiaDisputa = isRecord(report.estrategia_disputa) ? report.estrategia_disputa : {};
  const taxasCustos = isRecord(report.taxas_custos_emolumentos) ? report.taxas_custos_emolumentos : {};
  const sancaoRiscos = isRecord(report.sancoes_riscos_contratuais) ? report.sancoes_riscos_contratuais : {};
  const pagamento = isRecord(report.pagamento_recebimento_execucao) ? report.pagamento_recebimento_execucao : {};
  const conclusaoFinal = isRecord(report.conclusao_final) ? report.conclusao_final : {};
  const clientValue = isRecord(report.client_value_check) ? report.client_value_check : {};

  const decisionLabel = asText(execSummary.veredito_comercial, asText(resumo30s.decisao_recomendada, ""))
    .toUpperCase()
    .replace("PARTICIPAR COM ATENCAO", "PARTICIPAR COM ATENÇÃO")
    .replace("PARTICIPAR COM RESSALVAS", "PARTICIPAR COM RESSALVAS")
    .replace("NAO PARTICIPAR", "NÃO PARTICIPAR")
    .replace("ANALISAR COM RESSALVAS", "ANALISAR COM RESSALVAS")
    .replace("PEDIR ESCLARECIMENTO", "PEDIR ESCLARECIMENTO");

  const qualItems: Array<{ item: string; status: string }> = [];
  if (isRecord(habilitacao)) {
    Object.entries(habilitacao).slice(0, 8).forEach(([key, val]) => {
      qualItems.push({
        item: key.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
        status: typeof val === "string" && val.toLowerCase().includes("atend") ? "Atendido" : "Atenção"
      });
    });
  }
  if (isRecord(habilitacaoDocs)) {
    Object.entries(habilitacaoDocs).slice(0, 8).forEach(([key, val]) => {
      qualItems.push({
        item: key.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
        status: typeof val === "string" && val.toLowerCase().includes("ok") ? "Atendido" : "Atenção"
      });
    });
  }

  return {
    title: asText(report.titulo_relatorio, asText(header.titulo, "Relatório de Análise")),
    subtitle: asText(header.orgao, "") + (header.objeto ? " · " + asText(header.objeto, "") : ""),
    decision: {
      label: decisionLabel || "ANALISAR COM RESSALVAS",
      summary: asText(execSummary.resumo, asText(report.minuta_pedido_esclarecimento, "")).slice(0, 300),
      confidence: asNumber(execSummary.confianca, asNumber(execSummary.confidence, 70)),
      category: asText(classifEdital.categoria, asText(classifEdital.classificacao, "FORNECIMENTO COMUM")),
    },
    quickSummary: mapQuickFrom30sResume(resumo30s, execSummary, inconsistencias),
    nextAction: asText(execSummary.proximo_passo_imediato,
      asText(resumo30s.proxima_acao_recomendada, "Revisar pontos críticos e validar estratégia.")),
    topOpportunity: asText(execSummary.melhor_oportunidade,
      asText(resumo30s.maior_oportunidade_comercial, "Oportunidade não identificada.")),
    topRisk: asText(execSummary.maior_ameaca,
      asText(resumo30s.maior_risco, "Risco não identificado.")),
    advisoryOpinion: asText(conclusaoFinal.parecer_consultivo,
      asText(execSummary.frase_final, asText(execSummary.recomendacao_objetiva, ""))),
    executiveSummary: asText(execSummary.resumo_em_portugues_claro,
      asText(execSummary.resumo, asText(objTecnico.resumo, ""))),
    eliminationFactors: mapFatoresEliminatorios(inconsistencias),
    qualificationAudit: qualItems.length > 0 ? qualItems : [],
    riskExposure: mapRiskExposure(matrizRiscos, clientValue),
    financialPanel: {
      estimatedValue: asText(dados.valor_estimado, asText(dados.valorEstimado, "Não informado")),
      criterion: asText(dados.criterio_julgamento, asText(dados.criterio, "Não informado")),
      proposalValidity: asText(dados.validade_proposta, asText(dados.prazo, "60 dias")),
      status: "Análise completa",
      recommendation: asText(estrategiaPreco.recomendacao,
        asText(estrategiaDisputa.recomendacao, "Priorizar itens com maior vantagem competitiva.")),
      scenarios: mapFinancialScenarios(estrategiaPreco, valorInfo),
    },
    executiveScores: mapScores(clientValue, classifEdital),
    favorableFactors: mapFavorPoints(execSummary, resumo30s),
    riskFactors: mapRiskPoints(inconsistencias, matrizRiscos, execSummary),
    timeSavings: {
      manual: asText(dados.tempo_leitura_manual, "4h 00m"),
      withLicitacheck: "2 min",
      savingsPercent: 96,
    },
    competitiveIntelligence: mapCompetitiveIntel(classifEdital, valorInfo, clientValue),
    actionPlan: mapActionPlan(execSummary, resumo30s),
    timeline: mapTimeline(dados),
    alerts: mapAlerts(inconsistencias, matrizRiscos),
    detailedSections: mapDetailedSections(report),
  };
}

function mapQuickFrom30sResume(resumo30s: Record<string, unknown>, exec: Record<string, unknown>, incon: string[]): Array<{ text: string; type: "positive" | "warning" | "negative" }> {
  const items: Array<{ text: string; type: "positive" | "warning" | "negative" }> = [];
  const pos = asText(resumo30s.pontos_positivos, "");
  const pontos = asText(exec.pontos_favoraveis, asText(resumo30s.principais_pontos, ""));
  if (pos) items.push({ text: pos, type: "positive" });
  if (pontos) items.push({ text: pontos, type: "positive" });
  if (incon.length > 0) items.push({ text: `${incon.length} inconsistência(s) crítica(s) identificada(s)`, type: "warning" });
  const risco = asText(resumo30s.nivel_risco_geral, asText(resumo30s.risco_geral, ""));
  if (risco) items.push({ text: `Risco geral classificado como ${risco.toLowerCase()}`, type: risco.toLowerCase().includes("baixo") ? "positive" : "warning" });
  if (items.length < 3) items.push({ text: "Análise concluída com base nos documentos fornecidos.", type: "positive" });
  return items;
}

function mapFatoresEliminatorios(incon: string[]): Array<{ title: string; severity: "Crítico" | "Alto" | "Médio"; description: string }> {
  if (incon.length === 0) return [];
  return incon.slice(0, 5).map((text) => ({
    title: text.slice(0, 120),
    severity: text.toLowerCase().includes("crítico") || text.toLowerCase().includes("desclassifica") ? "Crítico" : "Alto",
    description: text.slice(0, 200),
  }));
}

function mapRiskExposure(matriz: Record<string, unknown>, cv: Record<string, unknown>): Array<{ label: string; score: number; description: string }> {
  const items: Array<{ label: string; score: number; description: string }> = [];
  if (isRecord(matriz)) {
    Object.entries(matriz).slice(0, 5).forEach(([key, val]) => {
      items.push({
        label: key.replace(/_/g, " ").replace(/\b\w/g, c => c.toUpperCase()),
        score: typeof val === "number" ? Math.min(100, Math.max(0, val * 100)) : 50,
        description: typeof val === "string" ? val : "Avaliar no edital.",
      });
    });
  }
  if (items.length === 0) {
    items.push({ label: "Exposição Financeira", score: 50, description: "Análise em andamento." });
    items.push({ label: "Exposição Jurídica", score: 30, description: "Análise em andamento." });
  }
  return items;
}

function mapFavorPoints(exec: Record<string, unknown>, resumo: Record<string, unknown>): Array<{ text: string; category: string }> {
  const items: Array<{ text: string; category: string }> = [];
  const favs = [exec.melhor_oportunidade, exec.fatores_favoraveis, resumo.maior_oportunidade_comercial];
  for (const f of favs) {
    const s = asText(f, "");
    if (s) items.push({ text: s.slice(0, 200), category: "Estratégico" });
  }
  if (items.length === 0) items.push({ text: "Sem fatores favoráveis destacados.", category: "Geral" });
  return items;
}

function mapRiskPoints(incon: string[], matriz: Record<string, unknown>, exec: Record<string, unknown>): Array<{ text: string; severity: "Crítico" | "Alto" | "Médio" }> {
  const items: Array<{ text: string; severity: "Crítico" | "Alto" | "Médio" }> = [];
  for (const i of incon.slice(0, 3)) items.push({ text: i.slice(0, 200), severity: "Crítico" });
  for (const a of [exec.maior_ameaca, exec.pontos_atencao]) {
    const s = asText(a, "");
    if (s) items.push({ text: s.slice(0, 200), severity: "Alto" });
  }
  if (items.length === 0) items.push({ text: "Nenhum risco crítico identificado nesta leitura.", severity: "Médio" });
  return items;
}

function mapFinancialScenarios(estrategia: Record<string, unknown>, viab: Record<string, unknown>): Array<{ name: string; description: string; risk: "BAIXO" | "MÉDIO" | "ALTO" }> {
  const items: Array<{ name: string; description: string; risk: "BAIXO" | "MÉDIO" | "ALTO" }> = [];
  if (isRecord(viab.cenarios) && Array.isArray(viab.cenarios)) {
    for (const c of viab.cenarios) {
      if (isRecord(c)) {
        items.push({
          name: asText(c.nome, "Cenário"),
          description: asText(c.descricao, "Sem descrição."),
          risk: toRisk(c.risco)
        });
      }
    }
  }
  if (items.length === 0) {
    items.push({ name: "Conservador", description: asText(viab.viabilidade, "Sem fornecedor confirmado."), risk: "BAIXO" });
    items.push({ name: "Competitivo", description: asText(estrategia.estrategia, "Com fornecedor validado."), risk: "MÉDIO" });
    items.push({ name: "Agressivo", description: "Somente com custo fechado e frete confirmado.", risk: "ALTO" });
  }
  return items;
}

function mapScores(cv: Record<string, unknown>, classif: Record<string, unknown>): Array<{ label: string; score: number; description: string; icon?: string }> {
  const items: Array<{ label: string; score: number; description: string; icon?: string }> = [];
  if (isRecord(cv)) {
    Object.entries(cv).slice(0, 5).forEach(([key, val]) => {
      items.push({
        label: key.replace(/_/g, " ").replace(/\b\w/g, c => c.toUpperCase()),
        score: typeof val === "number" ? Math.min(100, Math.max(0, val * 100)) : 50,
        description: typeof val === "string" ? val : "Sem detalhamento.",
      });
    });
  }
  if (items.length === 0) {
    items.push({ label: "Oportunidade Comercial", score: 75, description: "Oportunidade moderada." });
    items.push({ label: "Chance de Habilitação", score: 75, description: "Provavelmente atenderá." });
    items.push({ label: "Complexidade", score: 50, description: "Complexidade padrão." });
    items.push({ label: "Exposição Contratual", score: 50, description: "Risco moderado." });
    items.push({ label: "Atratividade Financeira", score: 70, description: "Margem atrativa." });
  }
  return items;
}

function mapCompetitiveIntel(classif: Record<string, unknown>, viab: Record<string, unknown>, cv: Record<string, unknown>): Array<{ text: string; type: "positive" | "warning" | "neutral" }> {
  const items: Array<{ text: string; type: "positive" | "warning" | "neutral" }> = [];
  const cat = asText(classif.categoria, "");
  if (cat) items.push({ text: cat, type: "neutral" });
  const v = asText(viab.viabilidade, asText(viab.avaliacao, ""));
  if (v) items.push({ text: v, type: "positive" });
  const insight = asText(viab.insight, asText(viab.estrategia_recomendada, ""));
  if (insight) items.push({ text: insight, type: "positive" });
  return items;
}

function mapActionPlan(exec: Record<string, unknown>, resumo: Record<string, unknown>): string[] {
  const steps: string[] = [];
  const p1 = asText(exec.proximo_passo_imediato, asText(resumo.proxima_acao_recomendada, ""));
  if (p1) steps.push(p1);
  for (const key of ["passo_2", "passo_3", "passo_4", "passo_5"]) {
    const s = asText(exec[key], "");
    if (s) steps.push(s);
  }
  if (steps.length === 0) steps.push("Revisar edital e validar estratégia comercial.");
  return steps;
}

function mapTimeline(dados: Record<string, unknown>): Array<{ label: string; value: string; active?: boolean }> {
  const items: Array<{ label: string; value: string; active?: boolean }> = [];
  if (dados.data_abertura) items.push({ label: "Abertura das Propostas", value: asText(dados.data_abertura, ""), active: true });
  if (dados.data_encerramento) items.push({ label: "Encerramento", value: asText(dados.data_encerramento, "") });
  if (dados.prazo_entrega) items.push({ label: "Prazo de Entrega", value: asText(dados.prazo_entrega, "Consultar edital") });
  if (items.length === 0) {
    items.push({ label: "Validade da Proposta", value: "60 dias", active: true });
    items.push({ label: "Prazo de Entrega", value: "Consultar edital" });
  }
  return items;
}

function mapAlerts(incon: string[], matriz: Record<string, unknown>): Array<{ severity: "Crítico" | "Alto" | "Médio"; title: string; description: string; recommendation: string }> {
  const items: Array<{ severity: "Crítico" | "Alto" | "Médio"; title: string; description: string; recommendation: string }> = [];
  for (const i of incon) {
    items.push({
      severity: i.toLowerCase().includes("crítico") ? "Crítico" : "Alto",
      title: i.slice(0, 100),
      description: i.slice(0, 250),
      recommendation: "Validar este ponto com o edital antes da proposta.",
    });
  }
  if (items.length === 0) {
    items.push({
      severity: "Médio",
      title: "Alerta geral",
      description: "Revisar todos os documentos do edital.",
      recommendation: "Consolidar checklist antes do envio.",
    });
  }
  return items;
}

function mapDetailedSections(report: Record<string, unknown>): Array<{ title: string; content: string; items?: string[] }> {
  const sections: Array<{ title: string; content: string; items?: string[] }> = [];
  const mapa: Array<{ key: string; label: string }> = [
    { key: "objeto_escopo_tecnico", label: "Objeto e Escopo Técnico" },
    { key: "habilitacao_exigida", label: "Habilitação Documental" },
    { key: "analise_item_a_item", label: "Análise Item a Item" },
    { key: "entregas_esperadas", label: "Entregas Esperadas" },
    { key: "condicoes_para_participar", label: "Condições para Participar" },
    { key: "estrategia_preco", label: "Estratégia de Preço" },
  ];
  for (const { key, label } of mapa) {
    const val = report[key];
    const content = isRecord(val) ? JSON.stringify(val).slice(0, 500) : typeof val === "string" ? val : "";
    if (content) {
      sections.push({ title: label, content });
    }
  }
  if (sections.length === 0) {
    sections.push({ title: "Relatório Completo", content: "Seções detalhadas não disponíveis nesta análise.", items: [] });
  }
  return sections;
}

export function buildAiLabReportDataFromInsight(input: {
  analysis: AnalysisDetailView;
  aiInsight: InsightView | null;
}): AiLabReportData | null {
  const insight = input.aiInsight;
  if (!insight) {
    return null;
  }

  const candidate = pickCandidateReport(insight);
  if (!candidate) {
    return null;
  }

  const decisionCandidate = isRecord(candidate.decision) ? candidate.decision : {};
  const quickSummaryCandidate = Array.isArray(candidate.quickSummary)
    ? candidate.quickSummary
        .filter(isRecord)
        .map((item): AiLabReportData["quickSummary"][number] => ({
          text: asText(item.text, ""),
          type: item.type === "positive" || item.type === "warning" || item.type === "negative" ? item.type : "warning"
        }))
        .filter((item) => item.text.length > 0)
    : [];

  const defaultEstimatedValue =
    insight.finalDecision?.basicInfo.valorEstimado ??
    input.analysis.opportunityAssessment?.finalDecision.basicInfo.valorEstimado ??
    "Nao informado";

  const defaultData: AiLabReportData = {
    title: "Relatorio de Analise de Licitacao",
    subtitle: input.analysis.caseName,
    decision: {
      label: mapDecisionLabel(insight.finalDecision),
      summary: insight.finalDecision?.summary ?? insight.executiveSummary,
      confidence: 75,
      category: "Recomendacao executiva"
    },
    quickSummary: mapQuickSummaryFromInsight(insight),
    nextAction: insight.nextSteps[0] ?? "Revisar pontos criticos e confirmar decisao operacional.",
    topOpportunity: insight.finalDecision?.favorPoints[0] ?? insight.evidenceHighlights?.[0] ?? "Sem oportunidade destacada.",
    topRisk: insight.criticalFindings[0] ?? insight.riskOutlook ?? "Sem risco impeditivo identificado nesta leitura.",
    timeSavings: {
      manual: "4h 00m",
      withLicitacheck: "35 min",
      savingsPercent: 85,
    },
    executiveScores: [],
    favorableFactors: (insight.finalDecision?.favorPoints ?? []).slice(0, 6).map((text) => ({ text, category: "Estrategico" })),
    riskFactors: (insight.finalDecision?.attentionPoints ?? insight.criticalFindings).slice(0, 6).map((text) => ({ text, severity: "Médio" })),
    advisoryOpinion: insight.executiveSummary,
    eliminationFactors: insight.manualReviewFocus.slice(0, 5).map((text) => ({
      title: text,
      severity: "Médio",
      description: "Exige validacao documental antes da proposta."
    })),
    qualificationAudit: [],
    riskExposure: [],
    executiveSummary: insight.executiveSummary,
    financialPanel: {
      estimatedValue: defaultEstimatedValue,
      criterion: "Nao localizado no pacote AI Lab",
      proposalValidity: "Nao localizado no pacote AI Lab",
      status: "A conferir",
      recommendation: insight.nextSteps[0] ?? "Consolidar estrategia comercial antes do envio.",
      scenarios: []
    },
    timeline: [],
    alerts: insight.criticalFindings.slice(0, 4).map((text) => ({
      severity: "Médio",
      title: "Ponto de atencao",
      description: text,
      recommendation: "Validar no edital e ajustar plano de acao."
    })),
    competitiveIntelligence: [],
    actionPlan: insight.nextSteps.slice(0, 6),
    detailedSections:
      insight.sectionAnalyses?.slice(0, 6).map((section) => ({
        title: section.section,
        content: section.summary,
        items: section.evidence
      })) ?? []
  };

  return {
    ...defaultData,
    title: asText(candidate.title, defaultData.title),
    subtitle: asText(candidate.subtitle, defaultData.subtitle),
    decision: {
      label: asText(decisionCandidate.label, defaultData.decision.label),
      summary: asText(decisionCandidate.summary, defaultData.decision.summary),
      confidence: Math.min(100, Math.max(0, asNumber(decisionCandidate.confidence, defaultData.decision.confidence))),
      category: asText(decisionCandidate.category, defaultData.decision.category),
    },
    quickSummary: quickSummaryCandidate.length > 0 ? quickSummaryCandidate : defaultData.quickSummary,
    nextAction: asText(candidate.nextAction, defaultData.nextAction),
    topOpportunity: asText(candidate.topOpportunity, defaultData.topOpportunity),
    topRisk: asText(candidate.topRisk, defaultData.topRisk),
    timeSavings: isRecord(candidate.timeSavings)
      ? {
          manual: asText(candidate.timeSavings.manual, defaultData.timeSavings.manual),
          withLicitacheck: asText(candidate.timeSavings.withLicitacheck, defaultData.timeSavings.withLicitacheck),
          savingsPercent: Math.min(100, Math.max(0, asNumber(candidate.timeSavings.savingsPercent, defaultData.timeSavings.savingsPercent))),
        }
      : defaultData.timeSavings,
    executiveScores: mapExecutiveScores(candidate),
    favorableFactors: Array.isArray(candidate.favorableFactors)
      ? candidate.favorableFactors
          .filter(isRecord)
          .map((item) => ({ text: asText(item.text, ""), category: asText(item.category, "Estrategico") }))
          .filter((item) => item.text.length > 0)
      : defaultData.favorableFactors,
    riskFactors: Array.isArray(candidate.riskFactors)
      ? candidate.riskFactors
          .filter(isRecord)
          .map((item) => ({
            text: asText(item.text, ""),
            severity: toSeverity(item.severity)
          }))
          .filter((item) => item.text.length > 0)
      : defaultData.riskFactors,
    advisoryOpinion: asText(candidate.advisoryOpinion, defaultData.advisoryOpinion),
    eliminationFactors: Array.isArray(candidate.eliminationFactors)
      ? candidate.eliminationFactors
          .filter(isRecord)
          .map((item) => ({
            title: asText(item.title, "Ponto eliminatorio"),
            severity: toSeverity(item.severity),
            description: asText(item.description, "Sem detalhamento adicional.")
          }))
      : defaultData.eliminationFactors,
    qualificationAudit: Array.isArray(candidate.qualificationAudit)
      ? candidate.qualificationAudit
          .filter(isRecord)
          .map((item) => ({
            item: asText(item.item, "Exigencia"),
            status: toQualificationStatus(item.status)
          }))
      : defaultData.qualificationAudit,
    riskExposure: Array.isArray(candidate.riskExposure)
      ? candidate.riskExposure
          .filter(isRecord)
          .map((item) => ({
            label: asText(item.label, "Risco"),
            score: Math.min(100, Math.max(0, asNumber(item.score, 50))),
            description: asText(item.description, "Sem detalhamento adicional.")
          }))
      : defaultData.riskExposure,
    executiveSummary: asText(candidate.executiveSummary, defaultData.executiveSummary),
    financialPanel: isRecord(candidate.financialPanel)
      ? {
          estimatedValue: asText(candidate.financialPanel.estimatedValue, defaultData.financialPanel.estimatedValue),
          criterion: asText(candidate.financialPanel.criterion, defaultData.financialPanel.criterion),
          proposalValidity: asText(candidate.financialPanel.proposalValidity, defaultData.financialPanel.proposalValidity),
          status: asText(candidate.financialPanel.status, defaultData.financialPanel.status),
          recommendation: asText(candidate.financialPanel.recommendation, defaultData.financialPanel.recommendation),
          scenarios: Array.isArray(candidate.financialPanel.scenarios)
            ? candidate.financialPanel.scenarios
                .filter(isRecord)
                .map((scenario) => ({
                  name: asText(scenario.name, "Cenario"),
                  description: asText(scenario.description, "Sem detalhamento."),
                  risk: toRisk(scenario.risk)
                }))
            : defaultData.financialPanel.scenarios
        }
      : defaultData.financialPanel,
    timeline: Array.isArray(candidate.timeline)
      ? candidate.timeline
          .filter(isRecord)
          .map((item) => ({
            label: asText(item.label, "Prazo"),
            value: asText(item.value, "Nao informado"),
            active: typeof item.active === "boolean" ? item.active : undefined
          }))
      : defaultData.timeline,
    alerts: Array.isArray(candidate.alerts)
      ? candidate.alerts
          .filter(isRecord)
          .map((item) => ({
            severity: toSeverity(item.severity),
            title: asText(item.title, "Alerta"),
            description: asText(item.description, "Sem detalhamento adicional."),
            recommendation: asText(item.recommendation, "Validar este ponto com o edital oficial.")
          }))
      : defaultData.alerts,
    competitiveIntelligence: Array.isArray(candidate.competitiveIntelligence)
      ? candidate.competitiveIntelligence
          .filter(isRecord)
          .map((item): AiLabReportData["competitiveIntelligence"][number] => ({
            text: asText(item.text, ""),
            type: item.type === "positive" || item.type === "warning" || item.type === "neutral" ? item.type : "neutral"
          }))
          .filter((item) => item.text.length > 0)
      : defaultData.competitiveIntelligence,
    actionPlan:
      asStringArray(candidate.actionPlan).length > 0
        ? asStringArray(candidate.actionPlan)
        : defaultData.actionPlan,
    detailedSections: Array.isArray(candidate.detailedSections)
      ? candidate.detailedSections
          .filter(isRecord)
          .map((item) => ({
            title: asText(item.title, "Secao"),
            content: asText(item.content, "Sem detalhamento adicional."),
            items: asStringArray(item.items)
          }))
      : defaultData.detailedSections,
  };
}
