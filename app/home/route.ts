import { NextResponse } from "next/server";

import { buildAppAuthUrl } from "@/server/auth/auth-url";
import { DEFAULT_DASHBOARD_PATH } from "@/lib/constants";

function redirectToDashboard() {
  return NextResponse.redirect(buildAppAuthUrl(DEFAULT_DASHBOARD_PATH));
}

export function GET() {
  return redirectToDashboard();
}

export function HEAD() {
  return redirectToDashboard();
}
