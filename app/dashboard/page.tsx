import Link from "next/link";
import { AlertTriangle, ClipboardList, FileText, PlusCircle } from "lucide-react";

import { RecentAnalysesTable } from "@/components/dashboard/recent-analyses-table";
import { StatCard } from "@/components/dashboard/stat-card";
import { DatabaseUnavailableState } from "@/components/shared/database-unavailable-state";
import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
    <div className="space-y-6">
      <section className="hero-panel px-7 py-7">
        <div className="flex flex-col gap-6 xl:flex-row xl:items-end xl:justify-between">
          <div className="max-w-3xl">
            <p className="panel-label">Visão operacional</p>
            <h2 className="mt-3 text-3xl font-semibold md:text-[40px]">
              Panorama das análises de licitação
            </h2>
            <p className="mt-3 text-sm leading-6 text-muted-foreground md:text-[15px]">
              Acompanhe casos em revisão, relatórios emitidos e movimentações recentes da
              operação em um painel único.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Button asChild size="lg">
              <Link href="/analyses/new" className="gap-2">
                Criar análise
                <PlusCircle className="h-4 w-4" />
              </Link>
            </Button>
            <Button asChild variant="outline" size="lg">
              <Link href="/reports">Abrir relatórios</Link>
            </Button>
          </div>
        </div>
      </section>

      <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <StatCard
          title="Total de análises"
          value={String(snapshot.totalAnalyses)}
          description="Casos ativos e concluídos na base operacional."
          icon={ClipboardList}
        />
        <StatCard
          title="Revisões pendentes"
          value={String(snapshot.pendingReviews)}
          description="Casos com itens que requerem leitura estratégica."
          icon={AlertTriangle}
        />
        <StatCard
          title="Relatórios gerados"
          value={String(snapshot.reportsGenerated)}
          description="Relatórios disponíveis para impressão e sustentação interna."
          icon={FileText}
        />
        <Card className="overflow-hidden bg-slate-900 text-white">
          <CardHeader>
            <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-slate-400">
              Ação rápida
            </p>
            <CardTitle className="text-white">Abrir novo caso</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm leading-6 text-slate-300">
              Inicie uma nova análise para consultar CNPJ, subir documentos e gerar matriz de
              conformidade.
            </p>
            <Button asChild variant="secondary">
              <Link href="/analyses/new" className="gap-2">
                Criar análise
                <PlusCircle className="h-4 w-4" />
              </Link>
            </Button>
          </CardContent>
        </Card>
      </section>

      <section className="surface-strong p-7">
        <div className="mb-6 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="panel-label">Últimos casos</p>
            <h2 className="mt-2 text-2xl font-semibold">Análises recentes</h2>
          </div>
          <Button asChild variant="outline">
            <Link href="/analyses/new">Nova análise</Link>
          </Button>
        </div>
        {snapshot.recentAnalyses.length > 0 ? (
          <RecentAnalysesTable analyses={snapshot.recentAnalyses} />
        ) : (
          <EmptyState
            icon={ClipboardList}
            title="Nenhuma análise encontrada"
            description="Use o botão acima para abrir o primeiro caso e começar a validar um competidor."
          />
        )}
      </section>
    </div>
  );
}
