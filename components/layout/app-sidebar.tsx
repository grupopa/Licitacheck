"use client";

import type { Route } from "next";
import Link from "next/link";
import { usePathname } from "next/navigation";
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
  Target,
  TriangleAlert,
  WalletCards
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

export function AppSidebar({
  isAdmin,
  planName,
  planKey,
  theme,
  copy
}: {
  isAdmin: boolean;
  planName: string;
  planKey: "FREE_TRIAL" | "STARTER" | "PRO" | "ENTERPRISE";
  theme: "light" | "dark";
  copy: InternalContentPayload["sidebar"];
}) {
  const pathname = usePathname();
  const isDark = theme === "dark";
  const canAccessMap = canAccessWorkspaceModule(planKey, "MAP");
  const canAccessReports = canAccessWorkspaceModule(planKey, "REPORTS");
  const canAccessCompetitor = canAccessWorkspaceModule(planKey, "COMPETITOR_ANALYSIS");
  const canAccessBidAutomation = canAccessToolSuiteFeature(planKey, "BID_AUTOMATION");
  const canAccessChatMonitoring = canAccessToolSuiteFeature(planKey, "CHAT_MONITORING");
  const canAccessQualificationCenter = canAccessToolSuiteFeature(
    planKey,
    "QUALIFICATION_CENTER"
  );

  const primaryItems: NavItem[] = [
    {
      href: "/dashboard",
      label: copy.dashboardLabel,
      icon: LayoutDashboard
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
    {
      href: "/opportunities",
      label: copy.pipelineLabel,
      icon: Target,
      match: (value: string) =>
        value === "/opportunities" ||
        (value.startsWith("/opportunities/") && !value.startsWith("/opportunities/bidding"))
    },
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
  ].filter((item): item is NavItem => item != null);

  if (canAccessChatMonitoring) {
    primaryItems.splice(3, 0, {
      href: "/monitoring",
      label: copy.monitoringLabel,
      icon: Activity,
      match: (value: string) => value === "/monitoring" || value.startsWith("/monitoring/")
    });
  }

  const secondaryItems: NavItem[] = [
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
    secondaryItems.unshift({
      href: "/admin",
      label: copy.adminLabel,
      icon: ShieldCheck
    });
    secondaryItems.splice(1, 0, {
      href: "/admin/privacy",
      label: copy.privacyLabel,
      icon: TriangleAlert,
      match: (value) => value === "/admin/privacy" || value.startsWith("/admin/privacy/")
    });
  }

  return (
    <aside
      className={cn(
        "sticky top-0 hidden h-screen w-[276px] shrink-0 border-r print:hidden lg:flex lg:flex-col",
        isDark ? "border-[#1E2A44] bg-[#0A1324]" : "border-[#E5E7EB] bg-white"
      )}
    >
      <div className={cn("border-b px-4 py-4", isDark ? "border-[#1E2A44]" : "border-[#E5E7EB]")}>
        <Link
          href={"/dashboard" as Route}
          className={cn(
            "group -m-1 flex items-center gap-3 rounded-xl p-1 transition-colors",
            isDark ? "hover:bg-[#14213A]" : "hover:bg-[#F5F7FA]"
          )}
        >
          <LicitacheckMark className="h-11 w-11 rounded-xl" />
          <div className="min-w-0">
            <p className={cn("truncate text-base font-semibold group-hover:text-[#2563EB]", isDark ? "text-[#F8FAFC]" : "text-[#0B0F1A]")}>
              {APP_NAME}
            </p>
            <p className={cn("mt-0.5 truncate text-xs", isDark ? "text-[#94A3B8]" : "text-[#475467]")}>
              {planName}
            </p>
          </div>
        </Link>
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-4">
        <SidebarGroup label={copy.operationLabel} theme={theme}>
          {primaryItems.map((item) => (
            <SidebarLink key={item.label} item={item} pathname={pathname} theme={theme} />
          ))}
        </SidebarGroup>

        <SidebarGroup label={copy.accountLabel} theme={theme}>
          {secondaryItems.map((item) => (
            <SidebarLink key={item.label} item={item} pathname={pathname} theme={theme} />
          ))}
        </SidebarGroup>
      </div>

      {copy.showFooter ? (
      <div className={cn("border-t px-4 py-4", isDark ? "border-[#1E2A44]" : "border-[#E5E7EB]")}>
        <div
          className={cn(
            "rounded-lg border px-3 py-3",
            isDark ? "border-[#2B3A55] bg-[#0F172A]" : "border-[#E5E7EB] bg-[#F5F7FA]"
          )}
        >
          <p className={cn("text-[11px] font-semibold uppercase tracking-[0.2em]", isDark ? "text-[#94A3B8]" : "text-[#9CA3AF]")}>
            {copy.footerTitle}
          </p>
          <p className={cn("mt-2 text-xs leading-6", isDark ? "text-[#CBD5E1]" : "text-[#475467]")}>
            {copy.footerText}
          </p>
        </div>
      </div>
      ) : null}
    </aside>
  );
}

function SidebarGroup({
  label,
  children,
  theme
}: {
  label: string;
  children: React.ReactNode;
  theme: "light" | "dark";
}) {
  const isDark = theme === "dark";

  return (
    <section className="mb-5">
      <p className={cn("px-2 text-[11px] font-semibold uppercase tracking-[0.2em]", isDark ? "text-[#94A3B8]" : "text-[#9CA3AF]")}>
        {label}
      </p>
      <nav className="mt-2 space-y-1">{children}</nav>
    </section>
  );
}

function SidebarLink({
  item,
  pathname,
  theme
}: {
  item: NavItem;
  pathname: string;
  theme: "light" | "dark";
}) {
  const isDark = theme === "dark";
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
          ? isDark
            ? "bg-[#1E3A8A]/35 text-[#93C5FD]"
            : "bg-[#EFF6FF] text-[#2563EB]"
          : isDark
            ? "text-[#CBD5E1] hover:bg-[#14213A] hover:text-[#F8FAFC]"
            : "text-[#475467] hover:bg-[#F5F7FA] hover:text-[#0B0F1A]"
      )}
    >
      <Icon className="h-4 w-4 shrink-0" />
      <span>{item.label}</span>
    </Link>
  );
}
