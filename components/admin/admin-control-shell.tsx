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
  SearchCheck,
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
  { href: "/admin/manual-edital-debug", label: "Debug edital", icon: SearchCheck, permission: "DASHBOARD_VIEW" },
  { href: "/admin/analises-ia", label: "Análises IA", icon: Bot, permission: "DASHBOARD_VIEW" },
  { href: "/admin/ai-lab", label: "AI Lab", icon: Bot, permission: "DASHBOARD_VIEW" },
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
  user,
  appClientUrl
}: {
  children: React.ReactNode;
  user: {
    id: string;
    name: string;
    email: string;
    permissions: AdminPermissionKey[];
    isSuperAdmin: boolean;
  };
  appClientUrl: string;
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
      // eslint-disable-next-line react-hooks/set-state-in-effect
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
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setShowPalette(false);
  }, [pathname]);

  const isDark = theme === "dark";

  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="flex min-h-screen">
        <aside className="hidden w-[290px] shrink-0 border-r border-border/80 bg-card/95 lg:flex lg:flex-col">
          <div className="border-b border-border/80 px-4 py-4">
            <p className="panel-label">Admin portal</p>
            <p className="mt-2 text-lg font-semibold text-foreground">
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
                          ? "flex items-center gap-2 rounded-xl bg-primary/10 px-3 py-2 text-sm font-semibold text-primary"
                          : "flex items-center gap-2 rounded-xl px-3 py-2 text-sm text-muted-foreground hover:bg-muted/75 hover:text-foreground"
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

          <div className="border-t border-border/80 px-4 py-4">
            <div className="subtle-card px-3 py-3 text-xs text-muted-foreground">
              <p className="font-semibold uppercase tracking-[0.16em]">Perfil</p>
              <p className="mt-2 text-sm font-semibold">{user.name}</p>
              <p className="mt-1">{user.email}</p>
              {user.isSuperAdmin ? (
                <span className="mt-2 inline-flex rounded-full border border-primary/20 bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary">
                  SUPER_ADMIN
                </span>
              ) : (
                <span className="mt-2 inline-flex rounded-full border border-border/80 bg-card px-2 py-0.5 text-[11px] font-semibold text-foreground">
                  ADMIN
                </span>
              )}
            </div>
          </div>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-30 border-b border-border/80 bg-card/90 px-4 py-3 backdrop-blur">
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
                  className="pl-9"
                />

                {showPalette ? (
                  <div className="absolute left-0 right-0 top-[52px] z-50 rounded-xl border border-border bg-card p-2 shadow-xl">
                    {paletteItems.length === 0 ? (
                      <p className="px-2 py-2 text-sm text-muted-foreground">Nenhum módulo encontrado.</p>
                    ) : (
                      paletteItems.map((item) => (
                        <Link
                          key={`palette-${item.href}`}
                          href={item.href as Route}
                          onClick={() => setShowPalette(false)}
                          className="block rounded-lg px-3 py-2 text-sm text-foreground hover:bg-muted/75"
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
                <a href={appClientUrl}>
                  <ShieldCheck className="mr-1 h-4 w-4" />
                  App cliente
                </a>
              </Button>
            </div>
          </header>

          <main className="flex-1 bg-[radial-gradient(circle_at_top_left,rgba(37,99,235,0.06),transparent_34rem)] px-4 py-4 lg:px-6">
            {children}
          </main>
        </div>
      </div>
    </div>
  );
}
