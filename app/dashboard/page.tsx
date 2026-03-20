import Link from "next/link";
import {
  AlertTriangle,
  ClipboardList,
  Compass,
  FileText,
  PlusCircle
} from "lucide-react";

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
  const canAccessCompetitor = user.subscription.plan.key !== "FREE_TRIAL";

  if (!snapshot) {
    return <DatabaseUnavailableState />;
  }

  return (
    <div className="space-y-5">
      <section className="surface px-7 py-6">
        <div className="flex flex-col gap-5 xl:flex-row xl:items-end xl:justify-between">
          <div className="max-w-3xl">
            <p className="panel-label">Painel operacional</p>
            <h2 className="mt-2 text-2xl font-semibold md:text-[34px]">
              Panorama das análises em andamento
            </h2>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              Veja prioridades, relatórios emitidos e casos recentes de concorrentes e
              oportunidades em um único painel.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            {canAccessCompetitor ? (
              <Button asChild>
                <Link href="/analyses/new" className="gap-2">
                  Concorrente
                  <PlusCircle className="h-4 w-4" />
                </Link>
              </Button>
            ) : null}
            <Button asChild variant="outline">
              <Link href="/opportunities/new">Nova oportunidade</Link>
            </Button>
            <Button asChild variant="outline">
              <Link href="/reports">Abrir relatórios</Link>
            </Button>
            <Button asChild variant="outline">
              <Link href="/radar" className="gap-2">
                Radar de oportunidades
                <Compass className="h-4 w-4" />
              </Link>
            </Button>
          </div>
        </div>
      </section>

      <section className="grid gap-4 lg:grid-cols-3">
        <StatCard
          title="Total de análises"
          value={String(snapshot.totalAnalyses)}
          description="Casos ativos e concluídos monitorados pela operação."
          icon={ClipboardList}
        />
        <StatCard
          title="Revisões pendentes"
          value={String(snapshot.pendingReviews)}
          description="Itens que pedem leitura estratégica e validação humana."
          icon={AlertTriangle}
        />
        <StatCard
          title="Relatórios gerados"
          value={String(snapshot.reportsGenerated)}
          description="Relatórios disponíveis para sustentação interna e impressão."
          icon={FileText}
        />
      </section>

      <section className="surface-strong p-7">
        <div className="mb-6 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="panel-label">Últimos casos</p>
            <h2 className="mt-2 text-2xl font-semibold">Análises recentes</h2>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              Entre nos casos mais recentes para revisar diligência de concorrentes ou decidir a
              entrada em um novo certame.
            </p>
          </div>
          <Button asChild variant="outline">
            <Link href="/opportunities">Ver oportunidades</Link>
          </Button>
        </div>
        {snapshot.recentAnalyses.length > 0 ? (
          <RecentAnalysesTable analyses={snapshot.recentAnalyses} />
        ) : (
          <EmptyState
            icon={ClipboardList}
            title="Nenhuma análise encontrada"
            description="Abra um caso de concorrente ou uma oportunidade para começar a usar os dois módulos do painel."
          />
        )}
      </section>

      <Card className="surface overflow-hidden">
        <CardHeader className="pb-3">
          <p className="panel-label">Próximo passo</p>
          <CardTitle className="mt-2 text-xl">Abrir um novo caso de diligência</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <p className="max-w-3xl text-sm leading-6 text-muted-foreground">
            Inicie uma diligência de concorrente ou uma análise de participação para decidir entrada
            no certame, revisar habilitação e organizar o relatório.
          </p>
          <div className="flex flex-wrap gap-3">
            {canAccessCompetitor ? (
              <Button asChild>
                <Link href="/analyses/new" className="gap-2">
                  Concorrente
                  <PlusCircle className="h-4 w-4" />
                </Link>
              </Button>
            ) : null}
            <Button asChild variant="outline">
              <Link href="/opportunities/new">Oportunidade</Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
