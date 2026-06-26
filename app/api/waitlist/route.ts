import { NextResponse } from "next/server";
import { z } from "zod";

import { handleApiRouteError } from "@/server/http/api-response";
import { logger } from "@/server/logging/logger";
import { prisma } from "@/server/db";
import {
  sendWaitlistConfirmationEmail,
  sendWaitlistAdminNotification
} from "@/server/notifications/email/waitlist-emails";

const waitlistLogger = logger.child({ route: "POST /api/waitlist" });

const waitlistSchema = z.object({
  email: z.string().trim().email("E-mail inválido.").max(180),
  name: z.string().trim().max(120).optional(),
  company: z.string().trim().max(160).optional(),
  website: z.string().trim().max(0).optional()
});

// ── In-memory rate limit (simple sliding window) ──────────────────────────────
const rateLimitStore = new Map<string, number[]>();
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX = 5;

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const timestamps = (rateLimitStore.get(ip) ?? []).filter(
    (t) => now - t < RATE_LIMIT_WINDOW_MS
  );
  rateLimitStore.set(ip, timestamps);
  if (timestamps.length >= RATE_LIMIT_MAX) return true;
  timestamps.push(now);
  return false;
}

// Periodic cleanup
setInterval(() => {
  const now = Date.now();
  for (const [key, timestamps] of rateLimitStore) {
    const recent = timestamps.filter((t) => now - t < RATE_LIMIT_WINDOW_MS);
    if (recent.length === 0) rateLimitStore.delete(key);
    else rateLimitStore.set(key, recent);
  }
}, 300_000);

// ── Handler ───────────────────────────────────────────────────────────────────

export async function POST(request: Request) {
  try {
    const ip =
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
      request.headers.get("x-real-ip") ??
      "unknown";

    if (isRateLimited(ip)) {
      return NextResponse.json(
        { error: "Muitas requisições. Tente novamente em breve." },
        { status: 429 }
      );
    }

    const body = await request.json();
    const payload = waitlistSchema.parse(body);

    // Honeypot check
    if (payload.website) {
      return NextResponse.json({ ok: true, position: 0 });
    }

    const email = payload.email.toLowerCase();

    // Check if already exists
    const existing = await prisma.waitlistEntry.findUnique({
      where: { email },
      select: { id: true, position: true }
    });

    if (existing) {
      return NextResponse.json({
        ok: true,
        position: existing.position,
        message: "Você já está na lista de espera."
      });
    }

    // Count current entries for position
    const count = await prisma.waitlistEntry.count();

    const entry = await prisma.waitlistEntry.create({
      data: {
        email,
        name: payload.name || null,
        company: payload.company || null,
        source: "landing",
        position: count + 1
      },
      select: { id: true, position: true }
    });

    waitlistLogger.info("New waitlist entry.", {
      email,
      position: entry.position
    });

    // Send emails (fire-and-forget — don't block the response)
    sendWaitlistConfirmationEmail({
      to: email,
      name: payload.name || null,
      company: payload.company || null,
      position: entry.position
    }).catch(() => {});
    sendWaitlistAdminNotification({
      email,
      name: payload.name || null,
      company: payload.company || null,
      position: entry.position
    }).catch(() => {});

    return NextResponse.json({
      ok: true,
      position: entry.position,
      message: "Você foi adicionado à lista de espera!"
    });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "POST /api/waitlist",
      fallbackMessage: "Falha ao processar sua inscrição."
    });
  }
}
