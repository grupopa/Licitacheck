import { Breadcrumb } from "@/components/navigation/breadcrumb";
import { getAdminIntegrationsSnapshot } from "@/server/admin/admin-control-query-service";
import { requireAdminPortalPageAccess } from "@/server/auth/admin-portal";

export const dynamic = "force-dynamic";

export default async function AdminIntegrationsPage() {
  await requireAdminPortalPageAccess("/admin/integracoes", "DASHBOARD_VIEW");
  const integrations = await getAdminIntegrationsSnapshot();

  return (
    <section className="admin-page">
            <Breadcrumb
        items={[
          { label: "Admin", href: "/admin" },
          { label: "Integrações" }
        ]}
        className="mb-3"
      />
      <div className="admin-header-panel">
        <p className="panel-label">Conectividade</p>
        <h1 className="mt-2 text-2xl font-semibold text-foreground">Integrações</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Status tecnico das integracoes de pagamento, IA e ingestao.
        </p>
      </div>
      <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <div className="rounded-lg border bg-background p-4">
          <h3 className="text-sm font-medium text-muted-foreground">Groq</h3>
          <p className="mt-1 text-lg font-semibold">{integrations.groqConfigured ? "Configurado" : "Nao configurado"}</p>
        </div>
        <div className="rounded-lg border bg-background p-4">
          <h3 className="text-sm font-medium text-muted-foreground">Gemini</h3>
          <p className="mt-1 text-lg font-semibold">{integrations.geminiConfigured ? "Configurado" : "Nao configurado"}</p>
        </div>
        <div className="rounded-lg border bg-background p-4">
          <h3 className="text-sm font-medium text-muted-foreground">OpenAI</h3>
          <p className="mt-1 text-lg font-semibold">{integrations.openaiConfigured ? "Configurado" : "Nao configurado"}</p>
        </div>
        <div className="rounded-lg border bg-background p-4">
          <h3 className="text-sm font-medium text-muted-foreground">DeepSeek</h3>
          <p className="mt-1 text-lg font-semibold">{integrations.deepseekConfigured ? "Configurado" : "Nao configurado"}</p>
        </div>
        <div className="rounded-lg border bg-background p-4">
          <h3 className="text-sm font-medium text-muted-foreground">Stripe</h3>
          <p className="mt-1 text-lg font-semibold">{integrations.stripeEnabled ? "Ativo" : "Inativo"}</p>
        </div>
        <div className="rounded-lg border bg-background p-4">
          <h3 className="text-sm font-medium text-muted-foreground">Webhooks</h3>
          <p className="mt-1 text-lg font-semibold">{integrations.webhooks} ({integrations.failedWebhooks} falha(s))</p>
        </div>
      </div>
    </section>
  );
}
