import { AdminAiOperationsConsole } from "@/components/admin/admin-ai-operations-console";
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
    <section className="space-y-5">
      <div className="rounded-[24px] border border-[#D7DEEA] bg-white px-6 py-6">
        <p className="panel-label">IA operacional</p>
        <h1 className="mt-2 text-2xl font-semibold text-slate-950">Análises IA</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Auditoria de relatórios gerados e volume de interações IA.
        </p>
      </div>
      <AdminAiOperationsConsole
        initialProvider={runtime.runtimeProvider}
        providerConfigured={runtime.providerConfigured}
        initialReports={initialReports}
        orchestration={orchestration}
      />
    </section>
  );
}
