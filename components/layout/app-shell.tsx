import { AppShellClient } from "@/components/layout/app-shell-client";
import type { AdminPermissionKey } from "@/lib/admin-permissions";
import {
  getAdminPermissionSet
} from "@/server/admin/admin-permission-service";
import { isSuperAdminEmail } from "@/server/admin/admin-access-service";
import { DEFAULT_INTERNAL_CONTENT, getInternalContent } from "@/server/admin/internal-content-service";
import { buildAppAuthUrl } from "@/server/auth/auth-url";
import { getCurrentUser } from "@/server/auth/session";

export async function AppShell({ children }: { children: React.ReactNode }) {
  try {
    const currentUser = await getCurrentUser().catch(() => null);
    const internalContent = currentUser
      ? await getInternalContent().catch(() => DEFAULT_INTERNAL_CONTENT)
      : DEFAULT_INTERNAL_CONTENT;
    let adminPermissions: AdminPermissionKey[] = [];

    if (currentUser?.role === "ADMIN") {
      adminPermissions = [
        ...(await getAdminPermissionSet(currentUser.id).catch(() => new Set<AdminPermissionKey>()))
          .values()
      ];
    }

    return (
      <AppShellClient
        appClientUrl={buildAppAuthUrl("/dashboard")}
        internalContent={internalContent}
        user={
          currentUser
            ? {
              name: currentUser.name,
              id: currentUser.id,
              email: currentUser.email,
              planName: currentUser.subscription.plan.name,
              planKey: currentUser.subscription.plan.key,
              isAdmin: currentUser.role === "ADMIN",
              adminPermissions,
              isSuperAdmin: currentUser.role === "ADMIN" ? isSuperAdminEmail(currentUser.email) : false
            }
        : null
        }
      >
        {children}
      </AppShellClient>
    );
  } catch {
    return (
      <AppShellClient
        appClientUrl={buildAppAuthUrl("/dashboard")}
        internalContent={DEFAULT_INTERNAL_CONTENT}
        user={null}
      >
        {children}
      </AppShellClient>
    );
  }
}
