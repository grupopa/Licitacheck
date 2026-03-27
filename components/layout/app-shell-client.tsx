"use client";

import { usePathname } from "next/navigation";

import { AppHeader } from "@/components/layout/app-header";
import { AppSidebar } from "@/components/layout/app-sidebar";

const PUBLIC_PATHS = new Set(["/", "/login", "/register", "/pricing", "/termos", "/privacidade"]);

function isPublicPath(pathname: string) {
  return PUBLIC_PATHS.has(pathname);
}

function resolvePageTitle(pathname: string) {
  if (pathname === "/dashboard") return "Dashboard";
  if (pathname === "/radar") return "Licitacoes";
  if (pathname.startsWith("/radar/detalhe")) return "Detalhe da licitacao";
  if (pathname === "/mapa") return "Mapa de licitacoes";
  if (pathname === "/analyses") return "Analises";
  if (pathname === "/analyses/new") return "Concorrentes";
  if (pathname.startsWith("/analyses/")) return "Analise de concorrente";
  if (pathname === "/opportunities/new") return "Nova oportunidade";
  if (pathname === "/opportunities") return "Pipeline";
  if (pathname.startsWith("/opportunities/")) return "Analise de oportunidade";
  if (pathname === "/reports") return "Relatorios";
  if (pathname === "/notifications") return "Notificacoes";
  if (pathname === "/account") return "Configuracoes";
  if (pathname === "/admin") return "Admin";
  if (pathname.startsWith("/admin/")) return "Admin";
  return "Workspace";
}

export function AppShellClient({
  children,
  user
}: {
  children: React.ReactNode;
  user: {
    name: string;
    planName: string;
    planKey: "FREE_TRIAL" | "STARTER" | "PRO" | "ENTERPRISE";
    isAdmin: boolean;
  } | null;
}) {
  const pathname = usePathname();
  const pageTitle = resolvePageTitle(pathname);

  if (!user || isPublicPath(pathname)) {
    return <div className="min-h-screen bg-white">{children}</div>;
  }

  return (
    <div className="min-h-screen bg-[#F5F7FA] text-[#0B0F1A]">
      <div className="flex min-h-screen">
        <AppSidebar isAdmin={user.isAdmin} planName={user.planName} planKey={user.planKey} />
        <div className="flex min-w-0 flex-1 flex-col">
          <AppHeader
            userName={user.name}
            planKey={user.planKey}
            isAdmin={user.isAdmin}
            pageTitle={pageTitle}
          />
          <main className="flex-1 overflow-x-hidden print:p-0">{children}</main>
        </div>
      </div>
    </div>
  );
}
