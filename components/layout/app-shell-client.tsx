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
  if (pathname === "/radar") return "Radar de oportunidades";
  if (pathname === "/analyses/new") return "Analise de concorrente";
  if (pathname === "/opportunities/new") return "Analise de oportunidade";
  if (pathname === "/plans") return "Planos";
  if (pathname === "/reports") return "Relatorios";
  if (pathname === "/account") return "Minha conta";
  if (pathname === "/admin") return "Admin";
  if (pathname.startsWith("/admin/")) return "Admin";
  if (pathname.startsWith("/analyses/")) return "Analise de concorrente";
  if (pathname.startsWith("/opportunities/")) return "Analise de oportunidade";
  if (pathname.startsWith("/reports/")) return "Relatorios";

  const [firstSegment] = pathname.split("/").filter(Boolean);
  if (!firstSegment) return undefined;
  return firstSegment.charAt(0).toUpperCase() + firstSegment.slice(1);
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
    return <div className="subtle-grid min-h-screen">{children}</div>;
  }

  return (
    <div className="subtle-grid min-h-screen">
      <div className="flex min-h-screen w-full gap-4 px-3 py-4 print:block print:max-w-none print:px-0 print:py-0 lg:px-5 lg:py-5">
        <AppSidebar isAdmin={user.isAdmin} planName={user.planName} planKey={user.planKey} />
        <div className="flex min-h-[calc(100vh-2rem)] flex-1 flex-col gap-4 print:min-h-0 print:gap-0">
          <AppHeader
            userName={user.name}
            planKey={user.planKey}
            isAdmin={user.isAdmin}
            pageTitle={pageTitle}
          />
          <main className="flex-1 animate-fade-in pb-6 print:animate-none print:pb-0">
            {children}
          </main>
        </div>
      </div>
    </div>
  );
}
