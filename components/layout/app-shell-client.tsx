"use client";

import { usePathname } from "next/navigation";

import { AppHeader } from "@/components/layout/app-header";
import { AppSidebar } from "@/components/layout/app-sidebar";

const PUBLIC_PATHS = new Set(["/", "/login", "/register", "/pricing", "/termos", "/privacidade"]);

function isCloudSessionPath(pathname: string) {
  return pathname.startsWith("/cloud-session/");
}

function isPublicPath(pathname: string) {
  return PUBLIC_PATHS.has(pathname);
}

type PageHeaderMeta = {
  title: string;
  eyebrow?: string;
  description?: string;
};

function resolvePageHeader(pathname: string): PageHeaderMeta {
  if (pathname === "/onboarding") {
    return {
      eyebrow: "Primeiros passos",
      title: "Onboarding",
      description: "Configure seu fluxo inicial e comece com segurança operacional."
    };
  }
  if (pathname === "/dashboard") return { title: "Dashboard" };
  if (pathname === "/radar") {
    return {
      eyebrow: "Radar de licitações",
      title: "Radar de licitações",
      description:
        "Filtre por estado, cidade, modalidade e palavra-chave para priorizar oportunidades com rapidez."
    };
  }
  if (pathname.startsWith("/radar/detalhe")) return { title: "Detalhe da licitação" };
  if (pathname === "/mapa") return { title: "Mapa de licitações" };
  if (pathname === "/monitoring") return { title: "Monitoramento híbrido" };
  if (pathname === "/analyses") return { title: "Análises" };
  if (pathname === "/analyses/new") return { title: "Concorrentes" };
  if (pathname.startsWith("/analyses/")) return { title: "Análise de concorrente" };
  if (pathname === "/opportunities/new") return { title: "Nova oportunidade" };
  if (pathname === "/opportunities") return { title: "Pipeline" };
  if (pathname.startsWith("/opportunities/")) return { title: "Análise de oportunidade" };
  if (pathname === "/reports") return { title: "Relatórios" };
  if (pathname === "/notifications") return { title: "Notificações" };
  if (pathname === "/account") return { title: "Configurações" };
  if (pathname === "/admin") return { title: "Admin" };
  if (pathname.startsWith("/admin/")) return { title: "Admin" };
  return { title: "Workspace" };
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
  const pageHeader = resolvePageHeader(pathname);

  if (!user || isPublicPath(pathname)) {
    return <div className="min-h-screen bg-white">{children}</div>;
  }

  if (isCloudSessionPath(pathname)) {
    return <>{children}</>;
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
            pageTitle={pageHeader.title}
            pageEyebrow={pageHeader.eyebrow}
            pageDescription={pageHeader.description}
          />
          <main className="flex-1 overflow-x-hidden print:p-0">{children}</main>
        </div>
      </div>
    </div>
  );
}
