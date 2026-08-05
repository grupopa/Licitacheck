import { NextResponse } from "next/server";
import { requireCurrentUserForApi } from "@/server/auth/session";
import { deleteDriveFile } from "@/server/services/drive/drive-service";

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireCurrentUserForApi(request);
    const { id } = await params;
    const { searchParams } = new URL(request.url);
    const source = searchParams.get("source") as "analysis" | "qualification";

    if (!source || (source !== "analysis" && source !== "qualification")) {
      return NextResponse.json({ error: "Param source=analysis|qualification é obrigatório" }, { status: 400 });
    }

    await deleteDriveFile(user.id, id, source);
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    console.error("[Drive] DELETE error:", error);
    if (error instanceof Error && "statusCode" in error) throw error;
    return NextResponse.json({ error: "Erro interno" }, { status: 500 });
  }
}
