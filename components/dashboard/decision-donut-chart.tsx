"use client";

import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from "recharts";

type DecisionChartProps = {
  participar: number;
  naoParticipar: number;
  emAnalise: number;
};

const COLORS = {
  participar: "#16A34A",
  naoParticipar: "#DC2626",
  emAnalise: "#94A3B8",
  empty: "#F3F4F6",
};

export function DecisionDonutChart({ participar, naoParticipar, emAnalise }: DecisionChartProps) {
  const total = participar + naoParticipar + emAnalise;
  const pctParticipar = total > 0 ? Math.round((participar / total) * 100) : 0;
  const pctNao = total > 0 ? Math.round((naoParticipar / total) * 100) : 0;
  const pctAnalise = total > 0 ? Math.round((emAnalise / total) * 100) : 0;

  const data =
    total === 0
      ? [{ name: "Sem dados", value: 1 }]
      : [
          { name: "Participar", value: participar },
          { name: "Não Participar", value: naoParticipar },
          { name: "Em Análise", value: emAnalise },
        ];

  const isEmpty = total === 0;

  return (
    <div className="flex h-full flex-col rounded-xl border border-[#E5E7EB] bg-white p-5 shadow-[0_2px_8px_rgba(0,0,0,0.05)]">
      <div className="flex items-start justify-between">
        <div>
          <h3 className="text-sm font-semibold text-[#0A2540]">Distribuição de Decisões</h3>
          <p className="mt-0.5 text-xs text-[#64748B]">Recomendações por categoria</p>
        </div>
        {!isEmpty && (
          <div className="rounded-lg bg-[#F0FDF4] px-2.5 py-1 text-center">
            <p className="text-lg font-bold text-[#16A34A]">{pctParticipar}%</p>
            <p className="text-[10px] font-medium text-[#16A34A]">aprovação</p>
          </div>
        )}
      </div>

      <div className="relative mt-2 flex flex-1 items-center justify-center">
        <ResponsiveContainer width="100%" height={180}>
          <PieChart>
            <Pie
              data={data}
              cx="50%"
              cy="50%"
              innerRadius={58}
              outerRadius={82}
              paddingAngle={isEmpty ? 0 : 3}
              dataKey="value"
              strokeWidth={0}
              startAngle={90}
              endAngle={-270}
            >
              {isEmpty ? (
                <Cell fill={COLORS.empty} />
              ) : (
                <>
                  <Cell fill={COLORS.participar} />
                  <Cell fill={COLORS.naoParticipar} />
                  <Cell fill={COLORS.emAnalise} />
                </>
              )}
            </Pie>
            {!isEmpty && (
              <Tooltip
                formatter={(value: number, name: string) => [value, name]}
                contentStyle={{
                  borderRadius: "8px",
                  border: "1px solid #E5E7EB",
                  fontSize: "12px",
                  boxShadow: "0 4px 12px rgba(0,0,0,0.08)",
                }}
              />
            )}
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-3xl font-bold text-[#0A2540]">{total}</span>
          <span className="text-[11px] font-medium text-[#64748B]">decisões</span>
        </div>
      </div>

      {!isEmpty ? (
        <div className="mt-2 space-y-2.5 border-t border-[#F3F4F6] pt-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="h-3 w-3 rounded-sm bg-[#16A34A]" />
              <span className="text-xs text-[#64748B]">Participar</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold text-[#0A2540]">{participar}</span>
              <span className="rounded-full bg-[#F0FDF4] px-2 py-0.5 text-[10px] font-semibold text-[#16A34A]">{pctParticipar}%</span>
            </div>
          </div>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="h-3 w-3 rounded-sm bg-[#DC2626]" />
              <span className="text-xs text-[#64748B]">Não Participar</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold text-[#0A2540]">{naoParticipar}</span>
              <span className="rounded-full bg-[#FEF2F2] px-2 py-0.5 text-[10px] font-semibold text-[#DC2626]">{pctNao}%</span>
            </div>
          </div>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="h-3 w-3 rounded-sm bg-[#94A3B8]" />
              <span className="text-xs text-[#64748B]">Em Análise</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold text-[#0A2540]">{emAnalise}</span>
              <span className="rounded-full bg-[#F1F5F9] px-2 py-0.5 text-[10px] font-semibold text-[#64748B]">{pctAnalise}%</span>
            </div>
          </div>
        </div>
      ) : (
        <p className="mt-4 text-center text-xs text-[#64748B]">Nenhuma decisão registrada ainda.</p>
      )}
    </div>
  );
}
