import { AppShellClient } from "@/components/layout/app-shell-client";
import type { AdminPermissionKey } from "@/lib/admin-permissions";
import {
  getAdminPermissionSet
} from "@/server/admin/admin-permission-service";
import { isSuperAdminEmail } from "@/server/admin/admin-access-service";
import { getCurrentUser } from "@/server/auth/session";

export async function AppShell({ children }: { children: React.ReactNode }) {
  const currentUser = await getCurrentUser().catch(() => null);
  let adminPermissions: AdminPermissionKey[] = [];

  if (currentUser?.role === "ADMIN") {
    adminPermissions = [...(await getAdminPermissionSet(currentUser.id)).values()];
  }

  return (
    <AppShellClient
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
}
