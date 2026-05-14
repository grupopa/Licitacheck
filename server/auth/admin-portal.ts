import type { Route } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";

import {
  buildAdminPortalUrl,
  buildAppAuthUrl,
  isAdminPortalHost
} from "@/server/auth/auth-url";
import type { AdminPermissionKey } from "@/lib/admin-permissions";
import { getAdminPermissionSet } from "@/server/admin/admin-permission-service";
import { getCurrentUser } from "@/server/auth/session";

const ADMIN_PORTAL_HOME_BY_PERMISSION: ReadonlyArray<{
  permission: AdminPermissionKey;
  path: Route;
}> = [
  { permission: "DASHBOARD_VIEW", path: "/admin" },
  { permission: "TEAM_MANAGE", path: "/admin/usuarios" as Route },
  { permission: "PAGES_EDIT", path: "/admin/configuracoes" as Route },
  { permission: "BILLING_VIEW", path: "/admin/financeiro" as Route },
  { permission: "PRIVACY_VIEW", path: "/admin/privacy" }
];

export function resolveAdminPortalHomePath(permissionSet: Set<AdminPermissionKey>): Route {
  for (const item of ADMIN_PORTAL_HOME_BY_PERMISSION) {
    if (permissionSet.has(item.permission)) {
      return item.path;
    }
  }

  return "/admin-login";
}

export async function requireAdminPortalPageAccess(
  pathname: string,
  requiredPermission?: AdminPermissionKey
) {
  const requestHeaders = await headers();
  const requestHost =
    requestHeaders.get("x-forwarded-host") ?? requestHeaders.get("host");

  if (!isAdminPortalHost(requestHost)) {
    redirect(buildAdminPortalUrl(pathname, requestHost) as Route);
  }

  const user = await getCurrentUser().catch(() => null);

  if (!user) {
    redirect("/admin-login" as Route);
  }

  if (user.role !== "ADMIN") {
    redirect(buildAppAuthUrl("/dashboard") as Route);
  }

  if (requiredPermission) {
    const permissionSet = await getAdminPermissionSet(user.id).catch(() => null);

    if (!permissionSet) {
      // DB failure loading permissions — fail open for ADMIN role (consistent with legacy
      // admins that have no explicit grants and get full access by default).
      return user;
    }

    const fallbackPath = resolveAdminPortalHomePath(permissionSet);

    if (!permissionSet.has(requiredPermission)) {
      if (fallbackPath === pathname) {
        redirect("/admin-login" as Route);
      }

      redirect(fallbackPath);
    }
  }

  return user;
}
