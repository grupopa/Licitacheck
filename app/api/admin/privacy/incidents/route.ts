import { NextResponse } from "next/server";

import { adminCreatePrivacyIncidentSchema } from "@/lib/validators";
import { requireAdminPermissionForApi } from "@/server/admin/admin-permission-service";
import { handleApiRouteError } from "@/server/http/api-response";
import {
  createPrivacyIncident,
  listPrivacyIncidents
} from "@/server/services/privacy/privacy-service";

function parsePositiveInt(raw: string | null, fallback: number, min: number, max: number) {
  const value = Number(raw);
  if (!Number.isFinite(value)) {
    return fallback;
  }

  return Math.min(max, Math.max(min, Math.trunc(value)));
}

export async function GET(request: Request) {
  try {
    await requireAdminPermissionForApi(request, "PRIVACY_VIEW");
    const { searchParams } = new URL(request.url);
    const page = parsePositiveInt(searchParams.get("page"), 1, 1, 500);
    const pageSize = parsePositiveInt(searchParams.get("pageSize"), 20, 10, 50);
    const statusRaw = searchParams.get("status")?.trim();

    const result = await listPrivacyIncidents({
      page,
      pageSize,
      status:
        statusRaw === "OPEN" ||
        statusRaw === "INVESTIGATING" ||
        statusRaw === "NOTIFIED" ||
        statusRaw === "CLOSED"
          ? statusRaw
          : null
    });

    return NextResponse.json(
      {
        ok: true,
        result
      },
      {
        headers: {
          "Cache-Control": "no-store"
        }
      }
    );
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "GET /api/admin/privacy/incidents",
      fallbackMessage: "Falha ao consultar incidentes de privacidade."
    });
  }
}

export async function POST(request: Request) {
  try {
    const { admin } = await requireAdminPermissionForApi(request, "PRIVACY_VIEW");
    const payload = adminCreatePrivacyIncidentSchema.parse(await request.json());
    const created = await createPrivacyIncident({
      adminUserId: admin.id,
      title: payload.title,
      description: payload.description,
      severity: payload.severity,
      affectedSubjectsEstimate: payload.affectedSubjectsEstimate,
      affectedDataCategories: payload.affectedDataCategories
    });

    return NextResponse.json(
      {
        ok: true,
        incident: created
      },
      {
        headers: {
          "Cache-Control": "no-store"
        }
      }
    );
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "POST /api/admin/privacy/incidents",
      fallbackMessage: "Falha ao registrar incidente de privacidade."
    });
  }
}
