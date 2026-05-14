"use client";

import type { Route } from "next";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  CalendarDays,
  ClipboardList,
  Compass,
  FileCheck2,
  FileSearch,
  Gavel,
  LayoutDashboard,
  Lightbulb,
  Settings,
  ShieldCheck,
  Target,
  TriangleAlert,
  WalletCards,
  X
} from "lucide-react";

import { APP_NAME } from "@/lib/constants";
import { LicitacheckLogo, LicitacheckMark } from "@/components/public/brand-logo";
import { cn } from "@/lib/utils";
import type { InternalContentPayload } from "@/server/admin/internal-content-service";

type NavItem = {
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  match?: (pathname: string) => boolean;
  shortcut?: string;
  clearOnNav?: string;
};

export const AppSidebar = memo(function AppSidebar({
  isAdmin,
  userName,
  planName,
  planKey,
  theme,
  copy,
  collapsed,
  mobileOpen = false,
  onCloseMobile
}: {
  isAdmin: boolean;
  userName: string;
  planName: string;
  planKey: "FREE_TRIAL" | "STARTER" | "PRO" | "ENTERPRISE";
  theme: "light" | "dark";
  copy: InternalContentPayload["sidebar"];
  collapsed: boolean;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [hoverExpanded, setHoverExpanded] = useState(false);
  const desktopCollapsed = collapsed && !hoverExpanded;
  const routerRef = useRef(router);
  routerRef.current = router;

  useEffect(() => {
    let lastKey = "";
    let resetTimer: ReturnType<typeof setTimeout>;
    const shortcuts: Record<string, string> = {
      h: "/dashboard", r: "/radar", l: "/opportunities",
      a: "/agenda", p: "/ferramentas/propostas", b: "/ferramentas/habilitacao",
      m: "/monitoring", d: "/opportunities/bidding", i: "/analyses", t: "/ferramentas"
    };
    function onKeyDown(e: KeyboardEvent) {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (lastKey === "g") {
        clearTimeout(resetTimer);
        const dest = shortcuts[e.key.toLowerCase()];
        if (dest) { e.preventDefault(); routerRef.current.push(dest as Route); }
        lastKey = "";
      } else if (e.key.toLowerCase() === "g") {
        lastKey = "g";
        clearTimeout(resetTimer);
        resetTimer = setTimeout(() => { lastKey = ""; }, 1500);
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => { document.removeEventListener("keydown", onKeyDown); clearTimeout(resetTimer); };
  }, []);

  const primaryItems = useMemo<NavItem[]>(() => {
    const items = ([
      {
        href: "/dashboard",
        label: "Início",
        icon: LayoutDashboard,
        shortcut: "G H",
        match: (value: string) => value === "/dashboard" || value === "/home"
      },
      {
        href: "/radar",
        label: "Radar de Oportunidades",
        icon: Compass,
        shortcut: "G R",
        match: (value: string) => value === "/radar" || value.startsWith("/radar/"),
        clearOnNav: "lck:radar:clear-on-mount"
      },
      {
        href: "/opportunities",
        label: "Minhas Licitações",
        icon: Target,
        shortcut: "G L",
        match: (value: string) =>
          value === "/opportunities" ||
          (value.startsWith("/opportunities/") && !value.startsWith("/opportunities/bidding"))
      },
      {
        href: "/agenda",
        label: "Agenda",
        icon: CalendarDays,
        shortcut: "G A",
        match: (value: string) => value === "/agenda" || value.startsWith("/agenda/")
      },
      {
        href: "/ferramentas/propostas",
        label: "Propostas",
        icon: ClipboardList,
        shortcut: "G P",
        match: (value: string) =>
          value === "/ferramentas/propostas" ||
          value.startsWith("/ferramentas/propostas/")
      },
      {
        href: "/ferramentas/habilitacao",
        label: "Habilitação",
        icon: FileCheck2,
        shortcut: "G B",
        match: (value: string) =>
          value === "/ferramentas/habilitacao" ||
          value.startsWith("/ferramentas/habilitacao/")
      },
      {
        href: "/monitoring",
        label: "Monitoramento",
        icon: Activity,
        shortcut: "G M",
        match: (value: string) =>
          value === "/monitoring" || value.startsWith("/monitoring/")
      },
      {
        href: "/opportunities/bidding",
        label: "Lances",
        icon: Gavel,
        shortcut: "G D",
        match: (value: string) =>
          value === "/opportunities/bidding" ||
          value.startsWith("/opportunities/bidding/")
      },
      {
        href: "/analyses",
        label: "Inteligência",
        icon: FileSearch,
        shortcut: "G I",
        match: (value: string) => value === "/analyses" || value.startsWith("/analyses/")
      },
      {
        href: "/ferramentas",
        label: "Ferramentas",
        icon: Lightbulb,
        shortcut: "G T",
        match: (value: string) =>
          value === "/ferramentas" ||
          (value.startsWith("/ferramentas/") &&
            !value.startsWith("/ferramentas/propostas") &&
            !value.startsWith("/ferramentas/habilitacao"))
      },
    ] as Array<NavItem | null>).filter((item): item is NavItem => item != null);

    return items;
  }, []);

  const secondaryItems = useMemo<NavItem[]>(() => {
    const items: NavItem[] = [
      {
        href: "/account",
        label: "Configurações",
        icon: Settings
      },
      {
        href: "/pricing",
        label: "Planos",
        icon: WalletCards
      }
    ];

    if (isAdmin) {
      items.unshift({
        href: "/admin",
        label: copy.adminLabel,
        icon: ShieldCheck
      });
      items.splice(1, 0, {
        href: "/admin/privacy",
        label: copy.privacyLabel,
        icon: TriangleAlert,
        match: (value) =>
          value === "/admin/privacy" || value.startsWith("/admin/privacy/")
      });
    }

    return items;
  }, [copy.adminLabel, copy.privacyLabel, isAdmin]);

  const sidebarContent = (
    <>
      {/* Logo */}
      <div
        className={cn(
          "flex items-center border-b border-white/10 py-5",
          desktopCollapsed ? "justify-center px-3" : "px-5"
        )}
      >
        <Link
          href={"/dashboard" as Route}
          className="flex items-center gap-3"
          title={desktopCollapsed ? APP_NAME : undefined}
          onClick={onCloseMobile}
        >
          {desktopCollapsed ? (
            <LicitacheckMark className="h-11 w-11" />
          ) : (
            <LicitacheckLogo
              tone="light"
              markClassName="h-11 w-11"
              wordmarkClassName="text-[1.25rem]"
            />
          )}
        </Link>

        {onCloseMobile && !desktopCollapsed && (
          <button
            type="button"
            onClick={onCloseMobile}
            className="ml-auto inline-flex h-8 w-8 items-center justify-center rounded-lg text-white/50 transition-colors hover:bg-white/10 hover:text-white lg:hidden"
            title="Fechar menu"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Nav */}
      <div
        className={cn(
          "sidebar-scroll flex-1 overflow-y-auto py-4",
          desktopCollapsed ? "px-2" : "px-3"
        )}
      >
        <SidebarGroup
          label={copy.operationLabel}
          collapsed={desktopCollapsed}
        >
          {primaryItems.map((item) => (
            <SidebarLink
              key={item.href + item.label}
              item={item}
              pathname={pathname}
              collapsed={desktopCollapsed}
              onClick={onCloseMobile}
            />
          ))}
        </SidebarGroup>

        <SidebarGroup
          label={copy.accountLabel}
          collapsed={desktopCollapsed}
        >
          {secondaryItems.map((item) => (
            <SidebarLink
              key={item.href + item.label}
              item={item}
              pathname={pathname}
              collapsed={desktopCollapsed}
              onClick={onCloseMobile}
            />
          ))}
        </SidebarGroup>
      </div>

      {/* Plan card + user */}
      {!desktopCollapsed && (
        <div className="border-t border-white/10 px-4 py-4 space-y-3">
          {copy.showFooter && (
            <div className="rounded-xl bg-white/10 px-4 py-3">
              <p className="text-[11px] font-semibold uppercase tracking-widest text-white/50">
                {copy.footerTitle}
              </p>
              <p className="mt-1.5 text-xs leading-5 text-white/70">
                {copy.footerText}
              </p>
            </div>
          )}
          <div className="flex items-center gap-3 rounded-xl px-2 py-2">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#2563EB] text-xs font-semibold text-white">
              {userName ? userName.trim().charAt(0).toUpperCase() : "?"}
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-white">
                {userName || planName}
              </p>
              <p className="truncate text-xs text-white/50">
                {planName}
              </p>
            </div>
          </div>
        </div>
      )}
    </>
  );

  return (
    <>
      {/* Desktop sidebar */}
      <aside
        onMouseEnter={() => {
          if (collapsed) setHoverExpanded(true);
        }}
        onMouseLeave={() => setHoverExpanded(false)}
        className={cn(
          "sticky top-0 hidden h-screen shrink-0 flex-col bg-[#0A2540] transition-[width] duration-200 ease-out print:hidden lg:flex",
          desktopCollapsed ? "w-[72px]" : "w-[260px]"
        )}
      >
        {sidebarContent}
      </aside>

      {/* Mobile overlay */}
      <div
        className={cn(
          "fixed inset-0 z-40 bg-black/60 backdrop-blur-[2px] transition-opacity lg:hidden",
          mobileOpen
            ? "pointer-events-auto opacity-100"
            : "pointer-events-none opacity-0"
        )}
        onClick={onCloseMobile}
      />

      {/* Mobile drawer */}
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-50 flex w-[88vw] max-w-[320px] flex-col bg-[#0A2540] shadow-2xl transition-transform lg:hidden",
          mobileOpen ? "translate-x-0" : "-translate-x-full"
        )}
      >
        {sidebarContent}
      </aside>
    </>
  );
});

function SidebarGroup({
  label,
  children,
  collapsed
}: {
  label: string;
  children: React.ReactNode;
  collapsed: boolean;
}) {
  return (
    <section className="mb-6">
      {!collapsed && (
        <p className="mb-2 px-3 text-[10px] font-semibold uppercase tracking-[0.2em] text-white/40">
          {label}
        </p>
      )}
      <nav className="space-y-0.5">{children}</nav>
    </section>
  );
}

function SidebarLink({
  item,
  pathname,
  collapsed,
  onClick
}: {
  item: NavItem;
  pathname: string;
  collapsed: boolean;
  onClick?: () => void;
}) {
  const Icon = item.icon;
  const isActive = item.match
    ? item.match(pathname)
    : pathname === item.href || pathname.startsWith(`${item.href}/`);

  function handleClick() {
    if (item.clearOnNav) {
      try { window.sessionStorage.setItem(item.clearOnNav, "1"); } catch {}
    }
    onClick?.();
  }

  return (
    <Link
      href={item.href as Route}
      title={collapsed ? item.label : undefined}
      onClick={handleClick}
      className={cn(
        "group flex items-center rounded-xl py-2.5 text-sm font-medium transition-all duration-150",
        collapsed ? "justify-center px-2" : "gap-3 px-3",
        isActive
          ? "bg-[#2563EB] text-white shadow-sm"
          : "text-white/60 hover:bg-white/10 hover:text-white"
      )}
    >
      <Icon className="h-4 w-4 shrink-0" />
      {!collapsed && (
        <>
          <span className="flex-1">{item.label}</span>
          {item.shortcut && (
            <span className="ml-1 hidden gap-0.5 opacity-0 transition-opacity group-hover:opacity-60 lg:flex">
              {item.shortcut.split(" ").map((k, i) => (
                <kbd key={i} className="rounded border border-white/20 bg-white/10 px-1 py-0.5 font-mono text-[9px] text-white/70">
                  {k}
                </kbd>
              ))}
            </span>
          )}
        </>
      )}
    </Link>
  );
}
