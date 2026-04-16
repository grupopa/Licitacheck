import { AdminUsersControlConsole } from "@/components/admin/admin-users-control-console";
import { listPlans } from "@/server/billing/plan-service";
import { isSuperAdminEmail } from "@/server/admin/admin-access-service";
import { listManagedUsersForAdmin } from "@/server/admin/admin-user-lifecycle-service";
import { requireAdminPortalPageAccess } from "@/server/auth/admin-portal";

export const dynamic = "force-dynamic";

export default async function AdminUsersPage() {
  const admin = await requireAdminPortalPageAccess("/admin/usuarios", "TEAM_MANAGE");
  const [usersData, plans] = await Promise.all([listManagedUsersForAdmin(), listPlans()]);

  return (
    <section className="space-y-5">
      <div className="rounded-[24px] border border-[#D7DEEA] bg-white px-6 py-6">
        <p className="panel-label">Gestão de ciclo de vida</p>
        <h1 className="mt-2 text-2xl font-semibold text-slate-950">Usuários</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Controle completo de acesso, segurança e monetização por usuário.
        </p>
      </div>

      <AdminUsersControlConsole
        initialUsers={usersData.rows.map((row) => ({
          id: row.id,
          name: row.name,
          email: row.email,
          role: row.role,
          createdAt: row.createdAt.toISOString(),
          companyName: row.companyName,
          companyCnpj: row.companyCnpj,
          plan: row.plan
            ? {
                planKey: row.plan.planKey,
                status: row.plan.status
              }
            : null,
          analysesCount: row.analysesCount,
          activeSessions: row.activeSessions,
          lastSessionAt: row.lastSessionAt ? row.lastSessionAt.toISOString() : null,
          isBlocked: row.isBlocked
        }))}
        summary={usersData.summary}
        planOptions={plans.map((plan) => ({
          key: plan.key,
          name: plan.name
        }))}
        currentAdminId={admin.id}
        isCurrentSuperAdmin={isSuperAdminEmail(admin.email)}
      />
    </section>
  );
}
