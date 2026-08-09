import { AdminAiOperationsConsole } from "@/components/admin/admin-ai-operations-console";
import { Breadcrumb } from "@/components/navigation/breadcrumb";
import {
  getAdminAiRuntimeSnapshot,
  listAdminAiAnalyses
} from "@/server/admin/admin-control-query-service";
import { requireAdminPortalPageAccess } from "@/server/auth/admin-portal";

export const dynamic = "force-dynamic";

export default async function AdminAiAnalysesPage() {
  await requireAdminPortalPageAccess("/admin/analises-ia", "DASHBOARD_VIEW");
  const [ai, runtime] = await Promise.all([
    listAdminAiAnalyses(),
    getAdminAiRuntimeSnapshot()
  ]);
  const initialReports = ai.recentReports.map((report) => ({
    id: report.id,
    analysisId: report.analysis.id,
    analysisKind: report.analysis.kind,
    caseName: report.analysis.caseName,
    agency: report.analysis.agency,
    status: report.status,
    userName: report.analysis.user.name,
    userEmail: report.analysis.user.email,
    updatedAt: report.updatedAt.toISOString()
  }));
  const orchestration = {
    reportGenerated: ai.orchestration.report.generated,
    reportFailures: ai.orchestration.report.failures,
    reportCacheHits: ai.orchestration.report.cacheHits,
    assistantMessages: ai.assistantMessages,
    chatMessages: ai.chatMessages
  };

  return (
    <section className="admin-page">
            <Breadcrumb
        items={[
          { label: "Admin", href: "/admin" },
          { label: "Análises IA" }
        ]}
        className="mb-3"
      />
      <div className="admin-header-panel">
        <p className="panel-label">IA operacional</p>
        <h1 className="mt-2 text-2xl font-semibold text-foreground">Análises IA</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Auditoria de análises geradas e volume de interações IA.
        </p>
      </div>
      <AdminAiOperationsConsole
        initialProvider={runtime.runtimeProvider}
        providerConfigured={runtime.providerConfigured}
        initialReports={initialReports}
        orchestration={orchestration}
        qualityOverview={ai.qualityOverview}
      />
    </section>
  );
}
