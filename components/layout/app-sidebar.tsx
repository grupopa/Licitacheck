"use client";

import type { Route } from "next";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  BriefcaseBusiness,
  Compass,
  FileSearch2,
  LayoutDashboard,
  PlusCircle,
  ShieldCheck,
  WalletCards
} from "lucide-react";

import { APP_NAME } from "@/lib/constants";
import { cn } from "@/lib/utils";

type NavItem = {
  href: Route;
  label: string;
  icon: typeof Activity;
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
  const items: NavItem[] = [
    {
      href: "/dashboard",
      label: "Dashboard",
      icon: LayoutDashboard
    },
    {
      href: "/opportunities",
      label: "Oportunidades",
      icon: BriefcaseBusiness
    },
    {
      href: "/reports",
      label: "Relatórios",
      icon: FileSearch2
    },
    {
      href: "/radar",
      label: "Radar",
      icon: Compass
    },
    {
      href: "/pricing",
      label: "Planos",
      icon: WalletCards
    }
  ];

  if (planKey !== "FREE_TRIAL") {
    items.splice(1, 0, {
      href: "/analyses/new",
      label: "Concorrente",
      icon: PlusCircle
    });
  }

  if (isAdmin) {
    items.push({
      href: "/admin",
      label: "Admin",
      icon: ShieldCheck
    });
  }

  return (
    <aside className="surface-strong sticky top-4 hidden h-[calc(100vh-2rem)] w-[262px] shrink-0 flex-col justify-between p-4 print:hidden lg:flex">
      <div className="space-y-5">
        <div className="overflow-hidden rounded-[24px] bg-slate-900 p-5 text-white">
          <div className="mb-4 inline-flex rounded-[16px] border border-white/10 bg-white/10 p-3 backdrop-blur">
            <Activity className="h-5 w-5" />
          </div>
          <div className="font-display text-[24px] font-semibold tracking-tight">{APP_NAME}</div>
          <p className="mt-2 text-sm leading-6 text-slate-300">
            Inteligência documental para diligência de concorrentes e leitura estratégica de editais.
          </p>
          <div className="mt-4 rounded-[16px] border border-white/10 bg-white/5 px-3 py-3">
            <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-slate-400">
              Plano atual
            </p>
            <p className="mt-1.5 text-sm font-semibold text-white">{planName}</p>
          </div>
        </div>

        <nav className="space-y-1.5">
          {items.map((item) => {
            const Icon = item.icon;
            const isActive =
              item.href === "/"
                ? pathname === item.href
                : pathname === item.href || pathname.startsWith(`${item.href}/`);

            return (
              <Link
                key={item.label}
                href={item.href}
                className={cn(
                  "flex items-center gap-3 rounded-[16px] px-3 py-2.5 text-sm font-semibold tracking-tight text-slate-600 transition-all duration-200 hover:bg-slate-50 hover:text-slate-900",
                  isActive &&
                    "bg-slate-900 text-white shadow-[0_18px_36px_-24px_rgba(15,23,42,0.8)] hover:bg-slate-900 hover:text-white"
                )}
              >
                <span
                  className={cn(
                    "inline-flex h-8 w-8 items-center justify-center rounded-xl bg-secondary/80 text-primary transition-colors",
                    isActive && "bg-white/10 text-white"
                  )}
                >
                  <Icon className="h-4 w-4" />
                </span>
                <span className="flex-1">{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="rounded-[20px] border border-dashed border-border/80 bg-gradient-to-br from-secondary/70 to-white p-4">
        <p className="panel-label">Monitoramento</p>
        <p className="mt-2 text-sm leading-6 text-slate-700">
          Use o Radar para filtrar licitações e abrir análise com um clique.
        </p>
      </div>
    </aside>
  );
}
