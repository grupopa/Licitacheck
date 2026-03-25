import type { Route } from "next";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  FileText,
  TrendingUp
} from "lucide-react";

import { RecentAnalysesTable } from "@/components/dashboard/recent-analyses-table";
import { DatabaseUnavailableState } from "@/components/shared/database-unavailable-state";
import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";
import { requireCurrentUser } from "@/server/auth/session";
import { getDashboardSnapshot } from "@/server/services/analysis-service";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const user = await requireCurrentUser();
  const snapshot = await getDashboardSnapshot(user.id).catch(() => null);

  if (!snapshot) {
    return <DatabaseUnavailableState />;
  }

  return (
    <div className="p-6 lg:p-8">
      <div className="mx-auto max-w-7xl space-y-6">
        {/* Hero section */}
        <div>
          <h2 className="text-2xl font-semibold text-[#0B0F1A]">
            O que precisa de atenção agora
          </h2>
          <p className="mt-1 text-sm text-[#475467]">
            Prioridades operacionais e atividade recente
          </p>
        </div>

        {/* KPI Cards */}
        <div className="grid gap-4 md:grid-cols-3">
          <KPICard
            icon={FileText}
            label="Total de análises"
            value={String(snapshot.totalAnalyses)}
            description="Casos ativos e concluídos"
            variant="default"
          />
          <KPICard
            icon={AlertTriangle}
            label="Revisões pendentes"
            value={String(snapshot.pendingReviews)}
            description="Requerem ação imediata"
            variant="warning"
          />
          <KPICard
            icon={CheckCircle2}
            label="Relatórios gerados"
            value={String(snapshot.reportsGenerated)}
            description="Prontos para uso"
            variant="success"
          />
        </div>

        {/* Recent analyses */}
        <div className="rounded-xl border border-[#E5E7EB] bg-white">
          <div className="flex items-center justify-between border-b border-[#E5E7EB] px-6 py-4">
            <div>
              <h3 className="text-lg font-semibold text-[#0B0F1A]">Análises recentes</h3>
              <p className="mt-1 text-sm text-[#475467]">
                Últimos casos processados no sistema
              </p>
            </div>
            <Button asChild variant="outline" size="sm">
              <Link href="/opportunities">Ver todas</Link>
            </Button>
          </div>
          <div className="p-6">
            {snapshot.recentAnalyses.length > 0 ? (
              <RecentAnalysesTable analyses={snapshot.recentAnalyses} />
            ) : (
              <EmptyState
                icon={FileText}
                title="Nenhuma análise encontrada"
                description="Crie uma nova oportunidade ou análise de concorrente para começar."
              />
            )}
          </div>
        </div>

        {/* Quick actions */}
        <div className="rounded-xl border border-[#E5E7EB] bg-[#F5F7FA] p-6">
          <h3 className="text-base font-semibold text-[#0B0F1A]">Próximos passos</h3>
          <p className="mt-1 text-sm text-[#475467]">
            Continue o fluxo de trabalho
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            <Button asChild size="sm" variant="outline" className="hover:bg-[#22C55E] hover:text-white hover:border-[#22C55E]">
              <Link href="/opportunities/new" className="gap-2">
                Nova oportunidade
                <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
            <Button asChild size="sm" variant="outline" className="hover:bg-[#22C55E] hover:text-white hover:border-[#22C55E]">
              <Link href="/radar">Abrir Radar</Link>
            </Button>
            <Button asChild size="sm" variant="outline" className="hover:bg-[#22C55E] hover:text-white hover:border-[#22C55E]">
              <Link href="/reports">Ver relatórios</Link>
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

function KPICard({
  icon: Icon,
  label,
  value,
  description,
  variant = "default"
}: {
  icon: typeof FileText;
  label: string;
  value: string;
  description: string;
  variant?: "default" | "warning" | "success";
}) {
  const colors = {
    default: {
      bg: "bg-[#EFF6FF]",
      icon: "text-[#2563EB]",
      value: "text-[#0B0F1A]"
    },
    warning: {
      bg: "bg-[#FEF3C7]",
      icon: "text-[#F59E0B]",
      value: "text-[#0B0F1A]"
    },
    success: {
      bg: "bg-[#D1FAE5]",
      icon: "text-[#22C55E]",
      value: "text-[#0B0F1A]"
    }
  };

  const colorScheme = colors[variant];

  return (
    <div className="rounded-xl border border-[#E5E7EB] bg-white p-6">
      <div className="flex items-start justify-between">
        <div className={`flex h-10 w-10 items-center justify-center rounded-lg ${colorScheme.bg}`}>
          <Icon className={`h-5 w-5 ${colorScheme.icon}`} />
        </div>
      </div>
      <div className="mt-4">
        <p className="text-sm font-medium text-[#475467]">{label}</p>
        <p className={`mt-1 text-3xl font-semibold ${colorScheme.value}`}>{value}</p>
        <p className="mt-1 text-xs text-[#9CA3AF]">{description}</p>
      </div>
    </div>
  );
}
