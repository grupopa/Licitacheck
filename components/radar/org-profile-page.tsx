/**
 * OrgProfilePage
 *
 * Página de perfil completo de um órgão comprador.
 * Abas: Perfil | Contratos | Despesas
 */

"use client";

import { useState, useEffect, useCallback, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Building,
  Loader2,
  AlertCircle,
  ArrowLeft,
  ExternalLink,
  Calendar,
  FileText,
  ChevronRight,
} from "lucide-react";
import { OrgProfileCard } from "./org-profile-card";
import { OrganConsolidatedScoreCard } from "./organ-consolidated-score-card";

type Tab = "perfil" | "contratos" | "gastos";

/** Extrai a UF do CNPJ (dígitos 10-11 do CNPJ base = código do estado IBGE) */
function ufFromCnpj(cnpj: string): string {
  const map: Record<string, string> = {
    "01":"DF","02":"GO","03":"MS","04":"MT","05":"AL","06":"AM","07":"AP",
    "08":"BA","09":"CE","10":"ES","11":"MA","12":"MG","13":"MT","14":"PA",
    "15":"PB","16":"PR","17":"PE","18":"PI","19":"RJ","20":"RN","21":"RS",
    "22":"RO","23":"RR","24":"SC","25":"SP","26":"SE","27":"TO","28":"AC",
    "29":"ZZ",
  };
  // Os dígitos 9-10 do CNPJ (índices 8-9) identificam o estado
  const digits = cnpj.replace(/\D/g, "");
  if (digits.length < 10) return "SP";
  const seq = parseInt(digits.substring(8, 10), 10);
  return map[String(seq).padStart(2, "0")] ?? "SP";
}

function OrgaoPageInner({ cnpj }: { cnpj: string }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const tabParam = searchParams.get("tab") as Tab | null;
  const uf = ufFromCnpj(cnpj);
  const [activeTab, setActiveTab] = useState<Tab>(tabParam ?? "perfil");
  const [contratosLoading, setContratosLoading] = useState(false);
  const [contratos, setContratos] = useState<unknown>(null);
  const [contratosError, setContratosError] = useState<string | null>(null);
  const [contratosPage, setContratosPage] = useState(1);
  const [gastosLoading, setGastosLoading] = useState(false);
  const [gastos, setGastos] = useState<unknown>(null);
  const [gastosError, setGastosError] = useState<string | null>(null);
  const [gastosAno, setGastosAno] = useState<number | null>(null);
  const [orgProfile, setOrgProfile] = useState<{ municipio?: string | null } | null>(null);

  const formatCnpj = (c: string) =>
    c.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, "$1.$2.$3/$4-$5");

  useEffect(() => {
    if (tabParam) setActiveTab(tabParam);
  }, [tabParam]);

  // Carrega perfil do órgão para obter município
  useEffect(() => {
    const limpo = cnpj.replace(/\D/g, "");
    if (limpo.length !== 14) return;

    fetch(`/api/radar/org-profile-unified?cnpj=${limpo}`)
      .then((r) => r.json())
      .then((d) => {
        if (d.profile) setOrgProfile(d.profile);
      })
      .catch(() => {});
  }, [cnpj]);

  // Carrega contratos ao selecionar aba
  useEffect(() => {
    if (activeTab !== "contratos") return;
    const limpo = cnpj.replace(/\D/g, "");
    if (limpo.length !== 14) return;

    setContratosLoading(true);
    setContratosError(null);

    fetch(`/api/radar/org-contratos?cnpj=${limpo}&pagina=${contratosPage}`, {
      credentials: "include",
    })
      .then((r) => r.json())
      .then((d) => {
        if (d.error) throw new Error(d.error);
        setContratos(d);
      })
      .catch((e: Error) => setContratosError(e.message))
      .finally(() => setContratosLoading(false));
  }, [activeTab, cnpj, contratosPage]);

  // Carrega gastos ao selecionar aba
  useEffect(() => {
    if (activeTab !== "gastos") return;
    const limpo = cnpj.replace(/\D/g, "");
    if (limpo.length !== 14) return;

    setGastosLoading(true);
    setGastosError(null);

    const url = gastosAno
      ? `/api/radar/org-gastos?cnpj=${limpo}&ano=${gastosAno}`
      : `/api/radar/org-gastos?cnpj=${limpo}`;

    fetch(url, { credentials: "include" })
      .then((r) => r.json())
      .then((d) => {
        if (d.error) throw new Error(d.error);
        setGastos(d);
      })
      .catch((e: Error) => setGastosError(e.message))
      .finally(() => setGastosLoading(false));
  }, [activeTab, cnpj, gastosAno]);

  const tabs: { id: Tab; label: string; icon: React.ReactNode }[] = [
    { id: "perfil", label: "Perfil", icon: <Building className="w-3.5 h-3.5" /> },
    { id: "contratos", label: "Contratos", icon: <FileText className="w-3.5 h-3.5" /> },
    { id: "gastos", label: "Despesas", icon: <Calendar className="w-3.5 h-3.5" /> },
  ];

  const currentYear = new Date().getFullYear();
  const anos = [currentYear, currentYear - 1, currentYear - 2];

  return (
    <div className="container mx-auto px-4 py-8 max-w-5xl space-y-6">
      {/* Header */}
      <div className="flex items-center gap-3">
        <button
          onClick={() => router.back()}
          className="p-2 rounded-lg border border-border hover:bg-neutral-100 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>
        <div>
          <h1 className="text-xl font-bold flex items-center gap-2">
            <Building className="w-5 h-5" />
            Perfil do Órgão Comprador
          </h1>
          <p className="text-sm text-muted-foreground font-mono">{formatCnpj(cnpj)}</p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 border-b border-border">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${
              activeTab === tab.id
                ? "border-blue-500 text-primary"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            {tab.icon}
            {tab.label}
          </button>
        ))}
      </div>

      {/* Conteúdo das abas */}
      {activeTab === "perfil" && (
        <div className="space-y-4">
          <OrganConsolidatedScoreCard
            cnpj={cnpj}
            uf={ufFromCnpj(cnpj)}
            municipio={orgProfile?.municipio}
          />
          <OrgProfileCard cnpj={cnpj} autoLoad />
        </div>
      )}

      {activeTab === "contratos" && (
        <ContratosTab
          loading={contratosLoading}
          data={contratos}
          error={contratosError}
          page={contratosPage}
          onPageChange={setContratosPage}
          cnpj={cnpj}
        />
      )}

      {activeTab === "gastos" && (
        <GastosTab
          loading={gastosLoading}
          data={gastos}
          error={gastosError}
          anos={anos}
          selectedAno={gastosAno}
          onAnoChange={setGastosAno}
          cnpj={cnpj}
        />
      )}
    </div>
  );
}

// ─── ContratosTab ─────────────────────────────────────────────────────────────

function ContratosTab({
  loading,
  data,
  error,
  page,
  onPageChange,
  cnpj,
}: {
  loading: boolean;
  data: unknown;
  error: string | null;
  page: number;
  onPageChange: (p: number) => void;
  cnpj: string;
}) {
  const formatCurrency = (v: number) =>
    new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(v);

  const formatDate = (d: string | null | undefined) =>
    d ? new Date(d).toLocaleDateString("pt-BR") : "—";

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-lg border border-red-200 bg-red-50 p-4 flex items-center gap-2">
        <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
        <span className="text-sm text-red-700">{error}</span>
        <button
          onClick={() => onPageChange(page)}
          className="ml-auto text-xs text-red-600 hover:underline"
        >
          Tentar novamente
        </button>
      </div>
    );
  }

  const contratos = (data as { contratos?: unknown[] })?.contratos ?? [];
  const total = (data as { total?: number })?.total ?? 0;

  if (contratos.length === 0) {
    return (
      <div className="rounded-lg border border-border bg-muted p-8 text-center">
        <FileText className="w-8 h-8 mx-auto text-muted-foreground mb-3" />
        <p className="text-muted-foreground">Nenhum contrato encontrado.</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-border bg-muted overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border text-left">
              <th className="px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide">Contrato</th>
              <th className="px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide">Fornecedor</th>
              <th className="px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide">Objeto</th>
              <th className="px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide text-right">Valor</th>
              <th className="px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide">Vigência</th>
              <th className="px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide">Situação</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {(contratos as Record<string, unknown>[]).map((c, i) => (
              <tr key={i} className="hover:bg-muted/[0.02] transition-colors">
                <td className="px-4 py-3 font-mono text-xs">{(c as { numeroContrato?: string }).numeroContrato ?? "—"}</td>
                <td className="px-4 py-3 text-xs">{(c as { fornecedor?: string }).fornecedor ?? "—"}</td>
                <td className="px-4 py-3 text-xs max-w-xs truncate">{(c as { objeto?: string }).objeto ?? "—"}</td>
                <td className="px-4 py-3 text-right font-medium">
                  {(c as { valorInicial?: number }).valorInicial ? formatCurrency((c as { valorInicial: number }).valorInicial) : "—"}
                </td>
                <td className="px-4 py-3 text-xs text-muted-foreground">
                  {(c as { dataAssinatura?: string }).dataAssinatura ? formatDate((c as { dataAssinatura: string }).dataAssinatura) : "—"}
                </td>
                <td className="px-4 py-3">
                  <SituacaoBadge situacao={(c as { situacao?: string }).situacao} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Paginação */}
      <div className="flex items-center justify-between">
        <p className="text-xs text-muted-foreground">{total} contratos encontrados</p>
        <div className="flex gap-2">
          <button
            onClick={() => onPageChange(Math.max(1, page - 1))}
            disabled={page <= 1}
            className="px-3 py-1 text-xs rounded border border-border disabled:opacity-30 hover:bg-neutral-100"
          >
            Anterior
          </button>
          <span className="px-3 py-1 text-xs text-muted-foreground">Página {page}</span>
          <button
            onClick={() => onPageChange(page + 1)}
            disabled={contratos.length < 20}
            className="px-3 py-1 text-xs rounded border border-border disabled:opacity-30 hover:bg-neutral-100"
          >
            Próxima
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── GastosTab ────────────────────────────────────────────────────────────────

function GastosTab({
  loading,
  data,
  error,
  anos,
  selectedAno,
  onAnoChange,
  cnpj,
}: {
  loading: boolean;
  data: unknown;
  error: string | null;
  anos: number[];
  selectedAno: number | null;
  onAnoChange: (a: number | null) => void;
  cnpj: string;
}) {
  const formatCurrency = (v: number) =>
    new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", notation: "compact" }).format(v);

  return (
    <div className="space-y-4">
      {/* Seletor de ano */}
      <div className="flex gap-2">
        <button
          onClick={() => onAnoChange(null)}
          className={`px-3 py-1.5 text-xs rounded border ${
            selectedAno === null
              ? "border-blue-500 bg-primary/10 text-primary"
              : "border-border text-muted-foreground hover:bg-neutral-100"
          }`}
        >
          Último disponível
        </button>
        {anos.map((ano) => (
          <button
            key={ano}
            onClick={() => onAnoChange(ano)}
            className={`px-3 py-1.5 text-xs rounded border ${
              selectedAno === ano
                ? "border-blue-500 bg-primary/10 text-primary"
                : "border-border text-muted-foreground hover:bg-neutral-100"
            }`}
          >
            {ano}
          </button>
        ))}
      </div>

      {loading && (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
          <span className="text-sm text-red-700">{error}</span>
        </div>
      )}

      {data !== null && data !== undefined && !loading && (
        <GastosDataView data={data} formatCurrency={formatCurrency} />
      )}
    </div>
  );
}

function GastosDataView({
  data,
  formatCurrency,
}: {
  data: unknown;
  formatCurrency: (v: number) => string;
}) {
  const typed = data as {
    orgao?: string;
    ano?: number;
    totalEmpenhado?: number;
    totalLiquidado?: number;
    totalPago?: number;
    despesas?: Array<{
      funcao?: string;
      subfuncao?: string;
      programa?: string;
      elemento?: string;
      valorEmpenhado?: number;
      valorLiquidado?: number;
      valorPago?: number;
    }>;
  };

  return (
    <div className="space-y-4">
      {/* Totais */}
      <div className="grid grid-cols-3 gap-3">
        {[
          { label: "Empenhado", valor: typed.totalEmpenhado },
          { label: "Liquidado", valor: typed.totalLiquidado },
          { label: "Pago", valor: typed.totalPago },
        ].map(({ label, valor }) => (
          <div key={label} className="rounded-lg border border-border bg-muted p-3">
            <p className="text-xs text-muted-foreground mb-1">{label}</p>
            <p className="text-base font-semibold">{valor != null ? formatCurrency(valor) : "—"}</p>
          </div>
        ))}
      </div>

      {/* Tabela de despesas */}
      {typed.despesas && typed.despesas.length > 0 && (
        <div className="rounded-lg border border-border bg-muted overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left">
                <th className="px-4 py-3 text-xs font-semibold text-muted-foreground uppercase">Função</th>
                <th className="px-4 py-3 text-xs font-semibold text-muted-foreground uppercase">Elemento</th>
                <th className="px-4 py-3 text-xs font-semibold text-muted-foreground uppercase text-right">Empenhado</th>
                <th className="px-4 py-3 text-xs font-semibold text-muted-foreground uppercase text-right">Liquidado</th>
                <th className="px-4 py-3 text-xs font-semibold text-muted-foreground uppercase text-right">Pago</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {typed.despesas.slice(0, 50).map((d, i) => (
                <tr key={i} className="hover:bg-muted/[0.02]">
                  <td className="px-4 py-2.5 text-xs">
                    <span className="font-medium">{d.funcao ?? "—"}</span>
                    {d.subfuncao && <span className="text-muted-foreground ml-1"> / {d.subfuncao}</span>}
                  </td>
                  <td className="px-4 py-2.5 text-xs text-muted-foreground">{d.elemento ?? "—"}</td>
                  <td className="px-4 py-2.5 text-xs text-right">{d.valorEmpenhado != null ? formatCurrency(d.valorEmpenhado) : "—"}</td>
                  <td className="px-4 py-2.5 text-xs text-right">{d.valorLiquidado != null ? formatCurrency(d.valorLiquidado) : "—"}</td>
                  <td className="px-4 py-2.5 text-xs text-right">{d.valorPago != null ? formatCurrency(d.valorPago) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {typed.despesas.length > 50 && (
            <p className="px-4 py-2 text-xs text-muted-foreground border-t border-border/30">
              Exibindo 50 de {typed.despesas.length} itens.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

// ─── Badge de Situação ───────────────────────────────────────────────────────

function SituacaoBadge({ situacao }: { situacao?: string | null }) {
  const s = situacao?.toLowerCase() ?? "";
  const map: Record<string, { label: string; cls: string }> = {
    ativo: { label: "Ativo", cls: "bg-green-50 text-green-700 border-green-200" },
    vigente: { label: "Vigente", cls: "bg-green-50 text-green-700 border-green-200" },
    concluido: { label: "Concluído", cls: "bg-primary/10 text-primary border-blue-200" },
    concluído: { label: "Concluído", cls: "bg-primary/10 text-primary border-blue-200" },
    encerrado: { label: "Encerrado", cls: "bg-gray-500/20 text-gray-300 border-gray-500/30" },
    rescindido: { label: "Rescindido", cls: "bg-red-50 text-red-700 border-red-200" },
    anulado: { label: "Anulado", cls: "bg-red-50 text-red-700 border-red-200" },
  };

  const entry = Object.entries(map).find(([k]) => s.includes(k)) as [string, { label: string; cls: string }] | undefined;
  const label: string = entry?.[1]?.label ?? situacao ?? "—";
  const cls: string = entry?.[1]?.cls ?? "bg-muted text-muted-foreground border-border";

  return (
    <span className={`inline-flex px-2 py-0.5 rounded text-xs border ${cls}`}>
      {label}
    </span>
  );
}

// ─── Componente exportado com Suspense ────────────────────────────────────────

export function OrgProfilePage({ cnpj }: { cnpj: string }) {
  return (
    <Suspense fallback={
      <div className="container mx-auto px-4 py-8 max-w-5xl">
        <div className="animate-pulse space-y-4">
          <div className="h-8 w-64 bg-muted rounded" />
          <div className="h-64 bg-muted rounded-lg" />
        </div>
      </div>
    }>
      <OrgaoPageInner cnpj={cnpj} />
    </Suspense>
  );
}
