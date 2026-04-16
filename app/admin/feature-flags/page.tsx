import { AdminFeatureFlagsConsole } from "@/components/admin/admin-feature-flags-console";
import { getFeatureFlagStore } from "@/server/admin/admin-feature-flag-service";
import { requireAdminPortalPageAccess } from "@/server/auth/admin-portal";

export const dynamic = "force-dynamic";

export default async function AdminFeatureFlagsPage() {
  await requireAdminPortalPageAccess("/admin/feature-flags", "TEAM_MANAGE");
  const store = await getFeatureFlagStore();

  return (
    <section className="space-y-5">
      <div className="rounded-[24px] border border-[#D7DEEA] bg-white px-6 py-6">
        <p className="panel-label">Release control</p>
        <h1 className="mt-2 text-2xl font-semibold text-slate-950">Feature flags</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Gestão de ativação gradual por ambiente, usuário e empresa.
        </p>
      </div>

      <AdminFeatureFlagsConsole initialStore={store} />
    </section>
  );
}
