import { useEffect, useState, memo } from "react";

import { NotificationsBellButton } from "@/components/layout/notifications-bell-button";
import { UserAccountMenu } from "@/components/layout/user-account-menu";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

function MenuIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <line x1="3" y1="6" x2="21" y2="6" />
      <line x1="3" y1="12" x2="21" y2="12" />
      <line x1="3" y1="18" x2="21" y2="18" />
    </svg>
  );
}

function PanelLeftOpenIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="3" width="18" height="18" rx="2" />
      <path d="M9 3v18" />
      <path d="M14 12h4" />
      <path d="m16 10 2 2-2 2" />
    </svg>
  );
}

function PanelLeftCloseIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="3" width="18" height="18" rx="2" />
      <path d="M15 3v18" />
      <path d="M10 12H6" />
      <path d="m8 10-2 2 2 2" />
    </svg>
  );
}

export const AppHeader = memo(function AppHeader({
  userName,
  planKey,
  isAdmin,
  pageTitle,
  pageEyebrow,
  pageDescription,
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
  sidebarCollapsed: boolean;
  onToggleSidebar: () => void;
  isMobileViewport: boolean;
  mobileMenuOpen: boolean;
  onToggleMobileMenu: () => void;
}) {
  const hasPageHeading = Boolean(pageTitle || pageEyebrow || pageDescription);

  const [today, setToday] = useState("");

  useEffect(() => {
    const formattedToday = new Intl.DateTimeFormat("pt-BR", {
      weekday: "short",
      day: "2-digit",
      month: "short",
      year: "numeric",
      timeZone: "America/Sao_Paulo"
    }).format(new Date());

    setToday(formattedToday);
  }, []);

  return (
    <header className="sticky top-0 z-20 border-b border-border bg-background/95 backdrop-blur-sm print:hidden">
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
            className="shrink-0 text-muted-foreground hover:bg-muted hover:text-foreground lg:hidden"
            onClick={onToggleMobileMenu}
            title={mobileMenuOpen ? "Fechar menu" : "Abrir menu"}
          >
            <MenuIcon className="h-5 w-5" />
          </Button>

          {/* Desktop sidebar toggle */}
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="hidden shrink-0 text-muted-foreground hover:bg-muted hover:text-foreground lg:inline-flex"
            onClick={onToggleSidebar}
            title={sidebarCollapsed ? "Mostrar menu lateral" : "Ocultar menu lateral"}
          >
            {sidebarCollapsed ? (
              <PanelLeftOpenIcon className="h-5 w-5" />
            ) : (
              <PanelLeftCloseIcon className="h-5 w-5" />
            )}
          </Button>

          {hasPageHeading && (
            <div className="min-w-0">
              {pageEyebrow && (
                <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                  {pageEyebrow}
                </p>
              )}
              <h1 className="truncate text-lg font-semibold text-foreground">
                {pageTitle ?? "Workspace"}
              </h1>
              {pageDescription && (
                <p className="hidden truncate text-sm text-muted-foreground sm:block">
                  {pageDescription}
                </p>
              )}
            </div>
          )}
        </div>

        {/* Right: date, notifications, avatar */}
        <div className="flex shrink-0 items-center gap-2">
          {/* Date */}
          <div className="hidden items-center gap-2 rounded-lg border border-border bg-muted px-3 py-1.5 text-sm text-muted-foreground sm:flex">
            <span className="capitalize">{today || "Carregando data"}</span>
          </div>

          {/* Notifications */}
          <NotificationsBellButton />

          {/* User avatar */}
          <UserAccountMenu userName={userName} isAdmin={isAdmin} />
        </div>
      </div>
    </header>
  );
});
