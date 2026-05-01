import { NextRequest, NextResponse } from "next/server";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { dispatchOpportunityEmails } from "@/server/services/radar/radar-opportunity-email-service";

const accountDigestDispatchCooldownMs = 90_000;
const accountDigestDispatchCooldownByUser = new Map<string, number>();
const accountDigestDispatchInFlightByUser = new Map<string, Promise<unknown>>();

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

function parseMode(value: string | null): "daily" | "weekly" {
  return value?.trim().toLowerCase() === "daily" ? "daily" : "weekly";
}

export async function POST(request: NextRequest) {
  try {
    const user = await requireCurrentUserForApi(request);
    const mode = parseMode(request.nextUrl.searchParams.get("mode"));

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
    const dispatchResult = inFlight
      ? await inFlight
      : await (() => {
          const pending = dispatchOpportunityEmails({
            mode,
            userId: user.id,
            force: true
          })
            .then((result) => {
              accountDigestDispatchCooldownByUser.set(
                user.id,
                Date.now() + accountDigestDispatchCooldownMs
              );
              return result;
            })
            .finally(() => {
              accountDigestDispatchInFlightByUser.delete(user.id);
            });

          accountDigestDispatchInFlightByUser.set(user.id, pending);
          return pending;
        })();

    const result = dispatchResult as Awaited<ReturnType<typeof dispatchOpportunityEmails>>;
    const sent = result.sent > 0 || result.queued > 0;

    return NextResponse.json(
      {
        ok: true,
        result: {
          sent,
          itemCount: result.queued || result.sent,
          recipient: undefined,
          reason: sent
            ? undefined
            : result.diagnostics?.code ?? (result.skipped > 0 ? "no-new-opportunities" : "not-sent"),
          message: result.diagnostics?.message
        }
      },
      {
        headers: { "Cache-Control": "no-store" }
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
