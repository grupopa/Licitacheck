"use client";

import type { Route } from "next";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { memo, useMemo, useState } from "react";
import {
  Activity,
  BarChart2,
  Bell,
  CalendarDays,
  Compass,
  FileCheck2,
  FileSearch,
  FileText,
  Gavel,
  LayoutDashboard,
  Lightbulb,
  Map,
  Settings,
  ShieldCheck,
  Star,
  TriangleAlert,
  Users,
  WalletCards,
  X
} from "lucide-react";

import { APP_NAME } from "@/lib/constants";
import {
  canAccessToolSuiteFeature,
  canAccessWorkspaceModule
} from "@/lib/tool-suite-access";
import { cn } from "@/lib/utils";
import { LicitacheckMark } from "@/components/public/brand-logo";
import type { InternalContentPayload } from "@/server/admin/internal-content-service";

type NavItem = {
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  match?: (pathname: string) => boolean;
};

export const AppSidebar = memo(function AppSidebar({
  isAdmin,
  planName,
  planKey,
  theme,
  copy,
  collapsed,
  mobileOpen = false,
  onCloseMobile
}: {
  isAdmin: boolean;
  planName: string;
  planKey: "FREE_TRIAL" | "STARTER" | "PRO" | "ENTERPRISE";
  theme: "light" | "dark";
  copy: InternalContentPayload["sidebar"];
  collapsed: boolean;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
}) {
  const pathname = usePathname();
  const [hoverExpanded, setHoverExpanded] = useState(false);
  const desktopCollapsed = collapsed && !hoverExpanded;
  const canAccessMap = canAccessWorkspaceModule(planKey, "MAP");
  const canAccessReports = canAccessWorkspaceModule(planKey, "REPORTS");
  const canAccessCompetitor = canAccessWorkspaceModule(planKey, "COMPETITOR_ANALYSIS");
  const canAccessBidAutomation = canAccessToolSuiteFeature(planKey, "BID_AUTOMATION");
  const canAccessChatMonitoring = canAccessToolSuiteFeature(planKey, "CHAT_MONITORING");
  const canAccessQualificationCenter = canAccessToolSuiteFeature(
    planKey,
    "QUALIFICATION_CENTER"
  );

  const primaryItems = useMemo<NavItem[]>(() => {
    const items = ([
      {
        href: "/dashboard",
        label: "Dashboard",
        icon: LayoutDashboard,
        match: (value: string) =>
          value === "/dashboard" ||
          value === "/opportunities" ||
          (value.startsWith("/opportunities/") && !value.startsWith("/opportunities/bidding"))
      },
      {
        href: "/radar",
        label: copy.radarLabel,
        icon: Compass,
        match: (value: string) => value === "/radar" || value.startsWith("/radar/")
      },
      {
        href: "/analyses",
        label: "Análises",
        icon: BarChart2,
        match: (value: string) => value === "/analyses" || value.startsWith("/analyses/")
      },
      canAccessMap
        ? {
            href: "/mapa",
            label: copy.mapLabel,
            icon: Map,
            match: (value: string) => value === "/mapa" || value.startsWith("/mapa/")
          }
        : null,
      canAccessCompetitor
        ? {
            href: "/analyses",
            label: copy.competitorLabel,
            icon: FileSearch,
            match: (value: string) => value === "/analyses" || value.startsWith("/analyses/")
          }
        : null,
      canAccessQualificationCenter
        ? {
            href: "/ferramentas/habilitacao",
            label: copy.qualificationLabel,
            icon: FileCheck2,
            match: (value: string) =>
              value === "/ferramentas/habilitacao" ||
              value.startsWith("/ferramentas/habilitacao/")
          }
        : null,
      canAccessBidAutomation
        ? {
            href: "/opportunities/bidding",
            label: copy.biddingLabel,
            icon: Gavel,
            match: (value: string) =>
              value === "/opportunities/bidding" ||
              value.startsWith("/opportunities/bidding/")
          }
        : null,
      canAccessReports
        ? {
            href: "/reports",
            label: copy.reportsLabel,
            icon: FileText
          }
        : null,
      {
        href: "/agenda",
        label: "Agenda",
        icon: CalendarDays,
        match: (value: string) => value === "/agenda" || value.startsWith("/agenda/")
      },
      {
        href: "/ferramentas",
        label: copy.toolsLabel,
        icon: Lightbulb,
        match: (value: string) =>
          value === "/ferramentas" || value.startsWith("/ferramentas/")
      }
    ] as Array<NavItem | null>).filter((item): item is NavItem => item != null);

    if (canAccessChatMonitoring) {
      items.splice(3, 0, {
        href: "/monitoring",
        label: copy.monitoringLabel,
        icon: Activity,
        match: (value: string) =>
          value === "/monitoring" || value.startsWith("/monitoring/")
      });
    }

    return items;
  }, [
    canAccessBidAutomation,
    canAccessChatMonitoring,
    canAccessCompetitor,
    canAccessMap,
    canAccessQualificationCenter,
    canAccessReports,
    copy.biddingLabel,
    copy.competitorLabel,
    copy.mapLabel,
    copy.monitoringLabel,
    copy.qualificationLabel,
    copy.radarLabel,
    copy.reportsLabel,
    copy.toolsLabel
  ]);

  const secondaryItems = useMemo<NavItem[]>(() => {
    const items: NavItem[] = [
      {
        href: "/account",
        label: copy.settingsLabel,
        icon: Settings
      },
      {
        href: "/pricing",
        label: copy.plansLabel,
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
  }, [copy.adminLabel, copy.plansLabel, copy.privacyLabel, copy.settingsLabel, isAdmin]);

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
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#2563EB]">
            <svg viewBox="0 0 24 24" className="h-5 w-5 text-white" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="20 6 9 17 4 12" />
            </svg>
          </div>
          {!desktopCollapsed && (
            <span className="text-base font-semibold leading-none tracking-tight">
              <span className="text-white">Licita</span>
              <span className="text-[#2563EB]">Check</span>
            </span>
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
          "flex-1 overflow-y-auto py-4",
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
              U
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-white">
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

  return (
    <Link
      href={item.href as Route}
      title={collapsed ? item.label : undefined}
      onClick={onClick}
      className={cn(
        "flex items-center rounded-xl py-2.5 text-sm font-medium transition-all duration-150",
        collapsed ? "justify-center px-2" : "gap-3 px-3",
        isActive
          ? "bg-[#2563EB] text-white shadow-sm"
          : "text-white/60 hover:bg-white/10 hover:text-white"
      )}
    >
      <Icon className="h-4 w-4 shrink-0" />
      {!collapsed && <span>{item.label}</span>}
    </Link>
  );
}
