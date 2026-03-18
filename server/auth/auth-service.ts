import { prisma } from "@/server/db";
import { AppError } from "@/server/errors/app-error";
import { logger } from "@/server/logging/logger";
import { ensureUserSubscription } from "@/server/billing/plan-service";
import { hashPassword, verifyPassword } from "@/server/auth/password";
import { createUserSession } from "@/server/auth/session";

const authLogger = logger.child({
  scope: "auth-service"
});

function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}

export async function registerUser(input: {
  name: string;
  email: string;
  password: string;
  role?: "ADMIN" | "CUSTOMER";
  userAgent?: string | null;
  ipAddress?: string | null;
}) {
  const email = normalizeEmail(input.email);
  const existingUser = await prisma.user.findUnique({
    where: {
      email
    }
  });

  if (existingUser) {
    throw new AppError({
      message: "Já existe uma conta com este e-mail.",
      code: "EMAIL_ALREADY_IN_USE",
      statusCode: 409
    });
  }

  const passwordHash = await hashPassword(input.password);

  const user = await prisma.user.create({
    data: {
      name: input.name.trim(),
      email,
      passwordHash,
      role: input.role ?? "CUSTOMER"
    }
  });

  await ensureUserSubscription(user.id);
  const session = await createUserSession({
    userId: user.id,
    userAgent: input.userAgent,
    ipAddress: input.ipAddress
  });

  authLogger.info("Registered user account.", {
    userId: user.id,
    email
  });

  return {
    user,
    session
  };
}

export async function authenticateUser(input: {
  email: string;
  password: string;
  userAgent?: string | null;
  ipAddress?: string | null;
}) {
  const email = normalizeEmail(input.email);
  const user = await prisma.user.findUnique({
    where: {
      email
    }
  });

  if (!user?.passwordHash) {
    throw new AppError({
      message: "E-mail ou senha inválidos.",
      code: "INVALID_CREDENTIALS",
      statusCode: 401
    });
  }

  const isPasswordValid = await verifyPassword(input.password, user.passwordHash);

  if (!isPasswordValid) {
    throw new AppError({
      message: "E-mail ou senha inválidos.",
      code: "INVALID_CREDENTIALS",
      statusCode: 401
    });
  }

  await ensureUserSubscription(user.id);
  const session = await createUserSession({
    userId: user.id,
    userAgent: input.userAgent,
    ipAddress: input.ipAddress
  });

  authLogger.info("Authenticated user.", {
    userId: user.id,
    email
  });

  return {
    user,
    session
  };
}
