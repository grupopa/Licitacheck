import { NextRequest, NextResponse } from "next/server";

import { dispatchImmediateAgendaReminders } from "@/server/services/agenda/opportunity-agenda-reminder-service";
import { assertCronAuthorized, getCronHealthSnapshot } from "@/server/infra/security/cron-auth";
import { logger } from "@/server/infra/logging/logger";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const agendaReminderRouteLogger = logger.child({
  scope: "api-agenda-reminders"
});

function parseBooleanFlag(value: string | null) {
  return ["1", "true", "yes", "on", "sim"].includes(String(value ?? "").trim().toLowerCase());
}

export async function GET() {
  return NextResponse.json(
    {
      status: "ok",
      cron: getCronHealthSnapshot(),
      endpoint: "/api/agenda/reminders"
    },
    {
      headers: {
        "Cache-Control": "no-store"
      }
    }
  );
}

export async function POST(request: NextRequest) {
  try {
    const auth = assertCronAuthorized(request);
    if (!auth.ok) {
      return auth.response;
    }

    const searchParams = request.nextUrl.searchParams;
    const useRestate = parseBooleanFlag(searchParams.get("restate"));

    // Delegate to Restate if configured and requested.
    // Returns immediately after submission (async). Monitor via Restate admin.
    const restateIngressUrl = process.env.RESTATE_INGRESS_URL;
    if (restateIngressUrl && useRestate) {
      const response = await fetch(
        `${restateIngressUrl}/AgendaReminderWorkflow/sendImmediateReminders`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({}),
        }
      );

      if (!response.ok) {
        return NextResponse.json(
          { error: "Falha ao disparar immediate reminders via Restate.", status: response.status },
          { status: 502 }
        );
      }

      return NextResponse.json(
        { ok: true, delegatedTo: "restate" },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    // Fallback: run inline (original behavior)
    const result = await dispatchImmediateAgendaReminders({
      dryRun: parseBooleanFlag(searchParams.get("dry-run")),
      force: parseBooleanFlag(searchParams.get("force")),
      userId: searchParams.get("user-id")?.trim() || undefined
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
    agendaReminderRouteLogger.error("Failed to dispatch agenda reminders.", {
      error
    });

    return NextResponse.json(
      {
        error: "Falha ao enviar lembretes da agenda."
      },
      {
        status: 500
      }
    );
  }
}
