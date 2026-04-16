import { NextResponse } from "next/server";
import { z } from "zod";

import { requireAdminPermissionForApi } from "@/server/admin/admin-permission-service";
import {
  getFeatureFlagStore,
  removeFeatureFlag,
  upsertFeatureFlag
} from "@/server/admin/admin-feature-flag-service";
import { recordAdminAuditLog } from "@/server/admin/admin-audit-service";
import { handleApiRouteError } from "@/server/http/api-response";

const upsertSchema = z.object({
  action: z.literal("UPSERT"),
  scope: z.enum(["GLOBAL", "USER", "COMPANY"]),
  scopeKey: z.string().trim().optional().or(z.literal("")),
  flag: z.string().trim().min(2).max(120),
  enabled: z.boolean()
});

const removeSchema = z.object({
  action: z.literal("REMOVE"),
  scope: z.enum(["GLOBAL", "USER", "COMPANY"]),
  scopeKey: z.string().trim().optional().or(z.literal("")),
  flag: z.string().trim().min(2).max(120)
});

const mutationSchema = z.union([upsertSchema, removeSchema]);

export async function GET(request: Request) {
  try {
    await requireAdminPermissionForApi(request, "TEAM_MANAGE");
    const store = await getFeatureFlagStore();

    return NextResponse.json(
      {
        ok: true,
        store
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
      route: "GET /api/admin/feature-flags",
      fallbackMessage: "Falha ao listar feature flags."
    });
  }
}

export async function PATCH(request: Request) {
  try {
    const { admin } = await requireAdminPermissionForApi(request, "TEAM_MANAGE");
    const payload = mutationSchema.parse(await request.json());

    const store =
      payload.action === "UPSERT"
        ? await upsertFeatureFlag({
            scope: payload.scope,
            scopeKey: payload.scopeKey,
            flag: payload.flag,
            enabled: payload.enabled
          })
        : await removeFeatureFlag({
            scope: payload.scope,
            scopeKey: payload.scopeKey,
            flag: payload.flag
          });

    await recordAdminAuditLog({
      adminUserId: admin.id,
      action: payload.action === "UPSERT" ? "feature_flag_upserted" : "feature_flag_removed",
      resourceType: "feature_flag",
      resourceId: payload.flag,
      metadata: {
        scope: payload.scope,
        scopeKey: payload.scopeKey
      }
    });

    return NextResponse.json(
      {
        ok: true,
        store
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
      route: "PATCH /api/admin/feature-flags",
      fallbackMessage: "Falha ao atualizar feature flag."
    });
  }
}
