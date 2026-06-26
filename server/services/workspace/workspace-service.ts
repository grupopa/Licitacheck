import crypto from "crypto";
import { prisma } from "@/server/db";
import { AppError } from "@/server/errors/app-error";
import type { WorkspaceRole } from "@prisma/client";

export async function createWorkspace(input: {
  ownerId: string;
  name: string;
  cnpj?: string;
  planKey?: string;
}) {
  const workspace = await prisma.workspace.create({
    data: {
      name: input.name,
      ownerId: input.ownerId,
      cnpj: input.cnpj,
      planKey: input.planKey ?? "STARTER",
    },
  });

  await prisma.workspaceMember.create({
    data: {
      workspaceId: workspace.id,
      userId: input.ownerId,
      role: "OWNER",
      invitedBy: input.ownerId,
    },
  });

  return workspace;
}

export async function getWorkspaceByOwner(userId: string) {
  const workspace = await prisma.workspace.findFirst({
    where: { ownerId: userId },
    include: {
      members: {
        select: {
          id: true,
          userId: true,
          role: true,
          joinedAt: true,
        },
      },
    },
  });

  return workspace;
}

export async function inviteMember(input: {
  workspaceId: string;
  email: string;
  role: WorkspaceRole;
  invitedBy: string;
}) {
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  const tokenHash = crypto.createHash("sha256").update(`${input.workspaceId}:${input.email}:${Date.now()}`).digest("hex");

  return prisma.workspaceInvitation.create({
    data: {
      workspaceId: input.workspaceId,
      email: input.email,
      role: input.role,
      invitedBy: input.invitedBy,
      expiresAt,
      tokenHash,
    },
  });
}

export async function listMembers(workspaceId: string) {
  return prisma.workspaceMember.findMany({
    where: { workspaceId },
    orderBy: { joinedAt: "asc" },
  });
}

export async function updateMemberRole(input: {
  workspaceId: string;
  userId: string;
  role: WorkspaceRole;
}) {
  const member = await prisma.workspaceMember.findUnique({
    where: {
      workspaceId_userId: {
        workspaceId: input.workspaceId,
        userId: input.userId,
      },
    },
  });

  if (!member) {
    throw new AppError({ message: "Membro não encontrado.", code: "NOT_FOUND", statusCode: 404 });
  }

  if (member.role === "OWNER") {
    throw new AppError({ message: "Não é possível alterar o papel do owner.", code: "FORBIDDEN", statusCode: 403 });
  }

  return prisma.workspaceMember.update({
    where: { id: member.id },
    data: { role: input.role },
  });
}

export async function removeMember(input: {
  workspaceId: string;
  userId: string;
}) {
  const member = await prisma.workspaceMember.findUnique({
    where: {
      workspaceId_userId: {
        workspaceId: input.workspaceId,
        userId: input.userId,
      },
    },
  });

  if (!member) return;

  if (member.role === "OWNER") {
    throw new AppError({ message: "Não é possível remover o owner.", code: "FORBIDDEN", statusCode: 403 });
  }

  await prisma.workspaceMember.delete({ where: { id: member.id } });
}