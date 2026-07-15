'use client';

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  DollarSign,
  FileText,
  Globe,
  Loader2,
  Shield,
  ShieldCheck,
  Target,
  Zap,
} from "lucide-react";

/**
 * Normaliza um array que pode conter strings ou objetos para string[].
 * Objetos são convertidos para uma representação legível usando campos comuns.
 */
function normalizeToStringArray(arr: unknown[]): string[] {
  return arr.map((item) => {
    if (typeof item === "string") return item;
    if (item && typeof item === "object") {
      const obj = item as Record<string, unknown>;
      // Tenta extrair campo "nome" ou "descricao" ou "titulo" primeiro
      const label = obj.nome || obj.descricao || obj.titulo || obj.name || obj.description || obj.title;
      if (typeof label === "string" && label.trim()) return label.trim();
      // Fallback: junta todos os valores string do objeto
      const parts = Object.values(obj).filter((v) => typeof v === "string" && v.trim());
      if (parts.length > 0) return parts.join(" — ");
      return JSON.stringify(obj);
    }
    return String(item);
  }).filter((s) => s.length > 0);
}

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
  if (!report) return null;

  const r = report;
  const e = r.conclusao_executiva ?? {};
  const d = r.dados_principais ?? {};
  const f = r.conclusao_final ?? {};

  const decisao = e.veredito_comercial || f.recomendacao_objetiva || e.decisao_recomendada || "ANALISAR";
  const decisaoUpper = String(decisao).toUpperCase();
  const confianca = typeof e.confianca === "number" ? e.confianca : typeof f.confianca === "number" ? f.confianca : 65;
  const resumo = e.resumo || f.resumo || e.resumo_em_portugues_claro || "";

  const isPositive = decisaoUpper.includes("PARTICIPAR") && !decisaoUpper.includes("NAO");
  const isNegative = decisaoUpper.includes("NAO_PARTICIPAR") || decisaoUpper.includes("NAO PARTICIPAR");
  const isCautious = decisaoUpper.includes("ATENCAO") || decisaoUpper.includes("ATENÇÃO");

  const melhorOportunidade = e.melhor_oportunidade || f.melhor_oportunidade || "";
  const maiorAmeaca = e.maior_ameaca || f.maior_ameaca || "";
  const condicaoMinima = e.condicao_minima_para_participar || f.condicao_minima_para_participar || "";
  const proximoPasso = e.proximo_passo_imediato || f.proximo_passo_imediato || "";
  const fraseFinal = e.frase_final || f.frase_final || "";

  const entregas = normalizeToStringArray(
    Array.isArray(r.entregas_esperadas)
      ? r.entregas_esperadas
      : r.objeto_escopo_tecnico?.entregas_esperadas || []
  );
  const habilitacao = normalizeToStringArray(
    Array.isArray(r.habilitacao_exigida) ? r.habilitacao_exigida : []
  );
  const riscos = normalizeToStringArray(
    Array.isArray(r.inconsistencias_saneamento) ? r.inconsistencias_saneamento : []
  );

  return (
    <div className="min-h-screen bg-background text-gray-800 font-sans">
      <div className="max-w-4xl mx-auto px-4 py-6 md:px-8 md:py-10 space-y-6">

        {/* ═══════════════════════════════════════════════════════════════════
            HERO: Decisão em 5 segundos
            ═══════════════════════════════════════════════════════════════════ */}
        <section className={`relative overflow-hidden rounded-3xl border p-6 md:p-8 ${
          isPositive
            ? "border-emerald-500/30 bg-gradient-to-br from-emerald-500/[0.08] to-emerald-900/[0.03]"
            : isNegative
              ? "border-red-500/30 bg-gradient-to-br from-red-500/[0.08] to-red-900/[0.03]"
              : "border-amber-500/30 bg-gradient-to-br from-amber-500/[0.08] to-amber-900/[0.03]"
        }`}>
          <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between">
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-3 mb-4">
                <span className={`inline-flex h-12 w-12 items-center justify-center rounded-2xl ${
                  isPositive ? "bg-emerald-500/20" : isNegative ? "bg-red-500/20" : "bg-amber-500/20"
                }`}>
                  {isPositive ? (
                    <CheckCircle2 className="h-6 w-6 text-emerald-400" />
                  ) : isNegative ? (
                    <Shield className="h-6 w-6 text-red-400" />
                  ) : (
                    <AlertTriangle className="h-6 w-6 text-amber-400" />
                  )}
                </span>
                <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold uppercase tracking-[0.18em] border ${
                  isPositive
                    ? "border-emerald-400/40 bg-emerald-400/10 text-emerald-300"
                    : isNegative
                      ? "border-red-400/40 bg-red-400/10 text-red-300"
                      : "border-amber-400/40 bg-amber-400/10 text-amber-300"
                }`}>
                  Parecer AI Lab
                </span>
              </div>

              <h1 className={`text-3xl md:text-4xl font-extrabold tracking-tight ${
                isPositive ? "text-emerald-300" : isNegative ? "text-red-300" : "text-amber-300"
              }`}>
                {decisaoUpper.replace(/_/g, " ")}
              </h1>

              {resumo && (
                <p className="mt-3 text-sm md:text-base leading-relaxed text-gray-600 max-w-2xl">
                  {resumo}
                </p>
              )}
            </div>

            {/* Gauge de confiança */}
            <div className="flex flex-col items-center gap-2 lg:min-w-[140px]">
              <div className="relative w-24 h-24">
                <svg viewBox="0 0 100 100" className="w-full h-full -rotate-90">
                  <circle cx="50" cy="50" r="42" fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="8" />
                  <circle
                    cx="50" cy="50" r="42" fill="none"
                    stroke={confianca >= 70 ? "#34d399" : confianca >= 50 ? "#fbbf24" : "#f87171"}
                    strokeWidth="8"
                    strokeLinecap="round"
                    strokeDasharray={`${(confianca / 100) * 264} 264`}
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className="text-2xl font-bold text-gray-800">{confianca}</span>
                  <span className="text-xs text-gray-500 uppercase tracking-wider">confianca</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ═══════════════════════════════════════════════════════════════════
            3 PILARES DA DECISÃO (10 segundos)
            ═══════════════════════════════════════════════════════════════════ */}
        <section className="grid gap-3 md:grid-cols-3">
          {melhorOportunidade && (
            <div className="rounded-2xl border border-emerald-500/20 bg-emerald-500/[0.04] p-4">
              <div className="flex items-center gap-2 mb-2">
                <Target className="h-4 w-4 text-emerald-400" />
                <span className="text-xs font-bold uppercase tracking-[0.16em] text-emerald-400">Melhor Oportunidade</span>
              </div>
              <p className="text-sm text-gray-700 leading-relaxed">{melhorOportunidade}</p>
            </div>
          )}
          {maiorAmeaca && (
            <div className="rounded-2xl border border-red-500/20 bg-red-500/[0.04] p-4">
              <div className="flex items-center gap-2 mb-2">
                <Shield className="h-4 w-4 text-red-400" />
                <span className="text-xs font-bold uppercase tracking-[0.16em] text-red-400">Maior Ameaca</span>
              </div>
              <p className="text-sm text-gray-700 leading-relaxed">{maiorAmeaca}</p>
            </div>
          )}
          {condicaoMinima && (
            <div className="rounded-2xl border border-amber-500/20 bg-amber-500/[0.04] p-4">
              <div className="flex items-center gap-2 mb-2">
                <ShieldCheck className="h-4 w-4 text-amber-400" />
                <span className="text-xs font-bold uppercase tracking-[0.16em] text-amber-400">Condicao Minima</span>
              </div>
              <p className="text-sm text-gray-700 leading-relaxed">{condicaoMinima}</p>
            </div>
          )}
        </section>

        {/* ═══════════════════════════════════════════════════════════════════
            DADOS RAPIDOS (5 segundos)
            ═══════════════════════════════════════════════════════════════════ */}
        <section className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {d.valor_estimado && (
            <QuickData
              icon={<DollarSign className="h-4 w-4" />}
              label="Valor Estimado"
              value={typeof d.valor_estimado === "number"
                ? `R$ ${d.valor_estimado.toLocaleString("pt-BR")}`
                : String(d.valor_estimado)}
              color="emerald"
            />
          )}
          {d.numero_pregao && (
            <QuickData
              icon={<FileText className="h-4 w-4" />}
              label="Edital"
              value={String(d.numero_pregao)}
              color="indigo"
            />
          )}
          {d.modalidade && (
            <QuickData
              icon={<Globe className="h-4 w-4" />}
              label="Modalidade"
              value={String(d.modalidade)}
              color="sky"
            />
          )}
          {d.julgamento && (
            <QuickData
              icon={<Target className="h-4 w-4" />}
              label="Julgamento"
              value={String(d.julgamento)}
              color="violet"
            />
          )}
        </section>

        {/* ═══════════════════════════════════════════════════════════════════
            PROXIMO PASSO (5 segundos)
            ═══════════════════════════════════════════════════════════════════ */}
        {(proximoPasso || fraseFinal) && (
          <section className="rounded-2xl border border-gray-200 bg-gray-50 p-5">
            <div className="flex items-center gap-2 mb-3">
              <Zap className="h-4 w-4 text-indigo-400" />
              <span className="text-xs font-bold uppercase tracking-[0.16em] text-indigo-400">Proximo Passo</span>
            </div>
            <p className="text-sm md:text-base text-gray-700 leading-relaxed">
              {proximoPasso || fraseFinal}
            </p>
          </section>
        )}

        {/* ═══════════════════════════════════════════════════════════════════
            RISCOS (se houver)
            ═══════════════════════════════════════════════════════════════════ */}
        {riscos.length > 0 && (
          <RisksPanel items={riscos} />
        )}

        {/* ═══════════════════════════════════════════════════════════════════
            DADOS DO EDITAL + HABILITACAO (colapsado)
            ═══════════════════════════════════════════════════════════════════ */}
        <details className="group">
          <summary className="cursor-pointer flex items-center gap-2 text-xs text-muted-foreground hover:text-gray-700 py-2 select-none">
            <ChevronDown className="h-3.5 w-3.5 transition-transform group-open:rotate-180" />
            Dados do edital e documentos de habilitacao
          </summary>
          <div className="mt-3 space-y-4">
            <EditalDataGrid data={d} />
            {habilitacao.length > 0 && <HabilitacaoList items={habilitacao} />}
            {entregas.length > 0 && <EntregasList items={entregas} />}
          </div>
        </details>

        {/* ═══════════════════════════════════════════════════════════════════
            RELATORIO COMPLETO (colapsado)
            ═══════════════════════════════════════════════════════════════════ */}
        <FullReportAccordion report={r} executive={e} final={f} data={d} />

        {/* ═══════════════════════════════════════════════════════════════════
            FOOTER: branding
            ═══════════════════════════════════════════════════════════════════ */}
        <footer className="pt-4 pb-8 text-center">
          <p className="text-xs text-muted-foreground uppercase tracking-[0.2em]">
            Analise gerada por LicitaCheck AI Lab
          </p>
        </footer>
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════════
   COMPONENTS
   ═══════════════════════════════════════════════════════════════════════════════ */

function QuickData({ icon, label, value, color }: {
  icon: React.ReactNode;
  label: string;
  value: string;
  color: string;
}) {
  const colors: Record<string, string> = {
    emerald: "border-emerald-500/20 bg-emerald-500/[0.04] text-emerald-400",
    indigo: "border-indigo-500/20 bg-indigo-500/[0.04] text-indigo-400",
    sky: "border-sky-500/20 bg-sky-500/[0.04] text-sky-400",
    violet: "border-violet-500/20 bg-violet-500/[0.04] text-violet-400",
  };
  return (
    <div className={`rounded-xl border p-3 ${colors[color] || colors.indigo}`}>
      <div className="flex items-center gap-1.5 mb-1 opacity-70">{icon}<span className="text-xs uppercase tracking-wider font-medium">{label}</span></div>
      <p className="text-sm font-bold text-gray-800 truncate">{value}</p>
    </div>
  );
}

function RisksPanel({ items }: { items: string[] }) {
  return (
    <section className="rounded-2xl border border-red-500/20 bg-red-500/[0.03] p-5">
      <div className="flex items-center gap-2 mb-3">
        <AlertTriangle className="h-4 w-4 text-red-400" />
        <span className="text-xs font-bold uppercase tracking-[0.16em] text-red-400">
          Riscos Identificados ({items.length})
        </span>
      </div>
      <div className="space-y-2">
        {items.slice(0, 5).map((item, i) => (
          <div key={i} className="flex items-start gap-2.5 text-sm text-gray-700">
            <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-red-400 flex-shrink-0" />
            <span>{item}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

function EditalDataGrid({ data }: { data: Record<string, any> }) {
  if (!data || Object.keys(data).length === 0) return null;
  const fieldLabels: Record<string, string> = {
    orgao: "Orgao",
    modalidade: "Modalidade",
    cidade_uf: "Cidade/UF",
    valor_estimado: "Valor Estimado",
    numero_pregao: "Nº Edital",
    julgamento: "Julgamento",
    objeto_compra: "Objeto",
    regime_execucao: "Regime de Execucao",
    forma_pagamento: "Pagamento",
    garantia: "Garantia",
    local_entrega: "Local de Entrega",
    prazo_entrega: "Prazo de Entrega",
    vigencia: "Vigencia",
  };
  return (
    <div className="rounded-xl border border-gray-200 bg-gray-50 p-4">
      <p className="text-xs font-bold uppercase tracking-[0.16em] text-muted-foreground mb-3">Dados do Edital</p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-y-2 gap-x-6">
        {Object.entries(data).map(([k, v]) => {
          if (!v) return null;
          return (
            <div key={k} className="flex items-start gap-2 py-1">
              <span className="text-xs text-muted-foreground min-w-[100px] capitalize">{fieldLabels[k] || k.replace(/_/g, " ")}</span>
              <span className="text-sm text-gray-700">{typeof v === "string" ? v : JSON.stringify(v)}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function HabilitacaoList({ items }: { items: string[] }) {
  return (
    <div className="rounded-xl border border-gray-200 bg-gray-50 p-4">
      <p className="text-xs font-bold uppercase tracking-[0.16em] text-muted-foreground mb-3">Documentos de Habilitacao</p>
      <div className="space-y-1.5">
        {items.map((item, i) => (
          <div key={i} className="flex items-start gap-2.5 text-sm text-gray-700">
            <CheckCircle2 className="h-3.5 w-3.5 text-blue-400 mt-0.5 flex-shrink-0" />
            <span>{item}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function EntregasList({ items }: { items: string[] }) {
  return (
    <div className="rounded-xl border border-gray-200 bg-gray-50 p-4">
      <p className="text-xs font-bold uppercase tracking-[0.16em] text-muted-foreground mb-3">Itens / Entregas</p>
      <div className="space-y-1.5">
        {items.slice(0, 10).map((item, i) => (
          <div key={i} className="flex items-start gap-2.5 text-sm text-gray-700">
            <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-indigo-400 flex-shrink-0" />
            <span>{item}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function FullReportAccordion({ report, executive, final, data }: {
  report: Record<string, any>;
  executive: Record<string, any>;
  final: Record<string, any>;
  data: Record<string, any>;
}) {
  const sections = [
    executive.veredito_comercial && { title: "Conclusão Executiva", data: executive },
    report.objeto_escopo_tecnico && { title: "Objeto e Escopo Técnico", data: report.objeto_escopo_tecnico },
    report.condicoes_para_participar && { title: "Condições para Participar", data: report.condicoes_para_participar },
    report.habilitacao_documentos && { title: "Habilitação e Documentos", data: report.habilitacao_documentos },
    report.taxas_custos_emolumentos && { title: "Custos e Pagamento", data: report.taxas_custos_emolumentos },
    report.pagamento_recebimento_execucao && { title: "Execução", data: report.pagamento_recebimento_execucao },
    report.estrategia_preco && { title: "Estratégia de Preço", data: report.estrategia_preco },
    report.sancoes_riscos_contratuais && { title: "Sanções e Riscos", data: report.sancoes_riscos_contratuais },
    final.veredito_comercial && { title: "Conclusão Final", data: final },
  ].filter(Boolean) as Array<{ title: string; data: Record<string, any> }>;

  if (sections.length === 0 && (!report.fontes_utilizadas || report.fontes_utilizadas.length === 0)) {
    return null;
  }

  return (
    <details className="group">
      <summary className="cursor-pointer flex items-center gap-2 text-xs text-muted-foreground hover:text-gray-700 py-2 select-none">
        <ChevronDown className="h-3.5 w-3.5 transition-transform group-open:rotate-180" />
        Relatório completo
      </summary>
      <div className="mt-3 space-y-4">
        {sections.map((section) => (
          <div key={section.title} className="rounded-xl border border-gray-200 bg-gray-50 p-4">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-muted-foreground mb-3">{section.title}</p>
            <div className="space-y-2">
              {Object.entries(section.data).filter(([, v]) => v).map(([k, v]) => (
                <ReportField key={k} label={k} value={v} />
              ))}
            </div>
          </div>
        ))}
        {Array.isArray(report.fontes_utilizadas) && report.fontes_utilizadas.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {report.fontes_utilizadas.map((src: any, i: number) => (
              <span key={i} className="px-2.5 py-1 rounded-lg text-xs font-medium bg-gray-100 text-gray-600 border border-gray-300">
                {src.nome || src.url || `Fonte ${i + 1}`}
              </span>
            ))}
          </div>
        )}
      </div>
    </details>
  );
}

/**
 * Renderiza um campo do relatório de forma inteligente.
 * - Strings: texto direto
 * - Arrays de objetos: lista formatada com nome/documento como título
 * - Arrays de strings: lista simples
 * - Objetos: pares chave-valor
 * - Booleanos/números: texto
 */
function ReportField({ label, value }: { label: string; value: unknown }) {
  const displayLabel = label.replace(/_/g, " ");

  // String simples
  if (typeof value === "string") {
    return (
      <div className="flex items-start gap-2 py-1">
        <span className="text-xs text-muted-foreground min-w-[120px] capitalize">{displayLabel}</span>
        <span className="text-sm text-gray-700">{value}</span>
      </div>
    );
  }

  // Boolean ou número
  if (typeof value === "boolean" || typeof value === "number") {
    return (
      <div className="flex items-start gap-2 py-1">
        <span className="text-xs text-muted-foreground min-w-[120px] capitalize">{displayLabel}</span>
        <span className="text-sm text-gray-700">{String(value)}</span>
      </div>
    );
  }

  // Array
  if (Array.isArray(value)) {
    if (value.length === 0) return null;

    // Array de strings
    if (typeof value[0] === "string") {
      return (
        <div className="py-1">
          <span className="text-xs text-muted-foreground capitalize">{displayLabel}</span>
          <ul className="mt-1 space-y-1 pl-3">
            {value.map((item, i) => (
              <li key={i} className="flex items-start gap-2 text-sm text-gray-700">
                <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-gray-400 flex-shrink-0" />
                {item}
              </li>
            ))}
          </ul>
        </div>
      );
    }

    // Array de objetos
    return (
      <div className="py-1">
        <span className="text-xs text-muted-foreground capitalize">{displayLabel} ({value.length})</span>
        <div className="mt-2 space-y-2">
          {value.map((item, i) => {
            if (!item || typeof item !== "object") {
              return <p key={i} className="text-sm text-gray-700 pl-3">{String(item)}</p>;
            }
            const obj = item as Record<string, unknown>;
            const title = String(obj.nome || obj.documento || obj.descricao || obj.titulo || obj.name || obj.lei || obj.texto || "");
            const subtitle = obj.ondeAparece || obj.momento || obj.artigo || obj.categoria || obj.fonte;
            const risk = obj.riscoDocumental || obj.risco;
            const obs = obj.observacaoPratica || obj.observacao_pratica || obj.impacto || obj.detalhesAdicionais;
            const urgency = obj.nivelUrgencia;
            const cost = obj.custoEstimado || obj.valor || obj.percentual;
            const consequence = obj.consequenciaAusencia || obj.risco_se_nao_apresentar;

            return (
              <div key={i} className="rounded-lg border border-gray-200 bg-white p-3">
                <div className="flex items-start justify-between gap-2">
                  <p className="text-sm font-medium text-gray-800">
                    {title || `Item ${i + 1}`}
                  </p>
                  {risk ? (
                    <span className={`text-xs font-bold uppercase px-1.5 py-0.5 rounded ${
                      String(risk).toUpperCase() === "ALTO" ? "bg-red-500/20 text-red-400" :
                      String(risk).toUpperCase() === "MEDIO" ? "bg-amber-500/20 text-amber-400" :
                      "bg-emerald-500/20 text-emerald-400"
                    }`}>
                      {String(risk)}
                    </span>
                  ) : null}
                </div>
                <div className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5">
                  {subtitle ? (
                    <span className="text-xs text-muted-foreground">{String(subtitle)}</span>
                  ) : null}
                  {urgency ? (
                    <span className="text-xs text-muted-foreground">⏱ {String(urgency).replace(/_/g, " ")}</span>
                  ) : null}
                  {cost && String(cost) !== "Não especificado" ? (
                    <span className="text-xs text-muted-foreground">💰 {String(cost)}</span>
                  ) : null}
                </div>
                {obs ? (
                  <p className="mt-1 text-xs text-muted-foreground">{String(obs)}</p>
                ) : null}
                {consequence && String(consequence) !== "Risco não identificado no edital analisado." ? (
                  <p className="mt-0.5 text-xs text-red-400/80">⚠ {String(consequence)}</p>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // Objeto simples
  if (value && typeof value === "object") {
    return (
      <div className="py-1">
        <span className="text-xs text-muted-foreground capitalize">{displayLabel}</span>
        <div className="mt-1 pl-3 space-y-1">
          {Object.entries(value as Record<string, unknown>).filter(([, v]) => v).map(([k, v]) => (
            <div key={k} className="flex items-start gap-2 text-sm">
              <span className="text-xs text-muted-foreground min-w-[100px] capitalize">{k.replace(/_/g, " ")}</span>
              <span className="text-gray-700">{typeof v === "string" ? v : JSON.stringify(v)}</span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return null;
}
