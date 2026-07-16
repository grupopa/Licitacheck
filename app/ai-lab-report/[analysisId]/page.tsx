'use client';

import { useEffect, useState, useMemo } from "react";
import { useParams } from "next/navigation";
import { Loader2 } from "lucide-react";
import { UnifiedAnalysisReport, type UnifiedReportData, type DecisionType } from "@/components/analyses/unified-analysis-report";

export default function AiLabReportPage() {
  const params = useParams();
  const analysisId = params?.analysisId as string;
  const [report, setReport] = useState<Record<string, any> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!analysisId) return;
    setLoading(true);
    
    const poll = async () => {
      try {
        const res = await fetch(`/api/ai-report-check/${analysisId}`);
        const data = await res.json();
        if (data.ok && data.professionalReport) {
          setReport(data.professionalReport);
          setLoading(false);
          return true;
        }
      } catch { /* retry */ }
      return false;
    };

    poll().then((done) => {
      if (done) return;
      const timer = setInterval(async () => {
        const done = await poll();
        if (done) clearInterval(timer);
      }, 3000);
      setTimeout(() => {
        clearInterval(timer);
        setError("A análise está demorando mais que o esperado. Tente novamente em alguns minutos.");
        setLoading(false);
      }, 300000);
    });
  }, [analysisId]);

  // Transformar dados do relatório para o formato do UnifiedAnalysisReport
  const reportData = useMemo(() => {
    if (!report) return null;
    
    const r = report;
    const e = r.conclusao_executiva ?? {};
    const d = r.dados_principais ?? {};
    const f = r.conclusao_final ?? {};

    // Determinar decisão
    const decisao = e.veredito_comercial || f.recomendacao_objetiva || e.decisao_recomendada || "ANALISAR";
    const decisaoUpper = String(decisao).toUpperCase();
    
    let decision: DecisionType = "ANALISE_INSUFICIENTE";
    if (decisaoUpper.includes("PARTICIPAR") && !decisaoUpper.includes("NAO")) {
      decision = "PARTICIPAR";
    } else if (decisaoUpper.includes("NAO") || decisaoUpper.includes("NAO")) {
      decision = "NAO_PARTICIPAR";
    } else if (decisaoUpper.includes("ATENCAO") || decisaoUpper.includes("ATENÇÃO")) {
      decision = "COM_ATENCAO";
    }

    // Score 0-10 (converter de 0-100)
    const confianca = typeof e.confianca === "number" ? e.confianca : typeof f.confianca === "number" ? f.confianca : 50;
    const score = (confianca / 10).toFixed(1);

    // Fatores positivos
    const positiveFactors: Array<{ text: string; category: string }> = [];
    if (e.melhor_oportunidade) {
      positiveFactors.push({ text: e.melhor_oportunidade, category: "oportunidade" });
    }
    if (r.condicoes_para_participar && Array.isArray(r.condicoes_para_participar)) {
      r.condicoes_para_participar.forEach((item: string) => {
        positiveFactors.push({ text: item, category: "condicao" });
      });
    }

    // Fatores de risco
    const riskFactors: Array<{ text: string; severity: "Baixo" | "Médio" | "Alto" | "Crítico" }> = [];
    if (e.maior_ameaca) {
      riskFactors.push({ text: e.maior_ameaca, severity: "Alto" });
    }
    if (r.habilitacao_exigida && Array.isArray(r.habilitacao_exigida)) {
      r.habilitacao_exigida.slice(0, 5).forEach((item: string) => {
        riskFactors.push({ text: item, severity: "Médio" });
      });
    }

    // Requisitos críticos
    const criticalRequirements: Array<{ item: string; status: "OK" | "ATENCAO" | "PENDENTE" | "BLOQUEANTE" }> = [];
    if (r.habilitacao_documentos && Array.isArray(r.habilitacao_documentos)) {
      r.habilitacao_documentos.slice(0, 6).forEach((doc: any) => {
        const name = doc.nome || doc.documento || doc.titulo || "Documento";
        criticalRequirements.push({ 
          item: name, 
          status: doc.riscoDocumental === "Alto" ? "BLOQUEANTE" : "PENDENTE" 
        });
      });
    }

    // Alertas
    const alerts: Array<{ title: string; description: string; severity: "Baixo" | "Médio" | "Alto" | "Crítico" }> = [];
    if (r.alertas_de_qualidade && Array.isArray(r.alertas_de_qualidade)) {
      r.alertas_de_qualidade.slice(0, 3).forEach((alert: any) => {
        alerts.push({
          title: alert.titulo || alert.title || "Alerta",
          description: alert.descricao || alert.description || "",
          severity: "Médio"
        });
      });
    }

    // Cenários financeiros
    const financialScenarios: Array<{ name: string; description: string; risk: "BAIXO" | "MÉDIO" | "ALTO" }> = [];
    if (r.simulacao_cenarios && Array.isArray(r.simulacao_cenarios)) {
      r.simulacao_cenarios.forEach((scenario: any) => {
        financialScenarios.push({
          name: scenario.cenario || scenario.name || "Cenário",
          description: scenario.descricao || scenario.description || "",
          risk: scenario.risco === "ALTO" ? "ALTO" : scenario.risco === "MÉDIO" ? "MÉDIO" : "BAIXO"
        });
      });
    }

    // Timeline
    const actionTimeline: Array<{ label: string; date?: string; status: string }> = [];
    if (r.timeline_acoes && Array.isArray(r.timeline_acoes)) {
      r.timeline_acoes.slice(0, 5).forEach((action: any) => {
        actionTimeline.push({
          label: action.acao || action.tarefa || action.action || "",
          date: action.prazo || action.date,
          status: action.status === "concluido" ? "CONCLUIDO" : "PENDENTE"
        });
      });
    }

    // Valor estimado
    let valorEstimado = "";
    if (d.valor_estimado) {
      if (typeof d.valor_estimado === "number") {
        valorEstimado = `R$ ${d.valor_estimado.toLocaleString("pt-BR")}`;
      } else {
        valorEstimado = String(d.valor_estimado);
      }
    }

    const data: UnifiedReportData = {
      id: analysisId,
      opportunityTitle: r.objeto_escopo_tecnico?.objeto || r.objeto || "Licitação",
      opportunityNumber: d.numero_pregao || d.numero || "",
      agency: d.uasg || d.orgao || "Órgão Público",
      cnpj: d.cnpj || "",
      uf: d.uf || "",
      municipio: d.municipio,
      modality: d.modalidade || d.modalidade_compra || "Pregão",
      
      decision: decision,
      decisionLabel: decisaoUpper.replace(/_/g, " "),
      decisionSummary: e.resumo || f.resumo || "",
      confidence: confianca,
      score: Number(score),
      
      valorEstimado: valorEstimado,
      criterio: d.criterio || d.criterio_julgamento,
      
      dataAberturaProposta: d.data_abertura_proposta || d.data_inicio_propostas,
      dataEncerramentoProposta: d.data_encerramento_proposta || d.data_fim_propostas,
      dataSessao: d.data_sessao || d.data_abertura,
      
      topPositiveFactors: positiveFactors.slice(0, 3),
      topRiskFactors: riskFactors.slice(0, 3),
      criticalRequirements,
      
      executiveSummary: e.resumo || f.resumo || e.resumo_em_portugues_claro || "",
      alerts,
      actionTimeline,
      financialScenarios,
      
      linkEdital: r.link_edital || d.link_edital,
      linkPortal: d.link_portal || r.link_portal,
    };
    
    return data;
  }, [report, analysisId]);

  if (loading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="text-center">
          <Loader2 className="w-10 h-10 animate-spin text-indigo-400 mx-auto mb-4" />
          <p className="text-muted-foreground text-sm">Analisando edital...</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center text-red-400 p-8 text-center">
        {error}
      </div>
    );
  }

  if (!reportData) return null;

  return (
    <div className="min-h-screen bg-background">
      <div className="max-w-4xl mx-auto px-4 py-6 md:px-8 md:py-10">
        <UnifiedAnalysisReport data={reportData} />
      </div>
    </div>
  );
}
