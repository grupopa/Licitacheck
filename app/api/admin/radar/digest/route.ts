import { NextResponse } from "next/server";
import { type PlanKey } from "@prisma/client";

import { requireAdminPermissionForApi } from "@/server/admin/admin-permission-service";
import { getEmailIntegrationStatus } from "@/server/config/integrations";
import { handleApiRouteError } from "@/server/http/api-response";
import { dispatchDailyDocumentValidityAlerts } from "@/server/services/compliance/document-validity-alert-service";
import { dispatchWeeklyOpportunityDigests } from "@/server/services/radar/radar-opportunity-digest-service";

const supportedPlanKeys: PlanKey[] = ["FREE_TRIAL", "STARTER", "PRO", "ENTERPRISE"];

function parsePlanKey(value: unknown): PlanKey | undefined {
  if (typeof value !== "string") {
    return undefined;
  }

  const normalized = value.trim().toUpperCase();
  if (!normalized) {
    return undefined;
  }

  return supportedPlanKeys.find((planKey) => planKey === normalized);
}

export async function POST(request: Request) {
  try {
    await requireAdminPermissionForApi(request, "DASHBOARD_VIEW");
    const body = (await request.json().catch(() => ({}))) as {
      job?: "RADAR_DIGEST" | "DOCUMENT_VALIDITY_ALERTS";
      userId?: string;
      force?: boolean;
      dryRun?: boolean;
      maxUsers?: number;
      windowDays?: number;
      planKey?: string;
    };

    if (body.job === "DOCUMENT_VALIDITY_ALERTS") {
      const result = await dispatchDailyDocumentValidityAlerts({
        userId: typeof body.userId === "string" ? body.userId.trim() || undefined : undefined,
        force: body.force === true,
        dryRun: body.dryRun === true,
        maxUsers: typeof body.maxUsers === "number" ? Math.trunc(body.maxUsers) : undefined,
        windowDays: typeof body.windowDays === "number" ? Math.trunc(body.windowDays) : undefined,
        planKey: parsePlanKey(body.planKey)
      });

      return NextResponse.json(
        {
          ok: true,
          job: "DOCUMENT_VALIDITY_ALERTS",
          result
        },
        {
          headers: {
            "Cache-Control": "no-store"
          }
        }
      );
    }

    const email = getEmailIntegrationStatus();
    if (!body.dryRun && !email.configured) {
      return NextResponse.json(
        {
          ok: false,
          job: "RADAR_DIGEST",
          error:
            email.reason ??
            "Entrega de e-mail nao configurada para envio do digest semanal."
        },
        {
          status: 503
        }
      );
    }

    const result = await dispatchWeeklyOpportunityDigests({
      userId: typeof body.userId === "string" ? body.userId : undefined,
      force: body.force === true,
      dryRun: body.dryRun === true,
      maxUsers: body.maxUsers
    });

    return NextResponse.json(
      {
        ok: true,
        job: "RADAR_DIGEST",
        email,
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
      route: "POST /api/admin/radar/digest",
      fallbackMessage: "Falha ao disparar rotina manual do Radar."
    });
  }
}
