import { NextResponse } from "next/server";
import { requireCurrentUser } from "@/server/auth/session";
import { createMonitoring, listMonitorings } from "@/src/modules/monitoring/services";
import type { MonitoringProviderId } from "@/src/modules/monitoring/types";

export async function GET() {
  const user = await requireCurrentUser();
  const monitorings = await listMonitorings(user.id);
  return NextResponse.json({ items: monitorings });
}

export async function POST(request: Request) {
  const user = await requireCurrentUser();
  const body = await request.json();

  const { provider, url, title, description } = body as {
    provider?: MonitoringProviderId;
    url?: string;
    title?: string;
    description?: string;
  };

  if (!provider || !url) {
    return NextResponse.json(
      { error: "Provider e URL sao obrigatorios." },
      { status: 400 }
    );
  }

  const monitoring = await createMonitoring({
    userId: user.id,
    provider,
    url,
    title,
    description
  });

  return NextResponse.json(monitoring, { status: 201 });
}
