import Link from "next/link";
import { ArrowRight, ChevronRight, Compass, ShieldCheck } from "lucide-react";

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
  planKey,
  isAdmin
}: {
  userName: string;
  planName: string;
  planKey: "FREE_TRIAL" | "STARTER" | "PRO" | "ENTERPRISE";
  isAdmin: boolean;
}) {
  const actionButtonClass =
    "h-10 border-slate-200 bg-white text-slate-900 shadow-none hover:border-primary hover:bg-primary hover:text-primary-foreground";
  const canAccessCompetitor = planKey !== "FREE_TRIAL";

  return (
    <header className="surface-strong sticky top-4 z-20 flex flex-wrap items-center justify-between gap-3 px-4 py-3 print:hidden lg:px-5">
      <div className="min-w-0">
        <h1 className="truncate text-xl font-semibold md:text-2xl">
          Central de análise de licitações
        </h1>
      </div>

      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button asChild variant="outline" className="h-10 rounded-[16px] px-3 shadow-none">
          <Link href="/account" className="min-w-0 gap-2.5">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary text-[11px] font-semibold text-primary-foreground">
              {getInitials(userName)}
            </span>
            <span className="min-w-0 text-left leading-none">
              <span className="text-[10px] font-semibold uppercase tracking-[0.22em] text-muted-foreground">
                Bem-vindo
              </span>
              <span className="mt-1 flex items-center gap-1.5">
                <span className="max-w-[110px] truncate text-sm font-semibold text-slate-900">
                  {getShortName(userName)}
                </span>
                <span className="rounded-full bg-secondary px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.18em] text-slate-700">
                  {planName}
                </span>
              </span>
            </span>
            <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
          </Link>
        </Button>

        {isAdmin ? (
          <Button asChild variant="outline" size="sm" className={actionButtonClass}>
            <Link href="/admin" className="gap-2">
              Admin
              <ShieldCheck className="h-4 w-4" />
            </Link>
          </Button>
        ) : null}

        <Button asChild variant="outline" size="sm" className={actionButtonClass}>
          <Link href="/radar" className="gap-2">
            Radar
            <Compass className="h-4 w-4" />
          </Link>
        </Button>

        {canAccessCompetitor ? (
          <Button asChild variant="outline" size="sm" className={actionButtonClass}>
            <Link href="/analyses/new" className="gap-2">
              Concorrente
              <ArrowRight className="h-4 w-4" />
            </Link>
          </Button>
        ) : null}

        <Button asChild variant="outline" className={actionButtonClass}>
          <Link href="/opportunities/new" className="gap-2">
            Oportunidade
            <ArrowRight className="h-4 w-4" />
          </Link>
        </Button>

        <LogoutButton className={actionButtonClass} />
      </div>
    </header>
  );
}
