import Link from "next/link";
import { Plus, ArrowRight, ShieldCheck } from "lucide-react";

import { NotificationsBellButton } from "@/components/layout/notifications-bell-button";
import { UserAccountMenu } from "@/components/layout/user-account-menu";
import { Button } from "@/components/ui/button";

export function AppHeader({
  userName,
  planKey,
  isAdmin,
  pageTitle,
  pageEyebrow,
  pageDescription
}: {
  userName: string;
  planKey: "FREE_TRIAL" | "STARTER" | "PRO" | "ENTERPRISE";
  isAdmin: boolean;
  pageTitle?: string;
  pageEyebrow?: string;
  pageDescription?: string;
}) {
  const canAccessCompetitor = planKey !== "FREE_TRIAL";

  return (
    <header className="sticky top-0 z-20 border-b border-[#E5E7EB] bg-white/95 backdrop-blur-sm print:hidden">
      <div className="flex min-h-[74px] flex-col gap-3 px-4 py-3 lg:flex-row lg:items-center lg:justify-between lg:px-6">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#9CA3AF]">
            {pageEyebrow ?? "Operacao"}
          </p>
          <h1 className="text-xl font-semibold text-[#0B0F1A]">{pageTitle ?? "Workspace"}</h1>
          {pageDescription ? (
            <p className="mt-1 text-sm leading-6 text-[#475467]">{pageDescription}</p>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button asChild size="sm" variant="outline" className="gap-2 border-[#E5E7EB]">
            <Link href="/opportunities/new">
              <Plus className="h-4 w-4" />
              Nova oportunidade
            </Link>
          </Button>

          {canAccessCompetitor ? (
            <Button asChild size="sm" variant="outline" className="gap-2 border-[#E5E7EB]">
              <Link href="/analyses/new">
                <ArrowRight className="h-4 w-4" />
                Novo concorrente
              </Link>
            </Button>
          ) : null}

          {isAdmin ? (
            <Button asChild size="sm" variant="outline" className="gap-2 border-[#E5E7EB]">
              <Link href="/admin">
                <ShieldCheck className="h-4 w-4" />
                Admin
              </Link>
            </Button>
          ) : null}

          <NotificationsBellButton />
          <UserAccountMenu userName={userName} isAdmin={isAdmin} />
        </div>
      </div>
    </header>
  );
}
