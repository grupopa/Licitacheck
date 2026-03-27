import { timingSafeEqual } from "node:crypto";

import { NextRequest, NextResponse } from "next/server";
import { serverEnv } from "@/server/config/env";

function safeCompareSecrets(left: string, right: string) {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);

  if (leftBuffer.length !== rightBuffer.length) {
    return false;
  }

  return timingSafeEqual(leftBuffer, rightBuffer);
}

export function assertCronAuthorized(request: NextRequest) {
  const expectedSecret = serverEnv.cronSecret?.trim() || "";
  const headerSecret = request.headers.get("X-Cron-Secret")?.trim() || "";

  if (!expectedSecret) {
    return {
      ok: false as const,
      response: NextResponse.json(
        {
          error: "Cron secret nao configurado no servidor."
        },
        {
          status: 500
        }
      )
    };
  }

  if (!headerSecret || !safeCompareSecrets(headerSecret, expectedSecret)) {
    return {
      ok: false as const,
      response: NextResponse.json(
        {
          error: "Nao autorizado."
        },
        {
          status: 401
        }
      )
    };
  }

  return {
    ok: true as const
  };
}

export function getCronHealthSnapshot() {
  return {
    configured: Boolean(serverEnv.cronSecret?.trim())
  };
}
