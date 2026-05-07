import { NextResponse } from "next/server";
import { z } from "zod";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import {
  addOpportunityToAgenda,
  listOpportunityAgenda,
  updateOpportunityAgendaItem,
  removeOpportunityAgendaItem
} from "@/server/services/agenda/opportunity-agenda-service";

const addSchema = z.object({
  opportunityId: z.string().trim().min(8).max(100),
  createdFrom: z.string().trim().max(40).optional()
});

const patchSchema = z.object({
  id: z.string().trim().min(1),
  status: z
    .enum(["PLANNED", "IN_PROGRESS", "ANALYZING", "PROPOSAL", "WAITING_SESSION", "DONE", "DISMISSED", "POSTPONED", "SUSPENDED"])
    .optional(),
  notes: z.string().trim().max(1000).nullable().optional(),
  eventDate: z.string().datetime().optional()
});

const deleteSchema = z.object({
  id: z.string().trim().min(1)
});

function parseDate(value: string | null) {
  if (!value) {
    return undefined;
  }

  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

export async function GET(request: Request) {
  try {
    const user = await requireCurrentUserForApi(request);
    const { searchParams } = new URL(request.url);
    const result = await listOpportunityAgenda({
      userId: user.id,
      start: parseDate(searchParams.get("start")),
      end: parseDate(searchParams.get("end"))
    });

    return NextResponse.json(result, {
      headers: {
        "Cache-Control": "no-store"
      }
    });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "GET /api/agenda",
      fallbackMessage: "Falha ao carregar agenda."
    });
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireCurrentUserForApi(request);
    const body = addSchema.parse(await request.json());
    const item = await addOpportunityToAgenda({
      userId: user.id,
      opportunityId: body.opportunityId,
      createdFrom: body.createdFrom
    });

    return NextResponse.json({ ok: true, item }, { status: 201 });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "POST /api/agenda",
      fallbackMessage: "Falha ao adicionar oportunidade na agenda."
    });
  }
}

export async function PATCH(request: Request) {
  try {
    const user = await requireCurrentUserForApi(request);
    const body = patchSchema.parse(await request.json());
    const item = await updateOpportunityAgendaItem({
      userId: user.id,
      id: body.id,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      status: body.status as any,
      notes: body.notes,
      eventDate: body.eventDate ? new Date(body.eventDate) : undefined
    });

    return NextResponse.json({ ok: true, item });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "PATCH /api/agenda",
      fallbackMessage: "Falha ao atualizar item da agenda."
    });
  }
}

export async function DELETE(request: Request) {
  try {
    const user = await requireCurrentUserForApi(request);
    const body = deleteSchema.parse(await request.json());
    await removeOpportunityAgendaItem({
      userId: user.id,
      id: body.id
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "DELETE /api/agenda",
      fallbackMessage: "Falha ao remover item da agenda."
    });
  }
}
