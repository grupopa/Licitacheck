import { NextResponse } from "next/server";
import { z } from "zod";
import type { Prisma } from "@prisma/client";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { prisma } from "@/server/infra/database/db";

const createAlertSchema = z.object({
  name: z.string().trim().max(200).optional(),
  filters: z.object({
    q: z.string().optional(),
    uf: z.string().optional(),
    ufs: z.array(z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/)).max(27).optional(),
    city: z.string().optional(),
    modality: z.string().optional(),
    modalities: z.array(z.string().trim().min(2).max(120)).max(20).optional(),
    daysBack: z.string().optional(),
    minValue: z.string().optional(),
    maxValue: z.string().optional(),
    filterMode: z.string().optional(),
  }),
  frequency: z.enum(["IMMEDIATE", "DAILY", "WEEKLY"]).default("DAILY"),
  channel: z.enum(["EMAIL", "WHATSAPP"]).default("EMAIL"),
});

export async function GET(request: Request) {
  try {
    const user = await requireCurrentUserForApi(request);
    const alerts = await prisma.radarSearchAlert.findMany({
      where: { userId: user.id, active: true },
      orderBy: { createdAt: "desc" },
    });
    return NextResponse.json({ alerts }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "GET /api/alerts",
      fallbackMessage: "Falha ao carregar alertas.",
    });
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireCurrentUserForApi(request);
    const body = createAlertSchema.parse(await request.json());
    const alertData = {
      userId: user.id,
      name: body.name || null,
      filtersJson: body.filters as unknown as Prisma.InputJsonValue,
      frequency: body.frequency,
      channel: body.channel,
    };
    const existingAlert = body.name
      ? await prisma.radarSearchAlert.findFirst({
          where: {
            userId: user.id,
            name: body.name,
            active: true
          },
          select: {
            id: true
          }
        })
      : null;
    const alert = existingAlert
      ? await prisma.radarSearchAlert.update({
          where: {
            id: existingAlert.id
          },
          data: {
            filtersJson: alertData.filtersJson,
            frequency: alertData.frequency,
            channel: alertData.channel
          }
        })
      : await prisma.radarSearchAlert.create({
          data: {
            userId: alertData.userId,
            name: alertData.name,
            filtersJson: alertData.filtersJson,
            frequency: alertData.frequency,
            channel: alertData.channel,
          },
        });
    return NextResponse.json({ alert }, { status: 201 });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "POST /api/alerts",
      fallbackMessage: "Falha ao criar alerta.",
    });
  }
}

export async function DELETE(request: Request) {
  try {
    const user = await requireCurrentUserForApi(request);
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    if (!id) {
      return NextResponse.json({ error: "ID obrigatório" }, { status: 400 });
    }
    await prisma.radarSearchAlert.updateMany({
      where: { id, userId: user.id },
      data: { active: false },
    });
    return NextResponse.json({ success: true });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "DELETE /api/alerts",
      fallbackMessage: "Falha ao remover alerta.",
    });
  }
}
