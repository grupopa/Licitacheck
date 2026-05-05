"use client";

import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from "recharts";

type DecisionChartProps = {
  participar: number;
  naoParticipar: number;
};

const COLORS = {
  participar: "#16A34A",
  naoParticipar: "#DC2626"
};

export function DecisionDonutChart({ participar, naoParticipar }: DecisionChartProps) {
  const total = participar + naoParticipar;
  const pctParticipar = total > 0 ? Math.round((participar / total) * 100) : 0;
  const pctNao = total > 0 ? Math.round((naoParticipar / total) * 100) : 0;

  const data = [
    { name: "Participar", value: participar },
    { name: "Não Participar", value: naoParticipar }
  ];

  return (
    <div className="rounded-xl border border-[#E5E7EB] bg-white p-5 shadow-[0_2px_8px_rgba(0,0,0,0.05)]">
      <h3 className="text-sm font-semibold text-[#0A2540]">Decisões</h3>
      <p className="mt-0.5 text-xs text-[#64748B]">Distribuição de recomendações</p>

      <div className="relative mt-4 flex items-center justify-center">
        <ResponsiveContainer width="100%" height={180}>
          <PieChart>
            <Pie
              data={data}
              cx="50%"
              cy="50%"
              innerRadius={55}
              outerRadius={80}
              paddingAngle={3}
              dataKey="value"
              strokeWidth={0}
            >
              <Cell fill={COLORS.participar} />
              <Cell fill={COLORS.naoParticipar} />
            </Pie>
            <Tooltip
              formatter={(value: number, name: string) => [value, name]}
              contentStyle={{
                borderRadius: "8px",
                border: "1px solid #E5E7EB",
                fontSize: "12px"
              }}
            />
          </PieChart>
        </ResponsiveContainer>

        {/* Center label */}
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-2xl font-semibold text-[#0A2540]">{total}</span>
          <span className="text-xs text-[#64748B]">total</span>
        </div>
      </div>

      {/* Legend */}
      <div className="mt-4 space-y-2">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full bg-[#16A34A]" />
            <span className="text-xs text-[#64748B]">Vale a pena</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-[#0A2540]">{participar}</span>
            <span className="rounded-full bg-[#F0FDF4] px-2 py-0.5 text-[10px] font-medium text-[#16A34A]">
              {pctParticipar}%
            </span>
          </div>
        </div>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full bg-[#DC2626]" />
            <span className="text-xs text-[#64748B]">Deixa passar</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-[#0A2540]">{naoParticipar}</span>
            <span className="rounded-full bg-[#FEF2F2] px-2 py-0.5 text-[10px] font-medium text-[#DC2626]">
              {pctNao}%
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
