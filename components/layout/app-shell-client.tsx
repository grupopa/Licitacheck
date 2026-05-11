"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";

import { AppHeader } from "@/components/layout/app-header";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { AiLabContextProvider } from "@/contexts/ai-lab-context";
import type { AdminPermissionKey } from "@/lib/admin-permissions";
import type { InternalContentPayload } from "@/server/admin/internal-content-service";

const AdminControlShell = dynamic(
  () => import("@/components/admin/admin-control-shell").then((mod) => mod.AdminControlShell),
  { ssr: false, loading: () => <div className="min-h-screen bg-[#F8FAFC]" /> }
);
const NotificationPopupHost = dynamic(
  () => import("@/components/layout/notification-popup-host").then((mod) => mod.NotificationPopupHost),
  { ssr: false }
);
const WorkspaceVisualEditor = dynamic(
  () => import("@/components/layout/workspace-visual-editor").then((mod) => mod.WorkspaceVisualEditor),
  { ssr: false }
);
const GlobalAiLabHost = dynamic(
  () => import("@/components/ai-lab/global-ai-lab-host").then((mod) => mod.GlobalAiLabHost),
  { ssr: false }
);

const PUBLIC_PATHS = new Set([
  "/",
  "/login",
  "/register",
  "/pricing",
  "/contato",
  "/termos",
  "/termos-de-uso",
  "/privacidade",
  "/politica-de-privacidade",
  "/admin-login"
]);
const WORKSPACE_THEME_STORAGE_KEY = "licitacheck:workspace-theme";
const WORKSPACE_SIDEBAR_STORAGE_KEY = "licitacheck:workspace-sidebar-collapsed";

type WorkspaceTheme = "light" | "dark";

function isPublicPath(pathname: string) {
  return PUBLIC_PATHS.has(pathname);
}

type PageHeaderMeta = {
  title?: string;
  eyebrow?: string;
  description?: string;
};

function resolvePageHeader(pathname: string): PageHeaderMeta {
  if (pathname === "/home") return { title: "Início" };
  if (pathname === "/dashboard") return { title: "Início" };
  if (pathname === "/radar") {
    return { title: "Radar de Oportunidades" };
  }
  if (pathname.startsWith("/radar/detalhe")) return { title: "Detalhe da licitação" };
  if (pathname === "/mapa") return { title: "Mapa de licitações" };
  if (pathname === "/monitoring") return { title: "Monitoramento" };
  if (pathname === "/analyses") return { title: "Inteligência" };
  if (pathname === "/analyses/new") return { title: "Concorrentes" };
  if (pathname.startsWith("/analyses/")) return { title: "Análise de concorrente" };
  if (pathname === "/opportunities/new") return { title: "Analisar edital" };
  if (pathname === "/opportunities/bidding" || pathname.startsWith("/opportunities/bidding/")) {
    return { title: "Lances automáticos" };
  }
  if (pathname === "/opportunities") return { title: "Minhas Licitações" };
  if (pathname.startsWith("/opportunities/")) return { title: "Análise da licitação" };
  if (pathname === "/ferramentas/propostas" || pathname.startsWith("/ferramentas/propostas/")) {
    return { title: "Propostas" };
  }
  if (pathname === "/ferramentas/habilitacao" || pathname.startsWith("/ferramentas/habilitacao/")) {
    return { title: "Habilitação" };
  }
  if (pathname === "/ferramentas" || pathname.startsWith("/ferramentas/")) {
    return { title: "Ferramentas" };
  }
  if (pathname === "/reports") return { title: "Relatórios" };
  if (pathname === "/notifications") return { title: "Notificações" };
  if (pathname === "/account") return { title: "Configurações" };
  if (pathname === "/admin") return { title: "Admin" };
  if (pathname.startsWith("/admin/")) return { title: "Admin" };
  return { title: "Workspace" };
}

export function AppShellClient({
  children,
  user,
  internalContent,
  appClientUrl
}: {
  children: React.ReactNode;
  user: {
    id: string;
    email: string;
    name: string;
    planName: string;
    planKey: "FREE_TRIAL" | "STARTER" | "PRO" | "ENTERPRISE";
    isAdmin: boolean;
    adminPermissions?: AdminPermissionKey[];
    isSuperAdmin?: boolean;
  } | null;
  internalContent: InternalContentPayload;
  appClientUrl: string;
}) {
  const pathname = usePathname();
  const pageHeader = resolvePageHeader(pathname);
  const [theme, setTheme] = useState<WorkspaceTheme>(() => {
    if (typeof window === "undefined") return "light";
    const persisted = window.localStorage.getItem(WORKSPACE_THEME_STORAGE_KEY);
    return persisted === "dark" ? "dark" : "light";
  });
  const [sidebarCollapsed, setSidebarCollapsed] = useState(
    () =>
      typeof window !== "undefined" &&
      window.localStorage.getItem(WORKSPACE_SIDEBAR_STORAGE_KEY) === "true"
  );
  const [isMobileViewport, setIsMobileViewport] = useState(false);
  const [isCompactDesktopViewport, setIsCompactDesktopViewport] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const isPublic = !user || isPublicPath(pathname);
  const isAdminRoute = pathname === "/admin" || pathname.startsWith("/admin/");
  const isDark = theme === "dark";

  useEffect(() => {
    if (isPublic) {
      return;
    }

    const mobileMedia = window.matchMedia("(max-width: 1023px)");
    const compactDesktopMedia = window.matchMedia("(min-width: 1024px) and (max-width: 1365px)");
    const syncViewport = () => {
      const nextIsMobile = mobileMedia.matches;
      setIsMobileViewport(nextIsMobile);
      setIsCompactDesktopViewport(compactDesktopMedia.matches);

      if (nextIsMobile) {
        setSidebarCollapsed(false);
      } else {
        setMobileMenuOpen(false);
      }
    };

    syncViewport();

    if (typeof mobileMedia.addEventListener === "function") {
      mobileMedia.addEventListener("change", syncViewport);
      compactDesktopMedia.addEventListener("change", syncViewport);
      return () => {
        mobileMedia.removeEventListener("change", syncViewport);
        compactDesktopMedia.removeEventListener("change", syncViewport);
      };
    }

    mobileMedia.addListener(syncViewport);
    compactDesktopMedia.addListener(syncViewport);
    return () => {
      mobileMedia.removeListener(syncViewport);
      compactDesktopMedia.removeListener(syncViewport);
    };
  }, [isPublic]);

  useEffect(() => {
    if (isPublic) {
      return;
    }

    window.localStorage.setItem(WORKSPACE_THEME_STORAGE_KEY, theme);
  }, [isPublic, theme]);

  useEffect(() => {
    if (isPublic) {
      return;
    }

    window.localStorage.setItem(
      WORKSPACE_SIDEBAR_STORAGE_KEY,
      sidebarCollapsed ? "true" : "false"
    );
  }, [isPublic, sidebarCollapsed]);

  useEffect(() => {
    const root = window.document.documentElement;

    if (isPublic) {
      root.classList.remove("dark");
      return;
    }

    root.classList.toggle("dark", isDark);
  }, [isDark, isPublic]);

  useEffect(() => {
    const closeMenu = window.setTimeout(() => setMobileMenuOpen(false), 0);
    return () => window.clearTimeout(closeMenu);
  }, [pathname]);

  if (isPublic) {
    return <div className="min-h-screen bg-white">{children}</div>;
  }

  if (user.isAdmin && isAdminRoute) {
    return (
      <AdminControlShell
        user={{
          id: user.id,
          name: user.name,
          email: user.email,
          permissions: user.adminPermissions ?? [],
          isSuperAdmin: Boolean(user.isSuperAdmin)
        }}
        appClientUrl={appClientUrl}
      >
        {children}
      </AdminControlShell>
    );
  }

  const effectiveSidebarCollapsed =
    !isMobileViewport && (sidebarCollapsed || isCompactDesktopViewport);

  return (
    <AiLabContextProvider>
    <div className="min-h-screen bg-background text-foreground">
      <div className="flex min-h-screen">
        <AppSidebar
          isAdmin={user.isAdmin}
          userName={user.name}
          planName={user.planName}
          planKey={user.planKey}
          theme={theme}
          copy={internalContent.sidebar}
          collapsed={effectiveSidebarCollapsed}
          mobileOpen={mobileMenuOpen}
          onCloseMobile={() => setMobileMenuOpen(false)}
        />
        <div className="flex min-w-0 flex-1 flex-col">
          <AppHeader
            userName={user.name}
            planKey={user.planKey}
            isAdmin={user.isAdmin}
            pageTitle={pageHeader.title}
            pageEyebrow={pageHeader.eyebrow}
            pageDescription={pageHeader.description}
            theme={theme}
            onToggleTheme={() => {
              setTheme((currentTheme) => (currentTheme === "dark" ? "light" : "dark"));
            }}
            sidebarCollapsed={effectiveSidebarCollapsed}
            onToggleSidebar={() => {
              setSidebarCollapsed((current) => !current);
            }}
            isMobileViewport={isMobileViewport}
            mobileMenuOpen={mobileMenuOpen}
            onToggleMobileMenu={() => {
              setMobileMenuOpen((current) => !current);
            }}
          />
          <main className="flex-1 overflow-x-hidden bg-[#F6F9FC] print:p-0 dark:bg-background">
            {children}
          </main>
          <NotificationPopupHost />
          <GlobalAiLabHost />
          <WorkspaceVisualEditor enabled={user.isAdmin && !isAdminRoute} />
        </div>
      </div>
    </div>
    </AiLabContextProvider>
  );
}
