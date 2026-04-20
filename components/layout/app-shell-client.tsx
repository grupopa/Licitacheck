"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";

import { AppHeader } from "@/components/layout/app-header";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { WorkspaceVisualEditor } from "@/components/layout/workspace-visual-editor";
import { AdminControlShell } from "@/components/admin/admin-control-shell";
import type { AdminPermissionKey } from "@/lib/admin-permissions";
import type { InternalContentPayload } from "@/server/admin/internal-content-service";

const PUBLIC_PATHS = new Set(["/", "/login", "/register", "/pricing", "/termos", "/privacidade", "/admin-login"]);
const WORKSPACE_THEME_STORAGE_KEY = "licitacheck:workspace-theme";

type WorkspaceTheme = "light" | "dark";

function isPublicPath(pathname: string) {
  return PUBLIC_PATHS.has(pathname);
}

type PageHeaderMeta = {
  title: string;
  eyebrow?: string;
  description?: string;
};

function resolvePageHeader(pathname: string): PageHeaderMeta {
  if (pathname === "/dashboard") return { title: "Dashboard" };
  if (pathname === "/radar") {
    return {
      eyebrow: "Radar de licitacoes",
      title: "Radar de licitacoes",
      description:
        "Filtre por estado, cidade, modalidade e palavra-chave para priorizar licitacoes com rapidez."
    };
  }
  if (pathname.startsWith("/radar/detalhe")) return { title: "Detalhe da licitacao" };
  if (pathname === "/mapa") return { title: "Mapa de licitacoes" };
  if (pathname === "/monitoring") return { title: "Monitoramento hibrido" };
  if (pathname === "/analyses") return { title: "Analises" };
  if (pathname === "/analyses/new") return { title: "Concorrentes" };
  if (pathname.startsWith("/analyses/")) return { title: "Analise de concorrente" };
  if (pathname === "/opportunities/new") return { title: "Nova licitacao" };
  if (pathname === "/opportunities/bidding" || pathname.startsWith("/opportunities/bidding/")) {
    return { title: "Lances automaticos" };
  }
  if (pathname === "/opportunities") return { title: "Pipeline" };
  if (pathname.startsWith("/opportunities/")) return { title: "Analise de licitacao" };
  if (pathname === "/ferramentas/habilitacao" || pathname.startsWith("/ferramentas/habilitacao/")) {
    return { title: "Centro de habilitacao" };
  }
  if (pathname === "/ferramentas" || pathname.startsWith("/ferramentas/")) {
    return { title: "Ferramentas comerciais" };
  }
  if (pathname === "/reports") return { title: "Relatorios" };
  if (pathname === "/notifications") return { title: "Notificacoes" };
  if (pathname === "/account") return { title: "Configuracoes" };
  if (pathname === "/admin") return { title: "Admin" };
  if (pathname.startsWith("/admin/")) return { title: "Admin" };
  return { title: "Workspace" };
}

export function AppShellClient({
  children,
  user,
  internalContent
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
}) {
  const pathname = usePathname();
  const pageHeader = resolvePageHeader(pathname);
  const [theme, setTheme] = useState<WorkspaceTheme>("light");
  const isPublic = !user || isPublicPath(pathname);
  const isAdminRoute = pathname === "/admin" || pathname.startsWith("/admin/");
  const isDark = theme === "dark";

  useEffect(() => {
    if (isPublic) {
      return;
    }

    const persistedTheme = window.localStorage.getItem(WORKSPACE_THEME_STORAGE_KEY);
    if (persistedTheme === "light" || persistedTheme === "dark") {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setTheme(persistedTheme);
    }
  }, [isPublic]);

  useEffect(() => {
    if (isPublic) {
      return;
    }

    window.localStorage.setItem(WORKSPACE_THEME_STORAGE_KEY, theme);
  }, [isPublic, theme]);

  useEffect(() => {
    const root = window.document.documentElement;

    if (isPublic) {
      root.classList.remove("dark");
      return;
    }

    root.classList.toggle("dark", isDark);
  }, [isDark, isPublic]);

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
      >
        {children}
      </AdminControlShell>
    );
  }

  return (
    <div className={isDark ? "min-h-screen bg-[#060B16] text-[#E2E8F0]" : "min-h-screen bg-[#F5F7FA] text-[#0B0F1A]"}>
      <div className="flex min-h-screen">
        <AppSidebar
          isAdmin={user.isAdmin}
          planName={user.planName}
          planKey={user.planKey}
          theme={theme}
          copy={internalContent.sidebar}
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
          />
          <main className="flex-1 overflow-x-hidden print:p-0">{children}</main>
          <WorkspaceVisualEditor enabled={user.isAdmin && !isAdminRoute} />
        </div>
      </div>
    </div>
  );
}
