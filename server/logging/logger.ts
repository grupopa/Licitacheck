import type { ServerEnv } from "@/server/config/env";
import { serverEnv } from "@/server/config/env";

type LogLevel = ServerEnv["LOG_LEVEL"];

function isSensitiveKey(key: string) {
  const normalized = key.trim().toLowerCase();
  if (!normalized) {
    return false;
  }

  if (
    normalized === "authorization" ||
    normalized === "cookie" ||
    normalized === "set-cookie" ||
    normalized === "password" ||
    normalized === "passwordhash" ||
    normalized === "apikey" ||
    normalized === "api_key" ||
    normalized === "accesskey" ||
    normalized === "access_key" ||
    normalized === "privatekey" ||
    normalized === "private_key" ||
    normalized === "secret" ||
    // PII fields — LGPD: never log personal data in plain text
    normalized === "email" ||
    normalized === "billingemail" ||
    normalized === "billing_email" ||
    normalized === "phone" ||
    normalized === "phonenumber" ||
    normalized === "phone_number" ||
    normalized === "cpf" ||
    normalized === "cnpj" ||
    normalized === "billingdocument" ||
    normalized === "billing_document" ||
    normalized === "name" ||
    normalized === "fullname" ||
    normalized === "full_name" ||
    normalized === "address" ||
    normalized === "billingaddress" ||
    normalized === "billing_address" ||
    normalized === "subjectemail" ||
    normalized === "subject_email" ||
    normalized === "ipaddress" ||
    normalized === "ip_address" ||
    normalized === "useragent" ||
    normalized === "user_agent"
  ) {
    return true;
  }

  if (normalized.endsWith("token") || normalized.endsWith("tokenhash")) {
    return true;
  }

  return normalized.includes("secret");
}

const levelWeight: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40
};

type LogMeta = Record<string, unknown> | undefined;

function serializeMeta(meta: unknown): unknown {
  if (meta instanceof Error) {
    return {
      name: meta.name,
      message: meta.message,
      stack: serverEnv.NODE_ENV === "development" ? meta.stack : undefined
    };
  }

  if (Array.isArray(meta)) {
    return meta.map((item) => serializeMeta(item));
  }

  if (typeof meta === "string") {
    if (meta.toLowerCase().includes("bearer ")) {
      return "[REDACTED]";
    }

    return meta;
  }

  if (meta && typeof meta === "object") {
    return Object.fromEntries(
      Object.entries(meta).map(([key, value]) => {
        if (isSensitiveKey(key)) {
          return [key, "[REDACTED]"];
        }

        return [key, serializeMeta(value)];
      })
    );
  }

  return meta;
}

class Logger {
  constructor(private context: Record<string, unknown> = {}) {}

  child(context: Record<string, unknown>) {
    return new Logger({
      ...this.context,
      ...context
    });
  }

  debug(message: string, meta?: LogMeta) {
    this.write("debug", message, meta);
  }

  info(message: string, meta?: LogMeta) {
    this.write("info", message, meta);
  }

  warn(message: string, meta?: LogMeta) {
    this.write("warn", message, meta);
  }

  error(message: string, meta?: LogMeta) {
    this.write("error", message, meta);
  }

  private write(level: LogLevel, message: string, meta?: LogMeta) {
    if (levelWeight[level] < levelWeight[serverEnv.LOG_LEVEL]) {
      return;
    }

    const payload = {
      timestamp: new Date().toISOString(),
      level,
      message,
      ...this.context,
      meta: meta ? serializeMeta(meta) : undefined
    };

    const line = JSON.stringify(payload);

    if (level === "error") {
      console.error(line);
      return;
    }

    if (level === "warn") {
      console.warn(line);
      return;
    }

    console.log(line);
  }
}

export const logger = new Logger({
  app: "LicitaCheck",
  env: serverEnv.NODE_ENV
});
