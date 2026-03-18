import Link from "next/link";
import { ArrowRight, Bell, ShieldCheck, Search } from "lucide-react";

import { LogoutButton } from "@/components/auth/logout-button";
import { Button } from "@/components/ui/button";

export function AppHeader({
  userName,
  userEmail,
  planName,
  isAdmin
}: {
  userName: string;
  userEmail: string;
  planName: string;
  isAdmin: boolean;
}) {
  return (
    <header className="surface-strong sticky top-5 z-20 flex flex-col gap-4 px-5 py-5 print:hidden md:flex-row md:items-center md:justify-between">
      <div className="min-w-0">
        <p className="panel-label">Operação</p>
        <h1 className="mt-2 text-2xl font-semibold md:text-[30px]">
          Central de análise de licitações
        </h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">
          Consolide verificações por CNPJ, revisão documental e sinais de conformidade em um único fluxo.
        </p>
      </div>

      <div className="flex flex-col gap-3 md:min-w-[520px] md:flex-row md:items-center md:justify-end">
        <div className="flex h-12 items-center gap-3 rounded-full border border-border/80 bg-white/88 px-4 text-sm text-muted-foreground shadow-[inset_0_1px_0_rgba(255,255,255,0.75)]">
          <Search className="h-4 w-4 shrink-0" />
          <span className="truncate">Buscar caso, órgão ou edital</span>
        </div>
        <div className="rounded-full border border-border/80 bg-white/88 px-4 py-3 text-right shadow-[inset_0_1px_0_rgba(255,255,255,0.75)]">
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
            {planName}
          </p>
          <p className="mt-1 text-sm font-semibold text-slate-900">{userName}</p>
          <p className="text-xs text-muted-foreground">{userEmail}</p>
        </div>
        {isAdmin ? (
          <Button asChild variant="outline">
            <Link href="/admin" className="gap-2">
              Admin
              <ShieldCheck className="h-4 w-4" />
            </Link>
          </Button>
        ) : null}
        <Button variant="outline" size="icon" aria-label="Notificações">
          <Bell className="h-4 w-4" />
        </Button>
        <Button asChild>
          <Link href="/analyses/new" className="gap-2">
            Nova análise
            <ArrowRight className="h-4 w-4" />
          </Link>
        </Button>
        <LogoutButton />
      </div>
    </header>
  );
}
