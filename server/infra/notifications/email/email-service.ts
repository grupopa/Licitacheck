import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import nodemailer from "nodemailer";

import { serverEnv } from "@/server/config/env";
import { AppError } from "@/server/errors/app-error";
import { logger } from "@/server/infra/logging/logger";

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

export type SendEmailResult = {
  provider: "file" | "smtp" | "brevo_api";
  messageId?: string;
  accepted?: string[];
  rejected?: string[];
  response?: unknown;
};

function resolveInsideEmailRoot(...segments: string[]) {
  const emailRoot = path.normalize(
    path.join(/*turbopackIgnore: true*/ process.cwd(), serverEnv.emailFileRoot)
  );
  const candidate = path.normalize(path.join(emailRoot, ...segments));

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
    message: "EMAIL_FROM está em formato inválido.",
    code: "EMAIL_FROM_INVALID",
    statusCode: 400
  });
}

async function writeEmailToFile(input: SendEmailInput): Promise<SendEmailResult> {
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

  return {
    provider: "file",
    messageId: fileName,
    response: {
      filePath
    }
  };
}

async function sendEmailWithSmtp(input: SendEmailInput): Promise<SendEmailResult> {
  if (
    !serverEnv.emailFrom ||
    !serverEnv.smtpHost ||
    !serverEnv.smtpUser ||
    !serverEnv.smtpPassword
  ) {
    throw new AppError({
      message: "A entrega de e-mail não está configurada para este ambiente.",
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
    const response = await transporter.sendMail({
      from: serverEnv.emailFrom,
      to: input.to,
      subject: input.subject,
      text: input.text,
      html: input.html
    });

    const accepted = Array.isArray(response.accepted)
      ? response.accepted.map((value) => String(value))
      : [];
    const rejected = Array.isArray(response.rejected)
      ? response.rejected.map((value) => String(value))
      : [];

    if (rejected.length > 0 && accepted.length === 0) {
      throw new AppError({
        message: "SMTP rejeitou todos os destinatarios do e-mail.",
        code: "EMAIL_SMTP_RECIPIENT_REJECTED",
        statusCode: 502,
        exposeMessage: true,
        details: {
          rejected
        }
      });
    }

    emailLogger.info("Sent e-mail via SMTP.", {
      to: input.to,
      subject: input.subject,
      messageId: response.messageId,
      accepted,
      rejected
    });

    return {
      provider: "smtp",
      messageId: response.messageId,
      accepted,
      rejected,
      response: {
        envelope: response.envelope,
        response: response.response
      }
    };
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

}

async function sendEmailWithBrevoApi(input: SendEmailInput): Promise<SendEmailResult> {
  if (!serverEnv.emailFrom || !serverEnv.brevoApiKey) {
    throw new AppError({
      message: "A entrega por API da Brevo não está configurada para este ambiente.",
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

  const bodyText = await response.text().catch(() => "");

  if (!response.ok) {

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

  let bodyJson: { messageId?: string; messageIds?: string[] } = {};
  if (bodyText) {
    try {
      bodyJson = (JSON.parse(bodyText) as { messageId?: string; messageIds?: string[] }) ?? {};
    } catch {
      bodyJson = {};
    }
  }

  emailLogger.info("Sent e-mail via Brevo API.", {
    to: input.to,
    subject: input.subject,
    status: response.status,
    messageId: bodyJson.messageId,
    messageIds: bodyJson.messageIds
  });

  return {
    provider: "brevo_api",
    messageId: bodyJson.messageId ?? bodyJson.messageIds?.[0],
    accepted: [input.to],
    rejected: [],
    response: {
      status: response.status,
      statusText: response.statusText,
      body: bodyJson
    }
  };
}

export async function sendEmail(input: SendEmailInput): Promise<SendEmailResult> {
  if (serverEnv.EMAIL_DELIVERY_MODE === "smtp") {
    return sendEmailWithSmtp(input);
  }

  if (serverEnv.EMAIL_DELIVERY_MODE === "brevo_api") {
    return sendEmailWithBrevoApi(input);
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

  return writeEmailToFile(input);
}
