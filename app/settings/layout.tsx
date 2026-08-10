import { requireCurrentUser } from "@/server/auth/session";
import Link from "next/link";
import { LayoutGrid, Target, ChevronRight } from "lucide-react";

export default async function SettingsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await requireCurrentUser();

  return (
    <div className="min-h-screen bg-muted">
      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-6">
          <h1 className="text-2xl font-semibold text-foreground">Configuracoes</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Gerencie suas configuracoes de conta e preferencias.
          </p>
        </div>

        <div className="grid gap-6 lg:grid-cols-[220px_1fr]">
          <nav className="space-y-1">
            <Link
              href="/settings"
              className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-neutral-600 hover:bg-neutral-100 hover:text-foreground transition-colors"
            >
              <LayoutGrid className="h-4 w-4" />
              Perfil Financeiro
            </Link>
            <Link
              href="/settings/matching"
              className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-neutral-600 hover:bg-neutral-100 hover:text-foreground transition-colors"
            >
              <Target className="h-4 w-4" />
              Matching do Radar
              <ChevronRight className="ml-auto h-4 w-4 text-muted-foreground" />
            </Link>
          </nav>

          <main className="min-w-0">{children}</main>
        </div>
      </div>
    </div>
  );
}
