import { createHmac, timingSafeEqual } from "node:crypto";

import { serverEnv } from "@/server/config/env";

const UNSUBSCRIBE_TOKEN_VERSION = "v1";
const UNSUBSCRIBE_TOKEN_TTL_DAYS = 90;

function getSigningKey(): string {
  // Prefer CRON_SECRET; fall back to DATABASE_URL which is always present.
  return serverEnv.cronSecret ?? serverEnv.DATABASE_URL;
}

function hmacSign(payload: string): string {
  return createHmac("sha256", getSigningKey()).update(payload).digest("hex");
}

/**
 * Build a signed unsubscribe token for a user and digest mode.
 *
 * Format: <version>.<userId>.<mode>.<expiresAt>.<hmac>
 */
export function buildUnsubscribeToken(input: {
  userId: string;
  mode: "daily" | "weekly" | "all";
}): string {
  const expiresAt = Math.floor(Date.now() / 1000) + UNSUBSCRIBE_TOKEN_TTL_DAYS * 86400;
  const payload = `${UNSUBSCRIBE_TOKEN_VERSION}.${input.userId}.${input.mode}.${expiresAt}`;
  const sig = hmacSign(payload);
  return Buffer.from(`${payload}.${sig}`).toString("base64url");
}

export type UnsubscribeTokenPayload = {
  userId: string;
  mode: "daily" | "weekly" | "all";
};

export type UnsubscribeTokenResult =
  | { ok: true; payload: UnsubscribeTokenPayload }
  | { ok: false; reason: "invalid" | "expired" | "tampered" };

/**
 * Verify and decode a signed unsubscribe token.
 */
export function verifyUnsubscribeToken(token: string): UnsubscribeTokenResult {
  let raw: string;
  try {
    raw = Buffer.from(token, "base64url").toString("utf8");
  } catch {
    return { ok: false, reason: "invalid" };
  }

  const parts = raw.split(".");
  if (parts.length !== 5) {
    return { ok: false, reason: "invalid" };
  }

  const [version, userId, mode, expiresAtStr, sig] = parts;

  if (version !== UNSUBSCRIBE_TOKEN_VERSION) {
    return { ok: false, reason: "invalid" };
  }

  if (!userId || !mode || !expiresAtStr || !sig) {
    return { ok: false, reason: "invalid" };
  }

  if (mode !== "daily" && mode !== "weekly" && mode !== "all") {
    return { ok: false, reason: "invalid" };
  }

  const payload = `${version}.${userId}.${mode}.${expiresAtStr}`;
  const expectedSig = hmacSign(payload);

  // Timing-safe comparison
  const sigBuf = Buffer.from(sig, "hex");
  const expectedBuf = Buffer.from(expectedSig, "hex");
  if (sigBuf.length !== expectedBuf.length || !timingSafeEqual(sigBuf, expectedBuf)) {
    return { ok: false, reason: "tampered" };
  }

  const expiresAt = Number(expiresAtStr);
  if (!Number.isFinite(expiresAt) || Math.floor(Date.now() / 1000) > expiresAt) {
    return { ok: false, reason: "expired" };
  }

  return {
    ok: true,
    payload: { userId, mode }
  };
}

/**
 * Build the full unsubscribe URL to embed in emails.
 */
export function buildUnsubscribeUrl(input: {
  userId: string;
  mode: "daily" | "weekly" | "all";
}): string {
  const token = buildUnsubscribeToken(input);
  const url = new URL("/radar/unsubscribe", serverEnv.APP_BASE_URL);
  url.searchParams.set("token", token);
  return url.toString();
}
