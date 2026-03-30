"use client";

import { usePathname } from "next/navigation";

import { AppHeader } from "@/components/layout/app-header";
import { AppSidebar } from "@/components/layout/app-sidebar";

const PUBLIC_PATHS = new Set(["/", "/login", "/register", "/pricing", "/termos", "/privacidade"]);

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
        "Filtre por estado, cidade, modalidade e palavra-chave para priorizar oportunidades com rapidez."
    };
  }
  if (pathname.startsWith("/radar/detalhe")) return { title: "Detalhe da licitacao" };
  if (pathname === "/mapa") return { title: "Mapa de licitacoes" };
  if (pathname === "/monitoring") return { title: "Monitoramento hibrido" };
  if (pathname === "/analyses") return { title: "Analises" };
  if (pathname === "/analyses/new") return { title: "Concorrentes" };
  if (pathname.startsWith("/analyses/")) return { title: "Analise de concorrente" };
  if (pathname === "/opportunities/new") return { title: "Nova oportunidade" };
  if (pathname === "/opportunities") return { title: "Pipeline" };
  if (pathname.startsWith("/opportunities/")) return { title: "Analise de oportunidade" };
  if (pathname === "/reports") return { title: "Relatorios" };
  if (pathname === "/notifications") return { title: "Notificacoes" };
  if (pathname === "/account") return { title: "Configuracoes" };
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
