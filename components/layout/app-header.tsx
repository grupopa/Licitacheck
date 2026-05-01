import Link from "next/link";
import { ArrowRight, Menu, Moon, PanelLeftClose, PanelLeftOpen, Plus, ShieldCheck, Sun } from "lucide-react";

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
  onToggleTheme,
  sidebarCollapsed,
  onToggleSidebar,
  isMobileViewport,
  mobileMenuOpen,
  onToggleMobileMenu
}: {
  userName: string;
  planKey: "FREE_TRIAL" | "STARTER" | "PRO" | "ENTERPRISE";
  isAdmin: boolean;
  pageTitle?: string;
  pageEyebrow?: string;
  pageDescription?: string;
  theme: "light" | "dark";
  onToggleTheme: () => void;
  sidebarCollapsed: boolean;
  onToggleSidebar: () => void;
  isMobileViewport: boolean;
  mobileMenuOpen: boolean;
  onToggleMobileMenu: () => void;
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
        "sticky top-0 z-30 border-b print:hidden",
        "border-border/80 bg-card shadow-[0_12px_32px_-28px_rgba(2,6,23,0.85)]"
      )}
    >
      <div
        className={cn(
          "flex min-h-[74px] w-full min-w-0 flex-col gap-3 px-4 py-3 lg:flex-row lg:items-center lg:px-6",
          hasPageHeading ? "lg:justify-between" : "lg:justify-end"
        )}
      >
        {hasPageHeading ? (
          <div className="min-w-0 max-sm:w-full">
            <p className="panel-label">
            {pageEyebrow ?? "Operação"}
            </p>
            <h1 className="break-words text-xl font-semibold text-foreground">{pageTitle ?? "Workspace"}</h1>
            {pageDescription ? (
              <p className="mt-1 text-sm leading-6 text-muted-foreground">{pageDescription}</p>
            ) : null}
          </div>
        ) : null}

        <div className="flex w-full min-w-0 flex-wrap items-center gap-2 lg:w-auto lg:justify-end">
          <Button
            type="button"
            size="icon"
            variant="outline"
            className="shrink-0 border-border/80 lg:hidden"
            onClick={onToggleMobileMenu}
            title={mobileMenuOpen ? "Fechar menu" : "Abrir menu"}
          >
            <Menu className="h-4 w-4" />
          </Button>

          <Button
            type="button"
            size="icon"
            variant="outline"
            className="hidden shrink-0 border-border/80 lg:inline-flex"
            onClick={onToggleSidebar}
            title={sidebarCollapsed ? "Mostrar menu lateral" : "Ocultar menu lateral"}
          >
            {sidebarCollapsed ? (
              <PanelLeftOpen className="h-4 w-4" />
            ) : (
              <PanelLeftClose className="h-4 w-4" />
            )}
          </Button>

          <div
            className={cn(
              "inline-flex min-w-0 flex-1 items-center justify-center gap-2 rounded-full border border-border/80 bg-card px-3 py-1.5 text-xs font-semibold text-foreground sm:flex-none"
            )}
          >
            <span className="truncate">{`Plano ${planLabel}`}</span>
            <span
              className={cn(
                "shrink-0 rounded-full px-2 py-0.5 text-[10px] uppercase tracking-[0.12em]",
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
                "hidden gap-2 lg:inline-flex",
                "bg-primary text-primary-foreground hover:bg-primary/95"
              )}
            >
              <Link href="/pricing">Fazer upgrade</Link>
            </Button>
          ) : null}

          <Button
            type="button"
            size="icon"
            variant="outline"
            className={cn(
              "shrink-0 gap-2 sm:h-9 sm:w-auto sm:px-3.5",
              "border-border/80"
            )}
            onClick={onToggleTheme}
            title={isDark ? "Mudar para tema claro" : "Mudar para tema escuro"}
          >
            {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            <span className="hidden sm:inline">{isDark ? "Tema claro" : "Tema escuro"}</span>
          </Button>

          <Button
            asChild
            size="sm"
            variant="outline"
            className="gap-2 border-border/80 max-sm:hidden"
          >
            <Link href="/opportunities/new">
              <Plus className="h-4 w-4" />
              Nova licitação
            </Link>
          </Button>

          {canAccessCompetitor ? (
            <Button
              asChild
              size="sm"
              variant="outline"
              className="gap-2 border-border/80 max-sm:hidden"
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
              className="gap-2 border-border/80 max-sm:hidden"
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
