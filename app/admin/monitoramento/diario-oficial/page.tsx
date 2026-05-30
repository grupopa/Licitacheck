import { requireAdminPortalPageAccess } from "@/server/auth/admin-portal";

export const dynamic = "force-dynamic";

export default async function AdminDiarioOficialPage() {
  await requireAdminPortalPageAccess("/admin/monitoramento/diario-oficial", "DASHBOARD_VIEW");

  return (
    <section className="admin-page">
      <div className="admin-header-panel">
        <p className="panel-label">Conectividade</p>
        <h1 className="mt-2 text-2xl font-semibold text-foreground">Monitoramento de Diario Oficial</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Monitore publicacoes oficiais por CNPJ, nome da empresa, orgao, numero de licitacao ou palavra-chave. Nesta fase, os alertas sao internos e nao sao enviados automaticamente aos clientes.
        </p>
      </div>
      <OfficialGazetteClippingPanel />
    </section>
  );
}

import { OfficialGazetteClippingPanel } from "@/components/admin/official-gazette-clipping-panel";
