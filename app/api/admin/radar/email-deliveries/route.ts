import { NextResponse } from "next/server";

import { requireAdminPermissionForApi } from "@/server/admin/admin-permission-service";
import { prisma } from "@/server/infra/database/db";
import { handleApiRouteError } from "@/server/http/api-response";

export async function GET(request: Request) {
  try {
    await requireAdminPermissionForApi(request, "DASHBOARD_VIEW");
    const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const [byStatus, byType, recentFailures, pendingCount] = await Promise.all([
      prisma.opportunityEmailDelivery.groupBy({
        by: ["status"],
        where: {
          createdAt: {
            gte: since
          }
        },
        _count: {
          _all: true
        }
      }),
      prisma.opportunityEmailDelivery.groupBy({
        by: ["deliveryType"],
        where: {
          createdAt: {
            gte: since
          }
        },
        _count: {
          _all: true
        }
      }),
      prisma.opportunityEmailDelivery.findMany({
        where: {
          status: "FAILED"
        },
        orderBy: {
          updatedAt: "desc"
        },
        take: 10,
        select: {
          id: true,
          userId: true,
          opportunityId: true,
          deliveryType: true,
          failureReason: true,
          updatedAt: true
        }
      }),
      prisma.opportunityEmailDelivery.count({
        where: {
          status: "PENDING",
          nextAttemptAt: {
            lte: new Date()
          }
        }
      })
    ]);

    return NextResponse.json(
      {
        ok: true,
        windowDays: 7,
        pendingReady: pendingCount,
        byStatus,
        byType,
        recentFailures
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
      route: "GET /api/admin/radar/email-deliveries",
      fallbackMessage: "Falha ao consultar entregas de e-mail do Radar."
    });
  }
}
