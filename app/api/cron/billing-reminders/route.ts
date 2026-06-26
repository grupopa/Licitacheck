import { NextResponse, type NextRequest } from "next/server";

import { assertCronAuthorized } from "@/server/security/cron-auth";
import { sendBillingReminders } from "@/server/services/billing/admin-reminder-service";

export async function GET(request: NextRequest) {
  const auth = assertCronAuthorized(request);
  if (!auth.ok) return auth.response;

  try {
    const result = await sendBillingReminders();
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
