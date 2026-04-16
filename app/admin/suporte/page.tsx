import { AdminSupportConsole } from "@/components/admin/admin-support-console";
import { listSupportTickets } from "@/server/admin/admin-support-ticket-service";
import { requireAdminPortalPageAccess } from "@/server/auth/admin-portal";

export const dynamic = "force-dynamic";

export default async function AdminSupportPage() {
  await requireAdminPortalPageAccess("/admin/suporte", "PRIVACY_VIEW");
  const tickets = await listSupportTickets();

  return (
    <section className="space-y-5">
      <div className="rounded-[24px] border border-[#D7DEEA] bg-white px-6 py-6">
        <p className="panel-label">Atendimento</p>
        <h1 className="mt-2 text-2xl font-semibold text-slate-950">Suporte operacional</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Gestão de tickets com trilha de resposta, prioridade e status.
        </p>
      </div>

      <AdminSupportConsole initialTickets={tickets} />
    </section>
  );
}
