import { NextResponse } from "next/server";

import { requireCurrentUser } from "@/server/auth/session";
import { getPostSaleBi } from "@/server/services/billing/post-sale-bi-service";

export async function GET() {
  const user = await requireCurrentUser();
  if (!user) return NextResponse.json({ error: "Não autenticado" }, { status: 401 });

  const bi = await getPostSaleBi(user.id);
  return NextResponse.json(bi);
}
