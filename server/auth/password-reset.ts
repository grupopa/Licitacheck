import { createHash, randomBytes } from "node:crypto";

import { getPasswordPolicyIssues } from "@/lib/security/password-policy";
import { hashPassword } from "@/server/auth/password";
import { serverEnv } from "@/server/config/env";
import { prisma } from "@/server/db";
import { AppError } from "@/server/errors/app-error";
import { logger } from "@/server/logging/logger";
import { sendEmail } from "@/server/notifications/email/email-service";

const passwordResetLogger = logger.child({
  scope: "password-reset"
});

const PASSWORD_RESET_TTL_HOURS = 2;

function normalizeEmail(value: string) {
  return value.trim().toLowerCase();
}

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

export async function requestPasswordReset(email: string) {
  const normalizedEmail = normalizeEmail(email);
  const user = await prisma.user.findUnique({
    where: {
      email: normalizedEmail
    }
  });

  if (!user?.passwordHash) {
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
      message: "O link de recuperacao e invalido ou ja foi utilizado.",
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

  const passwordIssues = getPasswordPolicyIssues(input.password, {
    email: resetToken.user.email,
    name: resetToken.user.name
  });

  if (passwordIssues.length > 0) {
    throw new AppError({
      message: passwordIssues[0] ?? "Senha invalida.",
      code: "PASSWORD_POLICY_VIOLATION",
      statusCode: 400,
      exposeMessage: true
    });
  }

  const passwordHash = await hashPassword(input.password);

  await prisma.$transaction([
    prisma.user.update({
      where: {
        id: resetToken.userId
      },
      data: {
        passwordHash
      }
    }),
    prisma.passwordResetToken.deleteMany({
      where: {
        userId: resetToken.userId
      }
    }),
    prisma.userSession.deleteMany({
      where: {
        userId: resetToken.userId
      }
    })
  ]);

  passwordResetLogger.info("Reset user password and revoked sessions.", {
    userId: resetToken.userId,
    email: resetToken.user.email
  });
}
