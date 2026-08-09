import { AdminBiddingBotsManager } from "@/components/admin/admin-bidding-bots-manager";
import { Breadcrumb } from "@/components/navigation/breadcrumb";
import { listAdminBiddingBots } from "@/server/admin/admin-control-query-service";
import { requireAdminPortalPageAccess } from "@/server/auth/admin-portal";

export const dynamic = "force-dynamic";

export default async function AdminBiddingBotPage() {
  await requireAdminPortalPageAccess("/admin/robo-lances", "DASHBOARD_VIEW");
  const bots = await listAdminBiddingBots();
  const initialRows = bots.map((bot) => ({
    id: bot.id,
    mode: bot.mode,
    isEnabled: bot.isEnabled,
    minBidCents: bot.minBidCents,
    maxBidCents: bot.maxBidCents,
    decrementStepCents: bot.decrementStepCents,
    maxRounds: bot.maxRounds,
    targetWinRate: bot.targetWinRate,
    updatedAt: bot.updatedAt.toISOString(),
    user: {
      id: bot.user.id,
      name: bot.user.name,
      email: bot.user.email
    },
    analysis: {
      id: bot.analysis.id,
      caseName: bot.analysis.caseName,
      agency: bot.analysis.agency,
      editalNumber: bot.analysis.editalNumber
    }
  }));

  return (
    <section className="admin-page">
            <Breadcrumb
        items={[
          { label: "Admin", href: "/admin" },
          { label: "Robô Lances" }
        ]}
        className="mb-3"
      />
      <div className="admin-header-panel">
        <p className="panel-label">Automação de disputa</p>
        <h1 className="mt-2 text-2xl font-semibold text-foreground">Robô de lances</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Governanca de modos, limites e operacao ativa por licitacao.
        </p>
      </div>
      <AdminBiddingBotsManager initialRows={initialRows} />
    </section>
  );
}
