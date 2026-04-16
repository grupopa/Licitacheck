import { NextResponse } from "next/server";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { sendWeeklyOpportunityDigestForUser } from "@/server/services/radar/radar-opportunity-digest-service";

const accountDigestDispatchCooldownMs = 90_000;
const accountDigestDispatchCooldownByUser = new Map<string, number>();
const accountDigestDispatchInFlightByUser = new Map<
  string,
  Promise<Awaited<ReturnType<typeof sendWeeklyOpportunityDigestForUser>>>
>();

function readDigestRetryAfterSeconds(userId: string) {
  const cooldownUntil = accountDigestDispatchCooldownByUser.get(userId);
  if (!cooldownUntil) {
    return null;
  }

  const remainingMs = cooldownUntil - Date.now();
  if (remainingMs <= 0) {
    accountDigestDispatchCooldownByUser.delete(userId);
    return null;
  }

  return Math.max(1, Math.ceil(remainingMs / 1000));
}

export async function POST(request: Request) {
  try {
    const user = await requireCurrentUserForApi(request);
    const retryAfterSeconds = readDigestRetryAfterSeconds(user.id);
    if (retryAfterSeconds != null) {
      return NextResponse.json(
        {
          ok: false,
          error: "Aguarde alguns segundos antes de enviar novo digest.",
          retryAfterSeconds
        },
        {
          status: 429,
          headers: {
            "Cache-Control": "no-store",
            "Retry-After": String(retryAfterSeconds)
          }
        }
      );
    }

    const inFlight = accountDigestDispatchInFlightByUser.get(user.id);
    const result = inFlight
      ? await inFlight
      : await (() => {
          const pending = sendWeeklyOpportunityDigestForUser({
            userId: user.id,
            force: true
          })
            .then((dispatchResult) => {
              accountDigestDispatchCooldownByUser.set(
                user.id,
                Date.now() + accountDigestDispatchCooldownMs
              );
              return dispatchResult;
            })
            .finally(() => {
              accountDigestDispatchInFlightByUser.delete(user.id);
            });

          accountDigestDispatchInFlightByUser.set(user.id, pending);
          return pending;
        })();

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
      route: "POST /api/account/digest",
      fallbackMessage: "Falha ao enviar digest de licitacoes agora."
    });
  }
}
