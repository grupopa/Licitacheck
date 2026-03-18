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
    email: string;
    planName: string;
    isAdmin: boolean;
  } | null;
}) {
  const pathname = usePathname();

  if (!user || isPublicPath(pathname)) {
    return <div className="subtle-grid min-h-screen">{children}</div>;
  }

  return (
    <div className="subtle-grid min-h-screen">
      <div className="mx-auto flex min-h-screen max-w-[1680px] gap-5 px-4 py-5 print:block print:max-w-none print:px-0 print:py-0 lg:px-6 lg:py-6">
        <AppSidebar isAdmin={user.isAdmin} planName={user.planName} />
        <div className="flex min-h-[calc(100vh-2.5rem)] flex-1 flex-col gap-5 print:min-h-0 print:gap-0">
          <AppHeader
            userName={user.name}
            userEmail={user.email}
            planName={user.planName}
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
