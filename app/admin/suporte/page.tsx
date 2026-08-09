import { AdminSupportConsole } from "@/components/admin/admin-support-console";
import { Breadcrumb } from "@/components/navigation/breadcrumb";
import { listSupportTickets } from "@/server/admin/admin-support-ticket-service";
import { requireAdminPortalPageAccess } from "@/server/auth/admin-portal";

export const dynamic = "force-dynamic";

export default async function AdminSupportPage() {
  await requireAdminPortalPageAccess("/admin/suporte", "PRIVACY_VIEW");
  const tickets = await listSupportTickets();

  return (
    <section className="admin-page">
            <Breadcrumb
        items={[
          { label: "Admin", href: "/admin" },
          { label: "Suporte" }
        ]}
        className="mb-3"
      />
      <div className="admin-header-panel">
        <p className="panel-label">Atendimento</p>
        <h1 className="mt-2 text-2xl font-semibold text-foreground">Suporte operacional</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Gestão de tickets com trilha de resposta, prioridade e status.
        </p>
      </div>

      <AdminSupportConsole initialTickets={tickets} />
    </section>
  );
}
