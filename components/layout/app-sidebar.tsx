"use client";

import type { Route } from "next";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import {
  Activity,
  Compass,
  FileSearch,
  FileText,
  LayoutDashboard,
  Map,
  Settings,
  ShieldCheck,
  Target,
  TriangleAlert,
  WalletCards
} from "lucide-react";

import { APP_NAME } from "@/lib/constants";
import { cn } from "@/lib/utils";

type NavItem = {
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  match?: (pathname: string) => boolean;
};

export function AppSidebar({
  isAdmin,
  planName,
  planKey
}: {
  isAdmin: boolean;
  planName: string;
  planKey: "FREE_TRIAL" | "STARTER" | "PRO" | "ENTERPRISE";
}) {
  const pathname = usePathname();
  void planKey;

  const primaryItems: NavItem[] = [
    {
      href: "/dashboard",
      label: "Dashboard",
      icon: LayoutDashboard
    },
    {
      href: "/radar",
      label: "Licitacoes",
      icon: Compass,
      match: (value) => value === "/radar" || value.startsWith("/radar/")
    },
    {
      href: "/mapa",
      label: "Mapa",
      icon: Map,
      match: (value) => value === "/mapa" || value.startsWith("/mapa/")
    },
    {
      href: "/monitoring",
      label: "Monitoramento",
      icon: Activity,
      match: (value) => value === "/monitoring" || value.startsWith("/monitoring/")
    },
    {
      href: "/analyses",
      label: "Analise seu concorrente",
      icon: FileSearch,
      match: (value) => value === "/analyses" || value.startsWith("/analyses/")
    },
    {
      href: "/opportunities",
      label: "Pipeline",
      icon: Target,
      match: (value) => value === "/opportunities" || value.startsWith("/opportunities/")
    },
    {
      href: "/reports",
      label: "Relatorios",
      icon: FileText
    }
  ];

  const secondaryItems: NavItem[] = [
    {
      href: "/account",
      label: "Configuracoes",
      icon: Settings
    },
    {
      href: "/pricing",
      label: "Planos",
      icon: WalletCards
    }
  ];

  if (isAdmin) {
    secondaryItems.unshift({
      href: "/admin",
      label: "Admin",
      icon: ShieldCheck
    });
    secondaryItems.splice(1, 0, {
      href: "/admin/privacy",
      label: "Privacidade",
      icon: TriangleAlert,
      match: (value) => value === "/admin/privacy" || value.startsWith("/admin/privacy/")
    });
  }

  return (
    <aside className="sticky top-0 hidden h-screen w-[276px] shrink-0 border-r border-[#E5E7EB] bg-white print:hidden lg:flex lg:flex-col">
      <div className="border-b border-[#E5E7EB] px-4 py-4">
        <Link
          href={"/dashboard" as Route}
          className="group -m-1 flex items-center gap-3 rounded-xl p-1 transition-colors hover:bg-[#F5F7FA]"
        >
          <Image
            src="/brand/licitacheck-mark.png"
            alt={`${APP_NAME} logo`}
            width={360}
            height={500}
            priority
            className="h-11 w-11 rounded-xl object-contain"
          />
          <div className="min-w-0">
            <p className="truncate text-base font-semibold text-[#0B0F1A] group-hover:text-[#2563EB]">
              {APP_NAME}
            </p>
            <p className="mt-0.5 truncate text-xs text-[#475467]">{planName}</p>
          </div>
        </Link>
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-4">
        <SidebarGroup label="Operacao">
          {primaryItems.map((item) => (
            <SidebarLink key={item.label} item={item} pathname={pathname} />
          ))}
        </SidebarGroup>

        <SidebarGroup label="Conta">
          {secondaryItems.map((item) => (
            <SidebarLink key={item.label} item={item} pathname={pathname} />
          ))}
        </SidebarGroup>
      </div>

      <div className="border-t border-[#E5E7EB] px-4 py-4">
        <div className="rounded-lg border border-[#E5E7EB] bg-[#F5F7FA] px-3 py-3">
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#9CA3AF]">
            Fluxo
          </p>
          <p className="mt-2 text-xs leading-6 text-[#475467]">
            Encontrar, avaliar, decidir e agir com trilha operacional clara.
          </p>
        </div>
      </div>
    </aside>
  );
}

function SidebarGroup({
  label,
  children
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <section className="mb-5">
      <p className="px-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-[#9CA3AF]">
        {label}
      </p>
      <nav className="mt-2 space-y-1">{children}</nav>
    </section>
  );
}

function SidebarLink({
  item,
  pathname
}: {
  item: NavItem;
  pathname: string;
}) {
  const Icon = item.icon;
  const isActive = item.match
    ? item.match(pathname)
    : pathname === item.href || pathname.startsWith(`${item.href}/`);

  return (
    <Link
      href={item.href as Route}
      className={cn(
        "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
        isActive
          ? "bg-[#EFF6FF] text-[#2563EB]"
          : "text-[#475467] hover:bg-[#F5F7FA] hover:text-[#0B0F1A]"
      )}
    >
      <Icon className="h-4 w-4 shrink-0" />
      <span>{item.label}</span>
    </Link>
  );
}
