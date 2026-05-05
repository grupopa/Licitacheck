import Link from "next/link";
import { ArrowUpRight } from "lucide-react";

type RecommendationType = "PARTICIPAR" | "NAO_PARTICIPAR" | "PENDENTE";

type LicitacaoRow = {
  id: string;
  modalidade: string;
  numero: string;
  orgao: string;
  objeto: string;
  valorEstimado: string;
  abertura: string;
  recomendacao: RecommendationType;
};

function RecomendacaoBadge({ type }: { type: RecommendationType }) {
  if (type === "PARTICIPAR") {
    return (
        <span className="inline-flex items-center gap-1 rounded-full bg-[#F0FDF4] px-2.5 py-1 text-[10px] font-semibold text-[#16A34A]">
        <span className="h-1.5 w-1.5 rounded-full bg-[#16A34A]" />
        Participar
      </span>
    );
  }
  if (type === "NAO_PARTICIPAR") {
    return (
        <span className="inline-flex items-center gap-1 rounded-full bg-[#FEF2F2] px-2.5 py-1 text-[10px] font-semibold text-[#DC2626]">
        <span className="h-1.5 w-1.5 rounded-full bg-[#DC2626]" />
        Não Participar
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-[#F6F9FC] px-2.5 py-1 text-[10px] font-semibold text-[#64748B]">
      <span className="h-1.5 w-1.5 rounded-full bg-[#CBD5E1]" />
      Em análise
    </span>
  );
}

function ModalidadeBadge({ value }: { value: string }) {
  return (
    <span className="inline-flex items-center rounded-md border border-[#E5E7EB] bg-[#F6F9FC] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#64748B]">
      {value}
    </span>
  );
}

export function LicitacoesTable({ rows }: { rows: LicitacaoRow[] }) {
  return (
    <div className="rounded-xl border border-[#E5E7EB] bg-white shadow-[0_2px_8px_rgba(0,0,0,0.05)]">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-[#E5E7EB] px-5 py-4">
        <div>
          <h3 className="text-sm font-semibold text-[#0A2540]">Licitações em Andamento</h3>
          <p className="mt-0.5 text-xs text-[#64748B]">Processos ativos monitorados</p>
        </div>
        <span className="rounded-full bg-[#F6F9FC] px-2.5 py-0.5 text-xs font-semibold text-[#64748B]">
          {rows.length}
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[860px] text-sm">
          <thead>
            <tr className="border-b border-[#F3F4F6] bg-[#FAFAFA]">
              {[
                "Modalidade",
                "Número",
                "Órgão",
                "Objeto",
                "Valor Estimado",
                "Abertura",
                "Recomendação",
                "",
              ].map((col, i) => (
                <th
                  key={i}
                  className="px-4 py-3 text-left text-[10px] font-semibold uppercase tracking-[0.1em] text-[#94A3B8]"
                >
                  {col}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F8FAFC]">
            {rows.length === 0 && (
              <tr>
                <td colSpan={8} className="px-4 py-12 text-center">
                  <div className="flex flex-col items-center gap-2">
                    <span className="text-3xl">📂</span>
                    <p className="text-sm font-medium text-[#0A2540]">Nenhuma licitação em andamento</p>
                    <p className="text-xs text-[#64748B]">As licitações monitoradas aparecerão aqui.</p>
                  </div>
                </td>
              </tr>
            )}
            {rows.map((row) => (
              <tr
                key={row.id}
                className="group transition-colors hover:bg-[#F8FAFF]"
              >
                <td className="px-4 py-3.5">
                  <ModalidadeBadge value={row.modalidade} />
                </td>
                <td className="px-4 py-3.5">
                  <span className="font-mono text-xs text-[#64748B]">{row.numero}</span>
                </td>
                <td className="max-w-[160px] px-4 py-3.5">
                  <p className="truncate text-xs font-medium text-[#0A2540]">{row.orgao}</p>
                </td>
                <td className="max-w-[220px] px-4 py-3.5">
                  <p className="line-clamp-2 text-xs text-[#64748B]">{row.objeto}</p>
                </td>
                <td className="px-4 py-3.5">
                  <span className="text-sm font-bold text-[#0A2540]">{row.valorEstimado}</span>
                </td>
                <td className="px-4 py-3.5">
                  <span className="text-xs text-[#64748B]">{row.abertura}</span>
                </td>
                <td className="px-4 py-3.5">
                  <RecomendacaoBadge type={row.recomendacao} />
                </td>
                <td className="px-4 py-3.5">
                  <Link
                    href={`/opportunities/${row.id}`}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#E5E7EB] bg-white px-3 py-1.5 text-xs font-medium text-[#64748B] transition-all hover:border-[#2563EB] hover:bg-[#EFF6FF] hover:text-[#2563EB]"
                  >
                    Ver
                    <ArrowUpRight className="h-3 w-3" />
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export type { LicitacaoRow, RecommendationType };
