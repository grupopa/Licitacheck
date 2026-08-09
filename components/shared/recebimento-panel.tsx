"use client";

import { useState } from "react";
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Loader2,
  Scale,
  XCircle
} from "lucide-react";

type ChecklistItem = {
  item: string;
  conforme: boolean;
  observacao: string;
  urgencia: "alta" | "media" | "baixa";
};

type ResultadoRecebimento = {
  tipo: "provisorio" | "definitivo";
  status: "DENTRO_DO_PRAZO" | "PROXIMO_VENCIMENTO" | "VENCIDO" | "CONCLUIDO";
  data_limite: string;
  dias_restantes: number;
  checklist: ChecklistItem[];
  alertas: string[];
  recomendacoes: string[];
  base_legal: string[];
};

type RecebimentoResponse = {
  contrato: {
    numero: string;
    objeto: string;
    orgao: string;
    cnpj: string;
  };
  recebimentos: ResultadoRecebimento[];
};

type FormState = {
  numero_contrato: string;
  objeto_contrato: string;
  orgao_contratante: string;
  cnpj_contratada: string;
  valor_contrato: string;
  data_entrega: string;
  prazo_recebimento_provisorio_dias: string;
  prazo_recebimento_definitivo_dias: string;
};

const INITIAL_FORM: FormState = {
  numero_contrato: "",
  objeto_contrato: "",
  orgao_contratante: "",
  cnpj_contratada: "",
  valor_contrato: "",
  data_entrega: "",
  prazo_recebimento_provisorio_dias: "15",
  prazo_recebimento_definitivo_dias: "90"
};

const STATUS_CONFIG = {
  DENTRO_DO_PRAZO: {
    icon: CheckCircle2,
    label: "Dentro do prazo",
    color: "text-emerald-600",
    bg: "bg-emerald-50",
    border: "border-emerald-200"
  },
  PROXIMO_VENCIMENTO: {
    icon: AlertTriangle,
    label: "Próximo do vencimento",
    color: "text-amber-600",
    bg: "bg-amber-50",
    border: "border-amber-200"
  },
  VENCIDO: {
    icon: XCircle,
    label: "Prazo vencido",
    color: "text-red-600",
    bg: "bg-red-50",
    border: "border-red-200"
  },
  CONCLUIDO: {
    icon: CheckCircle2,
    label: "Concluído",
    color: "text-muted-foreground",
    bg: "bg-neutral-100",
    border: "border-border"
  }
} as const;

const URGENCIA_CONFIG = {
  alta: { label: "Alta", color: "text-red-600" },
  media: { label: "Média", color: "text-amber-600" },
  baixa: { label: "Baixa", color: "text-muted-foreground" }
} as const;

function formatCnpjInput(value: string): string {
  const digits = value.replace(/\D/g, "").slice(0, 14);
  if (digits.length <= 2) return digits;
  if (digits.length <= 5) return `${digits.slice(0, 2)}.${digits.slice(2)}`;
  if (digits.length <= 8) return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5)}`;
  if (digits.length <= 12)
    return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5, 8)}/${digits.slice(8)}`;
  return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5, 8)}/${digits.slice(8, 12)}-${digits.slice(12)}`;
}

function formatDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("pt-BR");
}

export function RecebimentoPanel() {
  const [form, setForm] = useState<FormState>(INITIAL_FORM);
  const [result, setResult] = useState<RecebimentoResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function updateField(field: keyof FormState, value: string) {
    setForm((prev) => ({
      ...prev,
      [field]: field === "cnpj_contratada" ? formatCnpjInput(value) : value
    }));
  }

  async function runMonitor() {
    setError(null);

    const cnpjDigits = form.cnpj_contratada.replace(/\D/g, "");
    if (
      !form.numero_contrato.trim() ||
      !form.objeto_contrato.trim() ||
      !form.orgao_contratante.trim() ||
      cnpjDigits.length < 11 ||
      !form.data_entrega
    ) {
      setError("Preencha número, objeto, órgão, CNPJ e data de entrega.");
      return;
    }

    setLoading(true);
    setResult(null);

    try {
      const response = await fetch("/api/tools/recebimento", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          numero_contrato: form.numero_contrato,
          objeto_contrato: form.objeto_contrato,
          orgao_contratante: form.orgao_contratante,
          cnpj_contratada: form.cnpj_contratada,
          valor_contrato: Number(form.valor_contrato) || 0,
          data_entrega: form.data_entrega,
          prazo_recebimento_provisorio_dias:
            Number(form.prazo_recebimento_provisorio_dias) || 15,
          prazo_recebimento_definitivo_dias:
            Number(form.prazo_recebimento_definitivo_dias) || 90
        })
      });

      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.message || `Erro ${response.status}`);
      }

      setResult(await response.json());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao gerar monitor de recebimento");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Formulário */}
      <div className="rounded-lg border border-border p-4 space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Número do contrato">
            <input
              type="text"
              placeholder="Ex.: 045/2026"
              value={form.numero_contrato}
              onChange={(e) => updateField("numero_contrato", e.target.value)}
              className={inputClass}
            />
          </Field>
          <Field label="Órgão contratante">
            <input
              type="text"
              placeholder="Ex.: Prefeitura Municipal de..."
              value={form.orgao_contratante}
              onChange={(e) => updateField("orgao_contratante", e.target.value)}
              className={inputClass}
            />
          </Field>
          <Field label="CNPJ da contratada">
            <input
              type="text"
              placeholder="00.000.000/0000-00"
              value={form.cnpj_contratada}
              onChange={(e) => updateField("cnpj_contratada", e.target.value)}
              className={inputClass}
            />
          </Field>
          <Field label="Valor do contrato (R$)">
            <input
              type="number"
              min="0"
              placeholder="0,00"
              value={form.valor_contrato}
              onChange={(e) => updateField("valor_contrato", e.target.value)}
              className={inputClass}
            />
          </Field>
          <Field label="Objeto do contrato" className="sm:col-span-2">
            <input
              type="text"
              placeholder="Ex.: Aquisição de equipamentos de informática"
              value={form.objeto_contrato}
              onChange={(e) => updateField("objeto_contrato", e.target.value)}
              className={inputClass}
            />
          </Field>
          <Field label="Data de entrega">
            <input
              type="date"
              value={form.data_entrega}
              onChange={(e) => updateField("data_entrega", e.target.value)}
              className={inputClass}
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Prazo provisório (dias)">
              <input
                type="number"
                min="1"
                max="365"
                value={form.prazo_recebimento_provisorio_dias}
                onChange={(e) =>
                  updateField("prazo_recebimento_provisorio_dias", e.target.value)
                }
                className={inputClass}
              />
            </Field>
            <Field label="Prazo definitivo (dias)">
              <input
                type="number"
                min="1"
                max="365"
                value={form.prazo_recebimento_definitivo_dias}
                onChange={(e) =>
                  updateField("prazo_recebimento_definitivo_dias", e.target.value)
                }
                className={inputClass}
              />
            </Field>
          </div>
        </div>

        <div className="flex items-center justify-between pt-2">
          {error && <p className="text-xs text-red-500">{error}</p>}
          <button
            onClick={runMonitor}
            disabled={loading}
            className="ml-auto flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-md bg-indigo-600 text-foreground hover:bg-indigo-700 disabled:opacity-50 transition-colors"
          >
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <ClipboardCheck className="h-4 w-4" />
            )}
            {loading ? "Gerando..." : "Gerar monitor de recebimento"}
          </button>
        </div>
      </div>

      {/* Resultados */}
      {result && (
        <div className="space-y-4">
          <div className="rounded-lg border border-border p-4">
            <h3 className="text-sm font-semibold text-foreground">
              Contrato {result.contrato.numero}
            </h3>
            <p className="mt-1 text-xs text-muted-foreground">
              {result.contrato.objeto} • {result.contrato.orgao}
            </p>
          </div>

          {result.recebimentos.map((recebimento) => (
            <RecebimentoCard key={recebimento.tipo} recebimento={recebimento} />
          ))}
        </div>
      )}
    </div>
  );
}

function RecebimentoCard({ recebimento }: { recebimento: ResultadoRecebimento }) {
  const status = STATUS_CONFIG[recebimento.status];
  const StatusIcon = status.icon;
  const tipoLabel =
    recebimento.tipo === "provisorio" ? "Recebimento provisório" : "Recebimento definitivo";

  return (
    <div className={`rounded-lg border ${status.border} ${status.bg} p-4 space-y-4`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <StatusIcon className={`h-5 w-5 ${status.color}`} />
          <div>
            <p className="text-sm font-semibold text-foreground">{tipoLabel}</p>
            <p className={`text-xs font-medium ${status.color}`}>{status.label}</p>
          </div>
        </div>
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <CalendarClock className="h-4 w-4" />
          <span>
            Limite: {formatDate(recebimento.data_limite)} •{" "}
            {recebimento.dias_restantes < 0
              ? `${Math.abs(recebimento.dias_restantes)} dias atrás`
              : `${recebimento.dias_restantes} dias restantes`}
          </span>
        </div>
      </div>

      {recebimento.alertas.length > 0 && (
        <ul className="space-y-1">
          {recebimento.alertas.map((alerta, i) => (
            <li key={i} className="text-xs font-medium text-foreground">
              {alerta}
            </li>
          ))}
        </ul>
      )}

      {/* Checklist */}
      <div className="rounded-md border border-border bg-background/60">
        <p className="border-b border-border px-3 py-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Checklist de verificação
        </p>
        <ul className="divide-y divide-gray-100">
          {recebimento.checklist.map((item, i) => {
            const urgencia = URGENCIA_CONFIG[item.urgencia];
            return (
              <li key={i} className="flex items-start gap-2 px-3 py-2">
                {item.conforme ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
                ) : (
                  <div className="mt-0.5 h-4 w-4 shrink-0 rounded border border-border" />
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-xs text-foreground">{item.item}</p>
                  {item.observacao && (
                    <p className="text-xs text-muted-foreground">{item.observacao}</p>
                  )}
                </div>
                <span className={`text-xs font-medium ${urgencia.color}`}>{urgencia.label}</span>
              </li>
            );
          })}
        </ul>
      </div>

      {/* Recomendações */}
      {recebimento.recomendacoes.length > 0 && (
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Recomendações
          </p>
          <ul className="mt-1 space-y-1">
            {recebimento.recomendacoes.map((rec, i) => (
              <li key={i} className="text-xs text-foreground">
                • {rec}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Base legal */}
      {recebimento.base_legal.length > 0 && (
        <div className="flex items-start gap-2 border-t border-border pt-3">
          <Scale className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          <ul className="space-y-0.5">
            {recebimento.base_legal.map((base, i) => (
              <li key={i} className="text-xs text-muted-foreground">
                {base}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function Field({
  label,
  children,
  className
}: {
  label: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <label className={`block space-y-1 ${className ?? ""}`}>
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      {children}
    </label>
  );
}

const inputClass =
  "w-full px-3 py-1.5 text-sm rounded-md border border-border bg-background text-foreground placeholder:text-muted-foreground";
