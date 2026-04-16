import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";

import { adminUserLifecycleActionSchema } from "@/lib/validators";
import { buildAppAuthUrl } from "@/server/auth/auth-url";
import { getRequestMetadata, setCurrentSessionCookie } from "@/server/auth/session";
import { recordAdminAuditLog } from "@/server/admin/admin-audit-service";
import { requireAdminPermissionForApi } from "@/server/admin/admin-permission-service";
import {
  blockUserByAdmin,
  createUserImpersonationSession,
  deleteUserByAdmin,
  forceLogoutUserSessions,
  resetUserPasswordByAdmin,
  unblockUserByAdmin
} from "@/server/admin/admin-user-lifecycle-service";
import { handleApiRouteError } from "@/server/http/api-response";

type Params = {
  params: Promise<{
    userId: string;
  }>;
};

export async function POST(request: Request, { params }: Params) {
  const { userId } = await params;

  try {
    const { admin } = await requireAdminPermissionForApi(request, "TEAM_MANAGE");
    const payload = adminUserLifecycleActionSchema.parse(await request.json());
    const metadata = await getRequestMetadata();

    switch (payload.action) {
      case "BLOCK": {
        const result = await blockUserByAdmin({
          userId
        });

        await recordAdminAuditLog({
          adminUserId: admin.id,
          action: "user_blocked",
          resourceType: "user",
          resourceId: userId,
          metadata: {
            revokedSessions: result.revokedSessions
          }
        });
        break;
      }
      case "UNBLOCK": {
        await unblockUserByAdmin({
          userId
        });

        await recordAdminAuditLog({
          adminUserId: admin.id,
          action: "user_unblocked",
          resourceType: "user",
          resourceId: userId
        });
        break;
      }
      case "FORCE_LOGOUT": {
        const result = await forceLogoutUserSessions({
          userId
        });

        await recordAdminAuditLog({
          adminUserId: admin.id,
          action: "user_force_logout",
          resourceType: "user",
          resourceId: userId,
          metadata: {
            revokedSessions: result.revokedSessions
          }
        });
        break;
      }
      case "RESET_PASSWORD": {
        const result = await resetUserPasswordByAdmin({
          userId,
          newPassword: payload.newPassword
        });

        await recordAdminAuditLog({
          adminUserId: admin.id,
          action: "user_password_reset_by_admin",
          resourceType: "user",
          resourceId: userId,
          metadata: {
            revokedSessions: result.revokedSessions
          }
        });

        revalidatePath("/admin/usuarios");

        return NextResponse.json(
          {
            ok: true,
            password: result.password
          },
          {
            headers: {
              "Cache-Control": "no-store"
            }
          }
        );
      }
      case "DELETE": {
        await deleteUserByAdmin({
          actorUserId: admin.id,
          targetUserId: userId
        });

        await recordAdminAuditLog({
          adminUserId: admin.id,
          action: "user_deleted",
          resourceType: "user",
          resourceId: userId
        });
        break;
      }
      case "IMPERSONATE": {
        const session = await createUserImpersonationSession({
          actorUserId: admin.id,
          targetUserId: userId,
          userAgent: metadata.userAgent,
          ipAddress: metadata.ipAddress
        });

        await setCurrentSessionCookie(session.token, session.expiresAt);
        await recordAdminAuditLog({
          adminUserId: admin.id,
          action: "user_impersonated",
          resourceType: "user",
          resourceId: userId
        });

        return NextResponse.json(
          {
            ok: true,
            redirectTo: buildAppAuthUrl("/dashboard")
          },
          {
            headers: {
              "Cache-Control": "no-store"
            }
          }
        );
      }
      default:
        break;
    }

    revalidatePath("/admin");
    revalidatePath("/admin/usuarios");
    revalidatePath("/dashboard");

    return NextResponse.json(
      {
        ok: true
      },
      {
        headers: {
          "Cache-Control": "no-store"
        }
      }
    );
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "POST /api/admin/users/[userId]/lifecycle",
      fallbackMessage: "Falha ao executar ação de ciclo de vida do usuário.",
      context: {
        userId
      }
    });
  }
}
