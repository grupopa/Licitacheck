"use client";

import type { Route } from "next";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { usePathname } from "next/navigation";
import {
  Activity,
  BadgeDollarSign,
  BarChart3,
  Bot,
  Building2,
  CircleHelp,
  Cog,
  CreditCard,
  FileSearch,
  Flag,
  Gauge,
  LayoutDashboard,
  LineChart,
  Logs,
  Search,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Users
} from "lucide-react";

import type { AdminPermissionKey } from "@/lib/admin-permissions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type AdminTheme = "light" | "dark";

type AdminNavItem = {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  permission: AdminPermissionKey;
};

const ADMIN_THEME_STORAGE_KEY = "licitacheck:admin-theme";

const NAV_ITEMS: AdminNavItem[] = [
  { href: "/admin", label: "Dashboard", icon: LayoutDashboard, permission: "DASHBOARD_VIEW" },
  { href: "/admin/usuarios", label: "Usuários", icon: Users, permission: "TEAM_MANAGE" },
  { href: "/admin/empresas", label: "Empresas", icon: Building2, permission: "TEAM_MANAGE" },
  { href: "/admin/planos", label: "Planos", icon: SlidersHorizontal, permission: "BILLING_VIEW" },
  { href: "/admin/assinaturas", label: "Assinaturas", icon: CreditCard, permission: "BILLING_VIEW" },
  { href: "/admin/monetizacao", label: "Monetização", icon: BadgeDollarSign, permission: "BILLING_VIEW" },
  { href: "/admin/uso", label: "Uso do sistema", icon: Gauge, permission: "DASHBOARD_VIEW" },
  { href: "/admin/editais", label: "Editais", icon: FileSearch, permission: "DASHBOARD_VIEW" },
  { href: "/admin/analises-ia", label: "Análises IA", icon: Bot, permission: "DASHBOARD_VIEW" },
  { href: "/admin/monitoramento", label: "Monitoramento", icon: Activity, permission: "DASHBOARD_VIEW" },
  { href: "/admin/robo-lances", label: "Robô de lances", icon: BarChart3, permission: "DASHBOARD_VIEW" },
  { href: "/admin/financeiro", label: "Financeiro", icon: LineChart, permission: "BILLING_VIEW" },
  { href: "/admin/logs", label: "Logs e auditoria", icon: Logs, permission: "DASHBOARD_VIEW" },
  { href: "/admin/integracoes", label: "Integrações", icon: Settings, permission: "DASHBOARD_VIEW" },
  { href: "/admin/configuracoes", label: "Configurações", icon: Cog, permission: "DASHBOARD_VIEW" },
  { href: "/admin/feature-flags", label: "Feature flags", icon: Flag, permission: "TEAM_MANAGE" },
  { href: "/admin/suporte", label: "Suporte", icon: CircleHelp, permission: "PRIVACY_VIEW" }
];

function canAccess(item: AdminNavItem, permissionSet: Set<AdminPermissionKey>) {
  return permissionSet.has(item.permission);
}

export function AdminControlShell({
  children,
  user
}: {
  children: React.ReactNode;
  user: {
    id: string;
    name: string;
    email: string;
    permissions: AdminPermissionKey[];
    isSuperAdmin: boolean;
  };
}) {
  const pathname = usePathname();
  const [theme, setTheme] = useState<AdminTheme>("light");
  const [searchValue, setSearchValue] = useState("");
  const [showPalette, setShowPalette] = useState(false);
  const permissionSet = useMemo(() => new Set(user.permissions), [user.permissions]);

  const items = useMemo(
    () => NAV_ITEMS.filter((item) => canAccess(item, permissionSet)),
    [permissionSet]
  );

  const paletteItems = useMemo(() => {
    const normalized = searchValue.trim().toLowerCase();
    if (!normalized) {
      return items.slice(0, 8);
    }
    return items.filter((item) => item.label.toLowerCase().includes(normalized)).slice(0, 8);
  }, [items, searchValue]);

  useEffect(() => {
    const persisted = window.localStorage.getItem(ADMIN_THEME_STORAGE_KEY);
    if (persisted === "light" || persisted === "dark") {
      setTheme(persisted);
    }
  }, []);

  useEffect(() => {
    window.localStorage.setItem(ADMIN_THEME_STORAGE_KEY, theme);
  }, [theme]);

  useEffect(() => {
    const root = window.document.documentElement;
    root.classList.toggle("dark", theme === "dark");

    return () => {
      root.classList.remove("dark");
    };
  }, [theme]);

  useEffect(() => {
    function handleKeyboard(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setShowPalette((current) => !current);
      }
    }
    window.addEventListener("keydown", handleKeyboard);
    return () => window.removeEventListener("keydown", handleKeyboard);
  }, []);

  useEffect(() => {
    setShowPalette(false);
  }, [pathname]);

  const isDark = theme === "dark";

  return (
    <div className={isDark ? "min-h-screen bg-[#030712] text-[#E2E8F0]" : "min-h-screen bg-[#F5F7FA] text-[#0B0F1A]"}>
      <div className="flex min-h-screen">
        <aside className={isDark ? "hidden w-[290px] shrink-0 border-r border-[#1F2937] bg-[#0A0F1F] lg:flex lg:flex-col" : "hidden w-[290px] shrink-0 border-r border-[#E5E7EB] bg-white lg:flex lg:flex-col"}>
          <div className={isDark ? "border-b border-[#1F2937] px-4 py-4" : "border-b border-[#E5E7EB] px-4 py-4"}>
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#94A3B8]">Admin portal</p>
            <p className={isDark ? "mt-2 text-lg font-semibold text-white" : "mt-2 text-lg font-semibold text-slate-950"}>
              LicitaCheck Control Center
            </p>
          </div>

          <nav className="flex-1 overflow-y-auto px-3 py-4">
            <ul className="space-y-1">
              {items.map((item) => {
                const Icon = item.icon;
                const active =
                  pathname === item.href ||
                  (item.href !== "/admin" && pathname.startsWith(`${item.href}/`));

                return (
                  <li key={item.href}>
                    <Link
                      href={item.href as Route}
                      className={
                        active
                          ? isDark
                            ? "flex items-center gap-2 rounded-xl bg-[#1E3A8A]/30 px-3 py-2 text-sm font-semibold text-[#93C5FD]"
                            : "flex items-center gap-2 rounded-xl bg-[#EFF6FF] px-3 py-2 text-sm font-semibold text-[#1D4ED8]"
                          : isDark
                            ? "flex items-center gap-2 rounded-xl px-3 py-2 text-sm text-[#CBD5E1] hover:bg-[#111827]"
                            : "flex items-center gap-2 rounded-xl px-3 py-2 text-sm text-[#475467] hover:bg-[#F8FAFC]"
                      }
                    >
                      <Icon className="h-4 w-4" />
                      <span>{item.label}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>

          <div className={isDark ? "border-t border-[#1F2937] px-4 py-4" : "border-t border-[#E5E7EB] px-4 py-4"}>
            <div className={isDark ? "rounded-xl border border-[#1F2937] bg-[#0F172A] px-3 py-3 text-xs text-[#94A3B8]" : "rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-3 py-3 text-xs text-[#64748B]"}>
              <p className="font-semibold uppercase tracking-[0.16em]">Perfil</p>
              <p className="mt-2 text-sm font-semibold">{user.name}</p>
              <p className="mt-1">{user.email}</p>
              {user.isSuperAdmin ? (
                <span className="mt-2 inline-flex rounded-full border border-indigo-300/70 bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700">
                  SUPER_ADMIN
                </span>
              ) : (
                <span className="mt-2 inline-flex rounded-full border border-[#CBD5E1] bg-white px-2 py-0.5 text-[11px] font-semibold text-[#334155]">
                  ADMIN
                </span>
              )}
            </div>
          </div>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <header className={isDark ? "sticky top-0 z-30 border-b border-[#1F2937] bg-[#0B1220]/95 px-4 py-3 backdrop-blur" : "sticky top-0 z-30 border-b border-[#E5E7EB] bg-white/95 px-4 py-3 backdrop-blur"}>
            <div className="relative flex flex-wrap items-center gap-2">
              <div className="relative min-w-[280px] flex-1">
                <Search className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-[#94A3B8]" />
                <Input
                  value={searchValue}
                  onChange={(event) => {
                    setSearchValue(event.target.value);
                    setShowPalette(true);
                  }}
                  onFocus={() => setShowPalette(true)}
                  placeholder="Buscar módulo admin (Ctrl+K)"
                  className={isDark ? "bg-[#0F172A] pl-9 text-[#E2E8F0]" : "pl-9"}
                />

                {showPalette ? (
                  <div className={isDark ? "absolute left-0 right-0 top-[52px] z-50 rounded-xl border border-[#1F2937] bg-[#0B1220] p-2 shadow-xl" : "absolute left-0 right-0 top-[52px] z-50 rounded-xl border border-[#D7DEEA] bg-white p-2 shadow-xl"}>
                    {paletteItems.length === 0 ? (
                      <p className="px-2 py-2 text-sm text-muted-foreground">Nenhum módulo encontrado.</p>
                    ) : (
                      paletteItems.map((item) => (
                        <Link
                          key={`palette-${item.href}`}
                          href={item.href as Route}
                          onClick={() => setShowPalette(false)}
                          className={isDark ? "block rounded-lg px-3 py-2 text-sm text-[#E2E8F0] hover:bg-[#111827]" : "block rounded-lg px-3 py-2 text-sm text-[#0F172A] hover:bg-[#F8FAFC]"}
                        >
                          {item.label}
                        </Link>
                      ))
                    )}
                  </div>
                ) : null}
              </div>

              <Button size="sm" variant="outline" asChild>
                <Link href={"/admin/usuarios" as Route}>Usuários</Link>
              </Button>
              <Button size="sm" variant="outline" asChild>
                <Link href={"/admin/financeiro" as Route}>Financeiro</Link>
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setTheme((current) => (current === "dark" ? "light" : "dark"))}
              >
                {isDark ? "Modo claro" : "Modo escuro"}
              </Button>
              <Button size="sm" variant="outline" asChild>
                <Link href={"/dashboard" as Route}>
                  <ShieldCheck className="mr-1 h-4 w-4" />
                  App cliente
                </Link>
              </Button>
            </div>
          </header>

          <main className="flex-1 px-4 py-4 lg:px-6">{children}</main>
        </div>
      </div>
    </div>
  );
}
