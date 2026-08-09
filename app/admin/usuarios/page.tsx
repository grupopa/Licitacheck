import { AdminUsersControlConsole } from "@/components/admin/admin-users-control-console";
import { Breadcrumb } from "@/components/navigation/breadcrumb";
import { listPlans } from "@/server/billing/plan-service";
import { isSuperAdminEmail } from "@/server/admin/admin-access-service";
import { listManagedUsersForAdmin } from "@/server/admin/admin-user-lifecycle-service";
import { requireAdminPortalPageAccess } from "@/server/auth/admin-portal";

export const dynamic = "force-dynamic";

export default async function AdminUsersPage() {
  const admin = await requireAdminPortalPageAccess("/admin/usuarios", "TEAM_MANAGE");
  const [usersData, plans] = await Promise.all([listManagedUsersForAdmin(), listPlans()]);

  return (
    <section className="admin-page">
            <Breadcrumb
        items={[
          { label: "Admin", href: "/admin" },
          { label: "Usuários" }
        ]}
        className="mb-3"
      />
      <div className="admin-header-panel">
        <p className="panel-label">Gestão de ciclo de vida</p>
        <h1 className="mt-2 text-2xl font-semibold text-foreground">Usuários</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Controle completo de acesso, segurança e monetização por usuário.
        </p>
      </div>

      <AdminUsersControlConsole
        initialUsers={usersData.rows.map((row) => ({
          id: row.id,
          name: row.name,
          email: row.email,
          phone: row.phone,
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
