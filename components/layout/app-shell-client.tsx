"use client";

import { usePathname } from "next/navigation";

import { AppHeader } from "@/components/layout/app-header";
import { AppSidebar } from "@/components/layout/app-sidebar";

const PUBLIC_PATHS = new Set(["/", "/login", "/register", "/pricing"]);

function isPublicPath(pathname: string) {
  return PUBLIC_PATHS.has(pathname);
}

export function AppShellClient({
  children,
  user
}: {
  children: React.ReactNode;
  user: {
    name: string;
    planName: string;
    planKey: "FREE_TRIAL" | "STARTER" | "PRO" | "ENTERPRISE";
    isAdmin: boolean;
  } | null;
}) {
  const pathname = usePathname();

  if (!user || isPublicPath(pathname)) {
    return <div className="subtle-grid min-h-screen">{children}</div>;
  }

  return (
    <div className="subtle-grid min-h-screen">
      <div className="mx-auto flex min-h-screen max-w-[1520px] gap-4 px-3 py-4 print:block print:max-w-none print:px-0 print:py-0 lg:px-5 lg:py-5">
        <AppSidebar isAdmin={user.isAdmin} planName={user.planName} planKey={user.planKey} />
        <div className="flex min-h-[calc(100vh-2rem)] flex-1 flex-col gap-4 print:min-h-0 print:gap-0">
          <AppHeader
            userName={user.name}
            planName={user.planName}
            planKey={user.planKey}
            isAdmin={user.isAdmin}
          />
          <main className="flex-1 animate-fade-in pb-6 print:animate-none print:pb-0">
            {children}
          </main>
        </div>
      </div>
    </div>
  );
}
