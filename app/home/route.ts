import { NextResponse } from "next/server";

import { DEFAULT_DASHBOARD_PATH } from "@/lib/constants";

function redirectToDashboard(request: Request) {
  return NextResponse.redirect(new URL(DEFAULT_DASHBOARD_PATH, request.url));
}

export function GET(request: Request) {
  return redirectToDashboard(request);
}

export function HEAD(request: Request) {
  return redirectToDashboard(request);
}
