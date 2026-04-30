"use client";

import type { Route } from "next";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { memo, useMemo, useState } from "react";
import {
  Activity,
  Compass,
  FileCheck2,
  FileSearch,
  FileText,
  Gavel,
  Lightbulb,
  LayoutDashboard,
  Map,
  Settings,
  ShieldCheck,
  TriangleAlert,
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
  const isDark = theme === "dark";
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
              value === "/ferramentas/habilitacao" || value.startsWith("/ferramentas/habilitacao/")
          }
        : null,
      canAccessBidAutomation
        ? {
            href: "/opportunities/bidding",
            label: copy.biddingLabel,
            icon: Gavel,
            match: (value: string) => value === "/opportunities/bidding" || value.startsWith("/opportunities/bidding/")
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
        href: "/ferramentas",
        label: copy.toolsLabel,
        icon: Lightbulb,
        match: (value: string) => value === "/ferramentas" || value.startsWith("/ferramentas/")
      }
    ] as Array<NavItem | null>).filter((item): item is NavItem => item != null);

    if (canAccessChatMonitoring) {
      items.splice(3, 0, {
        href: "/monitoring",
        label: copy.monitoringLabel,
        icon: Activity,
        match: (value: string) => value === "/monitoring" || value.startsWith("/monitoring/")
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
        match: (value) => value === "/admin/privacy" || value.startsWith("/admin/privacy/")
      });
    }

    return items;
  }, [copy.adminLabel, copy.plansLabel, copy.privacyLabel, copy.settingsLabel, isAdmin]);

  const sidebarContent = (
    <>
      <div className={cn("border-b border-border/80 py-4", desktopCollapsed ? "px-3" : "px-4")}>
        <div className={cn("flex items-center", desktopCollapsed ? "justify-center" : "justify-between gap-3")}>
          <Link
            href={"/dashboard" as Route}
            className={cn(
              "group -m-1 flex items-center rounded-xl p-1 transition-colors",
              desktopCollapsed ? "justify-center" : "gap-3",
              "hover:bg-muted/70"
            )}
            title={desktopCollapsed ? APP_NAME : undefined}
            onClick={onCloseMobile}
          >
            <LicitacheckMark className="h-11 w-11 rounded-xl" />
            {!desktopCollapsed ? (
              <div className="min-w-0">
                <p className="truncate text-base font-semibold text-foreground group-hover:text-primary">
                  {APP_NAME}
                </p>
                <p className="mt-0.5 truncate text-xs text-muted-foreground">
                  {planName}
                </p>
              </div>
            ) : null}
          </Link>

          {onCloseMobile && !desktopCollapsed ? (
            <button
              type="button"
              onClick={onCloseMobile}
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-border/80 bg-card text-muted-foreground transition-colors hover:bg-muted hover:text-foreground lg:hidden"
              title="Fechar menu"
            >
              <X className="h-4 w-4" />
            </button>
          ) : null}
        </div>
      </div>

      <div className={cn("flex-1 overflow-y-auto py-4", desktopCollapsed ? "px-2" : "px-3")}>
        <SidebarGroup label={copy.operationLabel} theme={theme} collapsed={desktopCollapsed}>
          {primaryItems.map((item) => (
            <SidebarLink
              key={item.label}
              item={item}
              pathname={pathname}
              theme={theme}
              collapsed={desktopCollapsed}
              onClick={onCloseMobile}
            />
          ))}
        </SidebarGroup>

        <SidebarGroup label={copy.accountLabel} theme={theme} collapsed={desktopCollapsed}>
          {secondaryItems.map((item) => (
            <SidebarLink
              key={item.label}
              item={item}
              pathname={pathname}
              theme={theme}
              collapsed={desktopCollapsed}
              onClick={onCloseMobile}
            />
          ))}
        </SidebarGroup>
      </div>

      {copy.showFooter && !desktopCollapsed ? (
        <div className="border-t border-border/80 px-4 py-4">
          <div
            className={cn(
              "subtle-card px-3 py-3"
            )}
          >
            <p className="panel-label">
              {copy.footerTitle}
            </p>
            <p className="mt-2 text-xs leading-6 text-muted-foreground">
              {copy.footerText}
            </p>
          </div>
        </div>
      ) : null}
    </>
  );

  return (
    <>
      <aside
        onMouseEnter={() => {
          if (collapsed) {
            setHoverExpanded(true);
          }
        }}
        onMouseLeave={() => {
          setHoverExpanded(false);
        }}
        className={cn(
          "sticky top-0 hidden h-screen shrink-0 border-r transition-[width] duration-200 ease-out print:hidden lg:flex lg:flex-col",
          desktopCollapsed ? "w-[72px]" : "w-[240px]",
          isDark ? "border-border bg-card/95" : "border-border bg-card/95"
        )}
      >
        {sidebarContent}
      </aside>

      <div
        className={cn(
          "fixed inset-0 z-40 bg-[#020617]/70 backdrop-blur-[2px] transition-opacity lg:hidden",
          mobileOpen ? "pointer-events-auto opacity-100" : "pointer-events-none opacity-0"
        )}
        onClick={onCloseMobile}
      />

      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-50 flex w-[min(88vw,320px)] max-w-full flex-col border-r border-border bg-card/98 shadow-[0_30px_80px_-30px_rgba(2,6,23,0.95)] transition-transform lg:hidden",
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
  theme,
  collapsed
}: {
  label: string;
  children: React.ReactNode;
  theme: "light" | "dark";
  collapsed: boolean;
}) {
  return (
    <section className="mb-5">
      {!collapsed ? (
        <p className="px-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
          {label}
        </p>
      ) : null}
      <nav className="mt-2 space-y-1">{children}</nav>
    </section>
  );
}

function SidebarLink({
  item,
  pathname,
  theme,
  collapsed,
  onClick
}: {
  item: NavItem;
  pathname: string;
  theme: "light" | "dark";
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
        "flex items-center rounded-xl py-2 text-sm font-medium transition-colors",
        collapsed ? "justify-center px-2" : "gap-3 px-3",
        isActive
          ? "bg-primary/10 text-primary"
          : "text-muted-foreground hover:bg-muted/75 hover:text-foreground"
      )}
    >
      <Icon className="h-4 w-4 shrink-0" />
      {!collapsed ? <span>{item.label}</span> : null}
    </Link>
  );
}
