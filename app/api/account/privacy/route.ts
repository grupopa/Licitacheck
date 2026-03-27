import { NextResponse } from "next/server";

import { accountPrivacyPreferencesSchema } from "@/lib/validators";
import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { extractRequestClientMetadata } from "@/server/http/request-metadata";
import {
  acceptRequiredConsents,
  getUserPrivacyOverview,
  updateOptionalConsents
} from "@/server/services/privacy/privacy-service";

export async function GET(request: Request) {
  try {
    const currentUser = await requireCurrentUserForApi(request);
    const overview = await getUserPrivacyOverview(currentUser.id);

    return NextResponse.json(
      {
        ok: true,
        overview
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
      route: "GET /api/account/privacy",
      fallbackMessage: "Falha ao carregar dados de privacidade."
    });
  }
}

export async function PATCH(request: Request) {
  try {
    const currentUser = await requireCurrentUserForApi(request);
    const payload = accountPrivacyPreferencesSchema.parse(await request.json());
    const metadata = extractRequestClientMetadata(request);

    if (payload.acceptRequired) {
      await acceptRequiredConsents({
        userId: currentUser.id,
        source: "account-privacy-required-acceptance",
        ipAddress: metadata.ipAddress,
        userAgent: metadata.userAgent
      });
    }

    await updateOptionalConsents({
      userId: currentUser.id,
      marketingEmail: payload.marketingEmail,
      radarPersonalization: payload.radarPersonalization,
      source: "account-privacy",
      ipAddress: metadata.ipAddress,
      userAgent: metadata.userAgent
    });

    const overview = await getUserPrivacyOverview(currentUser.id);

    return NextResponse.json(
      {
        ok: true,
        overview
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
      route: "PATCH /api/account/privacy",
      fallbackMessage: "Falha ao atualizar consentimentos de privacidade."
    });
  }
}
