import { Breadcrumb } from "@/components/navigation/breadcrumb";
import type { RuntimeAiProvider } from "@/server/services/ai/ai-provider-config";
import Link from "next/link";

import { AdminSiteSettingsManager } from "@/components/admin/admin-site-settings-manager";
import { getAdminSettingsSnapshot } from "@/server/admin/admin-control-query-service";
import { requireAdminPortalPageAccess } from "@/server/auth/admin-portal";
import { getSiteSettings } from "@/server/billing/plan-service";

export const dynamic = "force-dynamic";

function parseString(value: unknown, fallback = "") {
  return typeof value === "string" ? value : fallback;
}

function parseStringArray(value: unknown, fallback: string[] = []) {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : fallback;
}

function parseAiProvider(value: unknown): RuntimeAiProvider {
  if (
    value === "openai" ||
    value === "deepseek" ||
    value === "groq" ||
    value === "gemini" ||
    value === "ollama"
  ) {
    return value;
  }

  return "openai";
}

export default async function AdminSettingsPage() {
  await requireAdminPortalPageAccess("/admin/configuracoes", "DASHBOARD_VIEW");
  const [settingsSnapshot, settings] = await Promise.all([
    getAdminSettingsSnapshot(),
    getSiteSettings()
  ]);
  const initialSettings = {
    marketingHeroTitle: parseString(settings.marketingHeroTitle),
    marketingHeroSubtitle: parseString(settings.marketingHeroSubtitle),
    pricingFootnote: parseString(settings.pricingFootnote),
    marketingHighlights: parseStringArray(settings.marketingHighlights),
    aiProvider: parseAiProvider(settings.aiProvider)
  };
  const settingsRows = settingsSnapshot.settings.map((setting) => ({
    id: setting.id,
    key: setting.key,
    value: setting.value,
    updatedAt: setting.updatedAt.toISOString()
  }));

  return (
    <section className="admin-page">
            <Breadcrumb
        items={[
          { label: "Admin", href: "/admin" },
          { label: "Configurações" }
        ]}
        className="mb-3"
      />
      <div className="admin-header-panel">
        <p className="panel-label">Configuração global</p>
        <h1 className="mt-2 text-2xl font-semibold text-foreground">Configurações</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Chaves operacionais e parâmetros globais de negócio.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Link
            href="/admin/pages"
            className="inline-flex rounded-full border border-border bg-background px-4 py-2 text-sm font-medium text-card-foreground"
          >
            Editor de páginas
          </Link>
          <Link
            href="/admin/privacy"
            className="inline-flex rounded-full border border-border bg-background px-4 py-2 text-sm font-medium text-card-foreground"
          >
            Governança LGPD
          </Link>
        </div>
      </div>
      <AdminSiteSettingsManager initialSettings={initialSettings} settingsRows={settingsRows} />
    </section>
  );
}
