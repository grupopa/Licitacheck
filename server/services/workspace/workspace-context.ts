import { prisma } from "@/server/db";
import { AppError } from "@/server/errors/app-error";

export type WorkspaceContext = {
  workspaceId: string;
  role: string;
};

export async function resolveWorkspaceForUser(userId: string): Promise<WorkspaceContext | null> {
  const membership = await prisma.workspaceMember.findFirst({
    where: { userId },
    select: { workspaceId: true, role: true },
    orderBy: { joinedAt: "asc" },
  });

  if (!membership) return null;

  return {
    workspaceId: membership.workspaceId,
    role: membership.role,
  };
}

export async function requireWorkspaceForUser(userId: string): Promise<WorkspaceContext> {
  const ctx = await resolveWorkspaceForUser(userId);
  if (!ctx) {
    throw new AppError({
      message: "Nenhum workspace encontrado. Crie ou aceite um convite.",
      code: "NOT_FOUND",
      statusCode: 404,
    });
  }
  return ctx;
}

export async function requireWorkspaceRole(
  userId: string,
  allowedRoles: string[]
): Promise<WorkspaceContext> {
  const ctx = await requireWorkspaceForUser(userId);
  if (!allowedRoles.includes(ctx.role)) {
    throw new AppError({
      message: "Sem permissão para esta ação no workspace.",
      code: "FORBIDDEN",
      statusCode: 403,
    });
  }
  return ctx;
}
