"use client";
import type { Route } from "next";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Compass,
  FileText,
  Target,
  Users,
  Settings,
  ShieldCheck,
  Briefcase
} from "lucide-react";
import { APP_NAME } from "@/lib/constants";
import { cn } from "@/lib/utils";

type NavItem = {
  href: Route;
  label: string;
  icon: typeof LayoutDashboard;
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
  const canAccessCompetitor = planKey !== "FREE_TRIAL";

  const mainItems: NavItem[] = [
    {
      href: "/dashboard",
      label: "Dashboard",
      icon: LayoutDashboard
    },
    {
      href: "/radar",
      label: "Radar",
      icon: Compass
    },
    {
      href: "/opportunities",
      label: "Oportunidades",
      icon: Target
    },
    ...(canAccessCompetitor ? [{
      href: "/analyses/new" as Route,
      label: "Concorrentes",
      icon: Users
    }] : []),
    {
      href: "/reports",
      label: "Relatórios",
      icon: FileText
    }
  ];

  const secondaryItems: NavItem[] = [
    {
      href: "/account" as Route,
      label: "Configurações",
      icon: Settings
    }
  ];

  if (isAdmin) {
    secondaryItems.push({
      href: "/admin",
      label: "Admin",
      icon: ShieldCheck
    });
  }

  return (
    <aside className="sticky top-0 hidden h-screen w-[280px] shrink-0 border-r border-[#E5E7EB] bg-white print:hidden lg:flex lg:flex-col">
      <div className="flex h-16 items-center border-b border-[#E5E7EB] px-6">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#2563EB]">
            <Briefcase className="h-5 w-5 text-white" />
          </div>
          <div>
            <div className="text-base font-semibold text-[#0B0F1A]">{APP_NAME}</div>
            <div className="text-xs text-[#9CA3AF]">{planName}</div>
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-4">
        <nav className="space-y-1">
          {mainItems.map((item) => {
            const Icon = item.icon;
            const isActive =
              pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.label}
                href={item.href}
                className={cn(
                  "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                  isActive
                    ? "bg-[#EFF6FF] text-[#2563EB]"
                    : "text-[#475467] hover:bg-[#F5F7FA] hover:text-[#0B0F1A]"
                )}
              >
                <Icon className="h-5 w-5 shrink-0" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="my-4 border-t border-[#E5E7EB]" />

        <nav className="space-y-1">
          {secondaryItems.map((item) => {
            const Icon = item.icon;
            const isActive =
              pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.label}
                href={item.href}
                className={cn(
                  "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                  isActive
                    ? "bg-[#EFF6FF] text-[#2563EB]"
                    : "text-[#475467] hover:bg-[#F5F7FA] hover:text-[#0B0F1A]"
                )}
              >
                <Icon className="h-5 w-5 shrink-0" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="border-t border-[#E5E7EB] p-4">
        <div className="rounded-lg border border-[#E5E7EB] bg-[#F5F7FA] p-3">
          <div className="flex items-start gap-2">
            <Compass className="h-4 w-4 shrink-0 text-[#2563EB]" />
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[#0B0F1A]">Monitoramento ativo</p>
              <p className="mt-1 text-xs leading-relaxed text-[#475467]">
                Use o Radar para encontrar licitações relevantes
              </p>
            </div>
          </div>
        </div>
      </div>
    </aside>
  );
}
