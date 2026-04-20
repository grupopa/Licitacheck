import Link from "next/link";
import { Plus, ArrowRight, Moon, ShieldCheck, Sun } from "lucide-react";

import { NotificationsBellButton } from "@/components/layout/notifications-bell-button";
import { UserAccountMenu } from "@/components/layout/user-account-menu";
import { Button } from "@/components/ui/button";
import { getPlanKeyLabel } from "@/lib/constants";
import { cn } from "@/lib/utils";
import {
  canAccessWorkspaceModule,
  getWorkspaceModuleRequirement
} from "@/lib/tool-suite-access";

export function AppHeader({
  userName,
  planKey,
  isAdmin,
  pageTitle,
  pageEyebrow,
  pageDescription,
  theme,
  onToggleTheme
}: {
  userName: string;
  planKey: "FREE_TRIAL" | "STARTER" | "PRO" | "ENTERPRISE";
  isAdmin: boolean;
  pageTitle?: string;
  pageEyebrow?: string;
  pageDescription?: string;
  theme: "light" | "dark";
  onToggleTheme: () => void;
}) {
  const planLabel = getPlanKeyLabel(planKey);
  const canAccessCompetitor = canAccessWorkspaceModule(planKey, "COMPETITOR_ANALYSIS");
  const competitorRequirement = getWorkspaceModuleRequirement(planKey, "COMPETITOR_ANALYSIS");
  const isEssentialView = !competitorRequirement.allowed;
  const isDark = theme === "dark";
  const hasPageHeading = Boolean(pageTitle || pageEyebrow || pageDescription);

  return (
    <header
      className={cn(
        "sticky top-0 z-20 border-b backdrop-blur-sm print:hidden",
        isDark ? "border-[#1E2A44] bg-[#0A1324]/95" : "border-[#E5E7EB] bg-white/95"
      )}
    >
      <div
        className={cn(
          "flex min-h-[74px] flex-col gap-3 px-4 py-3 lg:flex-row lg:items-center lg:px-6",
          hasPageHeading ? "lg:justify-between" : "lg:justify-end"
        )}
      >
        {hasPageHeading ? (
          <div className="min-w-0">
            <p className={cn("text-[11px] font-semibold uppercase tracking-[0.2em]", isDark ? "text-[#94A3B8]" : "text-[#9CA3AF]")}>
              {pageEyebrow ?? "Operacao"}
            </p>
            <h1 className={cn("text-xl font-semibold", isDark ? "text-[#E2E8F0]" : "text-[#0B0F1A]")}>{pageTitle ?? "Workspace"}</h1>
            {pageDescription ? (
              <p className={cn("mt-1 text-sm leading-6", isDark ? "text-[#94A3B8]" : "text-[#475467]")}>{pageDescription}</p>
            ) : null}
          </div>
        ) : null}

        <div className="flex flex-wrap items-center gap-2">
          <div
            className={cn(
              "inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold",
              isDark
                ? "border-[#2B3A55] bg-[#0F172A] text-[#CBD5E1]"
                : "border-[#E5E7EB] bg-white text-[#334155]"
            )}
          >
            <span>{`Plano ${planLabel}`}</span>
            <span
              className={cn(
                "rounded-full px-2 py-0.5 text-[10px] uppercase tracking-[0.12em]",
                isEssentialView
                  ? isDark
                    ? "bg-[#7C2D12] text-[#FED7AA]"
                    : "bg-[#FFEDD5] text-[#9A3412]"
                  : isDark
                    ? "bg-[#14532D] text-[#BBF7D0]"
                    : "bg-[#DCFCE7] text-[#166534]"
              )}
            >
              {isEssentialView ? "Essencial" : "Completo"}
            </span>
          </div>

          {isEssentialView ? (
            <Button
              asChild
              size="sm"
              className={cn(
                "gap-2",
                isDark
                  ? "bg-[#2563EB] text-white hover:bg-[#1D4ED8]"
                  : "bg-[#2563EB] text-white hover:bg-[#1D4ED8]"
              )}
            >
              <Link href="/pricing">Fazer upgrade</Link>
            </Button>
          ) : null}

          <Button
            type="button"
            size="sm"
            variant="outline"
            className={cn(
              "gap-2",
              isDark
                ? "border-[#2B3A55] bg-[#0F172A] text-[#E2E8F0] hover:bg-[#111C31]"
                : "border-[#E5E7EB]"
            )}
            onClick={onToggleTheme}
          >
            {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            {isDark ? "Tema claro" : "Tema escuro"}
          </Button>

          <Button
            asChild
            size="sm"
            variant="outline"
            className={cn("gap-2", isDark ? "border-[#2B3A55] bg-[#0F172A] text-[#E2E8F0] hover:bg-[#111C31]" : "border-[#E5E7EB]")}
          >
            <Link href="/opportunities/new">
              <Plus className="h-4 w-4" />
              Nova licitacao
            </Link>
          </Button>

          {canAccessCompetitor ? (
            <Button
              asChild
              size="sm"
              variant="outline"
              className={cn("gap-2", isDark ? "border-[#2B3A55] bg-[#0F172A] text-[#E2E8F0] hover:bg-[#111C31]" : "border-[#E5E7EB]")}
            >
              <Link href="/analyses/new">
                <ArrowRight className="h-4 w-4" />
                Novo concorrente
              </Link>
            </Button>
          ) : null}

          {isAdmin ? (
            <Button
              asChild
              size="sm"
              variant="outline"
              className={cn("gap-2", isDark ? "border-[#2B3A55] bg-[#0F172A] text-[#E2E8F0] hover:bg-[#111C31]" : "border-[#E5E7EB]")}
            >
              <Link href="/admin">
                <ShieldCheck className="h-4 w-4" />
                Admin
              </Link>
            </Button>
          ) : null}

          <NotificationsBellButton theme={theme} />
          <UserAccountMenu userName={userName} isAdmin={isAdmin} theme={theme} />
        </div>
      </div>
    </header>
  );
}
