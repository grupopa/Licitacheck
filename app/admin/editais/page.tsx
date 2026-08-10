import { Breadcrumb } from "@/components/navigation/breadcrumb";
import type { Route } from "next";
import Link from "next/link";

import { AdminMetricCard } from "@/components/workspace/ops-components";
import { getAdminEditaisOperationalSnapshot } from "@/server/admin/admin-control-query-service";
import { requireAdminPortalPageAccess } from "@/server/auth/admin-portal";

export const dynamic = "force-dynamic";

export default async function AdminEditaisPage() {
  await requireAdminPortalPageAccess("/admin/editais", "DASHBOARD_VIEW");
  const snapshot = await getAdminEditaisOperationalSnapshot();

  return (
    <section className="admin-page">
            <Breadcrumb
        items={[
          { label: "Admin", href: "/admin" },
          { label: "Editais" }
        ]}
        className="mb-3"
      />
      <div className="admin-header-panel">
        <p className="panel-label">Operação de editais</p>
        <h1 className="mt-2 text-2xl font-semibold text-foreground">Saúde do pipeline de editais</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Painel operacional sem exposição de dados de clientes: volume, status de processamento e qualidade da extração.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-7">
        <AdminMetricCard label="Total" value={String(snapshot.totals.total)} />
        <AdminMetricCard label="Abertas" value={String(snapshot.totals.open)} />
        <AdminMetricCard label="Em revisão" value={String(snapshot.totals.pendingReview)} />
        <AdminMetricCard label="Concluídas" value={String(snapshot.totals.completed)} />
        <AdminMetricCard label="Risco alto" value={String(snapshot.totals.highRisk)} />
        <AdminMetricCard label="Sem etapa" value={String(snapshot.totals.withoutPipelineStage)} />
        <AdminMetricCard label="Atualizadas 24h" value={String(snapshot.totals.updated24h)} />
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <div className="admin-panel">
          <h2 className="text-lg font-semibold text-foreground">Extração de documentos</h2>
          <div className="mt-3 grid gap-3 md:grid-cols-2">
            <AdminMetricCard label="Documentos" value={String(snapshot.documents.docsTotal)} />
            <AdminMetricCard label="Pendentes" value={String(snapshot.documents.docsPending)} />
            <AdminMetricCard label="Extraídos" value={String(snapshot.documents.docsExtracted)} />
            <AdminMetricCard label="Falhas" value={String(snapshot.documents.docsFailed)} />
            <AdminMetricCard label="Revisão manual" value={String(snapshot.documents.docsManualReview)} />
            <AdminMetricCard label="Ilegíveis" value={String(snapshot.documents.docsUnreadable)} />
          </div>
        </div>

        <div className="admin-panel">
          <h2 className="text-lg font-semibold text-foreground">Distribuição por etapa</h2>
          <div className="mt-3 space-y-2">
            {snapshot.stageCounts.length === 0 ? (
              <p className="text-sm text-muted-foreground">Sem dados de etapa no momento.</p>
            ) : (
              snapshot.stageCounts.map((item) => (
                <div key={item.stage} className="flex items-center justify-between rounded-xl border border-border/70 bg-background px-3 py-2 text-sm">
                  <span className="font-medium text-foreground">{item.stage}</span>
                  <span className="text-muted-foreground">{item.count}</span>
                </div>
              ))
            )}
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <QuickLink href="/admin/monitoramento" label="Monitoramento" />
            <QuickLink href="/admin/integracoes" label="Integrações" />
            <QuickLink href="/admin/logs" label="Logs" />
          </div>
        </div>
      </div>
    </section>
  );
}

function QuickLink({ href, label }: { href: string; label: string }) {
  return (
    <Link
      href={href as Route}
      className="inline-flex rounded-xl border border-border/80 bg-background px-4 py-2 text-sm font-medium text-foreground shadow-sm transition hover:border-primary/35 hover:text-primary"
    >
      {label}
    </Link>
  );
}
