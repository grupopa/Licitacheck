import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";

import { adminCreatePortalUserSchema } from "@/lib/validators";
import { recordAdminAuditLog } from "@/server/admin/admin-audit-service";
import { requireAdminPermissionForApi } from "@/server/admin/admin-permission-service";
import {
  createAdminPortalUser,
  listAdminPortalUsers
} from "@/server/admin/admin-service";
import {
  getRequestMetadata,
} from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";

export async function GET(request: Request) {
  try {
    await requireAdminPermissionForApi(request, "TEAM_MANAGE");
    const users = await listAdminPortalUsers();

    return NextResponse.json(
      {
        users: users.map((user) => ({
          id: user.id,
          name: user.name,
          email: user.email,
          createdAt: user.createdAt.toISOString(),
          lastSessionAt: user.lastSessionAt ? user.lastSessionAt.toISOString() : null,
          analysesCount: user.analysesCount,
          permissions: user.permissions
        }))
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
      route: "GET /api/admin/users",
      fallbackMessage: "Falha ao listar usuários administrativos."
    });
  }
}

export async function POST(request: Request) {
  try {
    const { admin } = await requireAdminPermissionForApi(request, "TEAM_MANAGE");
    const payload = adminCreatePortalUserSchema.parse(await request.json());
    const metadata = await getRequestMetadata();
    const user = await createAdminPortalUser({
      name: payload.name,
      email: payload.email,
      password: payload.password,
      permissions: payload.permissions,
      creatorIpAddress: metadata.ipAddress,
      creatorUserAgent: metadata.userAgent
    });

    revalidatePath("/admin");
    revalidatePath("/admin/equipe");

    await recordAdminAuditLog({
      adminUserId: admin.id,
      action: "admin_user_created",
      resourceType: "admin_user",
      resourceId: user.id,
      metadata: {
        email: user.email,
        permissions: payload.permissions
      }
    });

    return NextResponse.json(
      {
        ok: true,
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          permissions: payload.permissions
        }
      },
      {
        status: 201,
        headers: {
          "Cache-Control": "no-store"
        }
      }
    );
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "POST /api/admin/users",
      fallbackMessage: "Falha ao criar usuário administrativo."
    });
  }
}
