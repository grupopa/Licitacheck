import { AdminWhatsAppManager } from "@/components/admin/admin-whatsapp-manager";
import { WhatsAppQrScanner } from "@/components/admin/whatsapp-qr-scanner";
import { requireAdminPortalPageAccess } from "@/server/auth/admin-portal";

export const dynamic = "force-dynamic";

export default async function AdminWhatsAppPage() {
  await requireAdminPortalPageAccess("/admin/whatsapp", "TEAM_MANAGE");

  return (
    <section className="admin-page">
      <div className="admin-header-panel">
        <p className="panel-label">Comunicacao</p>
        <h1 className="mt-2 text-2xl font-semibold text-foreground">WhatsApp (Baileys)</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Gerencie a conexao WhatsApp nativa. Escaneie o QR Code e envie mensagens de teste.
        </p>
      </div>
      <WhatsAppQrScanner />
      <AdminWhatsAppManager />
    </section>
  );
}
