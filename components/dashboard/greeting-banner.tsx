"use client";

import Link from "next/link";
import { LayoutDashboard, ArrowRight, TrendingUp } from "lucide-react";

type GreetingBannerProps = {
  userName: string;
  analisadas?: number;
  participar?: number;
  naoParticipar?: number;
  emAnalise?: number;
};

function getGreeting() {
  const hour = new Date().getHours();
  if (hour < 12) return "Bom dia";
  if (hour < 18) return "Boa tarde";
  return "Boa noite";
}

export function GreetingBanner({ userName, analisadas = 0, participar = 0, naoParticipar = 0, emAnalise = 0 }: GreetingBannerProps) {
  const firstName = userName.split(" ")[0];
  const greeting = getGreeting();
  const total = participar + naoParticipar;
  const taxaSucesso = total > 0 ? Math.round((participar / total) * 100) : 0;

  return (
    <div className="relative overflow-hidden rounded-2xl bg-[#0A2540] px-8 py-7 shadow-[0_4px_24px_rgba(10,37,64,0.18)]">
      {/* Background decoration */}
      <div className="pointer-events-none absolute -right-16 -top-16 h-64 w-64 rounded-full bg-[#2563EB] opacity-10" />
      <div className="pointer-events-none absolute -bottom-10 right-32 h-40 w-40 rounded-full bg-[#2563EB] opacity-[0.07]" />

      <div className="relative flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
        {/* Left: greeting + subtitle */}
        <div className="flex flex-col gap-1">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#93C5FD]">
            Painel Executivo
          </p>
          <h1 className="text-2xl font-bold text-white">
            {greeting}, {firstName} 👋
          </h1>
          <p className="mt-0.5 text-sm text-[#94A3B8]">
            Aqui está o resumo das suas licitações monitoradas.
          </p>

          {/* Inline stats */}
          <div className="mt-4 flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-[#2563EB]" />
              <span className="text-xs text-[#94A3B8]">
                <span className="font-semibold text-white">{analisadas}</span> analisadas
              </span>
            </div>
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-[#16A34A]" />
              <span className="text-xs text-[#94A3B8]">
                <span className="font-semibold text-white">{participar}</span> participar
              </span>
            </div>
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-[#DC2626]" />
              <span className="text-xs text-[#94A3B8]">
                <span className="font-semibold text-white">{naoParticipar}</span> não participar
              </span>
            </div>
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-[#94A3B8]" />
              <span className="text-xs text-[#94A3B8]">
                <span className="font-semibold text-white">{emAnalise}</span> em análise
              </span>
            </div>
            {total > 0 && (
              <div className="flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1">
                <TrendingUp className="h-3 w-3 text-[#4ADE80]" />
                <span className="text-xs font-semibold text-[#4ADE80]">{taxaSucesso}% taxa de aprovação</span>
              </div>
            )}
          </div>
        </div>

        {/* Right: CTA */}
        <div className="flex shrink-0 flex-col items-start gap-2 sm:items-end">
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-2 rounded-xl bg-[#2563EB] px-5 py-2.5 text-sm font-semibold text-white shadow-[0_2px_8px_rgba(37,99,235,0.4)] transition-all hover:bg-[#1D4ED8] hover:shadow-[0_4px_16px_rgba(37,99,235,0.5)]"
          >
            <LayoutDashboard className="h-4 w-4" />
            Ir para o Pipeline
            <ArrowRight className="h-4 w-4" />
          </Link>
          <p className="text-[11px] text-[#64748B]">Gerencie suas oportunidades no kanban</p>
        </div>
      </div>
    </div>
  );
}
