import { AdminIntegrationsOperationsManager } from "@/components/admin/admin-integrations-operations-manager";
import { getAdminIntegrationsSnapshot } from "@/server/admin/admin-control-query-service";
import { getAdminRadarDigestSnapshot } from "@/server/admin/admin-service";
import { requireAdminPortalPageAccess } from "@/server/auth/admin-portal";

export const dynamic = "force-dynamic";

export default async function AdminIntegrationsPage() {
  await requireAdminPortalPageAccess("/admin/integracoes", "DASHBOARD_VIEW");
  const [integrations, radarDigest] = await Promise.all([
    getAdminIntegrationsSnapshot(),
    getAdminRadarDigestSnapshot()
  ]);
  const serializedRadarDigest = {
    ...radarDigest,
    eligibleRecipients: radarDigest.eligibleRecipients.map((recipient) => ({
      ...recipient,
      lastDigestSentAt: recipient.lastDigestSentAt?.toISOString() ?? null
    }))
  };

  return (
    <section className="admin-page">
      <div className="admin-header-panel">
        <p className="panel-label">Conectividade</p>
        <h1 className="mt-2 text-2xl font-semibold text-foreground">Integrações</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Status tecnico das integracoes de pagamento, IA, monitoramento e ingestao ComprasGov.
        </p>
      </div>
      <AdminIntegrationsOperationsManager
        initialSnapshot={integrations}
        radarDigest={serializedRadarDigest}
      />
    </section>
  );
}
