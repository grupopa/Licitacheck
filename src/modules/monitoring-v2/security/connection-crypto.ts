import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

import { AppError } from "@/server/errors/app-error";
import { serverEnv } from "@/server/config/env";

type EncryptedPayload = {
  iv: string;
  tag: string;
  value: string;
};

function toKey() {
  const raw = serverEnv.MONITORING_SECRET_KEY?.trim();
  if (!raw) {
    return null;
  }

  return createHash("sha256").update(raw).digest();
}

function encryptString(value: string): string {
  const key = toKey();
  if (!key) {
    throw new AppError({
      message: "MONITORING_SECRET_KEY nao configurada para criptografia de conexoes.",
      code: "MONITORING_SECRET_MISSING",
      statusCode: 400,
      exposeMessage: true
    });
  }

  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();

  const payload: EncryptedPayload = {
    iv: iv.toString("base64"),
    tag: tag.toString("base64"),
    value: encrypted.toString("base64")
  };

  return Buffer.from(JSON.stringify(payload), "utf8").toString("base64");
}

function decryptString(value: string): string {
  const key = toKey();
  if (!key) {
    throw new AppError({
      message: "MONITORING_SECRET_KEY nao configurada para descriptografar conexoes.",
      code: "MONITORING_SECRET_MISSING",
      statusCode: 500,
      exposeMessage: false
    });
  }

  const decoded = Buffer.from(value, "base64").toString("utf8");
  const payload = JSON.parse(decoded) as EncryptedPayload;

  const decipher = createDecipheriv(
    "aes-256-gcm",
    key,
    Buffer.from(payload.iv, "base64")
  );
  decipher.setAuthTag(Buffer.from(payload.tag, "base64"));

  const plaintext = Buffer.concat([
    decipher.update(Buffer.from(payload.value, "base64")),
    decipher.final()
  ]);

  return plaintext.toString("utf8");
}

export function canEncryptMonitoringSecrets() {
  return Boolean(toKey());
}

export function encryptMonitoringConfig(config: Record<string, unknown>) {
  const value = JSON.stringify(config);
  return encryptString(value);
}

export function decryptMonitoringConfig(value: string | null | undefined) {
  if (!value) {
    return {};
  }

  try {
    const decoded = decryptString(value);
    const parsed = JSON.parse(decoded) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object") {
      return {};
    }
    return parsed;
  } catch {
    return {};
  }
}

export function sanitizeConnectionConfigForUi(config: Record<string, unknown>) {
  const hiddenKeys = new Set(["password", "token", "apikey", "apiKey", "bearerToken", "secret"]);
  return Object.fromEntries(
    Object.entries(config).map(([key, value]) => {
      if (hiddenKeys.has(key)) {
        return [key, "***"];
      }
      return [key, value];
    })
  );
}
