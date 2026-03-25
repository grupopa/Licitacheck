"use client";

import { usePathname } from "next/navigation";

import { AppHeader } from "@/components/layout/app-header";
import { AppSidebar } from "@/components/layout/app-sidebar";

const PUBLIC_PATHS = new Set(["/", "/login", "/register", "/pricing"]);

function isPublicPath(pathname: string) {
  return PUBLIC_PATHS.has(pathname);
}

function resolvePageTitle(pathname: string) {
  if (pathname === "/dashboard") return "Dashboard";
  if (pathname === "/radar") return "Radar";
  if (pathname.startsWith("/radar/detalhe")) return "Detalhe do edital";
  if (pathname === "/analyses/new") return "Nova análise de concorrente";
  if (pathname === "/opportunities/new") return "Nova oportunidade";
  if (pathname === "/opportunities") return "Oportunidades";
  if (pathname === "/reports") return "Relatórios";
  if (pathname === "/notifications") return "Notificações";
  if (pathname === "/account") return "Configurações";
  if (pathname === "/admin") return "Admin";
  if (pathname.startsWith("/admin/")) return "Admin";
  if (pathname.startsWith("/analyses/")) return "Análise de concorrente";
  if (pathname.startsWith("/opportunities/")) return "Análise de oportunidade";
  return undefined;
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
    <div className="flex min-h-screen bg-white">
      <AppSidebar isAdmin={user.isAdmin} planName={user.planName} planKey={user.planKey} />
      <div className="flex min-w-0 flex-1 flex-col">
        <AppHeader
          userName={user.name}
          planKey={user.planKey}
          isAdmin={user.isAdmin}
          pageTitle={pageTitle}
        />
        <main className="flex-1 print:p-0">
          {children}
        </main>
      </div>
    </div>
  );
}
