import {
  ADMIN_PERMISSION_VALUES,
  type AdminPermissionKey
} from "@/lib/admin-permissions";
import { prisma } from "@/server/infra/database/db";
import { AppError } from "@/server/errors/app-error";
import { requireCurrentAdminForApi } from "@/server/auth/session";

const ALL_ADMIN_PERMISSIONS = ADMIN_PERMISSION_VALUES as readonly AdminPermissionKey[];

function normalizePermissionList(permissions: readonly AdminPermissionKey[]) {
  return [...new Set(permissions)] as AdminPermissionKey[];
}

export function getAllAdminPermissions() {
  return [...ALL_ADMIN_PERMISSIONS];
}

export async function getAdminPermissionSet(userId: string) {
  const grants = await prisma.adminPermissionGrant.findMany({
    where: {
      userId
    },
    select: {
      permission: true
    }
  });

  if (grants.length === 0) {
    // Compatibilidade: admins legados continuam com acesso total até receberem grants explícitos.
    return new Set<AdminPermissionKey>(ALL_ADMIN_PERMISSIONS);
  }

  return new Set<AdminPermissionKey>(grants.map((grant) => grant.permission));
}

export async function requireAdminPermissionForApi(
  request: Request,
  requiredPermission: AdminPermissionKey
) {
  const admin = await requireCurrentAdminForApi(request);
  const permissionSet = await getAdminPermissionSet(admin.id);

  if (!permissionSet.has(requiredPermission)) {
    throw new AppError({
      message: "Você não possui permissão para esta ação administrativa.",
      code: "ADMIN_PERMISSION_DENIED",
      statusCode: 403,
      exposeMessage: true
    });
  }

  return {
    admin,
    permissionSet
  };
}

export async function updateAdminPermissions(input: {
  userId: string;
  permissions: readonly AdminPermissionKey[];
}) {
  const uniquePermissions = normalizePermissionList(input.permissions);

  await prisma.$transaction([
    prisma.adminPermissionGrant.deleteMany({
      where: {
        userId: input.userId
      }
    }),
    ...(uniquePermissions.length > 0
      ? [
          prisma.adminPermissionGrant.createMany({
            data: uniquePermissions.map((permission) => ({
              userId: input.userId,
              permission
            })),
            skipDuplicates: true
          })
        ]
      : [])
  ]);
}
