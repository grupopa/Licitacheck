import { AdminFeatureFlagsConsole } from "@/components/admin/admin-feature-flags-console";
import { Breadcrumb } from "@/components/navigation/breadcrumb";
import { getFeatureFlagStore } from "@/server/admin/admin-feature-flag-service";
import { requireAdminPortalPageAccess } from "@/server/auth/admin-portal";

export const dynamic = "force-dynamic";

export default async function AdminFeatureFlagsPage() {
  await requireAdminPortalPageAccess("/admin/feature-flags", "TEAM_MANAGE");
  const store = await getFeatureFlagStore();

  return (
    <section className="admin-page">
            <Breadcrumb
        items={[
          { label: "Admin", href: "/admin" },
          { label: "Feature Flags" }
        ]}
        className="mb-3"
      />
      <div className="admin-header-panel">
        <p className="panel-label">Release control</p>
        <h1 className="mt-2 text-2xl font-semibold text-foreground">Feature flags</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Gestão de ativação gradual por ambiente, usuário e empresa.
        </p>
      </div>

      <AdminFeatureFlagsConsole initialStore={store} />
    </section>
  );
}
