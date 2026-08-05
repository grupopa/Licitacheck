import { NextResponse } from "next/server";
import { requireCurrentUserForApi } from "@/server/auth/session";
import { getDriveFileForDownload } from "@/server/services/drive/drive-service";

export async function GET(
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

    const { buffer, originalName, mimeType } = await getDriveFileForDownload(user.id, id, source);

    const encodedName = encodeURIComponent(originalName);
    const disposition = `attachment; filename="${encodedName}"; filename*=UTF-8''${encodedName}`;

    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        "Content-Type": mimeType,
        "Content-Disposition": disposition,
        "Content-Length": buffer.length.toString(),
        "Cache-Control": "private, max-age=3600"
      }
    });
  } catch (error) {
    console.error("[Drive] download error:", error);
    if (error instanceof Error && "statusCode" in error) throw error;
    return NextResponse.json({ error: "Erro interno" }, { status: 500 });
  }
}
