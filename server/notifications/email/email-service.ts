import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import nodemailer from "nodemailer";

import { serverEnv } from "@/server/config/env";
import { AppError } from "@/server/errors/app-error";
import { logger } from "@/server/logging/logger";

const emailLogger = logger.child({
  scope: "email-service",
  mode: serverEnv.EMAIL_DELIVERY_MODE
});

export type SendEmailInput = {
  to: string;
  subject: string;
  html: string;
  text: string;
};

function resolveInsideEmailRoot(...segments: string[]) {
  const emailRoot = path.resolve(process.cwd(), serverEnv.emailFileRoot);
  const candidate = path.resolve(emailRoot, ...segments);

  if (candidate !== emailRoot && !candidate.startsWith(`${emailRoot}${path.sep}`)) {
    throw new AppError({
      message: "Caminho de e-mail fora do diretorio permitido.",
      code: "EMAIL_PATH_OUTSIDE_ROOT",
      statusCode: 400
    });
  }

  return candidate;
}

function parseFromAddress(rawFrom: string) {
  const normalized = rawFrom.trim();
  const withDisplayName = normalized.match(/^(.+?)\s*<([^<>@\s]+@[^<>@\s]+)>$/);

  if (withDisplayName) {
    return {
      name: withDisplayName[1].trim().replace(/^["']|["']$/g, ""),
      email: withDisplayName[2].trim().toLowerCase()
    };
  }

  const directEmail = normalized.match(/^([^<>@\s]+@[^<>@\s]+)$/);
  if (directEmail) {
    return {
      name: undefined,
      email: directEmail[1].trim().toLowerCase()
    };
  }

  throw new AppError({
    message: "EMAIL_FROM esta em formato invalido.",
    code: "EMAIL_FROM_INVALID",
    statusCode: 400
  });
}

async function writeEmailToFile(input: SendEmailInput) {
  const folderPath = resolveInsideEmailRoot();
  await mkdir(folderPath, { recursive: true });

  const payload = {
    to: input.to,
    subject: input.subject,
    text: input.text,
    html: input.html,
    generatedAt: new Date().toISOString()
  };

  const fileName = `${Date.now()}-${randomUUID()}.json`;
  const filePath = resolveInsideEmailRoot(fileName);

  await writeFile(filePath, JSON.stringify(payload, null, 2), "utf8");

  emailLogger.info("Stored e-mail in local file outbox.", {
    to: input.to,
    subject: input.subject,
    filePath
  });
}

async function sendEmailWithSmtp(input: SendEmailInput) {
  if (
    !serverEnv.emailFrom ||
    !serverEnv.smtpHost ||
    !serverEnv.smtpUser ||
    !serverEnv.smtpPassword
  ) {
    throw new AppError({
      message: "A entrega de e-mail nao esta configurada para este ambiente.",
      code: "EMAIL_DELIVERY_NOT_CONFIGURED",
      statusCode: 503
    });
  }

  const transporter = nodemailer.createTransport({
    host: serverEnv.smtpHost,
    port: serverEnv.SMTP_PORT,
    secure: serverEnv.SMTP_SECURE,
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 20000,
    auth: {
      user: serverEnv.smtpUser,
      pass: serverEnv.smtpPassword
    }
  });

  try {
    await transporter.verify();

    await transporter.sendMail({
      from: serverEnv.emailFrom,
      to: input.to,
      subject: input.subject,
      text: input.text,
      html: input.html
    });
  } catch (error) {
    const smtpError = error as {
      code?: string;
      command?: string;
      responseCode?: number;
      response?: string;
      message?: string;
    };

    emailLogger.error("SMTP delivery failed.", {
      code: smtpError.code,
      command: smtpError.command,
      responseCode: smtpError.responseCode,
      response: smtpError.response,
      message: smtpError.message
    });

    throw new AppError({
      message:
        "Falha no SMTP. Verifique host, porta, usuario, senha de app e remetente configurados no ambiente.",
      code: "EMAIL_SMTP_DELIVERY_FAILED",
      statusCode: 502,
      exposeMessage: true,
      details: {
        code: smtpError.code,
        command: smtpError.command,
        responseCode: smtpError.responseCode
      }
    });
  }

  emailLogger.info("Sent e-mail via SMTP.", {
    to: input.to,
    subject: input.subject
  });
}

async function sendEmailWithBrevoApi(input: SendEmailInput) {
  if (!serverEnv.emailFrom || !serverEnv.brevoApiKey) {
    throw new AppError({
      message: "A entrega por API da Brevo nao esta configurada para este ambiente.",
      code: "EMAIL_DELIVERY_NOT_CONFIGURED",
      statusCode: 503
    });
  }

  const sender = parseFromAddress(serverEnv.emailFrom);

  const response = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: {
      accept: "application/json",
      "content-type": "application/json",
      "api-key": serverEnv.brevoApiKey
    },
    body: JSON.stringify({
      sender,
      to: [{ email: input.to }],
      subject: input.subject,
      htmlContent: input.html,
      textContent: input.text
    })
  });

  if (!response.ok) {
    const bodyText = await response.text().catch(() => "");

    emailLogger.error("Brevo API delivery failed.", {
      status: response.status,
      statusText: response.statusText,
      bodyText
    });

    throw new AppError({
      message:
        "Falha no envio pela API da Brevo. Verifique BREVO_API_KEY e EMAIL_FROM com remetente verificado.",
      code: "EMAIL_BREVO_DELIVERY_FAILED",
      statusCode: 502,
      exposeMessage: true,
      details: {
        status: response.status
      }
    });
  }

  emailLogger.info("Sent e-mail via Brevo API.", {
    to: input.to,
    subject: input.subject
  });
}

export async function sendEmail(input: SendEmailInput) {
  if (serverEnv.EMAIL_DELIVERY_MODE === "smtp") {
    await sendEmailWithSmtp(input);
    return;
  }

  if (serverEnv.EMAIL_DELIVERY_MODE === "brevo_api") {
    await sendEmailWithBrevoApi(input);
    return;
  }

  if (serverEnv.NODE_ENV === "production") {
    throw new AppError({
      message:
        "A entrega de e-mail precisa ser configurada por SMTP ou API da Brevo antes de liberar o cadastro em producao.",
      code: "EMAIL_DELIVERY_NOT_CONFIGURED",
      statusCode: 503,
      exposeMessage: true
    });
  }

  await writeEmailToFile(input);
}
