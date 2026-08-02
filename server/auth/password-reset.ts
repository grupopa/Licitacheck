import { createHash, randomBytes } from "node:crypto";

import { getPasswordPolicyIssues } from "@/lib/security/password-policy";
import {
  findUsersByInsensitiveEmail,
  normalizeEmailAddress
} from "@/server/auth/email-address";
import { buildPublicSiteUrl } from "@/server/auth/auth-url";
import { hashPassword, verifyPassword } from "@/server/auth/password";
import { serverEnv } from "@/server/config/env";
import { prisma } from "@/server/infra/database/db";
import { AppError } from "@/server/errors/app-error";
import { logger } from "@/server/infra/logging/logger";
import { sendEmail } from "@/server/infra/notifications/email/email-service";

const passwordResetLogger = logger.child({
  scope: "password-reset"
});

/**
 * Invalida todas as sessões do usuário exceto a sessão atual (mantida via keepSessionTokenHash).
 * Chamado após mudança de senha para proteção contra session fixation.
 */
export async function rotateSessionsOnSecurityEvent(input: {
  userId: string;
  keepSessionTokenHash?: string | null;
}) {
  await prisma.userSession.deleteMany({
    where: {
      userId: input.userId,
      ...(input.keepSessionTokenHash
        ? { sessionTokenHash: { not: input.keepSessionTokenHash } }
        : {}),
    },
  });
}

const PASSWORD_RESET_TTL_HOURS = 2;

function hashResetToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

function buildResetExpiryDate() {
  return new Date(Date.now() + PASSWORD_RESET_TTL_HOURS * 60 * 60 * 1000);
}

function buildResetUrl(token: string) {
  const url = new URL("/reset-password", serverEnv.APP_BASE_URL);
  url.searchParams.set("token", token);
  return url.toString();
}

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function buildPasswordResetEmail(input: {
  name: string;
  resetUrl: string;
  expiresAt: Date;
}) {
  const expiryText = input.expiresAt.toLocaleString("pt-BR", {
    dateStyle: "short",
    timeStyle: "short"
  });

  const safeName = escapeHtml(input.name);
  const safeResetUrl = escapeHtml(input.resetUrl);
  const safeExpiryText = escapeHtml(expiryText);

  return {
    subject: "Recuperacao de senha LicitaCheck",
    text: `Ola, ${input.name}.\n\nRecebemos um pedido para redefinir sua senha no LicitaCheck.\n\nUse este link para criar uma nova senha:\n${input.resetUrl}\n\nO link expira em ${expiryText}.\n\nSe voce nao solicitou, pode ignorar este e-mail.`,
    html: `
      <div style="font-family:Arial,sans-serif;color:#0f172a;line-height:1.6">
        <h2 style="margin-bottom:8px">Recuperacao de senha</h2>
        <p>Ola, ${safeName}.</p>
        <p>Recebemos um pedido para redefinir sua senha no LicitaCheck.</p>
        <p style="margin:24px 0">
          <a href="${safeResetUrl}" style="display:inline-block;padding:12px 20px;border-radius:999px;background:#2563EB;color:#ffffff;text-decoration:none;font-weight:600">
            Redefinir senha
          </a>
        </p>
        <p>Se preferir, copie e cole este link:</p>
        <p style="word-break:break-all">${safeResetUrl}</p>
        <p>Esse link expira em ${safeExpiryText}.</p>
        <p>Se voce nao solicitou essa alteracao, ignore este e-mail.</p>
      </div>
    `
  };
}

function buildPasswordChangedEmail(input: {
  name: string;
  changedAt: Date;
  ipAddress?: string | null;
  userAgent?: string | null;
}) {
  const changedAtText = input.changedAt.toLocaleString("pt-BR", {
    dateStyle: "short",
    timeStyle: "short"
  });
  const safeName = escapeHtml(input.name);
  const safeChangedAt = escapeHtml(changedAtText);
  const ipLabel = input.ipAddress?.trim() || "Nao informado";
  const deviceLabel = input.userAgent?.trim() || "Nao informado";
  const safeIpLabel = escapeHtml(ipLabel);
  const safeDeviceLabel = escapeHtml(deviceLabel);
  const accountUrl = buildPublicSiteUrl("/account");
  const safeAccountUrl = escapeHtml(accountUrl);

  return {
    subject: "Senha alterada na sua conta LicitaCheck",
    text: [
      `Ola, ${input.name}.`,
      "",
      "Sua senha foi alterada com sucesso.",
      `Data/hora: ${changedAtText}`,
      `IP: ${ipLabel}`,
      `Dispositivo: ${deviceLabel}`,
      "",
      "Se nao foi voce, altere a senha novamente e encerre as sessoes ativas em:",
      accountUrl
    ].join("\n"),
    html: `
      <div style="font-family:Arial,sans-serif;color:#0f172a;line-height:1.6">
        <h2 style="margin-bottom:8px">Senha alterada</h2>
        <p>Ola, ${safeName}.</p>
        <p>Registramos uma alteracao de senha na sua conta.</p>
        <p><strong>Data/hora:</strong> ${safeChangedAt}<br/>
        <strong>IP:</strong> ${safeIpLabel}<br/>
        <strong>Dispositivo:</strong> ${safeDeviceLabel}</p>
        <p>Se nao foi voce, altere a senha novamente e encerre as sessoes ativas:</p>
        <p><a href="${safeAccountUrl}" style="color:#2563eb">${safeAccountUrl}</a></p>
      </div>
    `
  };
}

async function notifyPasswordChanged(input: {
  email: string;
  name: string;
  changedAt?: Date;
  ipAddress?: string | null;
  userAgent?: string | null;
}) {
  const changedAt = input.changedAt ?? new Date();
  const message = buildPasswordChangedEmail({
    name: input.name,
    changedAt,
    ipAddress: input.ipAddress,
    userAgent: input.userAgent
  });

  await sendEmail({
    to: input.email,
    subject: message.subject,
    text: message.text,
    html: message.html
  });
}

function assertPasswordPolicyOrThrow(input: {
  password: string;
  email: string;
  name: string;
}) {
  const passwordIssues = getPasswordPolicyIssues(input.password, {
    email: input.email,
    name: input.name
  });

  if (passwordIssues.length > 0) {
    throw new AppError({
      message: passwordIssues[0] ?? "Senha invalida.",
      code: "PASSWORD_POLICY_VIOLATION",
      statusCode: 400,
      exposeMessage: true
    });
  }
}

async function updatePasswordAndSecurityArtifacts(input: {
  userId: string;
  passwordHash: string;
  keepSessionTokenHash?: string | null;
}) {
  await prisma.$transaction([
    prisma.user.update({
      where: {
        id: input.userId
      },
      data: {
        passwordHash: input.passwordHash
      }
    }),
    prisma.passwordResetToken.deleteMany({
      where: {
        userId: input.userId
      }
    }),
    prisma.userSession.deleteMany({
      where: {
        userId: input.userId,
        ...(input.keepSessionTokenHash
          ? {
              tokenHash: {
                not: input.keepSessionTokenHash
              }
            }
          : {})
      }
    })
  ]);
}

export async function requestPasswordReset(email: string) {
  const normalizedEmail = normalizeEmailAddress(email);
  const users = await findUsersByInsensitiveEmail({
    email: normalizedEmail,
    take: 2
  });
  const user = users[0] ?? null;

  if (users.length > 1) {
    passwordResetLogger.error("Skipped password reset due duplicate e-mail identity.", {
      email: normalizedEmail,
      userIds: users.map((item) => item.id)
    });
    return;
  }

  if (!user) {
    passwordResetLogger.info("Ignored password reset request for unknown user.", {
      email: normalizedEmail
    });
    return;
  }

  const rawToken = randomBytes(32).toString("hex");
  const tokenHash = hashResetToken(rawToken);
  const expiresAt = buildResetExpiryDate();

  await prisma.passwordResetToken.deleteMany({
    where: {
      userId: user.id
    }
  });

  await prisma.passwordResetToken.create({
    data: {
      userId: user.id,
      tokenHash,
      expiresAt
    }
  });

  const resetUrl = buildResetUrl(rawToken);
  const message = buildPasswordResetEmail({
    name: user.name,
    resetUrl,
    expiresAt
  });

  await sendEmail({
    to: user.email,
    subject: message.subject,
    text: message.text,
    html: message.html
  });

  passwordResetLogger.info("Issued password reset link.", {
    userId: user.id,
    email: user.email
  });
}

export async function resetPasswordWithToken(input: {
  token: string;
  password: string;
}) {
  const tokenHash = hashResetToken(input.token.trim());
  const resetToken = await prisma.passwordResetToken.findUnique({
    where: {
      tokenHash
    },
    include: {
      user: true
    }
  });

  if (!resetToken) {
    throw new AppError({
      message: "O link de recuperação é inválido ou já foi utilizado.",
      code: "PASSWORD_RESET_INVALID",
      statusCode: 400,
      exposeMessage: true
    });
  }

  if (resetToken.expiresAt <= new Date()) {
    await prisma.passwordResetToken
      .delete({
        where: {
          id: resetToken.id
        }
      })
      .catch(() => undefined);

    throw new AppError({
      message: "O link de recuperacao expirou. Solicite um novo e-mail.",
      code: "PASSWORD_RESET_EXPIRED",
      statusCode: 400,
      exposeMessage: true
    });
  }

  assertPasswordPolicyOrThrow({
    password: input.password,
    email: resetToken.user.email,
    name: resetToken.user.name
  });

  const passwordHash = await hashPassword(input.password);

  await updatePasswordAndSecurityArtifacts({
    userId: resetToken.userId,
    passwordHash
  });

  passwordResetLogger.info("Reset user password and revoked sessions.", {
    userId: resetToken.userId,
    email: resetToken.user.email
  });

  void notifyPasswordChanged({
    email: resetToken.user.email,
    name: resetToken.user.name
  }).catch((error) => {
    passwordResetLogger.warn("Failed to send password changed notification after reset.", {
      userId: resetToken.userId,
      error
    });
  });
}

export async function changePasswordForAuthenticatedUser(input: {
  userId: string;
  currentPassword: string;
  newPassword: string;
  keepSessionTokenHash?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
}) {
  const user = await prisma.user.findUnique({
    where: {
      id: input.userId
    },
    select: {
      id: true,
      email: true,
      name: true,
      passwordHash: true
    }
  });

  if (!user?.passwordHash) {
    throw new AppError({
      message: "Conta sem senha configurada para alteracao direta.",
      code: "PASSWORD_CHANGE_NOT_AVAILABLE",
      statusCode: 400,
      exposeMessage: true
    });
  }

  const currentPasswordMatches = await verifyPassword(input.currentPassword, user.passwordHash);
  if (!currentPasswordMatches) {
    throw new AppError({
      message: "Senha atual invalida.",
      code: "CURRENT_PASSWORD_INVALID",
      statusCode: 400,
      exposeMessage: true
    });
  }

  const isSameAsCurrent = await verifyPassword(input.newPassword, user.passwordHash);
  if (isSameAsCurrent) {
    throw new AppError({
      message: "A nova senha precisa ser diferente da atual.",
      code: "PASSWORD_UNCHANGED",
      statusCode: 400,
      exposeMessage: true
    });
  }

  assertPasswordPolicyOrThrow({
    password: input.newPassword,
    email: user.email,
    name: user.name
  });

  const passwordHash = await hashPassword(input.newPassword);

  await updatePasswordAndSecurityArtifacts({
    userId: user.id,
    passwordHash,
    keepSessionTokenHash: input.keepSessionTokenHash ?? null
  });

  // Session rotation: invalidate all other sessions for security
  await rotateSessionsOnSecurityEvent({
    userId: user.id,
    keepSessionTokenHash: input.keepSessionTokenHash ?? null,
  });

  passwordResetLogger.info("Changed user password from account settings.", {
    userId: user.id,
    email: user.email
  });

  void notifyPasswordChanged({
    email: user.email,
    name: user.name,
    ipAddress: input.ipAddress ?? null,
    userAgent: input.userAgent ?? null
  }).catch((error) => {
    passwordResetLogger.warn("Failed to send password changed notification from account flow.", {
      userId: user.id,
      error
    });
  });
}
