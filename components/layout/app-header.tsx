import Link from "next/link";
import { ArrowRight, ShieldCheck } from "lucide-react";

import { LogoutButton } from "@/components/auth/logout-button";
import { Button } from "@/components/ui/button";

function getInitials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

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
    <header className="surface-strong sticky top-5 z-20 grid gap-5 px-6 py-6 print:hidden xl:grid-cols-[minmax(0,1fr)_auto] xl:items-start">
      <div className="min-w-0">
        <p className="panel-label">Operação</p>
        <h1 className="mt-2 text-2xl font-semibold md:text-[30px]">
          Central de análise de licitações
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
          Consolide verificações por CNPJ, revisão documental e sinais de conformidade em um fluxo
          mais objetivo.
        </p>
      </div>

      <div className="grid gap-3 xl:min-w-[420px] xl:justify-items-end">
        <div className="flex w-full flex-col gap-3 sm:flex-row sm:items-center sm:justify-end">
          {isAdmin ? (
            <Button asChild variant="outline" size="sm">
              <Link href="/admin" className="gap-2">
                Admin
                <ShieldCheck className="h-4 w-4" />
              </Link>
            </Button>
          ) : null}
          <Button asChild>
            <Link href="/analyses/new" className="gap-2">
              Nova análise
              <ArrowRight className="h-4 w-4" />
            </Link>
          </Button>
          <LogoutButton />
        </div>

        <div className="flex w-full items-center gap-4 rounded-[24px] border border-border/80 bg-slate-50/90 px-4 py-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.8)] sm:max-w-[420px]">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground">
            {getInitials(userName)}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-white px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                {planName}
              </span>
            </div>
            <p className="mt-2 truncate text-sm font-semibold text-slate-900">{userName}</p>
            <p className="truncate text-xs text-muted-foreground">{userEmail}</p>
          </div>
        </div>
      </div>
    </header>
  );
}
