import { NextResponse } from "next/server";

import { requireAdminPermissionForApi } from "@/server/admin/admin-permission-service";
import { handleApiRouteError } from "@/server/http/api-response";
import { ingestDouInlabsOpportunities } from "@/server/services/radar/dou-inlabs-ingestion-service";

export async function POST(request: Request) {
  try {
    await requireAdminPermissionForApi(request, "DASHBOARD_VIEW");
    const body = (await request.json().catch(() => ({}))) as {
      date?: string;
      sections?: string[] | string;
      maxEntries?: number;
      dryRun?: boolean;
    };
    const sections = Array.isArray(body.sections)
      ? body.sections
      : typeof body.sections === "string"
        ? body.sections.split(",")
        : undefined;

    const summary = await ingestDouInlabsOpportunities({
      date: typeof body.date === "string" ? body.date : undefined,
      sections,
      maxEntries: body.maxEntries,
      dryRun: body.dryRun === true
    });

    return NextResponse.json(
      {
        ok: true,
        summary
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
      route: "POST /api/admin/radar/dou",
      fallbackMessage: "Falha ao executar ingestão DOU/INLABS."
    });
  }
}
