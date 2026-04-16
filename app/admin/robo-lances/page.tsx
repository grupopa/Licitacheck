import { AdminBiddingBotsManager } from "@/components/admin/admin-bidding-bots-manager";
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
    <section className="space-y-5">
      <div className="rounded-[24px] border border-[#D7DEEA] bg-white px-6 py-6">
        <p className="panel-label">Automação de disputa</p>
        <h1 className="mt-2 text-2xl font-semibold text-slate-950">Robô de lances</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Governanca de modos, limites e operacao ativa por licitacao.
        </p>
      </div>
      <AdminBiddingBotsManager initialRows={initialRows} />
    </section>
  );
}
