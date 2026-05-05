import { cn } from "@/lib/utils";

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
      <span className="inline-flex items-center rounded-full bg-[#F0FDF4] px-2.5 py-0.5 text-[10px] font-semibold text-[#16A34A]">
        ✓ Vale a pena
      </span>
    );
  }
  if (type === "NAO_PARTICIPAR") {
    return (
      <span className="inline-flex items-center rounded-full bg-[#FEF2F2] px-2.5 py-0.5 text-[10px] font-semibold text-[#DC2626]">
        ✕ Deixa passar
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-full bg-[#F6F9FC] px-2.5 py-0.5 text-[10px] font-semibold text-[#64748B]">
      Em análise
    </span>
  );
}

export function LicitacoesTable({ rows }: { rows: LicitacaoRow[] }) {
  return (
    <div className="rounded-xl border border-[#E5E7EB] bg-white shadow-[0_2px_8px_rgba(0,0,0,0.05)]">
      <div className="border-b border-[#E5E7EB] px-5 py-4">
        <h3 className="text-sm font-semibold text-[#0A2540]">Licitações em Andamento</h3>
        <p className="mt-0.5 text-xs text-[#64748B]">Processos ativos monitorados</p>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[800px] text-sm">
          <thead>
            <tr className="border-b border-[#F3F4F6]">
              {[
                "Modalidade",
                "Número",
                "Órgão",
                "Objeto",
                "Valor Estimado",
                "Abertura",
                "Recomendação",
                "Ações"
              ].map((col) => (
                <th
                  key={col}
                  className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-[0.08em] text-[#64748B]"
                >
                  {col}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F3F4F6]">
            {rows.length === 0 && (
              <tr>
                <td
                  colSpan={8}
                  className="px-4 py-8 text-center text-sm text-[#64748B]"
                >
                  Nenhuma licitação em andamento.
                </td>
              </tr>
            )}
            {rows.map((row) => (
              <tr
                key={row.id}
                className="transition-colors hover:bg-[#F6F9FC]"
              >
                <td className="px-4 py-4">
                  <span className="rounded-md bg-[#F6F9FC] px-2 py-1 text-xs font-medium text-[#0A2540]">
                    {row.modalidade}
                  </span>
                </td>
                <td className="px-4 py-4 text-xs font-mono text-[#64748B]">
                  {row.numero}
                </td>
                <td className="max-w-[160px] px-4 py-4">
                  <p className="truncate text-sm text-[#0A2540]">{row.orgao}</p>
                </td>
                <td className="max-w-[200px] px-4 py-4">
                  <p className="line-clamp-2 text-sm text-[#0A2540]">{row.objeto}</p>
                </td>
                <td className="px-4 py-4 text-sm font-semibold text-[#0A2540]">
                  {row.valorEstimado}
                </td>
                <td className="px-4 py-4 text-sm text-[#64748B]">
                  {row.abertura}
                </td>
                <td className="px-4 py-4">
                  <RecomendacaoBadge type={row.recomendacao} />
                </td>
                <td className="px-4 py-4">
                  <button
                    type="button"
                    className="rounded-lg border border-[#E5E7EB] bg-white px-3 py-1.5 text-xs font-medium text-[#0A2540] transition-colors hover:bg-[#F6F9FC] hover:border-[#2563EB] hover:text-[#2563EB]"
                  >
                    Ver
                  </button>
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
