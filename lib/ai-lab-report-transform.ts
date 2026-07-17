import type { UnifiedReportData, DecisionType, RiskLevel } from "@/components/analyses/unified-analysis-report";

/**
 * Transforma o JSON bruto do professionalReport do AI Lab para o
 * formato consumido pelo UnifiedAnalysisReport.
 */
export function transformAiLabProfessionalReport(
  report: Record<string, any> | null,
  analysisId: string,
): UnifiedReportData | null {
  if (!report || Object.keys(report).length === 0) return null;

  const r = report;
  const e = r.conclusao_executiva ?? {};
  const f = (r.conclusao_final ?? {}) as Record<string, any>;
  const d = r.dados_principais ?? {};
  const summary30 = (r.resumo_decisao_30s ?? {}) as Record<string, any>;

  // Decisão — priorizar resumo_decisao_30s.decisao_recomendada (mais direto)
  const decisao =
    summary30.decisao_recomendada ||
    f.veredito_comercial ||
    f.recomendacao_objetiva ||
    e.decisao_recomendada ||
    "ANALISAR";
  const decisaoUpper = String(decisao).toUpperCase();

  let decision: DecisionType = "ANALISE_INSUFICIENTE";
  if (decisaoUpper.includes("PARTICIPAR") && !decisaoUpper.includes("NAO") && !decisaoUpper.includes("NÃO")) {
    decision = "PARTICIPAR";
  } else if (decisaoUpper.includes("NAO") || decisaoUpper.includes("NÃO")) {
    decision = "NAO_PARTICIPAR";
  } else if (decisaoUpper.includes("ATENCAO") || decisaoUpper.includes("ATENÇÃO")) {
    decision = "COM_ATENCAO";
  }

  // Score: usar quality_score de alertas_de_qualidade se existir (0-100), mapear para 0-10
  const quality = r.alertas_de_qualidade ?? {};
  const confianca =
    typeof e.confianca === "number"
      ? e.confianca
      : typeof f.confianca === "number"
        ? f.confianca
        : typeof quality.quality_score === "number"
          ? (quality as Record<string, any>).quality_score
          : 50;
  const score = Number((confianca / 10).toFixed(1));

  // Fatores positivos — combinar conclusao_final.melhor_oportunidade + maior_oportunidade_comercial + condicoes
  const positiveFactors: Array<{ text: string; category: string }> = [];
  if (f.melhor_oportunidade) positiveFactors.push({ text: f.melhor_oportunidade, category: "oportunidade" });
  if (summary30.maior_oportunidade_comercial) {
    positiveFactors.push({ text: summary30.maior_oportunidade_comercial, category: "comercial" });
  }
  const condicoes = r.condicoes_para_participar ?? {};
  if (Array.isArray(condicoes)) {
    condicoes.forEach((item: string) => positiveFactors.push({ text: item, category: "condicao" }));
  }

  // Fatores de risco — conclusao_final.maior_ameaca + resumo_decisao_30s.maior_risco + matriz_riscos
  const riskFactors: Array<{ text: string; severity: RiskLevel }> = [];
  if (f.maior_ameaca) riskFactors.push({ text: f.maior_ameaca, severity: "Alto" });
  if (summary30.maior_risco && summary30.maior_risco !== f.maior_ameaca) {
    riskFactors.push({ text: summary30.maior_risco, severity: "Médio" });
  }
  if (Array.isArray(r.matriz_riscos)) {
    r.matriz_riscos.slice(0, 3).forEach((risk: any) => {
      const nivelUpper = String(risk.nivel || "").toUpperCase();
      const severity: RiskLevel =
        nivelUpper === "CRITICO" || nivelUpper === "CRÍTICO"
          ? "Crítico"
          : nivelUpper === "ALTO"
            ? "Alto"
            : nivelUpper === "MEDIO" || nivelUpper === "MÉDIO"
              ? "Médio"
              : "Baixo";
      riskFactors.push({ text: String(risk.risco || risk.consequencia || ""), severity });
    });
  }
  // Dedup mantendo primeiro
  const seenRisks = new Set<string>();
  const uniqueRiskFactors = riskFactors.filter((f) => {
    if (seenRisks.has(f.text)) return false;
    seenRisks.add(f.text);
    return true;
  });

  // Requisitos críticos — vir de habilitacao_documentos.documentos_obrigatorios
  const criticalRequirements: Array<{ item: string; status: "OK" | "ATENCAO" | "PENDENTE" | "BLOQUEANTE" }> = [];
  const habDoc = r.habilitacao_documentos ?? {};
  if (habDoc && typeof habDoc === "object") {
    const docCategories = [
      habDoc.habilitacao_juridica,
      habDoc.qualificacao_tecnica,
      habDoc.documentos_obrigatorios,
      habDoc.declaracoes_obrigatorias,
      habDoc.documentos_da_proposta,
    ];
    for (const cat of docCategories) {
      if (Array.isArray(cat)) {
        cat.slice(0, 4).forEach((doc: any) => {
          const name = typeof doc === "string" ? doc : doc?.nome || doc?.documento || doc?.titulo || "Documento";
          const status: "OK" | "ATENCAO" | "PENDENTE" | "BLOQUEANTE" =
            doc?.riscoDocumental === "Alto" || doc?.status_sugerido === "obrigatorio"
              ? "BLOQUEANTE"
              : doc?.status_sugerido === "obter_urgente"
                ? "ATENCAO"
                : "PENDENTE";
          criticalRequirements.push({ item: name, status });
        });
      }
    }
  }

  // Alertas — combinar alertas_armadilhas (mais rico) com alertas_de_qualidade
  const alerts: Array<{ title: string; description: string; severity: RiskLevel }> = [];
  if (Array.isArray(r.alertas_armadilhas)) {
    r.alertas_armadilhas.slice(0, 5).forEach((a: any) => {
      const sevUpper = String(a.severidade || "").toUpperCase();
      const severity: RiskLevel =
        sevUpper === "CRITICA" || sevUpper === "CRÍTICA"
          ? "Crítico"
          : sevUpper === "ALTA"
            ? "Alto"
            : sevUpper === "MEDIA" || sevUpper === "MÉDIA"
              ? "Médio"
              : "Baixo";
      alerts.push({
        title: String(a.tipo || a.assunto || "Alerta"),
        description: String(a.descricao || ""),
        severity,
      });
    });
  }

  // Cenários financeiros — simulacao_cenarios é DICT (caso_base, pior_caso, melhor_caso), não lista!
  const financialScenarios: Array<{ name: string; description: string; risk: "BAIXO" | "MÉDIO" | "ALTO" }> = [];
  const sim = r.simulacao_cenarios;
  if (sim && typeof sim === "object" && !Array.isArray(sim)) {
    const scenarioMap: Record<string, { risk: "BAIXO" | "MÉDIO" | "ALTO"; label: string }> = {
      melhor_caso: { risk: "BAIXO", label: "Melhor cenário" },
      caso_base: { risk: "MÉDIO", label: "Cenário base" },
      pior_caso: { risk: "ALTO", label: "Pior cenário" },
    };
    for (const [key, cfg] of Object.entries(scenarioMap)) {
      const s = (sim as Record<string, any>)[key];
      if (s && typeof s === "object") {
        financialScenarios.push({
          name: cfg.label,
          description: String(s.descricao || ""),
          risk: cfg.risk,
        });
      }
    }
  } else if (Array.isArray(sim)) {
    sim.forEach((s: any) => {
      financialScenarios.push({
        name: s.cenario || s.name || "Cenário",
        description: s.descricao || "",
        risk: s.risco === "ALTO" ? "ALTO" : s.risco === "MÉDIO" ? "MÉDIO" : "BAIXO",
      });
    });
  }

  // Timeline — pegar até 7 (era 5)
  const actionTimeline: Array<{ label: string; date?: string; status: string }> = [];
  if (Array.isArray(r.timeline_acoes)) {
    r.timeline_acoes.slice(0, 8).forEach((action: any) => {
      actionTimeline.push({
        label: String(action.acao || action.tarefa || action.action || ""),
        date: action.prazo || action.date || action.dia_relativo,
        status: action.status === "concluido" ? "CONCLUIDO" : "PENDENTE",
      });
    });
  }

  // Valor estimado
  let valorEstimado = "";
  if (d.valor_estimado) {
    if (typeof d.valor_estimado === "number") valorEstimado = `R$ ${d.valor_estimado.toLocaleString("pt-BR")}`;
    else valorEstimado = String(d.valor_estimado);
  }

  // Cálculo de dias/horas restantes
  let diasRestantes: number | undefined;
  let horasRestantes: number | undefined;
  const encerramento = d.data_encerramento_proposta || d.data_fim_propostas;
  if (encerramento) {
    const endMs = new Date(encerramento).getTime();
    if (Number.isFinite(endMs)) {
      const diffMs = endMs - Date.now();
      if (diffMs > 0) {
        diasRestantes = Math.floor(diffMs / (24 * 60 * 60 * 1000));
        horasRestantes = Math.floor((diffMs % (24 * 60 * 60 * 1000)) / (60 * 60 * 1000));
      } else {
        diasRestantes = 0;
        horasRestantes = 0;
      }
    }
  }

  // MATRIZ DE RISCOS — novo
  const riskMatrix: Array<{
    cause: string;
    level: string;
    risk: string;
    reduceAction: string;
    consequence: string;
  }> = [];
  if (Array.isArray(r.matriz_riscos)) {
    r.matriz_riscos.forEach((m: any) => {
      riskMatrix.push({
        cause: String(m.causa || ""),
        level: String(m.nivel || ""),
        risk: String(m.risco || ""),
        reduceAction: String(m.como_reduzir || m.acao_recomendada || ""),
        consequence: String(m.consequencia || ""),
      });
    });
  }

  // ANÁLISE ITEM-A-ITEM — novo
  const itemAnalysis: Array<{
    item: string;
    recommendation: string;
    commercialRisk: string;
    description: string;
    practicalNote?: string;
    technicalDifficulty?: string;
    estimatedValue?: string;
    mandatorySpecs?: string[];
  }> = [];
  if (Array.isArray(r.analise_item_a_item)) {
    r.analise_item_a_item.forEach((i: any) => {
      itemAnalysis.push({
        item: String(i.item || ""),
        recommendation: String(i.recomendacao || ""),
        commercialRisk: String(i.risco_comercial || ""),
        description: String(i.descricao_resumida || ""),
        practicalNote: i.observacao_pratica ? String(i.observacao_pratica) : undefined,
        technicalDifficulty: i.dificuldade_tecnica ? String(i.dificuldade_tecnica) : undefined,
        estimatedValue:
          i.valor_total_estimado != null
            ? String(i.valor_total_estimado)
            : i.valor_unitario_estimado != null
              ? String(i.valor_unitario_estimado)
              : undefined,
        mandatorySpecs: Array.isArray(i.especificacoes_obrigatorias)
          ? i.especificacoes_obrigatorias.map((s: any) => String(s))
          : undefined,
      });
    });
  }

  // CHECKLIST DOCUMENTOS — novo
  const documentChecklist: Array<{
    category: string;
    document: string;
    practicalTip?: string;
    maxDeadline?: string;
    estimatedCost?: string;
    suggestedStatus: string;
    estimatedTimeToObtain?: string;
  }> = [];
  if (Array.isArray(r.checklist_documentos)) {
    r.checklist_documentos.forEach((c: any) => {
      documentChecklist.push({
        category: String(c.categoria || ""),
        document: String(c.documento || ""),
        practicalTip: c.dica_pratica ? String(c.dica_pratica) : undefined,
        maxDeadline: c.prazo_maximo ? String(c.prazo_maximo) : undefined,
        estimatedCost: c.custo_estimado ? String(c.custo_estimado) : undefined,
        suggestedStatus: String(c.status_sugerido || ""),
        estimatedTimeToObtain: c.tempo_obtencao_estimado ? String(c.tempo_obtencao_estimado) : undefined,
      });
    });
  }

  // PERGUNTAS AO PREGOEIRO — novo
  const pregoeiroQuestions: Array<{
    subject: string;
    reason: string;
    impact: string;
    question: string;
  }> = [];
  if (Array.isArray(r.perguntas_pregoeiro)) {
    r.perguntas_pregoeiro.forEach((p: any) => {
      pregoeiroQuestions.push({
        subject: String(p.assunto || ""),
        reason: String(p.motivo || ""),
        impact: String(p.impacto || ""),
        question: String(p.pergunta || ""),
      });
    });
  }

  // PERGUNTAS DE ESCLARECIMENTO (alt format) — combinado
  if (Array.isArray(r.perguntas_esclarecimento)) {
    r.perguntas_esclarecimento.forEach((p: any) => {
      pregoeiroQuestions.push({
        subject: String(p.assunto || p.motivo || ""),
        reason: String(p.motivo || ""),
        impact: String(p.impacto_se_nao_perguntar || p.impacto || ""),
        question: String(p.pergunta || ""),
      });
    });
  }

  // ESTRATÉGIA DE DISPUTA — novo
  const disputeStrategy = (() => {
    const s = r.estrategia_disputa ?? {};
    if (!s || typeof s !== "object") return null;
    return {
      generalRecommendation: String(s.recomendacao_geral || ""),
      itemsToAvoid: Array.isArray(s.itens_evitar) ? s.itens_evitar.map((x: any) => String(x)) : [],
      itemsToPrioritize: Array.isArray(s.itens_priorizar) ? s.itens_priorizar.map((x: any) => String(x)) : [],
      agressiveScenario: s.cenario_agressivo ? String(s.cenario_agressivo) : undefined,
      competitiveScenario: s.cenario_competitivo ? String(s.cenario_competitivo) : undefined,
      conservativeScenario: s.cenario_conservador ? String(s.cenario_conservador) : undefined,
    };
  })();

  // ESTRATÉGIA DE PREÇO — novo
  const priceStrategy = (() => {
    const s = r.estrategia_preco ?? {};
    const intel = r.inteligencia_precos ?? {};
    return {
      guideline: s.diretriz ? String(s.diretriz) : null,
      conclusion: intel.conclusao_preco ? String(intel.conclusao_preco) : null,
      priceTable: intel.tabela_precos || null,
      researchPlan: intel.plano_pesquisa_precos_recomendado || null,
    };
  })();

  // INTELIGÊNCIA DE PREÇOS — novo
  // CHECKLIST OPERACIONAL — novo
  const operationalChecklist = (() => {
    const c = r.checklist_operacional ?? {};
    if (!c || typeof c !== "object") return null;
    return {
      ifWin: Array.isArray(c.se_vencer) ? c.se_vencer.map((x: any) => String(x)) : [],
      beforeProposal: Array.isArray(c.antes_da_proposta) ? c.antes_da_proposta : [],
      onDisputeDay: Array.isArray(c.no_dia_da_disputa) ? c.no_dia_da_disputa.map((x: any) => String(x)) : [],
    };
  })();

  // INCONSISTÊNCIAS DO EDITAL — novo
  const editalInconsistencies: Array<{
    level: string;
    problem: string;
    where: string;
    practicalRisk: string;
    whyItMatters: string;
    recommendedAction: string;
    pregoeiroQuestion?: string;
  }> = [];
  if (Array.isArray(r.analise_consistencia_edital)) {
    r.analise_consistencia_edital.forEach((i: any) => {
      editalInconsistencies.push({
        level: String(i.nivel || ""),
        problem: String(i.problema || ""),
        where: String(i.onde_aparece || ""),
        practicalRisk: String(i.risco_pratico || ""),
        whyItMatters: String(i.por_que_importa || ""),
        recommendedAction: String(i.acao_recomendada || ""),
        pregoeiroQuestion: i.pergunta_ao_pregoeiro ? String(i.pergunta_ao_pregoeiro) : undefined,
      });
    });
  }

  // CONDIÇÃO MÍNIMA PARA PARTICIPAR + PRÓXIMO PASSO + FRASE FINAL (valores chave)
  const condicaoMinima = f.condicao_minima_para_participar
    ? String(f.condicao_minima_para_participar)
    : undefined;
  const proximoPasso = f.proximo_passo_imediato || summary30.proxima_acao_recomendada
    ? String(f.proximo_passo_imediato || summary30.proxima_acao_recomendada)
    : undefined;
  const fraseFinal = f.frase_final || f.frase_final_orientacao
    ? String(f.frase_final || f.frase_final_orientacao)
    : undefined;

  // CLASSIFICAÇÃO DO EDITAL — novo
  const editalClassification = (() => {
    const c = r.classificacao_edital ?? {};
    if (!c || typeof c !== "object") return null;
    return {
      category: String(c.categoria || ""),
      justification: String(c.justificativa || ""),
    };
  })();

  // MINUTA PEDIDO DE ESCLARECIMENTO — novo (texto longo)
  const clarificationDraft = r.minuta_pedido_esclarecimento ? String(r.minuta_pedido_esclarecimento) : undefined;

  // VIABILIDADE COMERCIAL — novo
  const commercialViability = (() => {
    const v = r.viabilidade_comercial ?? {};
    if (!v || typeof v !== "object") return null;
    return {
      status: String(v.status || ""),
      message: String(v.mensagem || ""),
      items: Array.isArray(v.itens) ? v.itens : [],
    };
  })();

  // CLIENT VALUE CHECK — novo
  const clientValueCheck = (() => {
    const c = r.client_value_check ?? {};
    if (!c || typeof c !== "object") return null;
    return c;
  })();

  return {
    id: analysisId,
    opportunityTitle: r.titulo_relatorio || r.objeto_escopo_tecnico?.objeto || r.objeto || d.objeto || "Licitação",
    opportunityNumber: d.numero_pregao || d.numero || "",
    agency: d.orgao || d.uasg || "Órgão Público",
    cnpj: d.cnpj || "",
    uf: d.uf || "",
    municipio: d.municipio,
    modality: d.modalidade || d.modalidade_compra || "Pregão",

    decision,
    decisionLabel: decisaoUpper.replace(/_/g, " "),
    decisionSummary: e.resumo || f.frase_final || summary30.motivo_principal || "",
    confidence: confianca,
    score,

    valorEstimado,
    criterio: d.criterio || d.criterio_julgamento,

    dataAberturaProposta: d.data_abertura_proposta || d.data_inicio_propostas || d.data_disputa,
    dataEncerramentoProposta: d.data_encerramento_proposta || d.data_fim_propostas,
    dataSessao: d.data_sessao || d.data_abertura,

    diasRestantes,
    horasRestantes,

    topPositiveFactors: positiveFactors.slice(0, 4),
    topRiskFactors: uniqueRiskFactors.slice(0, 4),
    criticalRequirements: criticalRequirements.slice(0, 10),

    executiveSummary: e.resumo || f.frase_final || e.resumo_em_portugues_claro || summary30.motivo_principal || "",
    alerts,
    actionTimeline,
    financialScenarios,

    // NOVOS
    condicaoMinima,
    proximoPasso,
    fraseFinal,
    riskMatrix,
    itemAnalysis,
    documentChecklist,
    pregoeiroQuestions,
    disputeStrategy,
    priceStrategy,
    operationalChecklist,
    editalInconsistencies,
    editalClassification,
    clarificationDraft,
    commercialViability,
    clientValueCheck,

    linkEdital: r.link_edital || d.link_edital,
    linkPortal: d.link_portal || r.link_portal,
  };
}