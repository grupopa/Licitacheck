import Link from "next/link";
import {
  ArrowRight,
  ChevronRight,
  Compass,
  ShieldCheck
} from "lucide-react";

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

function getShortName(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .join(" ");
}

export function AppHeader({
  userName,
  planName,
  isAdmin
}: {
  userName: string;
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
          Consolide diligência de concorrentes, leitura de edital e preparação documental em um
          fluxo mais objetivo.
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-end gap-3">
        <Button
          asChild
          variant="outline"
          className="h-12 rounded-[20px] px-4 shadow-none"
        >
          <Link href="/account" className="min-w-0 gap-3">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">
              {getInitials(userName)}
            </span>
            <span className="min-w-0 text-left leading-none">
              <span className="text-[10px] font-semibold uppercase tracking-[0.22em] text-muted-foreground">
                Bem-vindo
              </span>
              <span className="mt-1 flex items-center gap-2">
                <span className="max-w-[120px] truncate text-sm font-semibold text-slate-900">
                  {getShortName(userName)}
                </span>
                <span className="rounded-full bg-secondary px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-700">
                  {planName}
                </span>
              </span>
            </span>
            <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
          </Link>
        </Button>

        <div className="flex flex-wrap items-center gap-3">
          {isAdmin ? (
            <Button asChild variant="outline" size="sm">
              <Link href="/admin" className="gap-2">
                Admin
                <ShieldCheck className="h-4 w-4" />
              </Link>
            </Button>
          ) : null}

          <Button asChild variant="outline" size="sm">
            <Link href="/radar" className="gap-2">
              Radar
              <Compass className="h-4 w-4" />
            </Link>
          </Button>

          <Button asChild size="sm">
            <Link href="/analyses/new" className="gap-2">
              Concorrente
              <ArrowRight className="h-4 w-4" />
            </Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/opportunities/new" className="gap-2">
              Oportunidade
              <ArrowRight className="h-4 w-4" />
            </Link>
          </Button>
          <LogoutButton />
        </div>
      </div>
    </header>
  );
}
