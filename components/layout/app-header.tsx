import Link from "next/link";
import { User, Plus, Bell } from "lucide-react";
import { LogoutButton } from "@/components/auth/logout-button";
import { NotificationsBellButton } from "@/components/layout/notifications-bell-button";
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
  planKey,
  isAdmin,
  pageTitle
}: {
  userName: string;
  planKey: "FREE_TRIAL" | "STARTER" | "PRO" | "ENTERPRISE";
  isAdmin: boolean;
  pageTitle?: string;
}) {
  const canAccessCompetitor = planKey !== "FREE_TRIAL";

  return (
    <header className="sticky top-0 z-20 border-b border-[#E5E7EB] bg-white/95 backdrop-blur-sm print:hidden">
      <div className="flex h-16 items-center justify-between gap-4 px-6">
        <div className="min-w-0 flex-1">
          {pageTitle ? (
            <h1 className="truncate text-xl font-semibold text-[#0B0F1A]">{pageTitle}</h1>
          ) : null}
        </div>

        <div className="flex items-center gap-3">
          <Button
            asChild
            size="sm"
            variant="outline"
            className="gap-2 hover:bg-[#22C55E] hover:text-white hover:border-[#22C55E]"
          >
            <Link href="/opportunities/new">
              <Plus className="h-4 w-4" />
              Nova oportunidade
            </Link>
          </Button>

          {canAccessCompetitor ? (
            <Button asChild size="sm" variant="outline" className="gap-2 hover:bg-[#22C55E] hover:text-white hover:border-[#22C55E]">
              <Link href="/analyses/new">
                <Plus className="h-4 w-4" />
                Concorrente
              </Link>
            </Button>
          ) : null}

          <NotificationsBellButton />

          <Button asChild size="sm" variant="ghost" className="gap-2">
            <Link href="/account">
              <div className="flex h-7 w-7 items-center justify-center rounded-full bg-[#EFF6FF] text-xs font-semibold text-[#2563EB]">
                {getInitials(userName)}
              </div>
              <span className="hidden xl:inline">{getShortName(userName)}</span>
            </Link>
          </Button>

          <LogoutButton className="h-9" />
        </div>
      </div>
    </header>
  );
}
