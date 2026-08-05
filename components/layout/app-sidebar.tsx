"use client";

import type { Route } from "next";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  BriefcaseBusiness,
  CalendarDays,
  Compass,
  FileText,
  FolderOpen,
  HardDrive,
  Home,
  Search,
  Settings,
  ShieldCheck,
  TrendingUp,
  TriangleAlert,
  WalletCards
} from "lucide-react";

import { APP_NAME } from "@/lib/constants";
import { LicitacheckLogo, LicitacheckMark } from "@/components/public/brand-logo";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import type { InternalContentPayload } from "@/server/admin/internal-content-service";

type NavItem = {
  href: string;
  label: string;
  icon: typeof Home;
  match?: (pathname: string) => boolean;
  shortcut?: string;
  clearOnNav?: string;
};

function getInitials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

export const AppSidebar = memo(function AppSidebar({
  isAdmin,
  userName,
  planName,
  planKey,
  copy,
  collapsed,
  mobileOpen = false,
  onCloseMobile
}: {
  isAdmin: boolean;
  userName: string;
  planName: string;
  planKey: "FREE_TRIAL" | "STARTER" | "PRO" | "ENTERPRISE";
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
      h: "/inicio", r: "/radar", l: "/opportunities",
      a: "/agenda", p: "/ferramentas/propostas",
      i: "/analyses", d: "/ferramentas"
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

  const coreItems = useMemo<NavItem[]>(() => [
    {
      href: "/inicio",
      label: "Início",
      icon: Home,
      shortcut: "G H",
      match: (value: string) => value === "/inicio" || value === "/dashboard" || value === "/home"
    },
    {
      href: "/radar",
      label: "Oportunidades",
      icon: Compass,
      shortcut: "G R",
      match: (value: string) => value === "/radar" || value.startsWith("/radar/"),
      clearOnNav: "lck:radar:clear-on-mount"
    },
    {
      href: "/opportunities",
      label: "Minhas Licitações",
      icon: BriefcaseBusiness,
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
  ], []);

  const moduleItems = useMemo<NavItem[]>(() => [
    {
      href: "/ferramentas/propostas",
      label: "Propostas",
      icon: FileText,
      shortcut: "G P",
      match: (value: string) =>
        value === "/ferramentas/propostas" ||
        value.startsWith("/ferramentas/propostas/")
    },
    {
      href: "/analyses",
      label: "Análises",
      icon: Search,
      shortcut: "G I",
      match: (value: string) => value === "/analyses" || value.startsWith("/analyses/")
    },
    {
      href: "/drive",
      label: "Drive",
      icon: HardDrive,
      shortcut: "G V",
      match: (value: string) => value === "/drive" || value.startsWith("/drive/")
    },
    {
      href: "/settings",
      label: "Financeiro",
      icon: TrendingUp,
      shortcut: "G C",
      match: (value: string) => value === "/settings" || value.startsWith("/settings/")
    },
    {
      href: "/ferramentas",
      label: "Ferramentas",
      icon: FolderOpen,
      shortcut: "G D",
      match: (value: string) =>
        value === "/ferramentas" ||
        value.startsWith("/ferramentas/")
    },
  ], []);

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
          "flex items-center border-b border-neutral-200 py-5",
          desktopCollapsed ? "justify-center px-3" : "px-5"
        )}
      >
        <Link
          href={"/inicio" as Route}
          className="flex items-center gap-3"
          title={desktopCollapsed ? APP_NAME : undefined}
          onClick={onCloseMobile}
        >
          {desktopCollapsed ? (
            <LicitacheckMark className="h-11 w-11" />
          ) : (
          <LicitacheckLogo
              tone="dark"
              markClassName="h-11 w-11"
              wordmarkClassName="text-[1.25rem]"
            />
          )}
        </Link>
      </div>

      {/* Nav */}
      <div
        className={cn(
          "sidebar-scroll flex-1 overflow-y-auto py-4",
          desktopCollapsed ? "px-2" : "px-3"
        )}
      >
        <SidebarGroup
          label="Operação"
          collapsed={desktopCollapsed}
        >
          {coreItems.map((item) => (
            <SidebarLink
              key={item.href + item.label}
              item={item}
              pathname={pathname ?? ""}
              collapsed={desktopCollapsed}
              onClick={onCloseMobile}
            />
          ))}
        </SidebarGroup>

        {!desktopCollapsed && (
          <div className="mx-4 mb-5 h-px bg-neutral-200" />
        )}

        <SidebarGroup
          label="Módulos"
          collapsed={desktopCollapsed}
        >
          {moduleItems.map((item) => (
            <SidebarLink
              key={item.href + item.label}
              item={item}
              pathname={pathname ?? ""}
              collapsed={desktopCollapsed}
              onClick={onCloseMobile}
            />
          ))}
        </SidebarGroup>

        <SidebarGroup
          label="Configurações"
          collapsed={desktopCollapsed}
        >
          {secondaryItems.map((item) => (
            <SidebarLink
              key={item.href + item.label}
              item={item}
              pathname={pathname ?? ""}
              collapsed={desktopCollapsed}
              onClick={onCloseMobile}
            />
          ))}
        </SidebarGroup>
      </div>

      {/* Plan card + user */}
      {!desktopCollapsed && (
        <div className="border-t border-neutral-200 px-4 py-4 space-y-3">
          {copy.showFooter && (
            <div className="rounded-xl bg-neutral-50 px-4 py-3">
              <p className="text-xs font-semibold uppercase tracking-widest text-neutral-500">
                {copy.footerTitle}
              </p>
              <p className="mt-1.5 text-xs leading-5 text-neutral-500">
                {copy.footerText}
              </p>
            </div>
          )}
          <div className="flex items-center gap-3 rounded-xl px-2 py-2">
            <Avatar className="h-8 w-8 ring-1 ring-border">
              <AvatarFallback className="text-xs bg-neutral-100 text-neutral-900">
                {userName ? getInitials(userName) : "?"}
              </AvatarFallback>
            </Avatar>
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-neutral-900">
                {userName || planName}
              </p>
              <p className="truncate text-xs text-neutral-500">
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
        data-sidebar
        aria-label="Navegação principal"
        onMouseEnter={() => {
          if (collapsed) setHoverExpanded(true);
        }}
        onMouseLeave={() => setHoverExpanded(false)}
        className={cn(
          "sticky top-0 hidden h-screen shrink-0 flex-col bg-white transition-[width] duration-200 ease-out print:hidden lg:flex border-r border-neutral-200",
          desktopCollapsed ? "w-[72px]" : "w-[260px]"
        )}
      >
        {sidebarContent}
      </aside>

      {/* Mobile sheet */}
      <Sheet open={mobileOpen} onOpenChange={(open) => { if (!open) onCloseMobile?.(); }}>
        <SheetContent side="left" className="w-[88vw] max-w-[320px] bg-white p-0 border-r border-neutral-200 [&>button]:text-neutral-500 [&>button]:hover:text-neutral-900">
          {sidebarContent}
        </SheetContent>
      </Sheet>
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
        <p className="mb-2 px-3 text-xs font-semibold uppercase tracking-[0.2em] text-neutral-500">
          {label}
        </p>
      )}
      <nav className="space-y-0.5">{children}</nav>
    </section>
  );
}

const SidebarLink = memo(function SidebarLink({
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
      data-active={isActive ? "true" : "false"}
      title={collapsed ? item.label : undefined}
      onClick={handleClick}
      className={cn(
        "group flex items-center rounded-xl py-3 text-sm font-medium transition-all duration-150",
        collapsed ? "justify-center px-2" : "gap-3 px-3",
        isActive
          ? "bg-primary/10 text-primary border border-primary/20 shadow-sm"
          : "text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900 border border-transparent"
      )}
    >
      <Icon className="h-5 w-5 shrink-0" />
      {!collapsed && (
        <>
          <span className="flex-1">{item.label}</span>
          {item.shortcut && (
            <span className="ml-1 hidden gap-0.5 opacity-0 transition-opacity group-hover:opacity-60 lg:flex">
              {item.shortcut.split(" ").map((k, i) => (
                <kbd key={i} className="rounded border border-neutral-200 bg-neutral-100 px-1 py-0.5 font-mono text-xs text-neutral-500">
                  {k}
                </kbd>
              ))}
            </span>
          )}
        </>
      )}
    </Link>
  );
});
