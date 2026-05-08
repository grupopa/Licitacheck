import Link from "next/link";
import { Menu, Moon, PanelLeftClose, PanelLeftOpen, Sun } from "lucide-react";

import { NotificationsBellButton } from "@/components/layout/notifications-bell-button";
import { UserAccountMenu } from "@/components/layout/user-account-menu";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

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
  const hasPageHeading = Boolean(pageTitle || pageEyebrow || pageDescription);

  const today = new Date().toLocaleDateString("pt-BR", {
    weekday: "short",
    day: "2-digit",
    month: "short",
    year: "numeric"
  });

  return (
    <header className="sticky top-0 z-20 border-b border-[#E5E7EB] bg-white/95 backdrop-blur-sm print:hidden dark:border-border dark:bg-card/95">
      <div
        className={cn(
          "flex min-h-[64px] items-center gap-3 px-4 lg:px-6",
          "justify-between"
        )}
      >
        {/* Left: sidebar toggle + page title */}
        <div className="flex min-w-0 items-center gap-3">
          {/* Mobile menu toggle */}
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="shrink-0 text-[#64748B] hover:bg-[#F6F9FC] hover:text-[#0A2540] lg:hidden"
            onClick={onToggleMobileMenu}
            title={mobileMenuOpen ? "Fechar menu" : "Abrir menu"}
          >
            <Menu className="h-5 w-5" />
          </Button>

          {/* Desktop sidebar toggle */}
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="hidden shrink-0 text-[#64748B] hover:bg-[#F6F9FC] hover:text-[#0A2540] lg:inline-flex"
            onClick={onToggleSidebar}
            title={sidebarCollapsed ? "Mostrar menu lateral" : "Ocultar menu lateral"}
          >
            {sidebarCollapsed ? (
              <PanelLeftOpen className="h-5 w-5" />
            ) : (
              <PanelLeftClose className="h-5 w-5" />
            )}
          </Button>

          {hasPageHeading && (
            <div className="min-w-0">
              {pageEyebrow && (
                <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#64748B]">
                  {pageEyebrow}
                </p>
              )}
              <h1 className="truncate text-lg font-semibold text-[#0A2540] dark:text-foreground">
                {pageTitle ?? "Workspace"}
              </h1>
            </div>
          )}
        </div>

        {/* Right: date, notifications, avatar */}
        <div className="flex shrink-0 items-center gap-2">
          {/* Date */}
          <div className="hidden items-center gap-2 rounded-lg border border-[#E5E7EB] bg-[#F6F9FC] px-3 py-1.5 text-sm text-[#64748B] sm:flex dark:border-border dark:bg-muted">
            <span className="capitalize">{today}</span>
          </div>

          {/* Theme toggle */}
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="hidden shrink-0 text-[#64748B] hover:bg-[#F6F9FC] hover:text-[#0A2540] sm:inline-flex dark:hover:bg-muted dark:hover:text-foreground"
            onClick={onToggleTheme}
            title={theme === "dark" ? "Mudar para tema claro" : "Mudar para tema escuro"}
          >
            {theme === "dark" ? (
              <Sun className="h-4 w-4" />
            ) : (
              <Moon className="h-4 w-4" />
            )}
          </Button>

          {/* Notifications */}
          <NotificationsBellButton theme={theme} />

          {/* User avatar */}
          <UserAccountMenu userName={userName} isAdmin={isAdmin} theme={theme} />
        </div>
      </div>
    </header>
  );
}
