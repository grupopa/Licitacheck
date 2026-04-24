import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { z } from "zod";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { uploadCompanyQualificationDocument } from "@/server/services/compliance/qualification-center-service";
import {
  assertUploadBatchAllowed,
  assertUploadBufferAllowed,
  resolveAllowedUploadMimeType
} from "@/server/services/storage/upload-security";

const uploadBodySchema = z.object({
  category: z.enum([
    "CERTIDAO_FEDERAL",
    "FGTS",
    "CNDT",
    "CERTIDAO_ESTADUAL",
    "CERTIDAO_MUNICIPAL",
    "FALENCIA_CONCORDATA",
    "CONTRATO_SOCIAL",
    "BALANCO_PATRIMONIAL",
    "DECLARACAO",
    "ATESTADO_CAPACIDADE_TECNICA",
    "CARTAO_CNPJ"
  ]),
  issueDate: z.string().optional().or(z.literal("")),
  expiryDate: z.string().min(1, "Informe a data de vencimento.").optional().or(z.literal(""))
});

export async function POST(request: Request) {
  try {
    const user = await requireCurrentUserForApi(request);
    const formData = await request.formData();
    const file = formData.get("file");

    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Selecione um arquivo para upload." }, { status: 400 });
    }

    assertUploadBatchAllowed([file]);
    const payload = uploadBodySchema.parse({
      category: formData.get("category"),
      issueDate: formData.get("issueDate"),
      expiryDate: formData.get("expiryDate")
    });

    const mimeType = resolveAllowedUploadMimeType(file);
    const buffer = Buffer.from(await file.arrayBuffer());
    assertUploadBufferAllowed(file.name, mimeType, buffer);

    const document = await uploadCompanyQualificationDocument({
      userId: user.id,
      category: payload.category,
      originalName: file.name,
      mimeType,
      buffer,
      issueDate: payload.issueDate ? new Date(payload.issueDate) : null,
      expiryDate: payload.expiryDate ? new Date(payload.expiryDate) : null
    });

    revalidatePath("/ferramentas/habilitacao");
    revalidatePath("/dashboard");

    return NextResponse.json({
      ok: true,
      documentId: document.id
    });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "POST /api/compliance/qualification/upload",
      fallbackMessage: "Falha ao enviar o documento da empresa."
    });
  }
}
